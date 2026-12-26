import type { PluginSessionOpenRequest } from "@getpaseo/plugin/server";
import { authoring } from "../shared/authoring.ts";
import { sessionDisabled, usageComponents } from "../shared/component-usage.ts";
import { defaultProactiveUi, isInlineOnly, sessionProactive } from "../shared/session-mode.ts";

// Paseo versions before 0.21 do not supply this field.
type OpenRequest = PluginSessionOpenRequest & {
  capabilities?: { tools:boolean; disabledTools:readonly string[]; appendSystemPrompt:boolean };
};

export function buildHint(inline:boolean, proactive=defaultProactiveUi, disabled:readonly string[]=[], available?: PluginSessionOpenRequest["tools"]): string {
  const tool=(name:string)=>!available || available.some(item=>item.name==="interactive_ui_"+name);
  return [
    "Give plain answers to simple questions. "+
      (proactive?"When direct manipulation helps understanding or comparison,":"Only when an interactive view is requested,")+
      " compose controls, changing sentences and visuals in a closed answer fence. Use static Markdown outside. Use the user's language and known figures. Prefer local aggregates over raw datasets.",
    authoring(disabled,inline),
    !inline && tool("list") && "Use interactive_ui_list to find an unknown pane ID.",
    !inline && tool("read") && "Use interactive_ui_read when unsure of current state or revision.",
    !inline && tool("catalog") && "Use interactive_ui_catalog for examples and details.",
    !inline && tool("render") && "Prefer an openui-pane fence over interactive_ui_render.",
  ].filter(Boolean).join("\n");
}

export const inlineHint=buildHint(true);
export const sessionHint=buildHint(false);

export function sessionContribution(request:OpenRequest,tools:PluginSessionOpenRequest["tools"],defaultProactive=defaultProactiveUi) {
  if(request.background||request.purpose!=="interactive"||request.labels["interactive-ui.enabled"]==="false")return;
  const {capabilities}=request;
  const inline=isInlineOnly(request.labels,request.metadata);
  const disabled=sessionDisabled(request.metadata);
  if(usageComponents.every(id=>disabled.includes(id)))return;
  const available=inline || capabilities?.tools===false ? [] : tools.filter(tool=>!capabilities?.disabledTools.includes(tool.name));
  const result={...request,tools:available.length?[...request.tools,...available]:request.tools};
  if(capabilities?.appendSystemPrompt===false)return result;
  const proactive=sessionProactive(request.labels,request.metadata,defaultProactive);
  const hint=buildHint(inline,proactive,disabled,available);
  return {...result,appendSystemPrompt:[...(request.appendSystemPrompt??[]),hint]};
}
