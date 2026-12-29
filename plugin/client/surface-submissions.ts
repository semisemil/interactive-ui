import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { displayOrder, isQuestionItem, submissionLayout, submissionMessage, type BatchGroup } from "../shared/choices";
import { pendingControls } from "../shared/controls";
import { type RenderNode, answerNodes, childrenOf } from "../shared/answer-tree";
import type { Submission, SurfaceView } from "../shared/surface";
import { batchNotice, batchSelection, decisionFields, evaluateBatch, pickSelection, reconcileSelections, restoreSelections,
  type BatchAction, type BatchSummaryItem, type SegmentBatchState } from "./batch-state";
import type { Context, AnswerSurface } from "./surface-context";

export type BatchOptions = {
  disableBatch?: boolean;
  externalBatch?: boolean;
  onBatchReport?: (state: SegmentBatchState | null) => void;
};

function surfaceLayout(components: Map<string,RenderNode>, disableBatch: boolean) {
  const layout=submissionLayout(components);
  const { groups, roots, ordered, batch: implicit } = layout;
  const attached=new Set(layout.attached), bundled=new Set(layout.bundled);
  const batch = disableBatch ? undefined : implicit;
  if (disableBatch && implicit) {
    for (const id of implicit.targets) bundled.delete(id);
    if (implicit.questions) attached.delete(implicit.questions.id);
  }
  // Trailing note controls belong above the submit action, not after it.
  const inputs = new Map<string, string[]>();
  for (const parent of components.values()) {
    if(!parent.children.length || !groups.size)continue;
    const children=childrenOf(parent).map(child=>child.id);
    children?.forEach((id, index) => {
      const group = groups.get(id);
      if (!group?.fields.length) return;
      const trailing = children.slice(index + 1).filter(child => group.fields.includes(child) && !attached.has(child));
      inputs.set(id, trailing);
      for (const child of trailing) attached.add(child);
    });
  }
  const explicitSubmit = [...groups.values()].some(group => group.button && (group.targets || attached.has(group.button.id)));
  return { components, roots, ordered, groups, attached, bundled, batch, inputs, explicitSubmit };
}

type Layout = ReturnType<typeof surfaceLayout>;
type Unit = BatchGroup & { single?: boolean };

// Only standalone questions need a synthetic group for cross-block reporting.
// Explicit buttons stay in display order; the implicit footer follows them.
function questionUnits(layout: Layout, includeSingles: boolean) {
  const { groups, ordered, batch, attached, bundled } = layout;
  const units: Unit[] = [];
  for (const item of ordered) {
    const { id } = item;
    if (attached.has(id)) continue;
    const group = groups.get(id);
    if (item.tag === "button" && group?.targets?.length) {
      units.push({ id, targets: group.targets, fields: group.fields, questions: group.questions });
    } else if (includeSingles && !batch && isQuestionItem(item) && !bundled.has(id)) {
      units.push({ id, single: true, targets: [id], fields: decisionFields(item, group), questions: group?.questions });
    }
  }
  if (batch) units.push(batch);
  return units;
}

function inspectUnit(unit: Unit, layout: Layout, selections: SurfaceView["selections"], dirtyIds: Context["dirtyIds"], ko: boolean) {
  const { components, groups } = layout;
  const ready = evaluateBatch(components, groups, unit, selections, dirtyIds);
  const targetValues = unit.targets.map(id => {
    const item = components.get(id);
    if (!item) return null;
    const fields = decisionFields(item, groups.get(id));
    return [id, item.props.selected, item.props.answers, fields.map(field => components.get(field)?.props.value)];
  });
  const fields = unit.fields.map(id => components.get(id));
  const { included, answers, promptIndices, total, answeredCount, summary, followUpCount, blocked } = ready;
  const signature = JSON.stringify([included, answers, promptIndices, targetValues, fields.map(f => f ? [f.id, f.tag, f.props] : null)]);
  const segmentKey = [unit.id, included, answers, promptIndices, fields.map(f => f ? [f.id, f.props.value] : null), targetValues];
  const status = { total, answeredCount, summary, followUpCount, blocked, signature, notice: batchNotice(ready, ko) };
  return { unit, ready, status, segmentKey };
}

type Answer = ReturnType<typeof inspectUnit>;

function messages(components: RenderNode[], answers: Answer[]) {
  const messages: string[] = [];
  for (const { unit, ready } of answers) {
    if (!ready.answeredCount) continue;
    const choice = ready.answers[unit.id];
    const selection: Submission = unit.single ? {
      ...(choice?.optionId ? { optionId: choice.optionId } : {}),
      ...(choice?.weights ? { weights: choice.weights } : {}),
      ...(ready.promptIndices?.length ? { promptIndices: ready.promptIndices } : {}),
    } : batchSelection(ready);
    messages.push(submissionMessage(components, unit.id, selection));
  }
  return messages;
}

