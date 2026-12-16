import { validControl } from "./controls";
import { answerErrors, formFields, formMessage } from "./forms";
import type { ChoiceSubmission, Json, Submission, SurfaceView } from "./surface";

type Component = SurfaceView["components"][number];
export type ChoiceOption = { id: string; title: string; detail: string; scores?: Record<string, number> };
export type Criterion = { id: string; title: string; weight: number };
export const BATCH_SUBMIT_ID = "__batch__";

export const isDecision = (item: Component) => item.type === "GuidedChoice" || item.type === "WeightedChoice";
export const isQuestionForm = (item: Component) => item.type === "ChoiceForm" || item.type === "Form" || item.type === "InputForm";
export const isQuestionItem = (item: Component) => isDecision(item) || isQuestionForm(item);

export function rankChoices(options: ChoiceOption[], criteria: Criterion[], weights: Record<string, number>) {
  const total = criteria.reduce((sum, criterion) => sum + weights[criterion.id], 0);
  if (!total) return { scores: [], leaders: [] };
  const scores = options.map(option => {
    const sum = criteria.reduce((n, { id }) => n + option.scores![id] * weights[id], 0);
    return Math.round(sum * 100 / total) / 100;
  });
  const max = Math.max(...scores);
  return { scores, leaders: options.filter((_, index) => scores[index] === max).map(option => option.id) };
}

function distinct(items: string[] | number[], label: string) {
  if (new Set<string | number>(items).size !== items.length) throw Error(label + " must be unique");
}

export function decisionProps(type: string, props: Record<string, Json>): Pick<Component, "type" | "props"> {
  if (type === "QuickQuestions") distinct(props.prompts as string[], "Questions");
  if (type === "GuidedChoice" || type === "WeightedChoice") {
    const options = props.options as ChoiceOption[];
    distinct(options.map(option => option.id), "Option IDs");
    distinct(options.map(option => option.title), "Option titles");
    if (props.recommendedId && !options.some(option => option.id === props.recommendedId))
      throw Error("The recommended ID must match an option");
    if (type === "WeightedChoice") {
      const criteria = props.criteria as Criterion[];
      const ids = criteria.map(criterion => criterion.id);
      distinct(ids, "Criterion IDs");
      distinct(criteria.map(criterion => criterion.title), "Criterion titles");
      if (options.some(option => Object.keys(option.scores ?? {}).some(key => !ids.includes(key))))
        throw Error("Scores must use the specified criterion IDs");
      if (!props.basis || options.some(option => ids.some(id => !Object.hasOwn(option.scores ?? {}, id)))) {
        return { type: "GuidedChoice", props: {
          topic: props.topic, fields: props.fields, fallback: true,
          options: options.map(({ id, title, detail }) => ({ id, title, detail })),
        } };
      }
    }
  }
  return { type, props };
}

export function fieldLines(fields: string[], components: ReadonlyMap<string, Component>): string[] {
  distinct(fields, "Included field IDs");
  return fields.map(id => {
    const field = components.get(id);
    if (!field || !validControl(field.type, field.props)) throw Error("Expected a named input: " + id);
    const { label, value } = field.props;
    return String(label) + ": " + (Array.isArray(value) ? value.join(", ") : String(value));
  });
}

export type SubmissionGroup = { questions?: Component; button?: Component; fields: string[]; targets?: string[] };
export type BatchGroup = { id: string; targets: string[]; questions?: Component; fields: string[] };

function collectReachable(children: Component[], byId: ReadonlyMap<string, Component>): Component[] {
  const result: Component[] = [];
  const seen = new Set<string>();
  function visit(item: Component, crossedTabs: boolean) {
    if (seen.has(item.id)) return;
    seen.add(item.id);
    if (isQuestionItem(item) || (!crossedTabs && item.type === "QuickQuestions")) result.push(item);
    if (!item.children) return;
    const nextCrossed = crossedTabs || item.type === "Tabs";
    for (const childId of item.children) {
      const child = byId.get(childId);
      if (child) visit(child, nextCrossed);
    }
  }
  for (const child of children) visit(child, false);
  return result;
}

