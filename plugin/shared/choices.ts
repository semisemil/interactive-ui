import {componentName,childrenOf,type RenderNode} from "./answer-tree.ts";
import { optionPair, validControl, type InputOption } from "./controls.ts";
import { answerText, formMessage } from "./forms.ts";
import { plainText } from "./markdown.ts";
import type { ChoiceSubmission, Json, Submission } from "./surface.ts";

export type ChoiceOption = { id: string; title: string; detail: string; scores?: Record<string, number> };
export type Criterion = { id: string; title: string; weight: number };
export const BATCH_SUBMIT_ID = "__batch__";

export const isDecision = (item: RenderNode) => item.tag === "guidedchoice" || item.tag === "weightedchoice";
export const isQuestionForm = (item: {type:string}|RenderNode) => "tag" in item ? item.tag==="inputform" : ["Form","ChoiceForm","InputForm"].includes(item.type);
export const isWeighted = (item: RenderNode) => isDecision(item) && Array.isArray(item.props.criteria);
export const isFollowUp = (item: RenderNode) => item.tag === "quickquestions" || item.tag === "button" && Array.isArray(item.props.prompts);
const isSubmitButton = (item: RenderNode) => item.tag === "button" && Array.isArray(item.props.fields) && !isFollowUp(item);
export const isQuestionItem = (item: RenderNode) => isDecision(item) || isQuestionForm(item);

// A pick belongs to the question the user saw, not to its surface revision.
// Use the same identity for live edits and persisted pane copies.
export function selectionDefinition(node?: RenderNode, nodes?: ReadonlyMap<string, RenderNode>) {
  if (!node) return;
  const { id, props } = node;
  if (isFollowUp(node)) {
    if (nodes && !submissionLayout(nodes).attached.has(id)) return;
    return JSON.stringify([id, props.prompts]);
  }
  if (isDecision(node)) return JSON.stringify([id, props.topic, props.options, props.criteria, props.basis]);
}

export function selectionError(node: RenderNode | undefined, choice: Submission) {
  const {optionId, weights, promptIndices, promptIndex, answers, included} = choice;
  if (promptIndex !== undefined || answers || included) return "Cannot transfer an action";
  if (node && isFollowUp(node)) {
    const prompts = node.props.prompts as string[];
    if (optionId !== undefined || weights || !promptIndices || new Set(promptIndices).size !== promptIndices.length ||
        promptIndices.some(i => !Number.isInteger(i) || i < 0 || i >= prompts.length)) return "Invalid follow-up selection";
    return;
  }
  if (!node || !isDecision(node) || promptIndices ||
      (optionId !== undefined && !(node.props.options as ChoiceOption[]).some(option => option.id === optionId)))
    return "Invalid decision selection";
  if (!weights) return;
  const criteria = node.props.criteria as Criterion[] | undefined;
  if (!criteria || criteria.length !== Object.keys(weights).length || criteria.some(({id}) =>
    !Object.hasOwn(weights, id) || !Number.isInteger(weights[id]) || weights[id] < 0 || weights[id] > 5))
    return "Invalid decision weights";
}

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

function decisionTitle(title: string) {
  const text = plainText(title);
  return /[.!?。！？]$/.test(text) ? text : text + ".";
}

