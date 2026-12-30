import type { PluginSessionOpenRequest } from "@getpaseo/plugin/server";
import { authoring } from "../shared/authoring.ts";
import { defaultProactiveUi, isInlineOnly, sessionProactive, type ProactiveLevel } from "../shared/session-mode.ts";

// Paseo versions before 0.21 do not supply this field.
type OpenRequest = PluginSessionOpenRequest & {
  capabilities?: { tools:boolean; disabledTools:readonly string[]; appendSystemPrompt:boolean };
};

const commonRules = "Honor explicit format/layout requests. Outside IUI: mermaid fence (not images), Markdown ![alt](path) for standalone images. Keep main content visible (details only for lengthy extras). On selection explain question-grounded cause/tradeoff/consequence, not label; no unrequested controls. User's language, known figures, local aggregates, 1-2 UI blocks. No UI in files/commits/PRs/tool inputs/progress notes/<proposed_plan>. UI-only: 1 intro sentence; never repeat UI.";
const prose = "Markdown for prose (reports/findings/explanations/lists/steps) and simple label-value pairs; closed answer UI (even over skill templates) for:";

function triggerLines(inline: boolean, proactive: ProactiveLevel): string[] {
  if (proactive === "max") {
    return [
      `${prose} one-at-a-time variants->tabs (keep side-by-side visible); comparisons/trends->table/chart/plot; what-if->state+slider/input+live display/math; diagrams->diagram+details (Mermaid via Pele); 2-5 choices->selectable options+submit (comparison needs none)${inline ? "" : "; persistent plans->openui-pane"}.`,
      commonRules,
    ];
  }
  if (proactive === "proactive") {
    return [
      `${prose} one-at-a-time variants->tabs (keep side-by-side visible); comparisons/charts; what-if->state+slider/input+live displays; diagrams->diagram+details (Mermaid via Pele); 2-5 choices->selectable options+submit (comparison needs none)${inline ? "" : "; persistent plans->openui-pane"}.`,
      commonRules,
    ];
  }
  return [
    `Plain Markdown by default. Closed \`answer\` JSX${inline ? "" : " or `openui-pane`"} only for requested interactive UI, charts, calculators, choices${inline ? "" : ", work panes"}, direct manipulation, or 2+ questions (1 tab/value, tap-first guidedchoice, one submit). Honor explicit format requests; no UI in files/commits/PRs/tool inputs/progress notes/<proposed_plan>. UI-only: 1 intro sentence; never repeat UI.`,
  ];
}

export function buildHint(inline:boolean, proactive:ProactiveLevel=defaultProactiveUi, available?: PluginSessionOpenRequest["tools"]): string {
  const tool=(name:string)=>!available || available.some(item=>item.name==="interactive_ui_"+name);
  const hasCatalog = tool("catalog");
  const tools = !inline && [
    tool("list") && "interactive_ui_list",
    tool("read") && "interactive_ui_read",
  ].filter(Boolean).join("/");
  return [
    ...triggerLines(inline, proactive),
    authoring(inline, proactive, hasCatalog),
    tools && `Pane IDs/state/edit syntax: ${tools}.`,
  ].filter(Boolean).join("\n");
}

export const inlineHint=buildHint(true);
export const sessionHint=buildHint(false);

export function sessionContribution(request:OpenRequest,tools:PluginSessionOpenRequest["tools"],defaultProactive:ProactiveLevel=defaultProactiveUi) {
  if(request.background||request.purpose!=="interactive"||request.labels["interactive-ui.enabled"]==="false")return;
  const {capabilities}=request;
  const inline=isInlineOnly(request.labels,request.metadata);
  const available=capabilities?.tools===false ? [] : tools.filter(tool=>
    (!inline || tool.name==="interactive_ui_catalog") && !capabilities?.disabledTools.includes(tool.name));
  const result={...request,tools:available.length?[...request.tools,...available]:request.tools};
  if(capabilities?.appendSystemPrompt===false)return result;
  const proactive=sessionProactive(request.labels,request.metadata,defaultProactive);
  const hint=buildHint(inline,proactive,available);
  return {...result,appendSystemPrompt:[...(request.appendSystemPrompt??[]),hint]};
}