// The renderer and the delivery boundary must agree on which controls share a submit.
export function submissionLayout(byId: ReadonlyMap<string, Component>) {
  const groups = new Map<string, SubmissionGroup>();
  const attached = new Set<string>();
  const bundled = new Set<string>();
  const batchQuestionCandidates: Component[] = [];
  for (const parent of byId.values()) {
    if (!parent.children || parent.type === "Tabs") continue;
    const children = parent.children.map(id => byId.get(id)!).filter(Boolean);
    for (const button of children.filter(item => item.type === "Button")) {
      const ids = button.props.fields as string[];
      const reachable = collectReachable(children.filter(item => item.id !== button.id), byId);
      const refs = reachable.filter(item => ids.includes(item.id));
      if (!refs.length) continue;
      distinct(ids, "Included field IDs");
      const items = refs.filter(isQuestionItem);
      const questions = refs.filter(item => item.type === "QuickQuestions");
      if (questions.length > 1 || refs.some(item => attached.has(item.id) || groups.has(item.id) || bundled.has(item.id)))
        throw Error("A decision or question list can belong to only one submit group");
      const inputs = ids.filter(id => !refs.some(item => item.id === id));
      if (items.length === 1 && isDecision(items[0])) {
        const primary = items[0];
        const fields = [...new Set([...primary.props.fields as string[], ...inputs])];
        groups.set(primary.id, { questions: questions[0], button, fields });
        attached.add(button.id);
        if (questions.length) attached.add(questions[0].id);
      } else if (items.length >= 1) {
        groups.set(button.id, { targets: items.map(item => item.id), questions: questions[0], button, fields: inputs });
        for (const item of items) bundled.add(item.id);
        if (questions.length) attached.add(questions[0].id);
      } else {
        groups.set(button.id, { questions: questions[0], button, fields: inputs });
        if (questions.length) attached.add(questions[0].id);
      }
    }
    // Existing, unambiguous sibling pairs work without a new button or new syntax.
    const remaining = children.filter(item => !attached.has(item.id) && !bundled.has(item.id));
    const questions = remaining.filter(item => item.type === "QuickQuestions");
    const targets = remaining.filter(item => isQuestionItem(item) || item.type === "Button");
    if (questions.length === 1 && targets.length === 1) {
      const target = targets[0], group = groups.get(target.id);
      if (!group?.questions) {
        const fields = isDecision(target) || target.type === "Button" ? target.props.fields as string[] : [];
        groups.set(target.id, { fields, ...group, questions: questions[0] });
        attached.add(questions[0].id);
      }
    } else if (questions.length === 1 && targets.length >= 2 && targets.every(isQuestionItem)) {
      batchQuestionCandidates.push(questions[0]);
    }
  }

  // Collect unbundled question items in display order for implicit multi-question submission.
  const childIds = new Set<string>();
  for (const item of byId.values()) for (const id of item.children ?? []) childIds.add(id);
  const roots = [...byId.values()].filter(item => !childIds.has(item.id));
  const candidates: Component[] = [];
  const visited = new Set<string>();
  function walk(item: Component) {
    if (visited.has(item.id) || attached.has(item.id)) return;
    visited.add(item.id);
    if (isQuestionItem(item) && !bundled.has(item.id)) candidates.push(item);
    for (const id of item.children ?? []) {
      const child = byId.get(id);
      if (child) walk(child);
    }
  }
  for (const root of roots) walk(root);

  let batch: BatchGroup | undefined;
  if (candidates.length >= 2) {
    const batchQuestions = batchQuestionCandidates.length === 1 && !attached.has(batchQuestionCandidates[0].id)
      ? batchQuestionCandidates[0] : undefined;
    batch = { id: BATCH_SUBMIT_ID, targets: candidates.map(item => item.id), fields: [], ...(batchQuestions ? { questions: batchQuestions } : {}) };
    for (const item of candidates) bundled.add(item.id);
    if (batchQuestions) attached.add(batchQuestions.id);
  }
  return { groups, attached, bundled, batch };
}

function selectedPrompts(questions: Component | undefined, promptIndices: number[]): string[] {
  const prompts = questions?.props.prompts as string[] | undefined;
  if (!prompts || !Array.isArray(promptIndices) || promptIndices.some(index => !Number.isInteger(index) || !prompts[index]))
    throw Error("Choose visible follow-up questions");
  distinct(promptIndices, "Selected questions");
  const checked = new Set(promptIndices);
  return prompts.filter((_, index) => checked.has(index));
}

