import type { PluginHandlerContext } from "@getpaseo/plugin/server";
import { ZodError } from "zod";
import { openUiFences } from "../shared/pane-fence.ts";
import type { Backend } from "../shared/program.ts";
import type { Component } from "../shared/surface.ts";
import { projectInline } from "./inline.ts";
import { projectionError } from "./projection.ts";

export const REPAIR_MARKER = "[interactive-ui-repair]";
const MAX_REPAIRED_TURNS = 1024;

type TimelineEntry = {
  turnId?: string | null;
  item: { type: string; text?: string };
};

export type TurnHistory = {
  agent?: { status?: string; archivedAt?: string | null };
  entries: readonly TimelineEntry[];
};

export class RepairTracker {
  private readonly turns = new Set<string>();
  has(agentId: string, turnId: string) {
    return this.turns.has(`${agentId}\0${turnId}`);
  }
  record(agentId: string, turnId: string) {
    const key = `${agentId}\0${turnId}`;
    if (this.turns.has(key)) return;
    if (this.turns.size >= MAX_REPAIRED_TURNS) {
      const oldest = this.turns.values().next().value;
      if (oldest !== undefined) this.turns.delete(oldest);
    }
    this.turns.add(key);
  }
  clearAgent(agentId: string) {
    const prefix = `${agentId}\0`;
    for (const key of this.turns) if (key.startsWith(prefix)) this.turns.delete(key);
  }
  clear() {
    this.turns.clear();
  }
}

// Authoring feedback only. Never reinterpret an existing card or change its delivery targets.
function checkDecisions(components: Component[]) {
  const decisions = components.filter(item => item.type === "GuidedChoice");
  if (decisions.length < 2) return;
  const buttons = components.filter(item => item.type === "Button" && !item.props.prompts && Array.isArray(item.props.fields));
  const targets = new Set(buttons.flatMap(button => button.props.fields as string[]));
  const missing = decisions.filter(item => !targets.has(item.id));
  if (buttons.length && missing.length)
    throw Error("Use one submit per group outside tabs. Include all question and shared input IDs in fields. Missing: " + missing.map(item => item.id).join(", "));
  const parents = new Map<string, Component>();
  for (const item of components) for (const child of item.children ?? []) parents.set(child, item);
  for (const button of buttons.length ? buttons : [undefined]) {
    const fields = button?.props.fields as string[] | undefined;
    const group = decisions.filter(item => !fields || fields.includes(item.id));
    if (group.length < 2) continue;
    const topics = group.map(item => item.props.topic);
    if (new Set(topics).size !== group.length)
      throw Error("Use unique guidedchoice topics including context so submitted answers are distinguishable.");
    const panels = new Set<string>();
    const containers = new Set<Component | undefined>();
    for (const item of group) {
      let panel = item;
      let parent = parents.get(panel.id);
      while (parent && parent.type !== "Tabs") {
        panel = parent;
        parent = parents.get(panel.id);
      }
      if (!parent || panels.has(panel.id))
        throw Error("Use tabs with one guidedchoice per tab and one shared submit outside tabs listing every question and input ID.");
      panels.add(panel.id);
      containers.add(parents.get(parent.id));
    }
    if (button) containers.add(parents.get(button.id));
    for (const {id, type} of components) {
      if ((type !== "TextArea" && type !== "TextInput") || !containers.has(parents.get(id))) continue;
      if (!targets.has(id) && !group.some(item => Array.isArray(item.props.fields) && item.props.fields.includes(id)))
        throw Error("Include shared input " + id + " in submit fields or move independent controls into a separate box.");
    }
  }
}

export function buildRepairMessage(history: TurnHistory, turnId: string, protocol: Backend): string | null {
  if (history.agent?.status === "running" || history.agent?.archivedAt) return null;
  const entries = history.entries;
  let lastTurnAssistant = -1;
  const assistants: string[] = [];
  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    if (entry.turnId === turnId && entry.item.type === "user_message" && entry.item.text?.startsWith(REPAIR_MARKER)) return null;
    if (entry.turnId === turnId && entry.item.type === "assistant_message" && typeof entry.item.text === "string") {
      lastTurnAssistant = i;
      assistants.push(entry.item.text);
    }
  }
  if (lastTurnAssistant < 0) return null;
  // Untagged triggers may precede steering messages and intermediate assistant replies.
  for (let i = lastTurnAssistant - 1; i >= 0; i--) {
    const entry = entries[i];
    if (entry.item.type === "assistant_message" && entry.turnId !== turnId) break;
    if (entry.item.type === "user_message" && entry.item.text?.startsWith(REPAIR_MARKER)) return null;
  }
  for (let i = lastTurnAssistant + 1; i < entries.length; i++) {
    const entry = entries[i];
    if (entry.item.type === "user_message" || (entry.turnId && entry.turnId !== turnId)) return null;
  }

  const failures: string[] = [];
  let blockNumber = 0;
  for (const text of assistants) {
    if (!text.includes("```openui-") && !text.includes("```answer")) continue;
    const lines = text.split(/\r?\n/);
    for (const block of openUiFences(lines)) {
      if (block.kind === "pane" || block.end === undefined) continue;
      blockNumber++;
      const source = lines.slice(block.start + 1, block.end).join("\n").trim();
      try {
        if (!source) throw Error("Empty UI block");
        if (block.kind === "inline" && (source.startsWith("<") || source.startsWith("["))) {
          throw Error("openui-lang block cannot start with JSX or JSON; use ```answer instead");
        }
        const { components } = projectInline({ source, protocol });
        if (block.kind === "answer") checkDecisions(components);
      } catch (error) {
        const reason = error instanceof ZodError
          ? error.issues.map(({path, message}) => path.length ? `${path.join(".")}: ${message}` : message).join("; ")
          : projectionError(error);
        failures.push(`Block #${blockNumber}: ${reason.replace(/\s+/g, " ").trim().slice(0, 240)}`);
      }
    }
  }
  if (!failures.length) return null;
  return [
    `${REPAIR_MARKER} Return only corrected \`\`\`answer blocks for these errors:`,
    ...failures,
  ].join("\n");
}

export async function maybeRepairTurn(
  paseo: PluginHandlerContext["paseo"],
  agentId: string,
  turnId: string,
  history: TurnHistory,
  protocol: Backend,
  tracker: RepairTracker,
): Promise<boolean> {
  if (tracker.has(agentId, turnId)) return false;
  const message = buildRepairMessage(history, turnId, protocol);
  if (!message) return false;
  tracker.record(agentId, turnId);
  try {
    const handle = paseo.agents.ref(agentId);
    const latest = await handle.refresh();
    if (!latest || latest.agent.archivedAt || latest.agent.status !== "idle") return false;
    await handle.send(message, { activeTurnBehavior: "queue" });
    return true;
  } catch (error) {
    console.error("Interactive UI auto-repair failed:", projectionError(error));
    return false;
  }
}
