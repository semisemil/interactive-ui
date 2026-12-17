import type { PluginHandlerContext, PluginServerContext } from "@getpaseo/plugin/server";
import { datasetPreferences, datasetRpc } from "../shared/dataset.ts";
import { diagramRpc } from "../shared/diagram.ts";
import { annotatedRpc } from "../shared/annotated.ts";
import { applyProgram, project } from "../shared/engine.ts";
import { gallery } from "../shared/gallery.ts";
import { inlineProjectRpc, promoteRpc } from "../shared/inline.ts";
import { isInlineOnly, sessionProtocol } from "../shared/session-mode.ts";
import { editRpc, galleryRpc, getRpc, historyRpc, submitRpc, watchRpc, type SurfaceEvent } from "../shared/surface.ts";
import { readDataset } from "./data.ts";
import { renderDiagram } from "./diagram-renderer.ts";
import { readAnnotatedImage } from "./annotated.ts";
import { projectInline } from "./inline.ts";
import type { TimelineProjection } from "./projection.ts";
import type { SurfaceRepository } from "./repository.ts";

async function activeAgent(paseo: PluginHandlerContext["paseo"], agentId: string) {
  const agent = await paseo.agents.ref(agentId).refresh();
  if (!agent || agent.agent.archivedAt) throw Error("Agent is missing or archived");
  return agent.agent;
}

export function registerClientRpc(server: PluginServerContext, repository: SurfaceRepository, projection: TimelineProjection) {
  const datasets = server.registerSettings(datasetPreferences);
  const shutdown = new AbortController();

  server.handle(diagramRpc, input => renderDiagram(input));
  server.handle(annotatedRpc, async ({ agentId, path }, { paseo }) => {
    const agent = await activeAgent(paseo, agentId);
    return readAnnotatedImage(agent.cwd, path);
  });
  server.handle(datasetRpc, async ({ agentId, path }, { paseo }) => {
    const agent = await activeAgent(paseo, agentId);
    const settings = await datasets.read();
    if (settings.status !== "ready") throw Error("Interactive UI file settings: " + settings.error);
    return readDataset(agent.cwd, path, settings.values.maxFileMiB);
  });
  server.handle(promoteRpc, async (input, { paseo }) => {
    const agent = await activeAgent(paseo, input.agentId);
    const { labels } = agent;
    const metadata = agent.metadata ?? {};
    if (labels["interactive-ui.enabled"] === "false" || isInlineOnly(labels, metadata))
      throw Error("Work panes are disabled for this conversation");
    const result = await repository.promote(input, sessionProtocol(labels, metadata));
    if (result.ok && result.surface && !result.surface.deleted) await projection.tryPublish(paseo, result.surface, null, input.operationId);
    return result;
  });
  server.handle(inlineProjectRpc, input => projectInline(input));
  server.handle(galleryRpc, ({ id }) => {
    const sample = gallery.find(item => item.id === id);
    if (!sample) throw Error("Unknown gallery sample");
    const { components } = project(applyProgram(undefined, sample.source));
    return {
      agentId: "gallery-preview", surfaceId: id, title: sample.title, revision: 1, presentation: "pane" as const,
      deleted: false, components, conflicts: [], updatedAt: new Date().toISOString(),
    };
  });

  server.handle(getRpc, async ({ agentId, surfaceId }, { paseo }) => {
    await activeAgent(paseo, agentId);
    return repository.get(agentId, surfaceId);
  });
  server.handle(editRpc, async (input, { paseo }) => {
    await activeAgent(paseo, input.agentId);
    return repository.edit(input);
  });
  server.handle(historyRpc, async (input, { paseo }) => {
    await activeAgent(paseo, input.agentId);
    return repository.history(input);
  });
  server.handle(submitRpc, async (input, { paseo }) => {
    await activeAgent(paseo, input.agentId);
    return repository.submit(input, text => paseo.agents.ref(input.agentId).send(text));
  });

  server.handle(watchRpc, async ({ agentId, surfaceId, eventsOnly }, { paseo, push, signal }) => {
    await activeAgent(paseo, agentId);
    const closed = () => signal.aborted || shutdown.signal.aborted;
    if (closed()) return;
    const deliver = (event: SurfaceEvent) => {
      if (closed() || (eventsOnly && event.type !== "open") || (surfaceId && event.surface.surfaceId !== surfaceId)) return;
      void push(event).catch(error => console.error("Surface event:", error));
    };

    // Subscribe before loading snapshots so that edits during the read are not lost.
    const stop = repository.subscribe(agentId, deliver);
    try {
      if (!eventsOnly && surfaceId) {
        const result = await repository.get(agentId, surfaceId);
        if (!result.ok || !result.surface) throw Error(result.error ?? "Work surface not found");
        if (!closed()) await push({ type: "snapshot", surface: result.surface });
      } else if (!eventsOnly) {
        for (const record of await repository.list(agentId)) {
          if (closed()) break;
          const result = await repository.get(agentId, record.surfaceId);
          if (!closed() && result.ok && result.surface) await push({ type: "snapshot", surface: result.surface });
        }
      }
      if (!closed()) await new Promise<void>(resolve => {
        const finish = () => {
          signal.removeEventListener("abort", finish);
          shutdown.signal.removeEventListener("abort", finish);
          resolve();
        };
        signal.addEventListener("abort", finish);
        shutdown.signal.addEventListener("abort", finish);
      });
    } finally {
      stop();
    }
  });
  return () => shutdown.abort();
}