function formatQuestionItem(
  byId: ReadonlyMap<string, Component>,
  target: Component,
  group: SubmissionGroup | undefined,
  selection: ChoiceSubmission = {},
): string {
  const { type, props } = target;
  const { optionId, weights, promptIndices } = selection;
  const followUps = promptIndices !== undefined ? selectedPrompts(group?.questions, promptIndices) : [];
  if (isQuestionForm(target)) {
    if (optionId !== undefined || weights !== undefined) throw Error("Unexpected selection fields");
    return [formMessage(target), ...followUps].join("\n");
  }
  if (!isDecision(target)) throw Error("Component has no submit action");
  if (weights !== undefined && type !== "WeightedChoice") throw Error("Unexpected selection fields");
  const option = (props.options as ChoiceOption[]).find(item => item.id === optionId);
  if (!option) throw Error("Choose one of the visible options");
  const lines: string[] = [String(props.topic) + ": " + option.title + (/[.!?。！？]$/.test(option.title) ? "" : ".")];
  if (type === "WeightedChoice") {
    const criteria = props.criteria as Criterion[];
    if (!weights || Object.keys(weights).length !== criteria.length || criteria.some(({ id }) => !Object.hasOwn(weights, id) ||
        !Number.isInteger(weights[id]) || weights[id] < 0 || weights[id] > 5))
      throw Error("Provide one importance from 0 to 5 for each criterion");
    if (criteria.some(({ id, weight }) => weights[id] !== weight))
      lines.push(...criteria.map(({ id, title }) => title + ": " + weights[id]));
  }
  return lines.concat(fieldLines(group?.fields ?? props.fields as string[], byId), followUps).join("\n");
}

function formatBatchSubmission(
  byId: ReadonlyMap<string, Component>,
  groups: ReadonlyMap<string, SubmissionGroup>,
  targets: string[],
  sharedFields: string[],
  sharedQuestions: Component | undefined,
  selection: Submission,
): string {
  const { promptIndex, promptIndices, optionId, weights, answers, included } = selection;
  if (promptIndex !== undefined || optionId !== undefined || weights !== undefined)
    throw Error("Unexpected selection fields");
  const selectedIds = included ?? targets;
  if (!selectedIds.length) throw Error("Answer at least one question before submitting");
  distinct(selectedIds, "Included question IDs");
  const targetSet = new Set(targets);
  for (const id of selectedIds) if (!targetSet.has(id)) throw Error("Unknown question in batch: " + id);
  const includedSet = new Set(selectedIds);
  if (answers) {
    for (const id of Object.keys(answers)) {
      if (!includedSet.has(id)) throw Error("Unexpected answer for unincluded component: " + id);
    }
  }
  const blocks: string[] = [];
  for (const id of targets) {
    if (!includedSet.has(id)) continue;
    blocks.push(formatQuestionItem(byId, byId.get(id)!, groups.get(id), answers?.[id]));
  }
  const trailing: string[] = [];
  if (sharedFields.length) trailing.push(...fieldLines(sharedFields, byId));
  if (promptIndices !== undefined) trailing.push(...selectedPrompts(sharedQuestions, promptIndices));
  if (trailing.length) blocks.push(trailing.join("\n"));
  return blocks.join("\n\n");
}

export function submissionTargets(components: Component[], componentId: string, selection: Submission = {}): Component[] {
  const byId = new Map(components.map(item => [item.id, item]));
  const { groups, batch } = submissionLayout(byId);
  if (componentId === BATCH_SUBMIT_ID && batch) {
    const ids = selection.included ?? batch.targets;
    return ids.map(id => byId.get(id)).filter((c): c is Component => Boolean(c));
  }
  const group = groups.get(componentId);
  if (group?.targets) {
    const ids = selection.included ?? group.targets;
    return ids.map(id => byId.get(id)).filter((c): c is Component => Boolean(c));
  }
  const target = byId.get(componentId);
  return target ? [target] : [];
}

