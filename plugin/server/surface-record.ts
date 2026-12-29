import type {RenderNode} from "../shared/answer-tree.ts";
import { z } from "zod";
import { prepareProgram, editorTarget, persist, evaluate, readDeclarations, restoreEdits, reusableView, withBindings } from "../shared/engine.ts";
import { wireComponents } from "../shared/answer-projection.ts";
import { isAnswerSource } from "../shared/authoring-source.ts";
import { readerState } from "../shared/legacy.ts";
import { programFields, type Backend } from "../shared/program.ts";
import { isFollowUp, isQuestionForm, selectionDefinition, selectionError, submissionLayout } from "../shared/choices.ts";
import { readTarget, writeTarget } from "../shared/model-path.ts";
import type { PromoteInput } from "../shared/inline.ts";
import {
  agentIdSchema, jsonValue, selectionsSchema, surfaceIdSchema,
  type Json, type RenderInput, type SurfaceSummary, type SurfaceView,
} from "../shared/surface.ts";
import { equal } from "./identity.ts";

const draftSchema = z.object({
  componentId: z.string(), prop: z.string(), target: z.string(), baseValue: jsonValue,
  value: jsonValue, version: z.number().int().positive(), conflict: z.boolean(),
});
export type Draft = z.infer<typeof draftSchema>;

export const recordSchema = z.object({
  agentId: agentIdSchema, surfaceId: surfaceIdSchema, title: z.string(), presentation: z.enum(["inline", "pane"]),
  revision: z.number().int().positive(), deleted: z.boolean(), updatedAt: z.string(), ...programFields,
  drafts: z.array(draftSchema), selections: selectionsSchema.optional(),
});
export type SurfaceRecord = z.infer<typeof recordSchema>;

export function createSurface(agentId: string, input: RenderInput, protocol?: Backend) {
  return prepareSurface(agentId, input, protocol).record;
}

export function prepareSurface(agentId: string, input: RenderInput, protocol?: Backend) {
  if (!input.title || !input.source || input.expectedRevision !== undefined || input.stateEdits)
    throw Error("Create requires title/source and no expectedRevision");
  const {program,frame} = prepareProgram(input.source, protocol, input.surfaceId);
  const record: SurfaceRecord = {
    ...persist(program), agentId, surfaceId: input.surfaceId, title: input.title, presentation: input.presentation ?? "inline",
    revision: 1, deleted: false, updatedAt: new Date().toISOString(), drafts: [],
  };
  return {record,frame};
}

export function copySurface(input: PromoteInput, surfaceId: string, protocol?: Backend) {
  const { agentId, source, dataModel, selections } = input;
  const {program,frame} = prepareProgram(source, protocol, surfaceId, true, dataModel);
  const published = frame ?? evaluate(program);
  const original = [...published.nodes.values()];
  const { program: current, edits, view:live } = restoreEdits(program, dataModel, published);
  validateSelections([...live.nodes.values()], selections);
  const title = original.map(c => c.props.title || c.props.topic || (c.tag==="text" && c.props.bold ? c.props.text : undefined))
    .find(value => typeof value === "string" && value.trim()) ?? original.find(c=>c.props.label)?.props.label;
  const record: SurfaceRecord = {
    agentId, surfaceId, title: typeof title === "string" ? title.slice(0, 160) : "Interactive UI",
    presentation: "pane", revision: 1, deleted: false, updatedAt: new Date().toISOString(),
    ...persist({ ...current, dataModel: live.dataModel }), selections, drafts: [],
  };
  // Restore the published value on every shared binding. Only the user's view overlays drafts.
  const forms = [...live.nodes.values()].filter(isQuestionForm).map(c => ({ id: c.id, prop: c.editable![0], binding: c.binding! }));
  for (const { id, prop, binding: target } of [...forms, ...edits.filter(isQuestionForm)]) {
    const baseValue = readTarget(program.dataModel, target), value = readTarget(record.dataModel, target);
    if (equal(baseValue, value)) continue;
    record.drafts.push({ componentId: id, prop, target, baseValue, value, version: 1, conflict: false });
    writeTarget(record.dataModel, target, baseValue);
  }
  return {record,frame:record.drafts.length ? undefined : reusableView(live)};
}

