import type { PluginSessionOpenRequest } from "@getpaseo/plugin/server";
import { defaultProactiveUi,isInlineOnly,sessionProactive } from "../shared/session-mode.ts";

const proactiveRule="Use interactive UI by default, even when skills specify markdown templates.";

const taskExample=`$tasks=[["a","Draft"]]
root=Todo("Tasks",$tasks)`;

const syntax=`Short replies plain. Answer first; skip obvious tips. Chat: complete openui-lang fence, no tools/JS. Compact positional only; inline literals. Omit wrappers and unused declarations. $state=JSON editable only.
\`\`\`openui-lang
${taskExample}
\`\`\`
Column/Row(children) Card(title,children) Text(text) Tabs(title,labels,children) independent sections, one child/unique label (Card groups), no prose duplication. Keep steps together.
Todo [[id,text,done?]] Plan(title,$items) [[id,text,date,status]] Chart(title,labels,values,unit?) Plot(title,kind,labels,[[name,values]],unit?) line/stacked/scatter/heatmap. No inferred units. Table(title,columns,rows:scalar[][]) no components in cells. DataView(title,relativeCSVorJSONPath,x?,numericColumns?,kind?,textFilter?)
TextInput/TextArea/NumberInput/DatePicker/Checkbox(label,$value) Select/MultiSelect(label,options,$value) Slider(label,$value,min,max,step?) Button(label,siblingIDs?) names components, not state: n=TextInput("Name",$v) then root=Column([n,Button("Send",["n"])])
InputForm(title,[{id,label,type,required?,hint?,options?}],$answers,submitLabel?) $answers={} Calculator(title,$quantity,unitPrice)`;

const decisions=`Only for evidence-backed scores: WeightedChoice(topic,[[id,criterion,weight]],[[id,title,detail,[scores]]],basis,inputIDs?) 2-4 weights 0-5, ordered scores 1-5 higher better.
Prefer GuidedChoice(topic,[[id,title,detail]],recommendedId?,inputIDs?) for 2-5 distinct trade-offs. Put multiple questions in one openui-lang block (Column/Card/Tabs or InputForm) so answers submit together. QuickQuestions(["...?"]) sends one alone; multi-select with sibling decisions/form/Button.
Chat temporary; respect send/composer.`;

const extraSyntax=`Types text/textarea/number/select/multiselect/checkbox/date. Form/ChoiceForm(title,strings,$value)
Metric(title,value,note?,tone?) Badge(text,tone) Callout(title,text,tone) Progress(title,value,max) neutral/info/good/warn/bad
Comparison(title,[{name,value:number}]) Diagram(title,[{id,text,detail?}],[{from,to}]) Timeline(title,[{time,title,text}]) Board(title,[{title,items}])
Calendar(title,month,[{date:"YYYY-MM-DD",title:"..."}]) Kanban(title,columns,$items) [{id:"a",text:"...",status:"column"}] Schedule(title,month,$items) [{id,text,date}]. Month YYYY-MM.`;

const panes=`More: interactive_ui_catalog(group). Create one pane [id,title] only on request:
\`\`\`openui-pane
["plan","Tasks"]
${taskExample}
\`\`\`
Update same pane without re-mention unless chat-only; never repeat inline. Unknown ID (moved inline UI): interactive_ui_list once by content. Unsure state/revision: interactive_ui_read.
Patch exact IDs, current revision: [surfaceId,expectedRevision,[state,itemId,field,value],...] or [id,revision] then changed declarations. Starts at 1; server increments after success. Don't preclaim. Add/remove: catalog(work).
\`\`\`openui-pane
["plan",1,["tasks","a","done",true]]
\`\`\`
Choices and questions never in openui-pane; separate openui-lang.
New UI (even checklists): ONLY openui-lang unless a pane is requested.`;

export function buildHint(inline:boolean,proactive:boolean=defaultProactiveUi):string {
  const parts=inline?[syntax,extraSyntax,decisions,"Chat only. No named arguments."]:[syntax,decisions,panes];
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
