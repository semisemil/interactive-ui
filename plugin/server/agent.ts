import { z } from "zod";
import { defineAgentTool, type PluginHandlerContext, type PluginServerContext } from "@getpaseo/plugin/server";
import { catalogGroups, catalogHelp } from "../shared/catalog.ts";
import { catalogKey,catalogVersion,checkAuthoring } from "../shared/authoring-source.ts";
import { disabledCall, disabledKey, sessionDisabled, type UsageComponent } from "../shared/component-usage.ts";
import { paneFence } from "../shared/pane-fence.ts";
import type { Backend } from "../shared/program.ts";
import { defaultProactiveUi, isInlineOnly, sessionPreferences, sessionProtocol, withDefaultMode, withDefaultProtocol } from "../shared/session-mode.ts";
import { renderInput, surfaceIdSchema, type Result } from "../shared/surface.ts";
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

// Advertise the envelope only. The pipe validates every edit before execution.
const renderToolInput = renderInput.extend({
  surfaceId: z.string(), operationId: z.string(), expectedRevision: z.number().optional(),
  title: z.string().optional(), source: z.string().optional(), stateEdits: z.array(z.unknown()).optional(),
}).pipe(renderInput);
const readInput = z.object({ surfaceId: surfaceIdSchema, declarations: z.array(z.string().min(1).max(128)).min(1).max(16).optional() });

export function registerAgentHooks(server: PluginServerContext, repository: SurfaceRepository, projection: TimelineProjection) {
  const preferences = server.registerSettings(sessionPreferences);
  const turns = new Map<string, string>();
  const panels = new Map<string, {protocol: Backend; disabled: readonly UsageComponent[]}>();

  const catalog = (disabled:readonly string[]) => defineAgentTool({
    name: "interactive_ui_catalog",
    description: "Answer JSX examples and syntax; group=full for all.",
    input: z.object({ group: z.string().optional() }),
    execute({ group }) {
      try {
        return { text: catalogHelp(group, catalogGroups, disabled) };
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
        if(input.source)checkAuthoring(input.source);
        const result = await applyChanges(agent.id, input);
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
    const next=withDefaultProtocol(withDefaultMode(request, settings.values.defaultMode), settings.values.defaultProtocol);
    const disabled=sessionDisabled({[disabledKey]:settings.values.disabledComponents});
    return {...next,metadata:{...next.metadata,[catalogKey]:catalogVersion,...(disabled?.length?{[disabledKey]:[...disabled]}:{})}};
  });
  server.addHook("agent.open.before", async ({ request }) => {
    const settings = await preferences.read();
    const proactive = settings.status === "ready" && typeof settings.values.proactiveUi === "boolean"
      ? settings.values.proactiveUi : defaultProactiveUi;
    const disabled=sessionDisabled(request.metadata);
    const result = sessionContribution(request, [catalog(disabled), list, read, render], proactive);
    // A pane fence is part of the assistant message. It needs no tool call.
    if (result && !isInlineOnly(request.labels,request.metadata)) {
      panels.set(request.agentId,{protocol:sessionProtocol(request.labels,request.metadata),disabled});
    } else panels.delete(request.agentId);
    return result;
  });

  function applyChanges(agentId:string, input:z.infer<typeof renderInput>) {
    const session=panels.get(agentId);
    if (input.operation==="create" && input.source && session?.disabled.length) {
      const blocked=disabledCall(input.source,session.disabled);
      if (blocked) throw Error("Component disabled for this conversation: "+blocked);
    }
    return repository.mutate(agentId,input,session?.protocol,session?.disabled);
  }

  async function applyPane(paseo: PluginHandlerContext["paseo"], agentId: string, turnId: string) {
    const timeline = paseo.agents.ref(agentId).timeline;
    const history = await timeline.refetch({ direction: "tail", limit: 1, wholeTurns: true });
    const last = history.entries.findLast(entry => entry.turnId === turnId && entry.item.type === "assistant_message");
    if (last?.item.type !== "assistant_message") return;
    const protocol = panels.get(agentId)?.protocol;
    const { count, block } = paneFence(last.item.text, protocol);
    if (!count) return;

    // Only an attempted pane command gets a user-visible error. History failures are not commands.
    let current: Result["snapshot"];
    try {
      if (!block) throw Error("Incomplete or multiple pane commands; no changes applied");
      const input = parsePaneBlock(block, turnId);
      const result = await applyChanges(agentId, input);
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
    if (turnId && outcome.kind === "completed" && panels.has(agent.id)) {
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
    panels.delete(agent.id);
  });
  return () => {
    turns.clear();
    panels.clear();
  };
}
