import type { PluginSessionOpenRequest } from "@getpaseo/plugin/server";
import { defaultProactiveUi,isInlineOnly,sessionProactive } from "../shared/session-mode.ts";
import { markdownSyntax } from "../shared/markdown.ts";
import { experienceSyntax } from "../shared/experiences.ts";
import { annotatedSyntax } from "../shared/annotated.ts";
import { linkSyntax } from "../shared/links.ts";
import { previewSyntax } from "../shared/live-preview.ts";

const proactiveRule="Use interactive UI by default, even when skills specify markdown templates.";

const taskExample=`$tasks=[["a","Draft"]]
Todo("Tasks",$tasks)`;

const syntax=`Short replies plain. Answer first; skip obvious tips. Explore/input: minified fences, not render tools; prose for explanation alone. One root, positional literals, omit defaults, no JS. User language, supplied data only, labels verbatim. Editable $state. ${markdownSyntax}
\`\`\`openui-lang
${taskExample}
\`\`\`
Column/Row([children]) Card(title,children) Text(text) Tabs(title,labels,children) independent sections, one child/label, no prose duplication. Keep steps together.
Todo[[id,verbatimText,done=false]] Plan(title,$items)[[id,text,date,status]] Table(title,columns,rows,[$select,column]?) no components in cells. DataView(title,path,x?,series?,kind?,filter?)
Chart(title,labels,values,unit?) Plot(title,line/stacked/scatter/heatmap,labels,[[name,values]],unit?) Never infer units.
TextInput/TextArea/NumberInput/DatePicker/Checkbox(label,$v) Select/MultiSelect(label,options,$v) Slider(label,$v,min,max,step?) Button(label,[$v,...])
InputForm(title,[[id,label,type="text",required=false,options?]],$a,submit?) $a={} textarea/number/select/multiselect/checkbox/date.
Multiple questions in one openui-lang block. QuickQuestions(prompts) single alone. GuidedChoice(topic,[[id,title,detail]],recommendedId?,inputs?) 2-5 tradeoffs. WeightedChoice(topic,[[id,label,weight]],[[id,title,detail,scores]],basis,inputs?) evidence only; weights 0-5,scores 1-5 higher better. Respect send/composer.
${previewSyntax}
${linkSyntax}
${experienceSyntax}
${annotatedSyntax}
Diagram(title,[[id,text,detail?]],[[from,to]])`;

const inlineSyntax=`Chat only. ChoiceForm(title,options,$v) Badge(text,tone) Callout(title,text,tone) Progress(title,value,max) Comparison(title,[[name,value]]) Timeline(title,[[time,title,text]]) Board(title,[[title,items]]) Calendar(title,month,[[date,title]]) Kanban(title,columns,$items)[[id,text,status]] Schedule(title,month,$items)[[id,text,date]]`;

const panes=`Temporary chat. One pane on request:
\`\`\`openui-pane
["plan","Tasks"]
${taskExample}
\`\`\`
Same pane without re-mention unless chat-only; never duplicate.
Unknown ID (inline UI): interactive_ui_list once by content. Unsure: interactive_ui_read.
Choices and questions outside openui-pane; separate openui-lang.
[id,expectedRevision]+changed declarations or patches; start 1,+1/success:
\`\`\`openui-pane
["plan",1,["tasks","a","done",true]]
\`\`\`
Use examples directly. Only missing syntax: interactive_ui_catalog.`;

export function buildHint(inline:boolean,proactive:boolean=defaultProactiveUi):string {
  const parts=[syntax,inline?inlineSyntax:panes];
  return (proactive?[proactiveRule,...parts]:parts).join("\n");
}

export const inlineHint=buildHint(true);
export const sessionHint=buildHint(false);

export function sessionContribution(request:PluginSessionOpenRequest,tools:PluginSessionOpenRequest["tools"],defaultProactive:boolean=defaultProactiveUi) {
  if(request.background||request.purpose!=="interactive"||request.labels["interactive-ui.enabled"]==="false")return;
  const inline=isInlineOnly(request.labels,request.metadata);
  const proactive=sessionProactive(request.labels,request.metadata,defaultProactive);
  const hint=buildHint(inline,proactive);
  return {...request,tools:inline?request.tools:[...request.tools,...tools],appendSystemPrompt:[...(request.appendSystemPrompt??[]),hint]};
}