export function inputFormState(component: Component): "empty" | "ready" | "invalid" | "incomplete" {
  const fields = formFields.parse(component.props.fields);
  const answers = component.props.answers && typeof component.props.answers === "object" && !Array.isArray(component.props.answers)
    ? component.props.answers as Record<string, Json> : {};
  if (Object.keys(answerErrors(fields, answers, false)).length) return "invalid";
  const hasAny = fields.some(field => {
    const value = answers[field.id];
    if (field.type === "checkbox") return value === true;
    return value !== undefined && value !== null && value !== "" && !(typeof value === "string" && !value.trim()) && !(Array.isArray(value) && !value.length);
  });
  if (!hasAny) return "empty";
  if (Object.keys(answerErrors(fields, answers, true)).length) return "incomplete";
  return "ready";
}

export type BatchSummaryItem = {
  id: string;
  label: string;
  value: string;
};

export type BatchReadiness = {
  total: number;
  answeredCount: number;
  included: string[];
  answers: Record<string, ChoiceSubmission>;
  promptIndices?: number[];
  summary: BatchSummaryItem[];
  followUpCount: number;
  blocked: boolean;
  incompleteIds: string[];
  invalid: boolean;
  dirty: boolean;
};

function compactText(raw: string, limit: number): string {
  const clean = raw.replace(/\s+/g, " ").trim();
  return clean.length > limit ? clean.slice(0, limit - 1).trimEnd() + "…" : clean;
}

function summarizeInputForm(component: Component): string {
  const fields = formFields.parse(component.props.fields);
  const answers = component.props.answers && typeof component.props.answers === "object" && !Array.isArray(component.props.answers)
    ? component.props.answers as Record<string, Json> : {};
  const values: string[] = [];
  for (const field of fields) {
    const value = answers[field.id];
    if (field.type === "checkbox") {
      if (value === true) values.push(field.label);
      continue;
    }
    if (value === undefined || value === null || value === "" || (typeof value === "string" && !value.trim()) || (Array.isArray(value) && !value.length)) continue;
    values.push(Array.isArray(value) ? value.join(", ") : String(value));
  }
  return compactText(values.join(", "), 28);
}

export function evaluateBatch(
  byId: ReadonlyMap<string, Component>,
  groups: ReadonlyMap<string, SubmissionGroup>,
  targets: string[],
  sharedFields: string[],
  sharedQuestions: Component | undefined,
  selections: Record<string, Submission> | undefined,
  dirtyIds?: ReadonlySet<string>,
): BatchReadiness {
  const included: string[] = [];
  const answers: Record<string, ChoiceSubmission> = {};
  const summary: BatchSummaryItem[] = [];
  const incompleteIds: string[] = [];
  let followUpCount = 0;
  let invalid = false;
  let dirty = false;

  if (sharedFields.length) {
    try { fieldLines(sharedFields, byId); } catch { invalid = true; }
    if (sharedFields.some(id => dirtyIds?.has(id))) dirty = true;
  }

  for (const id of targets) {
    const item = byId.get(id);
    if (!item) continue;
    const itemGroup = groups.get(id);
    const itemFields = isDecision(item) ? (itemGroup?.fields ?? item.props.fields as string[] ?? []) : [];
    const itemPromptIndices = itemGroup?.questions ? selections?.[itemGroup.questions.id]?.promptIndices : undefined;
    if (itemFields.length) {
      try { fieldLines(itemFields, byId); } catch { invalid = true; }
      if (itemFields.some(fid => dirtyIds?.has(fid))) dirty = true;
    }
    if (isDecision(item)) {
      const picked = selections?.[id];
      const options = (Array.isArray(item.props.options) ? item.props.options : []) as ChoiceOption[];
      const chosen = picked?.optionId ? options.find(option => option.id === picked.optionId) : undefined;
      if (chosen) {
        const entry: ChoiceSubmission = { optionId: chosen.id };
        if (item.type === "WeightedChoice") {
          const criteria = (Array.isArray(item.props.criteria) ? item.props.criteria : []) as Criterion[];
          entry.weights = picked!.weights ?? Object.fromEntries(criteria.map(criterion => [criterion.id, criterion.weight ?? 1]));
        }
        if (itemPromptIndices?.length) {
          entry.promptIndices = itemPromptIndices;
          followUpCount += itemPromptIndices.length;
        }
        included.push(id);
        answers[id] = entry;
        summary.push({ id, label: compactText(String(item.props.topic ?? ""), 20), value: compactText(chosen.title, 28) });
      }
    } else if (item.type === "ChoiceForm" || item.type === "Form") {
      if (dirtyIds?.has(id)) dirty = true;
      const options = Array.isArray(item.props.options) ? item.props.options : [];
      if (typeof item.props.selected === "string" && item.props.selected && options.includes(item.props.selected)) {
        included.push(id);
        if (itemPromptIndices?.length) {
          answers[id] = { promptIndices: itemPromptIndices };
          followUpCount += itemPromptIndices.length;
        }
        summary.push({ id, label: compactText(String(item.props.title ?? ""), 20), value: compactText(item.props.selected, 28) });
      }
    } else if (item.type === "InputForm") {
      if (dirtyIds?.has(id)) dirty = true;
      const state = inputFormState(item);
      if (state === "invalid") invalid = true;
      else if (state === "incomplete") incompleteIds.push(id);
      else if (state === "ready") {
        included.push(id);
        if (itemPromptIndices?.length) {
          answers[id] = { promptIndices: itemPromptIndices };
          followUpCount += itemPromptIndices.length;
        }
        summary.push({ id, label: compactText(String(item.props.title ?? ""), 20), value: summarizeInputForm(item) });
      }
    }
  }

  const sharedPromptIndices = sharedQuestions ? selections?.[sharedQuestions.id]?.promptIndices : undefined;
  if (sharedPromptIndices?.length) followUpCount += sharedPromptIndices.length;
  return {
    total: targets.length,
    answeredCount: included.length,
    included,
    answers,
    ...(sharedPromptIndices?.length ? { promptIndices: sharedPromptIndices } : {}),
    summary,
    followUpCount,
    blocked: invalid || dirty || incompleteIds.length > 0,
    incompleteIds,
    invalid,
    dirty,
  };
}

