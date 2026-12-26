import type {RenderNode} from "../shared/answer-tree.ts";
import {itemEdit} from "../shared/records.ts";
import { applyProgram, changeEvents, changeValue, editorTarget, patchState, persist, evaluate, restoreEdits, withBindings } from "../shared/engine.ts";
import { findTarget, pathsOverlap, readTarget } from "../shared/model-path.ts";
import { isQuestionForm, prepareSubmission } from "../shared/choices.ts";
import { describeChange, historyLimit, type ChangeSet } from "../shared/history.ts";
import type { EditInput, HistoryInput, RenderInput, SubmitInput, SurfaceView } from "../shared/surface.ts";
import { clearChangedSelections, visibleNodes, visibleProgram, type Draft, type HistoryTarget, type SavedContent, type SurfaceRecord } from "./surface-record.ts";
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
    if (draft.conflict) continue;
    try {
      const target = editorTarget(record, draft.componentId, draft.prop);
      // Updating an imported pane to JSX (or undoing the update) changes
      // the spelling of top-level keys but not the identity of the form.
      if (!draft.target.includes("/") && !Object.hasOwn(record.dataModel, draft.target) &&
          (target === "$"+draft.target || draft.target === "$"+target))
        draft.target = target;
      draft.conflict = target !== draft.target || !equal(findTarget(record.dataModel, target), draft.baseValue);
    } catch {
      draft.conflict = true;
    }
  }
  const pending = new Set(record.drafts.filter(draft => !draft.conflict));
  if (!pending.size) return;
  try { visibleNodes(record); return; }
  catch {
    // A changed definition can invalidate an answer without moving its binding.
    // Only isolate drafts if the complete set failed. Retry dependants whenever
    // a restored form supplies new choices.
    for (const draft of pending) draft.conflict = true;
    let remaining;
    do {
      remaining = pending.size;
      for (const draft of pending) {
        draft.conflict = false;
        try { visibleNodes(record); pending.delete(draft); }
        catch { draft.conflict = true; }
      }
    } while (pending.size && pending.size < remaining);
  }
}

function content(record: SurfaceRecord): SavedContent {
  const saved = { title: record.title, presentation: record.presentation, ...persist(record) };
  if (!record.drafts.length) return saved;
  try { evaluate(record); return saved; }
  catch {
    // A saved value may require a private set of choices. Keep only the
    // drafts needed to reopen this history entry after they are submitted.
    let support = record.drafts.filter(draft => !draft.conflict);
    for (const draft of support) {
      const rest = support.filter(item => item !== draft);
      try { evaluate(withBindings(record, rest)); support = rest; }
      catch { /* This binding is needed to display the saved values. */ }
    }
    return { ...saved, support: support.map(draft => ({ ...draft })) };
  }
}

function draftTarget(record: SurfaceRecord, draftId: string, prop: string) {
  return { draftId, prop, value: findDraft(record, draftId, prop)?.value };
}

function forgetDraftSteps(record: SurfaceRecord, id: string) {
  record.past = record.past.filter(({ target }) => !("draftId" in target && target.draftId === id));
  record.future = [];
}

function remember(record: SurfaceRecord, target: HistoryTarget, before: RenderNode[], by: ChangeSet["by"]) {
  const after = visibleNodes(record);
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
    delete record.plan;
    delete record.inputLists;
    delete record.generated;
    record.dataModel = {};
    record.past = [];
    record.future = [];
    record.undone = false;
  } else {
    if (!input.source && !input.stateEdits) throw Error("Update requires a source patch or stateEdits");
    const previous = content(record), before = visibleNodes(record);
    // Only an existing dependency on private choices may need the same
    // overlay after the patch. Do not let drafts mask an invalid new patch.
    const overlay = previous.support;
    const program = input.source ? applyProgram(record, input.source, undefined, overlay) : record;
    Object.assign(record, persist(input.stateEdits ? patchState(program, input.stateEdits, overlay) : program));
    if (input.title !== undefined) record.title = input.title;
    if (input.presentation !== undefined) record.presentation = input.presentation;
    markConflicts(record);
    remember(record, previous, before, "agent");
  }
  touch(record);
}

// Always validate through the user's actual layout. Its other drafts must not
// become either the saved base of this draft or part of a committed edit.
function validateDraft(record: SurfaceRecord, draft: Pick<Draft, "componentId" | "prop" | "value">) {
  const target = editorTarget(record, draft.componentId, draft.prop);
  evaluate(withBindings(visibleProgram(record), [{ ...draft, target }]));
  return { target, baseValue: readTarget(record.dataModel, target) };
}

