import type { PluginSessionOpenRequest } from "@getpaseo/plugin/server";
import { isInlineOnly } from "../shared/session-mode.ts";

const syntax=`OpenUI: root = Component(...); named declarations; $name = JSON (editable state). No JS.
Column(children), Row(children), Card(title,children), Text(text), Metric(title,value,note?,tone?), Badge(text,tone), Callout(title,text,tone), Progress(title,value,max). tone: neutral/info/good/warn/bad.
Todo(title,$items) [{id,text,done:boolean}]; Plan(title,$items) [{id,text,date,status}]; Chart(title,labels,values,unit?); Comparison(title,[{name,value}]); Table(title,columns,rows:scalar[][]) (no components in cells); Timeline(title,[{time,title,text}]); ChoiceForm(title,options,$choice); Calculator(title,$quantity,unitPrice).`;
const extraSyntax=`Form(title,options,$choice); Board(title,[{title,items:string[]}]); Calendar(title,month:"YYYY-MM",[{date,title}]); Kanban(title,columns,$items) [{id,text,status}]; Schedule(title,month:"YYYY-MM",$items) [{id,text,date}]; Diagram(title,[{id,text}],[{from,to}]). Dates: YYYY-MM-DD.`;
const direct="For one-off chat UI, emit complete independent openui-lang fenced programs; no tool. Controls are temporary. Ordinary answers stay plain. Tabs(title,labels,children) has one child per label; use Card for grouped content. InputForm(title,fields,$answers,submitLabel?) groups inputs. Form delivery follows the user's setting (send directly or add to message input).";
const inputSyntax='InputForm fields: [{id,label,type,required?,hint?,options?:string[]}]; types text,textarea,number,select,multiselect,checkbox,date (YYYY-MM-DD). $answers = {fieldId:value}; {} starts empty. Required checkbox must be true.';
export const inlineHint=[direct,syntax,extraSyntax,inputSyntax,"Persistent work is unavailable in this inline-only session."].join("\n");
export const sessionHint=[direct,syntax,"For UI kept beside the conversation (analysis, plans, iterative editing), emit exactly one complete openui-pane fenced JSON object in the final response (no render tool for normal edits). Create: {\"operation\":\"create\",\"surfaceId\":\"plan\",\"title\":\"Plan\",\"source\":\"root = ...\"}. Update the same ID: {\"operation\":\"update\",\"surfaceId\":\"plan\",\"expectedRevision\":1,\"stateEdits\":[{\"state\":\"tasks\",\"itemId\":\"t1\",\"field\":\"done\",\"value\":true}]}. Create revision is 1; each successful update increments it. Changed declarations may be supplied as source; stateEdits add uses {state,op:\"add\",item}, remove uses {state,op:\"remove\",itemId}. This is applied after response completion. Do not claim success before application. If data or revision unknown, list/read once. Catalog only for unlisted syntax."].join("\n");

export function sessionContribution(request:PluginSessionOpenRequest,tools:PluginSessionOpenRequest["tools"]) {
  if(request.background||request.purpose!=="interactive"||request.labels["interactive-ui.enabled"]==="false")return;
  const inline=isInlineOnly(request.labels,request.metadata);
  return {...request,tools:inline?request.tools:[...request.tools,...tools],appendSystemPrompt:[...(request.appendSystemPrompt??[]),inline?inlineHint:sessionHint]};
}
