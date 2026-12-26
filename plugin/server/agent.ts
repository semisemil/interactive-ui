import { z } from "zod";
import { defineAgentTool, type PluginHandlerContext, type PluginServerContext } from "@getpaseo/plugin/server";
import { catalogGroups, catalogHelp } from "../shared/catalog.ts";
import { catalogKey, catalogVersion, checkAuthoring } from "../shared/authoring-source.ts";
import { paneFence } from "../shared/pane-fence.ts";
import type { Backend } from "../shared/program.ts";
import { defaultAutoRepair, defaultProactiveUi, isInlineOnly, sessionPreferences, sessionProtocol, withDefaultMode } from "../shared/session-mode.ts";
import { renderInput, surfaceIdSchema, type Result } from "../shared/surface.ts";
import { declarativeId, parsePaneBlock } from "./declarative.ts";
import { projectionError, type TimelineProjection } from "./projection.ts";
import { maybeRepairTurn, RepairTracker, type TurnHistory } from "./repair.ts";
import type { SurfaceRepository } from "./repository.ts";
import { sessionContribution } from "./session.ts";

function concise(result: Result, pending = false) {
  if (!result.ok) {
    const text = result.snapshot ? JSON.stringify({ error: result.error, ...result.snapshot }) : result.error ?? "Surface operation failed";
    return { isError: true, text };
  }
  if (!result.surface) return { text: "OK" };
  const { surfaceId, title, revision, presentation, deleted } = result.surface;
  return { text: JSON.stringify({ surfaceId, title, revision, presentation, deleted, ...(pending ? { timeline: "pending" } : {}) }) };
}

const toolFailure = (error: unknown) => ({ isError: true, text: projectionError(error) });

// Advertise the envelope only. The pipe validates every edit before execution.
const renderToolInput = renderInput.extend({
  surfaceId: z.string(), operationId: z.string(), expectedRevision: z.number().optional(),
  title: z.string().optional(), source: z.string().optional(), stateEdits: z.array(z.unknown()).optional(),
}).pipe(renderInput);
const readInput = z.object({ surfaceId: surfaceIdSchema, declarations: z.array(z.string().min(1).max(128)).min(1).max(16).optional() });

const catalogTool = defineAgentTool({
  name: "interactive_ui_catalog",
  description: "Answer JSX examples and syntax; group=full for all.",
  input: z.object({ group: z.string().optional() }),
  execute({ group }) {
    try {
      return { text: catalogHelp(group, catalogGroups) };
    } catch (error) {
      return toolFailure(error);
    }
  },
});