export function editSurface(record: SurfaceRecord, {plan}: SurfaceView, input: EditInput) {
  const components=visibleNodes(record);
  const hasState = plan?.bindings.some(binding => binding.id.name === "state");
  if ("patch" in input) {
    if (!hasState) throw Error("Expected a bound editor");
    for (const key of Object.keys(input.patch)) {
      if (!Object.hasOwn(record.dataModel, key)) throw Error("Unknown state key");
      if (plan?.privateKeys?.includes(key) || record.drafts.some(d => pathsOverlap(key,d.target)))
        throw Error("Private answers require a form edit");
    }
    const next = restoreEdits(record, {...record.dataModel, ...input.patch});
    if (equal(record.dataModel, next.view.dataModel)) return false;
    const previous = content(record);
    Object.assign(record, persist({...next.program, dataModel:next.view.dataModel}));
    markConflicts(record);
    remember(record, previous, components, "user");
    touch(record);
    return true;
  }
  const target = components.find(item => item.id === input.componentId);
  const form = target?.binding ? components.find(c => c.binding === target.binding && isQuestionForm(c)) : undefined;
  if ("resolve" in input && input.resolve) {
    const draft = findDraft(record, input.componentId, input.prop);
    if (!draft?.conflict) throw Error("No draft conflict to resolve");
    forgetDraftSteps(record, draft.componentId);
    if (input.resolve === "server") removeDraft(record, draft);
    else {
      Object.assign(draft, validateDraft(record, draft), { conflict: false, version: record.revision + 1 });
    }
  } else {
    const draft = findDraft(record, input.componentId, input.prop) ?? (form && record.drafts.find(d => d.target === form.binding));
    if (draft?.conflict) throw Error("Resolve the draft conflict before editing");
    if (!target) throw Error("Component not found: " + input.componentId);
    if (!target.binding || !target.editable?.includes(input.prop)) throw Error("Property is not writable");
    const componentId = draft?.componentId ?? form?.id ?? target.id;
    const prop = draft?.prop ?? form?.editable?.[0] ?? input.prop;
    // Patches can update multiple fields. Evaluate them against committed
    // values so no draft can enter the published snapshot. Record operations must
    // likewise never copy a draft-overlaid list back to the saved binding.
    // Keep unrelated drafts available to layouts which depend on them.
    const base = target.preview || (hasState && !form) ? record : input.prop==="items" && record.drafts.length
      ? withBindings(record,record.drafts.filter(d=>!d.conflict && !pathsOverlap(d.target,target.binding!)))
      : visibleProgram(record);
    const edit = "events" in input ? undefined : itemEdit(target,input,
      input.prop==="items" ? readTarget(record.dataModel,target.binding) : undefined);
    const path = edit?.target ?? target.binding;
    if (!form && record.drafts.some(d => pathsOverlap(path,d.target)))
      throw Error("Edit overlaps a private form draft");
    const changed = "events" in input ? changeEvents(base, input.componentId, input.events)
      : changeValue(base, input.componentId, input.prop, edit!.value);
    if (!form && plan?.privateKeys?.some(key => !equal(record.dataModel[key],changed.dataModel[key])))
      throw Error("Private answers require a form edit");
    const value = readTarget(changed.dataModel, target.binding);
    if ("events" in input && equal(value, target.props.values)) return false;
    const previous = form ? draftTarget(record, componentId, prop) : content(record);
    if (form) {
      const version = record.revision + 1;
      if (draft) Object.assign(draft, { value, version });
      else record.drafts.push({
        componentId, prop, target: target.binding, baseValue: readTarget(record.dataModel, target.binding),
        value, version, conflict: false,
      });
    } else if (base !== record) {
      const edits = [{ target: target.binding, prop, value }];
      // A linked input can invalidate a playback position. Publish that
      // cursor change with the input, never the draft-overlaid snapshot.
      for (const {binding,editable} of components) {
        if (!binding || binding === target.binding || !editable?.includes("playback")) continue;
        const cursor = findTarget(changed.dataModel,binding);
        if (cursor === undefined || equal(cursor,findTarget(base.dataModel,binding))) continue;
        if (record.drafts.some(d => pathsOverlap(binding,d.target))) throw Error("Edit overlaps a private form draft");
        edits.push({target:binding,prop:"playback",value:cursor});
      }
      Object.assign(record, persist(withBindings(record, edits)));
    } else {
      Object.assign(record, persist(changed));
    }
    markConflicts(record);
    remember(record, previous, components, "user");
  }
  touch(record);
  return true;
}

// Restoring content must not replay delivery, restore unrelated answers or repeat file reads.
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
      const base = validateDraft(record, { componentId, prop, value });
      record.drafts.push({ componentId, prop, ...base, value, version: record.revision + 1, conflict: false });
    }
  } else {
    inverse = content(record);
    const before = record.selections ? visibleNodes(record) : undefined;
    const { support, release, ...saved } = target;
    Object.assign(record, { runtime: undefined, plan:undefined, inputLists: undefined, generated: undefined }, saved);
    if (release) record.drafts = record.drafts.filter(draft => !release.includes(draft.target));
    for (const draft of support ?? []) {
      if (record.drafts.some(current => current.target === draft.target)) continue;
      record.drafts.push({ ...draft, version: record.revision + 1 });
      (inverse.release ??= []).push(draft.target);
    }
    markConflicts(record);
    if (before) clearChangedSelections(record, before, visibleNodes(record));
    if (record.drafts.some(d => d.conflict)) throw Error("This change would replace an unsent input. Finish the input first.");
  }
  (undo ? record.future : record.past).push({ target: inverse, change });
  record.undone = undo;
  touch(record);
}

export function prepareDelivery(record: SurfaceRecord, components: RenderNode[], input: SubmitInput) {
  const submission = prepareSubmission(components, input.componentId, input);
  const drafts = new Set<Draft>();
  for (const target of submission.targets) {
    if (!isQuestionForm(target)) continue;
    const draft = record.drafts.find(d => d.target === target.binding || d.componentId === target.id);
    if (draft?.conflict) throw Error("Resolve form conflict before submitting");
    if (draft && target.binding === draft.target && target.editable?.includes(draft.prop) &&
        equal(target.props[draft.prop], draft.value)) drafts.add(draft);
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
  const previous = content(record), before = visibleNodes(record);
  // One submitted answer can supply another's choices. Publish all matched
  // versions together, independently of message order and current visibility.
  Object.assign(record, persist(withBindings(record, active)));
  for (const draft of active) {
    forgetDraftSteps(record, draft.componentId);
    removeDraft(record, draft);
  }
  remember(record, previous, before, "user");
  touch(record);
  return true;
}
