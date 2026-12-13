import { validControl } from "./controls";
import { formMessage } from "./forms";
import type { Json, Submission, SurfaceView } from "./surface";

type Component = SurfaceView["components"][number];
export type ChoiceOption = { id: string; title: string; detail: string; scores?: Record<string, number> };
export type Criterion = { id: string; title: string; weight: number };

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

export type SubmissionGroup = { questions?: Component; button?: Component; fields: string[] };

// The renderer and the delivery boundary must agree on which controls share a submit.
export function submissionLayout(byId: ReadonlyMap<string, Component>) {
  const groups = new Map<string, SubmissionGroup>();
  const attached = new Set<string>();
  const decision = (item: Component) => item.type === "GuidedChoice" || item.type === "WeightedChoice";
  for (const parent of byId.values()) {
    if (!parent.children || parent.type === "Tabs") continue;
    const children = parent.children.map(id => byId.get(id)!);
    for (const button of children.filter(item => item.type === "Button")) {
      const ids = button.props.fields as string[];
      const refs = children.filter(item => ids.includes(item.id) && (decision(item) || item.type === "QuickQuestions"));
      if (!refs.length) continue;
      distinct(ids, "Included field IDs");
      const choices = refs.filter(decision);
      const questions = refs.filter(item => item.type === "QuickQuestions");
      if (choices.length > 1 || questions.length > 1 || refs.some(item => attached.has(item.id) || groups.has(item.id)))
        throw Error("A decision or question list can belong to only one submit group");
      const primary = choices[0] ?? button;
      const inputs = ids.filter(id => !refs.some(item => item.id === id));
      const fields = choices.length ? [...new Set([...primary.props.fields as string[], ...inputs])] : inputs;
      groups.set(primary.id, { questions: questions[0], button, fields });
      if (primary !== button) attached.add(button.id);
      if (questions.length) attached.add(questions[0].id);
    }
    // Existing, unambiguous sibling pairs work without a new button or new syntax.
    const remaining = children.filter(item => !attached.has(item.id));
    const questions = remaining.filter(item => item.type === "QuickQuestions");
    const targets = remaining.filter(item => decision(item) || ["ChoiceForm","Form","InputForm","Button"].includes(item.type));
    if (questions.length !== 1 || targets.length !== 1) continue;
    const target = targets[0], group = groups.get(target.id);
    if (group?.questions) continue;
    const fields = decision(target) || target.type === "Button" ? target.props.fields as string[] : [];
    groups.set(target.id, { fields, ...group, questions: questions[0] });
    attached.add(questions[0].id);
  }
  return { groups, attached };
}

// The visible definition, not the submitter, supplies every word of a decision.
export function submissionMessage(components: Component[], componentId: string, selection: Submission = {}, surfaceId?: string, revision?: number): string {
  const byId = new Map(components.map(item => [item.id, item]));
  const { groups, attached } = submissionLayout(byId);
  if (attached.has(componentId)) {
    const owner = [...groups].find(([, group]) => group.button?.id === componentId);
    if (!owner) throw Error("Use the shared submit action");
    componentId = owner[0];
  }
  const target = byId.get(componentId);
  if (!target) throw Error("Component not found: " + componentId);
  const { type, props } = target;
  const group = groups.get(componentId);
  const { promptIndex, promptIndices, optionId, weights } = selection;
  let followUps: string[] = [];
  if (promptIndices !== undefined) {
    const prompts = group?.questions?.props.prompts as string[] | undefined;
    if (!prompts || !Array.isArray(promptIndices) || promptIndices.some(index => !Number.isInteger(index) || !prompts[index]))
      throw Error("Choose visible follow-up questions");
    distinct(promptIndices, "Selected questions");
    const checked = new Set(promptIndices);
    followUps = prompts.filter((_, index) => checked.has(index));
  }
  if (type === "QuickQuestions") {
    const prompts = props.prompts as string[];
    if (optionId !== undefined || weights !== undefined || promptIndex === undefined || !Number.isInteger(promptIndex) || !prompts[promptIndex])
      throw Error("Choose a visible question");
    return prompts[promptIndex];
  }
  if (promptIndex !== undefined || (weights !== undefined && type !== "WeightedChoice"))
    throw Error("Unexpected selection fields");
  const lines: string[] = [];
  if (type === "GuidedChoice" || type === "WeightedChoice") {
    const option = (props.options as ChoiceOption[]).find(item => item.id === optionId);
    if (!option) throw Error("Choose one of the visible options");
    lines.push(String(props.topic) + ": " + option.title + (/[.!?。！？]$/.test(option.title) ? "" : "."));
    if (type === "WeightedChoice") {
      const criteria = props.criteria as Criterion[];
      if (!weights || Object.keys(weights).length !== criteria.length || criteria.some(({ id }) => !Object.hasOwn(weights, id) ||
          !Number.isInteger(weights[id]) || weights[id] < 0 || weights[id] > 5))
        throw Error("Provide one importance from 0 to 5 for each criterion");
      if (criteria.some(({ id, weight }) => weights[id] !== weight))
        lines.push(...criteria.map(({ id, title }) => title + ": " + weights[id]));
    }
  } else {
    if (optionId !== undefined) throw Error("Unexpected option ID");
    if (["InputForm", "ChoiceForm", "Form"].includes(type)) return [formMessage(target, surfaceId, revision), ...followUps].join("\n");
    if (type !== "Button") throw Error("Component has no submit action");
    lines.push(String(props.label));
  }
  return lines.concat(fieldLines(group?.fields ?? props.fields as string[], byId), followUps).join("\n");
}
