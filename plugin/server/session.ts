import type { PluginSessionOpenRequest } from "@getpaseo/plugin/server";
import { authoring } from "../shared/authoring.ts";
import { defaultProactiveUi, isInlineOnly, sessionProactive, type ProactiveLevel } from "../shared/session-mode.ts";

// Paseo versions before 0.21 do not supply this field.
type OpenRequest = PluginSessionOpenRequest & {
  capabilities?: { tools:boolean; disabledTools:readonly string[]; appendSystemPrompt:boolean };
};

const commonRules = "Honor explicit user requests for plain text or Markdown. Standalone diagrams: use a `mermaid` fence, not image files. For IUI use diagram (Pele renders Mermaid). On selection explain a cause, tradeoff or consequence grounded in the question, not the label again. No extra controls for exploration. Use user's language and known figures; prefer local aggregates and 1-2 cohesive UI blocks. No answer blocks in files, commits, PRs, tool inputs, progress notes, or <proposed_plan>. Start UI replies with one summary sentence; never repeat UI content.";
const tabs = "parallel examples or variants read one at a time -> tabs instead of stacked headings; keep side-by-side comparisons visible";
const disclosure = "keep main content visible; use details only for lengthy optional material";

function triggerLines(inline: boolean, proactive: ProactiveLevel): string[] {
  if (proactive === "max") {
    return [
      "The user prefers closed `answer` fences (live interactive UI) over Markdown for structured info, comparisons, short lists, code/flow explanations, choices and calculations, even when skills specify Markdown templates.",
      "Plain text for simple factual or yes/no answers (1-3 sentences). " + commonRules,
      `Match: ${tabs}; tables/numeric comparisons -> table/chart/plot/metric; calculations/what-if/thresholds -> state+slider/input+live text/metric/chart/math; interactive diagrams -> diagram with details; ${disclosure}; 2-5 choices -> selectable options+apply/submit; multiple choice questions -> one answer, tabs + shared submit${inline ? "" : "; persistent checklists/plans -> openui-pane"}.`,
    ];
  }
  if (proactive === "proactive") {
    return [
      "Prefer closed `answer` fences (live interactive UI) over Markdown for comparisons, charts/data summaries, choices and the following patterns, even when skills specify Markdown templates:",
      `${tabs}; calculations/thresholds -> state+slider/input+live displays; interactive diagrams -> diagram with details; ${disclosure}; 2-5 choices -> selectable options+apply/submit; multiple choice questions -> one answer, tabs + shared submit${inline ? "" : "; persistent plans -> openui-pane"}.`,
      "Plain text for brief prose and simple factual or yes/no answers (1-3 sentences). " + commonRules,
    ];
  }
  return [
    `Give plain answers by default. Closed \`answer\` fences only for requested interactive views, charts, calculators${inline ? " or choices" : ", choices or work panes"}, or clearly needed direct manipulation. Static Markdown outside. ` + commonRules,
  ];
}

const selfCheck = "Before replying: unless the user explicitly requested plain text or Markdown, convert remaining Markdown tables, numbered steps, stacked variants and lists of findings, comparisons or questions into closed `answer` fences.";

export function buildHint(inline:boolean, proactive:ProactiveLevel=defaultProactiveUi, available?: PluginSessionOpenRequest["tools"]): string {
  const tool=(name:string)=>!available || available.some(item=>item.name==="interactive_ui_"+name);
  const tools = !inline && [
    tool("list") && "interactive_ui_list for unknown pane IDs",
    tool("read") && "interactive_ui_read if state or revision unclear",
    tool("catalog") && "interactive_ui_catalog for examples/details",
    tool("render") && "prefer openui-pane fences over interactive_ui_render",
  ].filter(Boolean).join("; ");
  return [
    ...triggerLines(inline, proactive),
    authoring(inline, proactive),
    proactive==="max" && selfCheck,
    tools && `Tools: ${tools}.`,
  ].filter(Boolean).join("\n");
}

export const inlineHint=buildHint(true);
export const sessionHint=buildHint(false);

export function sessionContribution(request:OpenRequest,tools:PluginSessionOpenRequest["tools"],defaultProactive:ProactiveLevel=defaultProactiveUi) {
  if(request.background||request.purpose!=="interactive"||request.labels["interactive-ui.enabled"]==="false")return;
  const {capabilities}=request;
  const inline=isInlineOnly(request.labels,request.metadata);
  const available=inline || capabilities?.tools===false ? [] : tools.filter(tool=>!capabilities?.disabledTools.includes(tool.name));
  const result={...request,tools:available.length?[...request.tools,...available]:request.tools};
  if(capabilities?.appendSystemPrompt===false)return result;
  const proactive=sessionProactive(request.labels,request.metadata,defaultProactive);
  const hint=buildHint(inline,proactive,available);
  return {...result,appendSystemPrompt:[...(request.appendSystemPrompt??[]),hint]};
}