// The visible definition, not the submitter, supplies every word of a decision.
export function submissionMessage(components: Component[], componentId: string, selection: Submission = {}): string {
  const byId = new Map(components.map(item => [item.id, item]));
  const { groups, attached, batch } = submissionLayout(byId);
  if (componentId === BATCH_SUBMIT_ID) {
    if (!batch) throw Error("No combined submission group");
    return formatBatchSubmission(byId, groups, batch.targets, batch.fields, batch.questions, selection);
  }
  const directGroup = groups.get(componentId);
  if (directGroup?.targets) {
    return formatBatchSubmission(byId, groups, directGroup.targets, directGroup.fields, directGroup.questions, selection);
  }
  if (attached.has(componentId)) {
    const owner = [...groups].find(([, group]) => group.button?.id === componentId);
    if (!owner) throw Error("Use the shared submit action");
    componentId = owner[0];
  }
  const target = byId.get(componentId);
  if (!target) throw Error("Component not found: " + componentId);
  const { type, props } = target;
  const group = groups.get(componentId);
  const { promptIndex, promptIndices, optionId, weights, answers, included } = selection;
  if (answers !== undefined || included !== undefined) throw Error("Unexpected selection fields");
  const followUps = promptIndices !== undefined ? selectedPrompts(group?.questions, promptIndices) : [];
  if (type === "QuickQuestions") {
    const prompts = props.prompts as string[];
    if (optionId !== undefined || weights !== undefined || promptIndex === undefined || !Number.isInteger(promptIndex) || !prompts[promptIndex])
      throw Error("Choose a visible question");
    return prompts[promptIndex];
  }
  if (promptIndex !== undefined) throw Error("Unexpected selection fields");
  if (isDecision(target) || isQuestionForm(target)) {
    return formatQuestionItem(byId, target, group, {
      ...(optionId !== undefined ? { optionId } : {}),
      ...(weights !== undefined ? { weights } : {}),
      ...(promptIndices !== undefined ? { promptIndices } : {}),
    });
  }
  if (optionId !== undefined || weights !== undefined) throw Error("Unexpected selection fields");
  if (type !== "Button") throw Error("Component has no submit action");
  return [String(props.label), ...fieldLines(group?.fields ?? props.fields as string[], byId), ...followUps].join("\n");
}
