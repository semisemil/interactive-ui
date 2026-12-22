import { fieldLines, isWeighted, isDecision, type BatchGroup, type ChoiceOption, type Criterion, type SubmissionGroup } from "../shared/choices.ts";
import { answerErrors, answerText, formFields, isEmpty } from "../shared/forms.ts";
import { plainText } from "../shared/markdown.ts";
import type { ChoiceSubmission, Component, Submission } from "../shared/surface.ts";
import { record } from "./component-values.ts";
import type { Destination } from "./form-delivery";

export function decisionFields(component: Component, group?: SubmissionGroup): string[] {
  return isDecision(component) ? group?.fields ?? component.props.fields as string[] ?? [] : [];
}

export type BatchSummaryItem = {
  id: string;
  label: string;
  value: string;
};

export type BatchStatus = {
  answeredCount: number;
  summary: BatchSummaryItem[];
  followUpCount: number;
  blocked: boolean;
  notice?: string;
  signature: string;
};

export type BatchAction = BatchStatus & {
  total: number;
  onSubmit: (destination: Destination) => Promise<boolean>;
};

export type SegmentBatchState = BatchStatus & {
  unitCount: number;
  build: () => string[];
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

function inputFormSummary(component: Component) {
  const fields = formFields.parse(component.props.fields);
  const answers = record(component.props.answers);
  if (Object.keys(answerErrors(fields, answers, false)).length) return { state: "invalid" } as const;
  const values: string[] = [];
  for (const field of fields) {
    const value = answers[field.id];
    if (field.type === "checkbox") {
      if (value === true) values.push(plainText(field.label));
    } else if (!isEmpty(value)) {
      values.push(answerText(field.type, value));
    }
  }
  if (!values.length) return { state: "empty" } as const;
  if (Object.keys(answerErrors(fields, answers, true)).length) return { state: "incomplete" } as const;
  return { state: "ready", value: compactText(values.join(", "), 28) } as const;
}

export function evaluateBatch(
  byId: ReadonlyMap<string, Component>,
  groups: ReadonlyMap<string, SubmissionGroup>,
  { targets, fields: sharedFields, questions: sharedQuestions }: BatchGroup,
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
    const itemFields = decisionFields(item, itemGroup);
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
        if (isWeighted(item)) {
          const criteria = (Array.isArray(item.props.criteria) ? item.props.criteria : []) as Criterion[];
          entry.weights = picked!.weights ?? Object.fromEntries(criteria.map(criterion => [criterion.id, criterion.weight ?? 1]));
        }
        if (itemPromptIndices?.length) {
          entry.promptIndices = itemPromptIndices;
          followUpCount += itemPromptIndices.length;
        }
        included.push(id);
        answers[id] = entry;
        summary.push({ id, label: compactText(plainText(String(item.props.topic ?? "")), 20), value: compactText(plainText(chosen.title), 28) });
      }
    } else if (item.props.selected!==undefined || item.type === "ChoiceForm" || item.type === "Form") {
      if (dirtyIds?.has(id)) dirty = true;
      const options = Array.isArray(item.props.options) ? item.props.options : [];
      if (typeof item.props.selected === "string" && item.props.selected && options.includes(item.props.selected)) {
        included.push(id);
        if (itemPromptIndices?.length) {
          answers[id] = { promptIndices: itemPromptIndices };
          followUpCount += itemPromptIndices.length;
        }
        summary.push({ id, label: compactText(plainText(String(item.props.title ?? "")), 20), value: compactText(plainText(item.props.selected), 28) });
      }
    } else if (item.type === "InputForm") {
      if (dirtyIds?.has(id)) dirty = true;
      const form = inputFormSummary(item);
      if (form.state === "invalid") invalid = true;
      else if (form.state === "incomplete") incompleteIds.push(id);
      else if (form.state === "ready") {
        included.push(id);
        if (itemPromptIndices?.length) {
          answers[id] = { promptIndices: itemPromptIndices };
          followUpCount += itemPromptIndices.length;
        }
        summary.push({ id, label: compactText(plainText(String(item.props.title ?? "")), 20), value: form.value });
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

export function batchSelection({ included, answers, promptIndices }: BatchReadiness): Submission {
  return {
    included,
    ...(Object.keys(answers).length ? { answers } : {}),
    ...(promptIndices?.length ? { promptIndices } : {}),
  };
}

export function batchNotice(readiness: BatchReadiness, ko: boolean) {
  if (readiness.incompleteIds.length) return ko ? "작성 중인 입력폼의 필수 항목을 모두 채워주세요." : "Complete required fields in started forms before sending.";
  if (readiness.invalid) return ko ? "함께 전달할 입력이 올바르지 않거나 없습니다." : "An included input is invalid or unavailable.";
  if (readiness.dirty) return ko ? "입력을 확인하거나 변경이 끝날 때까지 기다리세요." : "Check the input or wait for changes to finish.";
}
