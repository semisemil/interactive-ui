import type {RenderNode} from "../shared/answer-tree.ts";
import {itemEdit} from "../shared/records.ts";
import { applyProgram, projectEvents, projectValue, editorTarget, patchState, persist, evaluate, restoreEdits, reusableView, withBindings } from "../shared/engine.ts";
import { findTarget, pathsOverlap, readTarget } from "../shared/model-path.ts";
import { isQuestionForm, prepareSubmission } from "../shared/choices.ts";
import type { EditInput, RenderInput, SubmitInput } from "../shared/surface.ts";
import { clearChangedSelections, visibleFrame, visibleProgram, type Draft, type SurfaceRecord } from "./surface-record.ts";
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
      // Updating an imported pane to JSX changes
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
  try { return visibleFrame(record); }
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
        try { visibleFrame(record); pending.delete(draft); }
        catch { draft.conflict = true; }
      }
    } while (pending.size && pending.size < remaining);
  }
}

function requiredDrafts(record: SurfaceRecord) {
  if (!record.drafts.length) return;
  try { evaluate(record); return; }
  catch {
    // A saved value may require a private set of choices.
    let support = record.drafts.filter(draft => !draft.conflict);
    for (const draft of support) {
      const rest = support.filter(item => item !== draft);
      try { evaluate(withBindings(record, rest)); support = rest; }
      catch { /* This binding is needed to display the saved values. */ }
    }
    return support;
  }
}

export function applyAgentChange(record: SurfaceRecord, input: RenderInput) {
  let frame: ReturnType<typeof evaluate> | undefined;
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
  } else {
    if (!input.source && !input.stateEdits) throw Error("Update requires a source patch or stateEdits");
    const before = record.selections && visibleFrame(record).nodes;
    // Only an existing dependency on private choices may need the same
    // overlay after the patch. Do not let drafts mask an invalid new patch.
    const overlay = requiredDrafts(record);
    const program = input.source ? applyProgram(record, input.source, undefined, overlay) : record;
    Object.assign(record, persist(input.stateEdits ? patchState(program, input.stateEdits, overlay) : program));
    if (input.title !== undefined) record.title = input.title;
    if (input.presentation !== undefined) record.presentation = input.presentation;
    frame = markConflicts(record) ?? visibleFrame(record);
    if (before) clearChangedSelections(record, [...before.values()], [...frame.nodes.values()]);
  }
  touch(record);
  return frame;
}

// Always validate through the user's actual layout. Its other drafts must not
// become either the saved base of this draft or part of a committed edit.
function validateDraft(record: SurfaceRecord, draft: Pick<Draft, "componentId" | "prop" | "value">) {
  const target = editorTarget(record, draft.componentId, draft.prop);
  evaluate(withBindings(visibleProgram(record), [{ ...draft, target }]));
  return { target, baseValue: readTarget(record.dataModel, target) };
}

export function editSurface(record: SurfaceRecord, frame: ReturnType<typeof evaluate>, input: EditInput) {
  function finish(next?: ReturnType<typeof evaluate>) {
    if (record.selections) {
      next ??= visibleFrame(record);
      clearChangedSelections(record, [...frame.nodes.values()], [...next.nodes.values()]);
    }
    touch(record);
    return {frame:next};
  }
  const {plan}=frame;
  let validated:ReturnType<typeof evaluate>|undefined;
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
    Object.assign(record, persist({...next.program, dataModel:next.view.dataModel}));
    const checked = markConflicts(record);
    return finish(record.drafts.length ? checked : reusableView(next.view));
  }
  const components = [...frame.nodes.values()];
  const target = frame.nodes.get(input.componentId);
  const form = target?.binding ? components.find(c => c.binding === target.binding && isQuestionForm(c)) : undefined;
  if ("resolve" in input && input.resolve) {
    const draft = findDraft(record, input.componentId, input.prop);
    if (!draft?.conflict) throw Error("No draft conflict to resolve");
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
    // Never apply a draft-backed handler to a different committed state.
    const basis = record.drafts.length ? evaluate(base) : frame;
    const {program:changed,view} = "events" in input ? projectEvents(base, input.componentId, input.events,basis)
      : projectValue(base, input.componentId, input.prop, edit!.value,basis);
    if (!form && plan?.privateKeys?.some(key => !equal(record.dataModel[key],changed.dataModel[key])))
      throw Error("Private answers require a form edit");
    const value = readTarget(changed.dataModel, target.binding);
    if ("events" in input && equal(value, target.props.values)) return false;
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
      if(!record.drafts.length)validated=reusableView(view);
    }
    validated = markConflicts(record) ?? validated;
  }
  return finish(validated);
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
  // One submitted answer can supply another's choices. Publish all matched
  // versions together, independently of message order and current visibility.
  Object.assign(record, persist(withBindings(record, active)));
  for (const draft of active) removeDraft(record, draft);
  touch(record);
  return true;
}
