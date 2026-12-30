import { imagePreferences, imageRpc } from "../shared/image.ts";
import { readImage } from "./image.ts";
import type { PluginHandlerContext, PluginServerContext } from "@getpaseo/plugin/server";
import { datasetPreferences, datasetRpc } from "../shared/dataset.ts";
import { diagramRpc } from "../shared/diagram.ts";
import { applyProgram, project } from "../shared/engine.ts";
import { gallery } from "../shared/gallery.ts";
import { inlineProjectRpc, promoteRpc } from "../shared/inline.ts";
import { isInlineOnly, sessionProtocol } from "../shared/session-mode.ts";
import { editRpc, galleryRpc, getRpc, submitRpc, watchRpc, paneWatchRpc } from "../shared/surface.ts";
import { readDataset } from "./data.ts";
import { renderDiagram } from "./diagram-renderer.ts";
import { projectInline } from "./inline.ts";
import { projectionError, type TimelineProjection } from "./projection.ts";
import type { SurfaceRepository } from "./repository.ts";

const missingAgent = "Agent is missing or archived";
async function activeAgent(paseo: PluginHandlerContext["paseo"], agentId: string) {
  const agent = await paseo.agents.ref(agentId).refresh();
  if (!agent || agent.agent.archivedAt) throw Error(missingAgent);
  return agent.agent;
}

export function registerClientRpc(server: PluginServerContext, repository: SurfaceRepository, projection: TimelineProjection) {
  server.registerSettings(imagePreferences);
  server.handle(imageRpc, async ({ agentId, path }, { paseo }) => {
    const agent = await activeAgent(paseo, agentId).catch(error => {
      throw Error(error instanceof Error && error.message === missingAgent ? missingAgent : "Could not access agent workspace.");
    });
    return readImage(agent.cwd, path);
  });
  const datasets = server.registerSettings(datasetPreferences);
  const shutdown = new AbortController();

  server.handle(diagramRpc, input => renderDiagram(input));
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
  server.handle(inlineProjectRpc, input => {
    try { return projectInline(input); }
    catch (error) { return {sourceError: projectionError(error)}; }
  });
  server.handle(galleryRpc, ({ id }) => {
    const sample = gallery.find(item => item.id === id);
    if (!sample) throw Error("Unknown gallery sample");
    const { components, plan } = project(applyProgram(undefined, sample.source));
    return {
      agentId: "gallery-preview", surfaceId: id, title: sample.title, revision: 1, presentation: "pane" as const,
      deleted: false, components, plan, conflicts: [], updatedAt: new Date().toISOString(),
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
  server.handle(submitRpc, async (input, { paseo }) => {
    await activeAgent(paseo, input.agentId);
    return repository.submit(input, text => paseo.agents.ref(input.agentId).send(text));
  });

  async function untilClosed(signal:AbortSignal) {
    if(signal.aborted || shutdown.signal.aborted)return;
    await new Promise<void>(resolve=>{
      const finish=()=>{
        signal.removeEventListener("abort",finish);
        shutdown.signal.removeEventListener("abort",finish);
        resolve();
      };
      signal.addEventListener("abort",finish);
      shutdown.signal.addEventListener("abort",finish);
    });
  }

  server.handle(paneWatchRpc, async ({agentId},{paseo,push,signal})=>{
    await activeAgent(paseo,agentId);
    if(signal.aborted || shutdown.signal.aborted)return;
    const stop=await repository.watchPanes(agentId,event=>{
      if(!signal.aborted && !shutdown.signal.aborted)
        void push(event).catch(error=>console.error("Pane event:",error));
    });
    try { await untilClosed(signal); } finally { stop(); }
  });

  server.handle(watchRpc, async ({ agentId, surfaceId }, { paseo, push, signal }) => {
    await activeAgent(paseo, agentId);
    const closed = () => signal.aborted || shutdown.signal.aborted;
    if (closed()) return;
    // Subscribe before loading snapshots so that edits during the read are not lost.
    const stop = repository.subscribe(agentId, surface=>{
      if (closed() || surface.surfaceId !== surfaceId) return;
      void push({type:"changed",surface}).catch(error => console.error("Surface event:", error));
    });
    try {
      const result = await repository.get(agentId, surfaceId);
      if (!result.ok || !result.surface) throw Error(result.error ?? "Work surface not found");
      if (!closed()) await push({ type: "snapshot", surface: result.surface });
      await untilClosed(signal);
    } finally {
      stop();
    }
  });
  return () => shutdown.abort();
}
