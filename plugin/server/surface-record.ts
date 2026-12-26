import type {RenderNode} from "../shared/answer-tree.ts";
import { z } from "zod";
import { createProgram, editorTarget, persist, evaluate, project, readDeclarations, restoreEdits, withBindings } from "../shared/engine.ts";
import { isAnswerSource } from "../shared/authoring-source.ts";
import { readerState } from "../shared/legacy.ts";
import { programFields, type Backend } from "../shared/program.ts";
import { isFollowUp, isDecision, isQuestionForm, submissionLayout } from "../shared/choices.ts";
import { changeSchema, historyView } from "../shared/history.ts";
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

const contentSchema = z.object({
  title: z.string(), presentation: z.enum(["inline", "pane"]), ...programFields,
  support: z.array(draftSchema).optional(), release: z.array(z.string()).optional(),
});
export type SavedContent = z.infer<typeof contentSchema>;
const historyStep = z.object({
  change: changeSchema,
  target: z.union([contentSchema, z.object({ draftId: z.string(), prop: z.string(), value: jsonValue.optional() })]),
});
export type HistoryTarget = z.infer<typeof historyStep>["target"];

export const recordSchema = z.object({
  agentId: agentIdSchema, surfaceId: surfaceIdSchema, title: z.string(), presentation: z.enum(["inline", "pane"]),
  revision: z.number().int().positive(), deleted: z.boolean(), updatedAt: z.string(), ...programFields,
  drafts: z.array(draftSchema), selections: selectionsSchema.optional(),
  past: z.array(historyStep).default([]), future: z.array(historyStep).default([]), undone: z.boolean().default(false),
});
export type SurfaceRecord = z.infer<typeof recordSchema>;

export function createSurface(agentId: string, input: RenderInput, protocol?: Backend): SurfaceRecord {
  if (!input.title || !input.source || input.expectedRevision !== undefined || input.stateEdits)
    throw Error("Create requires title/source and no expectedRevision");
  const program = createProgram(input.source, protocol, input.surfaceId);
  return {
    ...persist(program), agentId, surfaceId: input.surfaceId, title: input.title, presentation: input.presentation ?? "inline",
    revision: 1, deleted: false, updatedAt: new Date().toISOString(), drafts: [], past: [], future: [], undone: false,
  };
}

export function copySurface(input: PromoteInput, surfaceId: string, protocol?: Backend): SurfaceRecord {
  const { agentId, source, dataModel, selections } = input;
  const program = createProgram(source, protocol, surfaceId, true, dataModel);
  const original = [...evaluate(program).nodes.values()];
  const { program: current, edits, view:live } = restoreEdits(program, dataModel);
  validateSelections([...live.nodes.values()], selections);
  const title = original.map(c => c.props.title || c.props.topic || (c.tag==="text" && c.props.bold ? c.props.text : undefined))
    .find(value => typeof value === "string" && value.trim()) ?? original.find(c=>c.props.label)?.props.label;
  const record: SurfaceRecord = {
    agentId, surfaceId, title: typeof title === "string" ? title.slice(0, 160) : "Interactive UI",
    presentation: "pane", revision: 1, deleted: false, updatedAt: new Date().toISOString(),
    ...persist({ ...current, dataModel: live.dataModel }), selections, drafts: [], past: [], future: [], undone: false,
  };
  // Restore the published value on every shared binding. Only the user's view overlays drafts.
  const forms = [...live.nodes.values()].filter(isQuestionForm).map(c => ({ id: c.id, prop: c.editable![0], binding: c.binding! }));
  for (const { id, prop, binding: target } of [...forms, ...edits.filter(isQuestionForm)]) {
    const baseValue = readTarget(program.dataModel, target), value = readTarget(record.dataModel, target);
    if (equal(baseValue, value)) continue;
    record.drafts.push({ componentId: id, prop, target, baseValue, value, version: 1, conflict: false });
    writeTarget(record.dataModel, target, baseValue);
  }
  return record;
}

export function summary(surface: SurfaceRecord): SurfaceSummary {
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

export function visibleNodes(surface: SurfaceRecord) {
  return [...evaluate(visibleProgram(surface)).nodes.values()];
}

export function view(surface: SurfaceRecord): SurfaceView {
  if (surface.deleted) return { ...summary(surface), components: [], conflicts: [] };
  if (archived(surface)) return {
    ...summary(surface), components: [{ id: "root", type: "Unsupported", props: {} }], conflicts: [],
  };
  const { components, plan } = project(visibleProgram(surface));
  const conflicts = surface.drafts.filter(draft => draft.conflict).map(({ componentId, prop, value }) => {
    let serverValue: Json = null;
    try { serverValue = readTarget(surface.dataModel, editorTarget(surface, componentId, prop)); }
    catch { /* The agent may have removed the original binding. */ }
    return { componentId, prop, value, serverValue };
  });
  return {
    ...summary(surface), components, plan, conflicts, ...(surface.selections ? { selections: surface.selections } : {}),
    history: historyView(surface.past, surface.future, surface.undone),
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
  for (const [id, { optionId, weights, promptIndex, promptIndices, answers, included }] of Object.entries(selections)) {
    const component = byId.get(id);
    if (promptIndex !== undefined || answers !== undefined || included !== undefined) throw Error("Cannot transfer an action");
    if (component && isFollowUp(component) && attached.has(id)) {
      const prompts = component.props.prompts as string[];
      if (optionId || weights || !promptIndices || new Set(promptIndices).size !== promptIndices.length || promptIndices.some(i => i >= prompts.length))
        throw Error("Invalid follow-up selection");
      continue;
    }
    if (!component || !isDecision(component) || promptIndices ||
      (optionId && !(component.props.options as { id: string }[]).some(option => option.id === optionId)))
      throw Error("Invalid decision selection");
    if (weights) {
      const criteria = component.props.criteria as { id: string }[] | undefined;
      if (!criteria || criteria.length !== Object.keys(weights).length || criteria.some(item => !Object.hasOwn(weights, item.id)))
        throw Error("Invalid decision weights");
    }
  }
}

function selectionDefinitions(components: RenderNode[]) {
  const { groups, batch } = submissionLayout(new Map(components.map(component => [component.id, component])));
  const result = new Map<string, unknown>();
  for (const component of components) {
    if (isDecision(component)) result.set(component.id, [component.tag, component.props]);
    const questions = groups.get(component.id)?.questions;
    if (questions) result.set(questions.id, [component.id, component.tag, questions.props.prompts]);
  }
  if (batch?.questions) result.set(batch.questions.id, [batch.id, "batch", batch.questions.props.prompts]);
  return result;
}

export function clearChangedSelections(record: SurfaceRecord, before: RenderNode[], after: RenderNode[]) {
  if (!record.selections) return;
  const previous = selectionDefinitions(before), next = selectionDefinitions(after);
  for (const id of Object.keys(record.selections)) {
    if (!next.has(id) || !equal(previous.get(id), next.get(id))) delete record.selections[id];
  }
  if (!Object.keys(record.selections).length) delete record.selections;
}
