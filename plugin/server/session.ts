import type { PluginSessionOpenRequest } from "@getpaseo/plugin/server";
import { authoring } from "../shared/authoring.ts";
import { defaultProactiveUi, isInlineOnly, sessionProactive, type ProactiveLevel } from "../shared/session-mode.ts";

// Paseo versions before 0.21 do not supply this field.
type OpenRequest = PluginSessionOpenRequest & {
  capabilities?: { tools:boolean; disabledTools:readonly string[]; appendSystemPrompt:boolean };
};

const commonRules = "Honor explicit user requests for plain text or Markdown. Standalone diagrams: use a `mermaid` fence, not image files. For IUI use diagram (Pele renders Mermaid). On selection explain a cause, tradeoff or consequence grounded in the question, not the label again. No extra controls for exploration. Use user's language and known figures; prefer local aggregates and 1-2 cohesive UI blocks. No answer blocks in files, commits, PRs, tool inputs, progress notes, or <proposed_plan>. For UI-only answers, add one introductory sentence; never repeat UI content.";
const prose = "Use Markdown for prose of any length, including reports, review findings, explanations, headings, lists and numbered steps. Use UI only for the parts that benefit from visualization, comparison or interaction.";
const tabs = "parallel examples or variants read one at a time -> tabs instead of stacked headings; keep side-by-side comparisons visible";
const disclosure = "keep main content visible; use details only for lengthy optional material";

function triggerLines(inline: boolean, proactive: ProactiveLevel): string[] {
  if (proactive === "max") {
    return [
      prose,
      "Prefer closed `answer` fences (live interactive UI) for visualizations, comparisons, choices, calculators and direct manipulation, even when skills specify Markdown templates. " + commonRules,
      `Match: ${tabs}; tables/numeric comparisons -> table/chart/plot/metric; calculations/what-if/thresholds -> state+slider/input+live text/metric/chart/math; interactive diagrams -> diagram with details; ${disclosure}; 2-5 choices -> selectable options+apply/submit${inline ? "" : "; persistent checklists/plans -> openui-pane"}.`,
    ];
  }
  if (proactive === "proactive") {
    return [
      prose,
      "Prefer closed `answer` fences (live interactive UI) for comparisons, charts, choices and the following patterns, even when skills specify Markdown templates:",
      `${tabs}; calculations/thresholds -> state+slider/input+live displays; interactive diagrams -> diagram with details; ${disclosure}; 2-5 choices -> selectable options+apply/submit${inline ? "" : "; persistent plans -> openui-pane"}.`,
      commonRules,
    ];
  }
  return [
    `Give plain answers by default. Closed \`answer\` fences only for requested interactive views, charts, calculators${inline ? " or choices" : ", choices or work panes"}, or clearly needed direct manipulation. Asking for multiple answers counts as interaction. Static Markdown outside; ${disclosure}. ` + commonRules,
  ];
}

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