function useSegmentReport(components: RenderNode[], answers: Answer[], report: BatchOptions["onBatchReport"]) {
  const latest = useRef({ components, answers });
  latest.current = { components, answers };
  const state = useMemo<SegmentBatchState | null>(() => {
    if (!report || !answers.length) return null;
    let unitCount = 0, answeredCount = 0, followUpCount = 0, blocked = false;
    let notice: string | undefined;
    const summary: BatchSummaryItem[] = [];
    for (const { status } of answers) {
      unitCount += status.total;
      answeredCount += status.answeredCount;
      followUpCount += status.followUpCount;
      blocked ||= status.blocked;
      notice ??= status.notice;
      summary.push(...status.summary);
    }
    return {
      unitCount, answeredCount, followUpCount, blocked, notice, summary,
      signature: JSON.stringify(answers.map(answer => answer.segmentKey)),
      build: () => messages(latest.current.components, latest.current.answers),
    };
  }, [answers, report]);
  useEffect(() => {
    report?.(state);
  }, [report, state]);
  useEffect(() => () => report?.(null), [report]);
}

export function useQuestionSelections(components: ReadonlyMap<string,RenderNode>, seeds?: Context["selections"], revision?: number) {
  const [picked, setPicked] = useState(() => restoreSelections(components, seeds));
  const valid = useMemo(() => reconcileSelections(components, picked,
    revision === undefined ? undefined : {selections:seeds}), [components, picked, revision, seeds]);
  if (valid !== picked) setPicked(valid);
  const select = useMemo(() => (id: string, choice: Submission) => {
    setPicked(previous => pickSelection(previous, components, id, choice));
  }, [components]);
  return {valid, select};
}

export function useSurfaceSubmissions(surface: AnswerSurface, context: Context, ko: boolean, options: BatchOptions) {
  const { disableBatch = false, onBatchReport } = options;
  const components = answerNodes(surface.root);
  const {valid, select} = useQuestionSelections(components, surface.selections, surface.revision);
  const validSelections = valid.selections;
  const { syncSelections } = context;
  useLayoutEffect(() => syncSelections?.(valid), [syncSelections, valid]);
  const current = useRef({context, validSelections});
  current.current = {context, validSelections};
  const savers = useRef(new Map<string, () => Promise<boolean>>());
  const registerSaver = useMemo(() => (id: string, save: (() => Promise<boolean>) | undefined) => {
    if (save) savers.current.set(id, save);
    else savers.current.delete(id);
  }, []);

  const items = useMemo(()=>[...components.values()], [components]);
  const dirtyIds = useMemo(() => pendingControls(items, context.dirtyIds), [items, context.dirtyIds]);
  const layout = useMemo(() => surfaceLayout(components, disableBatch), [components, disableBatch]);
  // Cross-block aggregation must not replace an authored submission boundary.
  const externalBatch = !layout.explicitSubmit && !!options.externalBatch;
  const includeSingles = !disableBatch && !layout.explicitSubmit && (externalBatch || !!onBatchReport);
  const answers = useMemo(() => questionUnits(layout, includeSingles).map(unit => inspectUnit(unit, layout, validSelections, dirtyIds, ko)),
    [layout, includeSingles, validSelections, dirtyIds, ko]);
  useSegmentReport(items, disableBatch || layout.explicitSubmit ? [] : answers, onBatchReport);

  const answeredIds = new Set<string>(), incompleteFormIds = new Set<string>();
  const buttons = new Map<string, BatchAction>();
  let footer: BatchAction | undefined;
  for (const { unit, ready, status } of answers) {
    if (!disableBatch && (!unit.single || externalBatch)) {
      for (const id of ready.included) answeredIds.add(id);
      if (!unit.single) for (const id of ready.incompleteIds) incompleteFormIds.add(id);
    }
    if (unit.single || externalBatch) continue;
    const action: BatchAction = {
      ...status,
      async onSubmit(destination) {
        if (current.current.validSelections !== validSelections) return false;
        for (const id of ready.included) {
          const save = savers.current.get(id);
          if (save && !(await save())) return false;
          // Saving a form can replace a question before the batch is delivered.
          if (current.current.validSelections !== validSelections) return false;
        }
        // Explicit buttons follow their saved inputs. The implicit footer keeps the view the user confirmed.
        const owner = unit === layout.batch ? context : current.current.context;
        return owner.submit(unit.id, batchSelection(ready), destination);
      },
    };
    if (unit === layout.batch) footer = action;
    else buttons.set(unit.id, action);
  }
  const suppressed = new Set(layout.bundled);
  if (externalBatch) {
    for (const item of items) {
      if (isQuestionItem(item) || (item.tag === "button" && layout.groups.get(item.id)?.targets?.length)) suppressed.add(item.id);
    }
  }
  function completedTabs(component: RenderNode, labels: string[]) {
    if (!answeredIds.size) return;
    const completed = new Set<string>();
    childrenOf(component).forEach((child, index) => {
      const questions = displayOrder([child], layout.components, layout.attached).filter(isQuestionItem);
      if (questions.length && questions.every(item => answeredIds.has(item.id))) completed.add(labels[index]);
    });
    return completed.size ? completed : undefined;
  }
  return {
    layout, suppressed, completedTabs, buttons, footer, externalBatch,
    selection: { selections: validSelections, select, dirtyIds }, registerSaver, incompleteFormIds,
  };
}