export function registerAgentHooks(server: PluginServerContext, repository: SurfaceRepository, projection: TimelineProjection) {
  const preferences = server.registerSettings(sessionPreferences);
  const turns = new Map<string, string>();
  const sessions = new Map<string, { inline: boolean; protocol: Backend } | null>();
  const repairTracker = new RepairTracker();

  const list = defineAgentTool({
    name: "interactive_ui_list",
    description: "ID/title/revision/presentation.",
    input: z.object({}),
    async execute(_, { agent }) {
      try {
        const surfaces = await repository.list(agent.id);
        return { text: JSON.stringify(surfaces.map(({ surfaceId, title, revision, presentation }) => ({ surfaceId, title, revision, presentation }))) };
      } catch (error) {
        return toolFailure(error);
      }
    },
  });
  const read = defineAgentTool({
    name: "interactive_ui_read",
    description: "Committed source or state and revision. Optional declaration names.",
    input: z.object({surfaceId:z.string(), declarations:z.array(z.string()).optional()}).pipe(readInput),
    async execute({ surfaceId, declarations }, { agent }) {
      try {
        const value = await repository.read(agent.id, surfaceId, declarations);
        return value ? { text: JSON.stringify(value) } : { isError: true, text: "Surface not found" };
      } catch (error) {
        return toolFailure(error);
      }
    },
  });
  const render = defineAgentTool({
    name: "interactive_ui_render",
    description: "Fallback. Unique operationId; create:title,source (answer JSX); else expectedRevision. Edits:{state,value} or item set/add/remove.",
    input: renderToolInput,
    async execute(input, { agent, paseo }) {
      try {
        if (input.source) checkAuthoring(input.source);
        const session = await resolveSession(paseo, agent.id);
        const result = await applyChanges(agent.id, input, session);
        if (!result.ok || !result.surface) return concise(result);
        const posted = await projection.tryPublish(paseo, result.surface, turns.get(agent.id) ?? null, input.operationId);
        return concise(result, !posted);
      } catch (error) {
        return toolFailure(error);
      }
    },
  });

  server.addHook("agent.create.before", async ({ request }) => {
    if (request.config.internal) return;
    const settings = await preferences.read();
    if (settings.status !== "ready") throw Error("Interactive UI session settings: " + settings.error);
    const next = withDefaultMode(request, settings.values.defaultMode);
    return { ...next, metadata: { ...next.metadata, [catalogKey]: catalogVersion } };
  });
  server.addHook("agent.open.before", async ({ request }) => {
    const settings = await preferences.read();
    const proactive = settings.status === "ready" ? settings.values.proactiveUi : defaultProactiveUi;
    const result = sessionContribution(request, [catalogTool, list, read, render], proactive);
    // A pane fence is part of the assistant message. It needs no tool call.
    if (result) {
      sessions.set(request.agentId, {
        inline: isInlineOnly(request.labels, request.metadata),
        protocol: sessionProtocol(request.labels, request.metadata),
      });
    } else sessions.set(request.agentId, null);
    return result;
  });

  async function resolveSession(paseo: PluginHandlerContext["paseo"], agentId: string): Promise<{ inline: boolean; protocol: Backend } | undefined> {
    if (sessions.has(agentId)) return sessions.get(agentId) ?? undefined;
    try {
      const latest = await paseo.agents.ref(agentId).refresh();
      const info = latest?.agent;
      if (!info || info.archivedAt || info.background) {
        sessions.set(agentId, null);
        return undefined;
      }
      const labels = info.labels ?? {};
      const metadata = info.metadata ?? {};
      if (labels["interactive-ui.enabled"] === "false") {
        sessions.set(agentId, null);
        return undefined;
      }
      const resolved = {
        inline: isInlineOnly(labels, metadata),
        protocol: sessionProtocol(labels, metadata),
      };
      sessions.set(agentId, resolved);
      return resolved;
    } catch {
      return undefined;
    }
  }

  function applyChanges(agentId: string, input: z.infer<typeof renderInput>, session = sessions.get(agentId) ?? undefined) {
    if (!session || session.inline) throw Error("Work panes are disabled for this conversation");
    return repository.mutate(agentId, input, session.protocol);
  }

  async function applyPane(paseo: PluginHandlerContext["paseo"], agentId: string, turnId: string, history: TurnHistory, session: { inline: boolean; protocol: Backend }) {
    const last = history.entries.findLast(entry => entry.turnId === turnId && entry.item.type === "assistant_message");
    if (last?.item.type !== "assistant_message" || typeof last.item.text !== "string") return;
    const { count, block } = paneFence(last.item.text, session.protocol);
    if (!count) return;

    // Only an attempted pane command gets a user-visible error. History failures are not commands.
    let current: Result["snapshot"];
    try {
      if (!block) throw Error("Incomplete or multiple pane commands; no changes applied");
      const input = parsePaneBlock(block, turnId);
      const result = await applyChanges(agentId, input, session);
      if (!result.ok) {
        current = result.snapshot;
        throw Error(result.error);
      }
      if (result.surface) await projection.tryPublish(paseo, result.surface, turnId, input.operationId);
    } catch (error) {
      const message = projectionError(error);
      console.error("Declarative pane failed:", message);
      const data = { message, ...(current ? { surfaceId: current.surfaceId, revision: current.revision } : {}) };
      try {
        await paseo.agents.ref(agentId).timeline.append({ type: "plugin", id: declarativeId(turnId) + "-failure", kind: "pane-failure", version: 1, data });
      } catch (failure) {
        console.error("Pane failure notice:", projectionError(failure));
      }
    }
  }

  server.addHook("agent.turn.before", async ({ agent, turnId }) => {
    if (turnId) turns.set(agent.id, turnId);
  });
  server.addHook("agent.turn.after", async ({ agent, turnId, outcome }, { paseo }) => {
    const session = turnId && outcome.kind === "completed" ? await resolveSession(paseo, agent.id) : undefined;
    if (turnId && outcome.kind === "completed" && session) {
      const settings = await preferences.read();
      const autoRepair = settings.status === "ready" ? settings.values.autoRepair : defaultAutoRepair;
      const shouldRepair = autoRepair && !agent.background && agent.parentAgentId === null;
      if (!session.inline || shouldRepair) {
        let history: TurnHistory | undefined;
        try {
          history = await paseo.agents.ref(agent.id).timeline.refetch({ direction: "tail", limit: 1, wholeTurns: true }) as TurnHistory;
        } catch (error) {
          console.error("Interactive UI turn history fetch failed:", projectionError(error));
        }
        if (history) {
          if (!session.inline) {
            try {
              await applyPane(paseo, agent.id, turnId, history, session);
            } catch (error) {
              console.error("Declarative pane failed:", projectionError(error));
            }
          }
          if (shouldRepair) {
            await maybeRepairTurn(paseo, agent.id, turnId, history, session.protocol, repairTracker);
          }
        }
      }
    }
    if (turns.get(agent.id) === turnId) turns.delete(agent.id);
    try {
      await projection.settle(paseo, agent.id, turnId);
    } catch (error) {
      console.error("Interactive UI settle pending:", projectionError(error));
    }
  });
  const cleanupAgent = (agentId: string) => {
    turns.delete(agentId);
    sessions.delete(agentId);
    repairTracker.clearAgent(agentId);
  };
  server.addHook("agent.close.after", async ({ agent }) => { cleanupAgent(agent.id); });
  server.addHook("agent.archive.after", async ({ agent }) => { cleanupAgent(agent.id); });
  return () => {
    turns.clear();
    sessions.clear();
    repairTracker.clear();
  };
}
