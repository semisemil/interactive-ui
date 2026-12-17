import { applyProgram, boundValue, changeValue, patchState, persist } from "../shared/engine.ts";
import { isQuestionForm, prepareSubmission } from "../shared/choices.ts";
import { describeChange, historyLimit, type ChangeSet } from "../shared/history.ts";
import type { Component, EditInput, HistoryInput, Json, RenderInput, SubmitInput } from "../shared/surface.ts";
import { clearChangedSelections, visibleComponents, type Draft, type HistoryTarget, type SurfaceRecord } from "./surface-record.ts";
import { equal } from "./identity.ts";

function touch(record: SurfaceRecord) {
  record.revision++;
  record.updatedAt = new Date().toISOString();
}

function findDraft(record: SurfaceRecord, componentId: string, prop: string) {
  return record.drafts.find(draft => draft.componentId === componentId && draft.prop === prop);
}

function removeDraft(record: SurfaceRecord, draft: Draft) {
  record.drafts = record.drafts.filter(candidate => candidate !== draft);
}

function markConflicts(record: SurfaceRecord) {
  for (const draft of record.drafts) {
    try {
      const base = boundValue(record, draft.componentId, draft.prop);
      if (base.target !== draft.target || !equal(base.value, draft.baseValue)) draft.conflict = true;
      if (!draft.conflict) changeValue(record, draft.componentId, draft.prop, draft.value);
    } catch {
      draft.conflict = true;
    }
  }
}

function content(record: SurfaceRecord) {
  return { title: record.title, presentation: record.presentation, ...persist(record) };
}

function draftTarget(record: SurfaceRecord, draftId: string, prop: string) {
  return { draftId, prop, value: findDraft(record, draftId, prop)?.value };
}

function forgetDraftSteps(record: SurfaceRecord, id: string) {
  record.past = record.past.filter(({ target }) => !("draftId" in target && target.draftId === id));
  record.future = [];
}

function remember(record: SurfaceRecord, target: HistoryTarget, before: Component[], by: ChangeSet["by"]) {
  const after = visibleComponents(record);
  if (by === "agent") clearChangedSelections(record, before, after);
  const draft = "draftId" in target;
  if (draft ? equal(target.value, findDraft(record, target.draftId, target.prop)?.value) : equal(target, content(record))) return;
  const change = describeChange(before, after, by, draft ? record.title : target.title, record.title);
  record.past.push({ target, change });
  record.past = record.past.slice(-historyLimit);
  record.future = [];
  record.undone = false;
}

export function applyAgentChange(record: SurfaceRecord, input: RenderInput) {
  if (input.operation === "delete") {
    if (input.stateEdits || input.source) throw Error("Delete cannot include changes");
    record.deleted = true;
    record.drafts = [];
    delete record.selections;
    record.source = "";
    delete record.runtime;
    record.dataModel = {};
    record.past = [];
    record.future = [];
    record.undone = false;
  } else {
    if (!input.source && !input.stateEdits) throw Error("Update requires a source patch or stateEdits");
    const previous = content(record), before = visibleComponents(record);
    const program = input.source ? applyProgram(record, input.source) : record;
    Object.assign(record, persist(input.stateEdits ? patchState(program, input.stateEdits) : program));
    if (input.title !== undefined) record.title = input.title;
    if (input.presentation !== undefined) record.presentation = input.presentation;
    markConflicts(record);
    remember(record, previous, before, "agent");
  }
  touch(record);
}

const itemFields: Record<string, string[]> = {
  Todo: ["text", "done"], Plan: ["text", "date", "status"], Kanban: ["text", "status"], Schedule: ["text", "date"],
};

function itemValue(input: EditInput, component: Component): Json {
  const { itemId, field, prop, value } = input;
  if (itemId === undefined && field === undefined) return value;
  const items = component.props[prop];
  if (prop !== "items" || itemId === undefined || field === undefined || !Array.isArray(items))
    throw Error("Item edit requires items, itemId, and field");
  if (!itemFields[component.type]?.includes(field)) throw Error("Item field is not writable: " + field);
  let found = false;
  const result = items.map(item => {
    if (!item || typeof item !== "object" || Array.isArray(item) || item.id !== itemId) return item;
    found = true;
    return { ...item, [field]: value };
  });
  if (!found) throw Error("Item not found: " + itemId);
  return result;
}