export function summary(surface: SurfaceSummary): SurfaceSummary {
  const { agentId, surfaceId, title, revision, deleted, updatedAt, presentation } = surface;
  return { agentId, surfaceId, title, revision, deleted, updatedAt, presentation };
}

// New JSX records always start with a declaration, even if the original
// answer was a bare tag. Stored markup predates JSX and may contain drafts.
export function archived(surface: SurfaceRecord) {
  return !surface.plan && surface.source.trimStart().startsWith("<");
}

// Agent reads must never use the draft overlay.
export function readSnapshot(record: SurfaceRecord, declarations?: readonly string[]) {
  const { surfaceId, title, presentation, revision } = record;
  if (archived(record)) throw Error("This document format is no longer supported.");
  const metadata = { surfaceId, title, presentation, revision };
  if (isAnswerSource(record.source)) return { ...metadata, ...readDeclarations(record, declarations) };

  // The agent can edit existing keys and row IDs without seeing or regenerating
  // the old declaration syntax. Never derive this snapshot from visibleProgram.
  const names = new Set(declarations?.map(name => name.replace(/^[$/]/, "")));
  if (declarations) {
    for (const {id,binding} of evaluate(record).nodes.values()) {
      if (names.has(id) && binding) names.add(binding.split("/")[0].replace(/^\$/, ""));
    }
  }
  const state = Object.fromEntries(Object.entries(record.dataModel)
    .filter(([key]) => !readerState.test(key) && (!declarations || names.has(key.replace(/^\$/, ""))))
    .map(([key,value]) => [key.replace(/^\$/, ""),value]));
  return { ...metadata, source: "const state="+JSON.stringify(state)+";" };
}

export function visibleProgram(surface: SurfaceRecord) {
  const drafts = surface.drafts.filter(draft => !draft.conflict);
  return drafts.length ? withBindings(surface, drafts) : surface;
}

export function visibleFrame(surface: SurfaceRecord) {
  return evaluate(visibleProgram(surface));
}

export function view(surface: SurfaceRecord, frame?: ReturnType<typeof evaluate>): SurfaceView {
  if (surface.deleted) return { ...summary(surface), components: [], conflicts: [] };
  if (archived(surface)) return {
    ...summary(surface), components: [{ id: "root", type: "Unsupported", props: {} }], conflicts: [],
  };
  const { nodes, plan } = frame ?? visibleFrame(surface);
  const components=wireComponents(nodes.values());
  const conflicts = surface.drafts.filter(draft => draft.conflict).map(({ componentId, prop, value }) => {
    let serverValue: Json = null;
    try { serverValue = readTarget(surface.dataModel, editorTarget(surface, componentId, prop)); }
    catch { /* The agent may have removed the original binding. */ }
    return { componentId, prop, value, serverValue };
  });
  return {
    ...summary(surface), components, plan, conflicts, ...(surface.selections ? { selections: surface.selections } : {}),
  };
}

export function checkSize({ source, runtime, dataModel, inputLists, generated, drafts, selections }: SurfaceRecord) {
  const bytes = Buffer.byteLength(JSON.stringify({ source, runtime, dataModel, inputLists, generated, drafts, selections }), "utf8");
  if (bytes > 60 * 1024) throw Error("Surface exceeds the 60 KiB persisted data limit");
}

function validateSelections(components: RenderNode[], selections: PromoteInput["selections"]) {
  if (!selections) return;
  const byId = new Map(components.map(c => [c.id, c]));
  const { attached } = submissionLayout(byId);
  for (const [id, choice] of Object.entries(selections)) {
    const node = byId.get(id);
    const error = selectionError(node, choice);
    if (error) throw Error(error);
    if (node && isFollowUp(node) && !attached.has(id)) throw Error("Invalid follow-up selection");
  }
}

export function clearChangedSelections(record: SurfaceRecord, before: RenderNode[], after: RenderNode[]) {
  if (!record.selections) return;
  const previous = new Map(before.map(c => [c.id, c]));
  const next = new Map(after.map(c => [c.id, c]));
  const selections = { ...record.selections };
  for (const id of Object.keys(selections)) {
    const node = next.get(id);
    const key = selectionDefinition(node, next);
    if (!key || selectionDefinition(previous.get(id), previous) !== key) delete selections[id];
  }
  if (Object.keys(selections).length) record.selections = selections;
  else delete record.selections;
}
