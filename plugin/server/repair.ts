import type { PluginHandlerContext } from "@getpaseo/plugin/server";
import { ZodError } from "zod";
import { openUiFences } from "../shared/pane-fence.ts";
import type { Backend } from "../shared/program.ts";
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
        projectInline({ source, protocol });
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