export function editSurface(record: SurfaceRecord, components: Component[], input: EditInput) {
  const target = components.find(item => item.id === input.componentId);
  const form = target?.binding ? components.find(c => c.binding === target.binding && isQuestionForm(c)) : undefined;
  const draft = findDraft(record, input.componentId, input.prop) ?? (form && record.drafts.find(d => d.target === form.binding));
  if (input.resolve) {
    if (!draft?.conflict) throw Error("No draft conflict to resolve");
    forgetDraftSteps(record, draft.componentId);
    if (input.resolve === "server") removeDraft(record, draft);
    else {
      const base = boundValue(record, draft.componentId, draft.prop);
      changeValue(record, draft.componentId, draft.prop, draft.value);
      Object.assign(draft, { baseValue: base.value, target: base.target, conflict: false, version: record.revision + 1 });
    }
  } else {
    if (draft?.conflict) throw Error("Resolve the draft conflict before editing");
    if (!target) throw Error("Component not found: " + input.componentId);
    if (!target.editable?.includes(input.prop)) throw Error("Property is not writable");
    const componentId = draft?.componentId ?? form?.id ?? target.id;
    const prop = draft?.prop ?? form?.editable?.[0] ?? input.prop;
    const base = boundValue(record, componentId, prop);
    const value = itemValue(input, target);
    const previous = form ? draftTarget(record, componentId, prop) : content(record);
    const changed = changeValue(record, input.componentId, input.prop, value);
    if (form) {
      const version = record.revision + 1;
      if (draft) Object.assign(draft, { value, version });
      else record.drafts.push({ componentId, prop, target: base.target, baseValue: base.value, value, version, conflict: false });
    } else {
      Object.assign(record, persist(changed));
    }
    markConflicts(record);
    remember(record, previous, components, "user");
  }
  touch(record);
}

// Only a draft edit can move that draft. Restoring content must not replay delivery or file reads.
export function moveHistory(record: SurfaceRecord, direction: HistoryInput["direction"]) {
  if (record.drafts.some(d => d.conflict)) throw Error("Resolve input conflicts before changing history");
  const undo = direction === "undo";
  const step = (undo ? record.past : record.future).pop();
  if (!step) throw Error("Nothing to " + direction);
  const { target, change } = step;
  let inverse: HistoryTarget;
  if ("draftId" in target) {
    const { draftId: componentId, prop, value } = target;
    inverse = draftTarget(record, componentId, prop);
    const current = findDraft(record, componentId, prop);
    if (current) removeDraft(record, current);
    if (value !== undefined) {
      const base = boundValue(record, componentId, prop);
      changeValue(record, componentId, prop, value);
      record.drafts.push({ componentId, prop, target: base.target, baseValue: base.value, value, version: record.revision + 1, conflict: false });
    }
  } else {
    inverse = content(record);
    const before = record.selections ? visibleComponents(record) : undefined;
    Object.assign(record, { runtime: undefined }, target);
    markConflicts(record);
    if (before) clearChangedSelections(record, before, visibleComponents(record));
    if (record.drafts.some(d => d.conflict)) throw Error("This change would replace an unsent input. Finish the input first.");
  }
  (undo ? record.future : record.past).push({ target: inverse, change });
  record.undone = undo;
  touch(record);
}

export function prepareDelivery(record: SurfaceRecord, components: Component[], input: SubmitInput) {
  const submission = prepareSubmission(components, input.componentId, input);
  const drafts = new Set<Draft>();
  for (const target of submission.targets) {
    if (!isQuestionForm(target)) continue;
    const draft = record.drafts.find(d => d.target === target.binding || d.componentId === target.id);
    if (draft?.conflict) throw Error("Resolve form conflict before submitting");
    if (draft) drafts.add(draft);
  }
  return {
    message: submission.message(),
    drafts: Array.from(drafts, ({ componentId, prop, version }) => ({ componentId, prop, version })),
  };
}

// Acknowledgement may arrive after the user has edited, resolved or removed a draft.
export function acknowledgeDelivery(record: SurfaceRecord, drafts: ReturnType<typeof prepareDelivery>["drafts"]) {
  if (record.deleted) return false;
  const active: Draft[] = [];
  for (const saved of drafts) {
    const live = findDraft(record, saved.componentId, saved.prop);
    if (live && live.version === saved.version && !live.conflict) active.push(live);
  }
  if (!active.length) return false;
  const previous = content(record), before = visibleComponents(record);
  for (const draft of active) {
    forgetDraftSteps(record, draft.componentId);
    removeDraft(record, draft);
    Object.assign(record, persist(changeValue(record, draft.componentId, draft.prop, draft.value)));
  }
  remember(record, previous, before, "user");
  touch(record);
  return true;
}