export function decisionProps(type: string, props: Record<string, Json>): {type:string;props:Record<string,Json>} {
  if (props.prompts && type === "Button") distinct((props.prompts as string[]).map(plainText), "Questions");
  if (type === "GuidedChoice") {
    const options = props.options as ChoiceOption[];
    distinct(options.map(option => option.id), "Option IDs");
    distinct(options.map(option => decisionTitle(option.title)), "Option titles");
    if (props.recommendedId && !options.some(option => option.id === props.recommendedId))
      throw Error("The recommended ID must match an option");
    if (!props.criteria && options.some(option=>option.scores)) throw Error("Scores require criteria");
    if (props.criteria) {
      const criteria = props.criteria as Criterion[];
      const ids = criteria.map(criterion => criterion.id);
      distinct(ids, "Criterion IDs");
      distinct(criteria.map(criterion => plainText(criterion.title)), "Criterion titles");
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

export function fieldLines(fields: string[], components: ReadonlyMap<string, RenderNode>): string[] {
  distinct(fields, "Included field IDs");
  return fields.map(id => {
    const field = components.get(id);
    if (!field || !validControl(componentName(field.tag), field.props)) throw Error("Expected a named input: " + id);
    const { label, options } = field.props;
    let { value } = field.props;
    if (field.tag==="select" || field.tag==="multiselect") {
      const labels=new Map((options as InputOption[]).map(optionPair));
      value=Array.isArray(value) ? value.map(key=>labels.get(key)) : labels.get(value) ?? "";
    }
    return plainText(String(label)) + ": " + answerText(componentName(field.tag), value);
  });
}

export type SubmissionGroup = { questions?: RenderNode; button?: RenderNode; fields: string[]; targets?: string[] };
export type BatchGroup = { id: string; targets: string[]; questions?: RenderNode; fields: string[] };

function collectReachable(children: RenderNode[], byId: ReadonlyMap<string, RenderNode>): RenderNode[] {
  const result: RenderNode[] = [];
  const seen = new Set<string>();
  function visit(item: RenderNode, crossedTabs: boolean) {
    if (seen.has(item.id)) return;
    seen.add(item.id);
    if (isQuestionItem(item) || (!crossedTabs && isFollowUp(item))) result.push(item);
    if (!item.children) return;
    const nextCrossed = crossedTabs || item.tag === "tabs" || item.tag === "details";
    for(const child of childrenOf(item))visit(child,nextCrossed);
  }
  for (const child of children) visit(child, false);
  return result;
}

export function displayOrder(roots: RenderNode[], byId: ReadonlyMap<string, RenderNode>, attached: ReadonlySet<string>) {
  const ordered: RenderNode[] = [];
  const visited = new Set<string>();
  function walk(item: RenderNode) {
    if (visited.has(item.id) || attached.has(item.id)) return;
    visited.add(item.id);
    ordered.push(item);
    for(const child of childrenOf(item))walk(child);
  }
  for (const root of roots) walk(root);
  return ordered;
}

// Validation and rendering use the same index for one immutable projection.
const layouts=new WeakMap<ReadonlyMap<string,RenderNode>,ReturnType<typeof buildLayout>>();
export function submissionLayout(byId: ReadonlyMap<string, RenderNode>) {
  let layout=layouts.get(byId);
  if(!layout){
    layout=buildLayout(byId);
    layouts.set(byId,layout);
  }
  return layout;
}

function buildLayout(byId: ReadonlyMap<string, RenderNode>) {
  const groups = new Map<string, SubmissionGroup>();
  const attached = new Set<string>();
  const bundled = new Set<string>();
  const batchQuestionCandidates: RenderNode[] = [];
  const childIds = new Set<string>();
  for (const item of byId.values()) for(const child of childrenOf(item))childIds.add(child.id);
  const roots = [...byId.values()].filter(item => !childIds.has(item.id));
  const questionsInOrder = displayOrder(roots, byId, attached).filter(isQuestionItem);
  for (const parent of byId.values()) {
    if (!parent.children?.length || parent.tag === "tabs") continue;
    const children = childrenOf(parent);
    const buttons = children.filter(isSubmitButton);
    for (const button of buttons) {
      let ids = button.props.fields as string[];
      const reachable = collectReachable(children.filter(item => item.id !== button.id), byId);
      // A sole trailing submit with no field IDs names the combined action.
      // Leave explicit groups and independently actionable sections alone.
      if (!ids.length && buttons.length === 1 && children.at(-1) === button &&
          reachable.filter(isQuestionItem).length >= 2 && reachable.filter(isFollowUp).length <= 1 &&
          !displayOrder(children, byId, new Set()).some(item => item !== button && isSubmitButton(item))) {
        ids = reachable.map(item => item.id);
      }
      // Explicit question IDs belong to the answer, not the button’s visual container.
      // Follow-up chips still obey their local tabs/details boundary.
      const items = questionsInOrder.filter(item => ids.includes(item.id));
      const questions = reachable.filter(item => isFollowUp(item) && ids.includes(item.id));
      const refs = [...items, ...questions];
      if (!refs.length) continue;
      distinct(ids, "Included field IDs");
      if (questions.length > 1 || refs.some(item => attached.has(item.id) || groups.has(item.id) || bundled.has(item.id)))
        throw Error("A decision or question list can belong to only one submit group");
      const inputs = ids.filter(id => !refs.some(item => item.id === id));
      if (items.length === 1 && isDecision(items[0]) && reachable.includes(items[0])) {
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
  }
  // Resolve explicit targets before inferring sibling pairs in any container.
  for (const parent of byId.values()) {
    if (!parent.children?.length || parent.tag === "tabs") continue;
    const children = childrenOf(parent);
    const remaining = children.filter(item => !attached.has(item.id) && !bundled.has(item.id));
    const questions = remaining.filter(isFollowUp);
    const targets = remaining.filter(item => isQuestionItem(item) || isSubmitButton(item));
    if (questions.length === 1 && targets.length === 1) {
      const target = targets[0], group = groups.get(target.id);
      if (!group?.questions) {
        const fields = isDecision(target) || target.tag === "button" ? (target.props.fields ?? []) as string[] : [];
        groups.set(target.id, { fields, ...group, questions: questions[0] });
        attached.add(questions[0].id);
      }
    } else if (questions.length === 1 && targets.length >= 2 && targets.every(isQuestionItem)) {
      batchQuestionCandidates.push(questions[0]);
    }
  }

  // Collect unbundled question items in display order for implicit multi-question submission.
  const ordered = displayOrder(roots, byId, attached);
  const candidates = ordered.filter(item => isQuestionItem(item) && !bundled.has(item.id));

  let batch: BatchGroup | undefined;
  if (candidates.length >= 2) {
    const batchQuestions = batchQuestionCandidates.length === 1 && !attached.has(batchQuestionCandidates[0].id)
      ? batchQuestionCandidates[0] : undefined;
    batch = { id: BATCH_SUBMIT_ID, targets: candidates.map(item => item.id), fields: [], ...(batchQuestions ? { questions: batchQuestions } : {}) };
    for (const item of candidates) bundled.add(item.id);
    if (batchQuestions) attached.add(batchQuestions.id);
  }
  return { roots, ordered, groups, attached, bundled, batch };
}

function selectedPrompts(questions: RenderNode | undefined, promptIndices: number[]): string[] {
  const prompts = questions?.props.prompts as string[] | undefined;
  if (!prompts || !Array.isArray(promptIndices) || promptIndices.some(index => !Number.isInteger(index) || !prompts[index]))
    throw Error("Choose visible follow-up questions");
  distinct(promptIndices, "Selected questions");
  const checked = new Set(promptIndices);
  return prompts.filter((_, index) => checked.has(index)).map(plainText);
}

function formatQuestionItem(
  byId: ReadonlyMap<string, RenderNode>,
  target: RenderNode,
  group: SubmissionGroup | undefined,
  selection: ChoiceSubmission = {},
): string {
  const { props } = target;
  const { optionId, weights, promptIndices } = selection;
  const followUps = promptIndices !== undefined ? selectedPrompts(group?.questions, promptIndices) : [];
  if (isQuestionForm(target)) {
    if (optionId !== undefined || weights !== undefined) throw Error("Unexpected selection fields");
    return [formMessage(target), ...followUps].join("\n");
  }
  if (!isDecision(target)) throw Error("Component has no submit action");
  if (weights !== undefined && !isWeighted(target)) throw Error("Unexpected selection fields");
  const option = (props.options as ChoiceOption[]).find(item => item.id === optionId);
  if (!option) throw Error("Choose one of the visible options");
  const lines: string[] = [plainText(String(props.topic)) + ": " + decisionTitle(option.title)];
  if (isWeighted(target)) {
    const criteria = props.criteria as Criterion[];
    if (!weights || Object.keys(weights).length !== criteria.length || criteria.some(({ id }) => !Object.hasOwn(weights, id) ||
        !Number.isInteger(weights[id]) || weights[id] < 0 || weights[id] > 5))
      throw Error("Provide one importance from 0 to 5 for each criterion");
    if (criteria.some(({ id, weight }) => weights[id] !== weight))
      lines.push(...criteria.map(({ id, title }) => plainText(title) + ": " + weights[id]));
  }
  return lines.concat(fieldLines(group?.fields ?? props.fields as string[], byId), followUps).join("\n");
}

function formatBatchSubmission(
  byId: ReadonlyMap<string, RenderNode>,
  groups: ReadonlyMap<string, SubmissionGroup>,
  targets: string[],
  sharedFields: string[],
  sharedQuestions: RenderNode | undefined,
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

// Resolve membership once. Pane delivery checks draft conflicts before formatting the message.
export function prepareSubmission(components: RenderNode[], componentId: string, selection: Submission = {}) {
  const byId = new Map(components.map(item => [item.id, item]));
  const layout = submissionLayout(byId);
  const group = componentId === BATCH_SUBMIT_ID && layout.batch ? layout.batch : layout.groups.get(componentId);
  const ids = group?.targets ? selection.included ?? group.targets : [componentId];
  const targets = ids.map(id => byId.get(id)).filter((item): item is RenderNode => Boolean(item));
  return { targets, message: () => formatSubmission(byId, layout, componentId, selection) };
}

export function submissionMessage(components: RenderNode[], componentId: string, selection: Submission = {}) {
  return prepareSubmission(components, componentId, selection).message();
}

// The visible definition, not the submitter, supplies every word of a decision.
function formatSubmission(byId: ReadonlyMap<string, RenderNode>, { groups, attached, batch }: ReturnType<typeof submissionLayout>,
  componentId: string, selection: Submission): string {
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
  const { props } = target;
  const group = groups.get(componentId);
  const { promptIndex, promptIndices, optionId, weights, answers, included } = selection;
  if (answers !== undefined || included !== undefined) throw Error("Unexpected selection fields");
  if (promptIndex === undefined && isQuestionItem(target)) return formatQuestionItem(byId, target, group, selection);
  const followUps = promptIndices !== undefined ? selectedPrompts(group?.questions, promptIndices) : [];
  if (isFollowUp(target)) {
    const prompts = props.prompts as string[];
    if (optionId !== undefined || weights !== undefined || promptIndex === undefined || !Number.isInteger(promptIndex) || !prompts[promptIndex])
      throw Error("Choose a visible question");
    return plainText(prompts[promptIndex]);
  }
  if (promptIndex !== undefined) throw Error("Unexpected selection fields");
  if (optionId !== undefined || weights !== undefined) throw Error("Unexpected selection fields");
  if (target.tag !== "button") throw Error("Component has no submit action");
  return [plainText(String(props.label)), ...fieldLines(group?.fields ?? props.fields as string[], byId), ...followUps].join("\n");
}
