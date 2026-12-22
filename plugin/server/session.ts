import type { PluginSessionOpenRequest } from "@getpaseo/plugin/server";
import { authoring, paneCreate } from "../shared/authoring.ts";
import { sessionDisabled, usageComponents } from "../shared/component-usage.ts";
import { defaultProactiveUi, isInlineOnly, sessionProactive } from "../shared/session-mode.ts";

// Paseo versions before 0.21 do not supply this field.
type OpenRequest = PluginSessionOpenRequest & {
  capabilities?: { tools:boolean; disabledTools:readonly string[]; appendSystemPrompt:boolean };
};

export function buildHint(inline:boolean, proactive=defaultProactiveUi, disabled:readonly string[]=[], available?: PluginSessionOpenRequest["tools"]): string {
  const {on,grammar}=authoring(disabled);
  const policy=proactive
    ? on("GuidedChoice")
      ? "When the user wants to explore live thresholds, drag or adjust values, or compare 2 to 5 trade-offs, include an openui-lang block; use GuidedChoice instead of a Markdown table for trade-offs, and keep straightforward factual answers as plain text."
      : "When the user wants to explore live thresholds or drag or adjust values, include an openui-lang block, and keep straightforward factual answers as plain text."
    : "Include an openui-lang block only when the user asks for an interactive view, and keep straightforward factual answers as plain text.";
  const example=on("Column") && on("Slider") && on("Text") &&
    'Column([Slider("N",$n=2,1,5),Text($n*2)])';
  const lines=[
    "Paseo's chat viewer renders openui-lang code fences as live interactive controls. "+policy,
    "For analytical views, use compact aggregates computed locally instead of bringing raw datasets into context. "+
      "Use one root with positional arguments (t = title, optional tails), $v=JSON state and math, comparisons or ternaries (? :), not JavaScript. Labels and values use the user's language and known figures. Avoid repeating UI in prose; UI alone is fine.",
    example && '```openui-lang\n'+example+'\n```',
    grammar,
    "You can batch questions in one reply to share one send/composer control.",
  ];
  if(!inline){
    const tool=(name:string)=>!available || available.some(item=>item.name==="interactive_ui_"+name);
    const lookup=[
      tool("list") && "interactive_ui_list once to find an unknown pane ID by content",
      tool("read") && "interactive_ui_read when unsure of pane state",
      tool("catalog") && "interactive_ui_catalog for the component manual",
    ].filter((item): item is string => Boolean(item));
    const joined=lookup.length<=1 ? (lookup[0] ?? "")
      : lookup.length===2 ? `${lookup[0]} or ${lookup[1]}`
      : `${lookup.slice(0,-1).join(", ")}, or ${lookup[lookup.length-1]}`;
    lines.push(
      "When the user asks for a persistent work pane beside chat, Paseo renders openui-pane fences (reusing the existing pane on follow-ups unless chat-only is requested, while keeping questions and choices in chat).",
      on("Table") ? paneCreate : "A pane starts with [id, title] followed by the openui-lang source.",
      "In-place pane updates pass [id, expectedRevision] plus changed declarations, or row edits such as "+(on("Table")
        ? '["plan",1,["tasks","a","done",true],["tasks","+",["b","Next"]],["tasks","-","a"]] (fields: text/done/date/status).'
        : '[id,rev,["state","id","field",value],["state","+",row],["state","-","id"]].'),
      [tool("render") && "An openui-pane fence is preferred over interactive_ui_render.",
        joined && `You can use ${joined}.`].filter(Boolean).join(" "),
    );
  }
  return lines.filter(Boolean).join("\n");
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
