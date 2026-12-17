import { z } from "zod";
import { defineAgentTool, type PluginHandlerContext, type PluginServerContext } from "@getpaseo/plugin/server";
import { catalogGroups, catalogHelp } from "../shared/catalog.ts";
import { paneFence } from "../shared/pane-fence.ts";
import type { Backend } from "../shared/program.ts";
import { defaultProactiveUi, sessionPreferences, sessionProtocol, withDefaultMode, withDefaultProtocol } from "../shared/session-mode.ts";
import { renderInput, stateEditSchema, surfaceIdSchema, type Result } from "../shared/surface.ts";
import { declarativeId, parsePaneBlock } from "./declarative.ts";
import { projectionError, type TimelineProjection } from "./projection.ts";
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

// Advertise field names, types and enums. Validate the full contract before tool execution.
const editShape = stateEditSchema.extend({
  state: z.string(), itemId: z.string().optional(),
  value: z.unknown().optional(), item: z.looseObject({}).optional(),
});
const renderToolInput = renderInput.extend({
  surfaceId: z.string(), operationId: z.string(), expectedRevision: z.number().optional(),
  title: z.string().optional(), source: z.string().optional(), stateEdits: z.array(editShape).optional(),
}).pipe(renderInput);
const readInput = z.object({ surfaceId: surfaceIdSchema, declarations: z.array(z.string().min(1).max(128)).min(1).max(16).optional() });

export function registerAgentHooks(server: PluginServerContext, repository: SurfaceRepository, projection: TimelineProjection) {
  const preferences = server.registerSettings(sessionPreferences);
  const turns = new Map<string, string>();
  const protocols = new Map<string, Backend>();

  const catalog = defineAgentTool({
    name: "interactive_ui_catalog",
    description: "Unlisted OpenUI only. Combine: summary,charts,data,organize,planning,forms,work.",
    input: z.object({ group: z.string().optional() }),
    execute({ group }) {
      try {
        return { text: catalogHelp(group, catalogGroups) };
      } catch (error) {
        return toolFailure(error);
      }
    },
  });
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
    description: "Source/revision by component/state.",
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
    description: "Fallback. Unique operationId; create:title,source; else expectedRevision. Edits:set/add/remove.",
    input: renderToolInput,
    async execute(input, { agent, paseo }) {
      try {
        const result = await repository.mutate(agent.id, input, protocols.get(agent.id));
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
    return withDefaultProtocol(withDefaultMode(request, settings.values.defaultMode), settings.values.defaultProtocol);
  });
  server.addHook("agent.open.before", async ({ request }) => {
    const settings = await preferences.read();
    const proactive = settings.status === "ready" && typeof settings.values.proactiveUi === "boolean"
      ? settings.values.proactiveUi : defaultProactiveUi;
    const result = sessionContribution(request, [catalog, list, read, render], proactive);
    if (result?.tools.includes(render)) protocols.set(request.agentId, sessionProtocol(request.labels, request.metadata));
    else protocols.delete(request.agentId);
    return result;
  });

  async function applyPane(paseo: PluginHandlerContext["paseo"], agentId: string, turnId: string) {
    const timeline = paseo.agents.ref(agentId).timeline;
    const history = await timeline.refetch({ direction: "tail", limit: 1, wholeTurns: true });
    const last = history.entries.findLast(entry => entry.turnId === turnId && entry.item.type === "assistant_message");
    if (last?.item.type !== "assistant_message") return;
    const protocol = protocols.get(agentId);
    const { count, block } = paneFence(last.item.text, protocol);
    if (!count) return;

    // Only an attempted pane command gets a user-visible error. History failures are not commands.
    let current: Result["snapshot"];
    try {
      if (!block) throw Error("Incomplete or multiple pane commands; no changes applied");
      const input = parsePaneBlock(block, turnId);
      const result = await repository.mutate(agentId, input, protocol);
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
        await timeline.append({ type: "plugin", id: declarativeId(turnId) + "-failure", kind: "pane-failure", version: 1, data });
      } catch (failure) {
        console.error("Pane failure notice:", projectionError(failure));
      }
    }
  }

  server.addHook("agent.turn.before", async ({ agent, turnId }) => {
    if (turnId) turns.set(agent.id, turnId);
  });
  server.addHook("agent.turn.after", async ({ agent, turnId, outcome }, { paseo }) => {
    if (turnId && outcome.kind === "completed" && protocols.has(agent.id)) {
      try {
        await applyPane(paseo, agent.id, turnId);
      } catch (error) {
        console.error("Declarative pane failed:", projectionError(error));
      }
    }
    if (turns.get(agent.id) === turnId) turns.delete(agent.id);
    try {
      await projection.settle(paseo, agent.id, turnId);
    } catch (error) {
      console.error("Interactive UI settle pending:", projectionError(error));
    }
  });
  server.addHook("agent.archive.after", async ({ agent }) => {
    turns.delete(agent.id);
    protocols.delete(agent.id);
  });
  return () => {
    turns.clear();
    protocols.clear();
  };
}
