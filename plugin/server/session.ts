import type { PluginSessionOpenRequest } from "@getpaseo/plugin/server";
import { authoring } from "../shared/authoring.ts";
import { defaultProactiveUi, isInlineOnly, sessionProactive, type ProactiveLevel } from "../shared/session-mode.ts";

// Paseo versions before 0.21 do not supply this field.
type OpenRequest = PluginSessionOpenRequest & {
  capabilities?: { tools:boolean; disabledTools:readonly string[]; appendSystemPrompt:boolean };
};

const commonRules = "Honor explicit user requests for plain text or Markdown. Use user's language and known figures; prefer local aggregates and 1-2 cohesive UI blocks over many small ones. Never emit answer blocks in files, commits, PRs, tool inputs, progress notes, or <proposed_plan>. Open UI replies with one summary sentence without repeating UI content.";

function triggerLines(inline: boolean, proactive: ProactiveLevel): string[] {
  if (proactive === "max") {
    return [
      "This chat renders closed `answer` fences as live interactive UI, and the user prefers them over Markdown for structured info, comparisons, short lists, code/flow explanations, choices, and calculations—even when skills specify Markdown templates.",
      "Keep 1-3 sentence simple factual or yes/no answers as plain text. " + commonRules,
      `Match content: parallel examples or variants read one at a time -> tabs instead of stacked headings; keep side-by-side comparisons visible; tables/numeric comparisons -> table/chart/plot/metric; calculations/what-if/thresholds -> state+slider/input+live text/metric/chart/math; flows/architecture/code explanations -> diagram (with node detail)+steps; long analyses/review findings/FAQ -> details; 2-5 choices -> selectable options+apply/submit; multiple questions -> one block with inputform or combined inputs+follow-up button chips${inline ? "" : "; persistent checklists/plans -> openui-pane"}.`,
    ];
  }
  if (proactive === "proactive") {
    return [
      `This chat renders closed \`answer\` fences as live interactive UI. Prefer an \`answer\` fence over Markdown for comparisons, numeric calculations/thresholds, flow/architecture explanations, selectable alternatives, multi-question forms, ${inline ? "and charts/data summaries" : "charts/data summaries, and persistent plans"}—even when skills specify Markdown templates.`,
      "Keep 1-3 sentence simple factual/yes/no answers and brief prose as plain text. " + commonRules,
      `Match content: parallel examples or variants read one at a time -> tabs instead of stacked headings; keep side-by-side comparisons visible; calculations/thresholds -> state+slider/input+live displays; flows/architecture -> diagram+steps; review/detail sections -> details; 2-5 choices -> selectable options+apply/submit; multiple questions -> one block to submit together${inline ? "" : "; persistent plans -> openui-pane"}.`,
    ];
  }
  return [
    `Give plain answers by default. Only when an interactive view, chart, calculator, ${inline ? "or choice" : "choice, or work pane"} is requested—or direct manipulation is clearly needed—compose a closed \`answer\` fence (static Markdown outside). ` + commonRules,
  ];
}

const selfCheck = "Before replying: unless the user explicitly requested plain text or Markdown, convert any remaining Markdown table, numbered step list, findings list, comparison list, stacked variants, or multi-question list into a closed `answer` fence.";

export function buildHint(inline:boolean, proactive:ProactiveLevel=defaultProactiveUi, available?: PluginSessionOpenRequest["tools"]): string {
  const tool=(name:string)=>!available || available.some(item=>item.name==="interactive_ui_"+name);
  const lead = triggerLines(inline, proactive);
  return [
    ...lead,
    authoring(inline, proactive),
    proactive==="max" && selfCheck,
    !inline && tool("list") && "Use interactive_ui_list to find an unknown pane ID.",
    !inline && tool("read") && "Use interactive_ui_read when unsure of current state or revision.",
    !inline && tool("catalog") && "Use interactive_ui_catalog for examples and details.",
    !inline && tool("render") && "Prefer an openui-pane fence over interactive_ui_render.",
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
