import {componentName,type RenderNode} from "./answer-tree.ts";
import { authoringBody, componentCalls, joinCallLines } from "./root.ts";
import { isolateLeaves } from "./display-recovery.ts";
import { normalizeSyntax } from "./syntax-normalize.ts";

import { isAnswerSource } from "./authoring-source.ts";

// These are authoring choices, not the smaller set of independently styled views.
export const usageGroups = {
  interaction:["Sample","Play","Scene"],
  decisions:["GuidedChoice","InputForm"],
  input:["TextInput","TextArea","NumberInput","DatePicker","Checkbox","Select","MultiSelect","Slider","Grid","Button"],
  visualization:["Chart","Plot","Track","Drawing","Swatch","Diagram","Table","DataView"],
  tasks:["Kanban"],
  information:["Text","Metric"],
  layout:["Column","Row","Card","Tabs","Reveal"],
} as const;

export type UsageComponent = (typeof usageGroups)[keyof typeof usageGroups][number];
export const usageComponents = Object.values(usageGroups).flat();
export const disabledKey = "interactive-ui.disabledComponents";

export function sessionDisabled(metadata: Readonly<Record<string,unknown>>): readonly UsageComponent[] {
  const value = metadata[disabledKey];
  return Array.isArray(value) ? value.filter(id => usageComponents.includes(id)) : [];
}

function resolveOverloads(body: string, resolved: Set<string>) {
  try { normalizeSyntax(body, resolved); }
  catch (error) {
    // Inline rendering can isolate a malformed sibling. Apply the same
    // boundary here so it cannot conceal an otherwise usable overload.
    // A duplicate initializer can be valid in *each* leaf; only projection
    // knows that, for example, one slider is out of range. Keep the overloads
    // discovered by independent probes even if there is no syntax error there.
    const probes = new Set<string>();
    const isolated = isolateLeaves(body, name => usageComponents.some(id => id === name),
      candidate => normalizeSyntax(candidate, probes), "in-place");
    if (isolated) normalizeSyntax(isolated, resolved);
    else if (probes.size) for (const name of probes) resolved.add(name);
    else throw error;
  }
}

// Authoring preferences follow the visible kind, including a kind supplied
// by a live binding or by a declaration outside the submitted patch.
function choice(type:string,kind:unknown) {
  return type==="Bar" || type==="Plot" && kind==="bar" ? "Chart" : type;
}

export function disabledProjection(components:readonly RenderNode[],disabled:readonly UsageComponent[]) {
  if (!disabled.length) return;
  for (const node of components) {
    if(node.props.owner!==undefined)continue;
    const type=node.preview?"Scene":node.frames||node.playError?"Play":componentName(node.tag);
    const props=node.props;
    const name=choice(type,props.kind);
    const blocked=disabled.find(id=>id===name);
    if (blocked) return blocked;
  }
}

export function checkEnabled(components:readonly RenderNode[],disabled:readonly UsageComponent[],source?:string) {
  const blocked=disabledProjection(components,disabled) ?? (source && disabledCall(source,disabled));
  if (blocked) throw Error("Component disabled for this conversation: "+blocked);
}

// Check the calls the model wrote, not the generated inputs inside a preset.
export function disabledCall(source: string, disabled: readonly UsageComponent[]) {
  if (!disabled.length) return;
  // JSX checks happen on the parsed tree. Do not treat text or callbacks as calls.
  if (isAnswerSource(source)) return;
  const raw = authoringBody(source);
  const blocked = (name: string) => disabled.find(id => id === name);
  if (raw.startsWith("[")) {
    let messages;
    try { messages = JSON.parse(raw); } catch { return; }
    for (const message of messages) {
      const items = message?.createSurface?.components ?? message?.updateComponents?.components;
      if (!Array.isArray(items)) continue;
      for (const item of items) {
        const id = blocked(choice(item?.component,item?.kind));
        if (id) return id;
      }
    }
    return;
  }
  const calls = componentCalls(raw);
  if (calls.has("Input") || calls.has("Plot")) {
    // Resolve compact aliases from their declarations, not the live model.
    // A grouped bar remains a Plot in storage but uses the Chart preference.
    const resolved = new Set<string>();
    try {
      resolveOverloads(joinCallLines(raw), resolved);
      calls.delete("Input");
      calls.delete("Plot");
    } catch { /* Still check lexical calls in a partial streaming preview. */ }
    for (const name of resolved) calls.add(name);
  }
  for (const name of calls) {
    const id = blocked(name);
    if (id) return id;
  }
}
