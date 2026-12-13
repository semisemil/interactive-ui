import { z } from "zod";
import {
  autoClose, createLibrary, createParser, createStore, defineComponent,
  evaluateRoot, generateSystemPrompt, isElementNode, isReactiveAssign,
  mergeStatements, resolveStateField, split, tokenize,
  type ElementNode, type StateField, type Store, type OpenUIError,
} from "@openuidev/lang-core";
import { reactive } from "@openuidev/lang-core/runtime";
import { componentSchema, jsonValue, type Json, type StateEdit } from "./surface";
import { isIsoDate } from "./date";
import { formFields, answerErrors } from "./forms";
import { controlNames, validControl } from "./controls";
import { decisionProps, fieldLines, submissionLayout } from "./choices";
import { isolateLeaves } from "./display-recovery";

type Component = z.infer<typeof componentSchema>;
export type State = Record<string, Json>;

const title = z.string().max(200);
const itemId = z.string().min(1).max(128);
const text = z.string().max(3000);
const todoItem = z.object({ id: itemId, text, done: z.boolean() }).strict();
const planItem = z.object({ id: itemId, text, date: z.string(), status: z.string() }).strict();
const kanbanItem = z.object({id:itemId,text,status:z.string()}).strict();
const scheduleItem = z.object({id:itemId,text,date:z.string().regex(/^\d{4}-\d{2}-\d{2}$/)}).strict();
function uniqueItems(items: {id:string}[]) {
  return new Set(items.map(item => item.id)).size === items.length;
}
const choice = () => z.object({ title, options: z.array(z.string()).min(1), selected: reactive(z.string()) }).strict();
const tone = z.enum(["neutral","info","good","warn","bad"]);
const cell = z.union([z.string(),z.number(),z.boolean(),z.null()]);
const label = z.string().trim().min(1).max(200);
const nonempty = z.string().trim().min(1);
const optionList = z.array(nonempty).min(1);
const fields = z.array(z.string().regex(/^[A-Za-z_][A-Za-z0-9_]*$/)).default([]);
const option = z.object({id:nonempty,title:nonempty,detail:nonempty}).strict();
const criterion = z.object({id:nonempty,title:nonempty,weight:z.number().int().min(0).max(5).default(1)}).strict();
const scoredOption = option.extend({scores:z.record(z.string(),z.number().int().min(1).max(5)).optional()});
const optionRow=z.tuple([nonempty,nonempty,nonempty]);
const scoreRow=z.tuple([nonempty,nonempty,nonempty,z.array(z.number().int().min(1).max(5)).max(4)]);
const numbers=z.array(z.number());
const kind = z.enum(["line","stacked","scatter","heatmap"]);
const schemas = {
  RenderError: z.object({component:z.string().regex(/^[A-Za-z]+$/).max(64)}).strict(),
  Text: z.object({ text }).strict(),
  Metric: z.object({title,value:cell,note:z.string().default(""),tone:tone.default("neutral")}).strict(),
  Badge: z.object({text,tone}).strict(),
  Callout: z.object({title,text,tone}).strict(),
  Progress: z.object({title,value:z.number().min(0),max:z.number().positive()}).strict(),
  Table: z.object({title,columns:z.array(z.string()).min(1).max(20),rows:z.array(z.array(cell)).max(200)}).strict(),
  Timeline: z.object({title,items:z.array(z.object({time:z.string(),title,text}).strict())}).strict(),
  Board: z.object({title,columns:z.array(z.object({title,items:z.array(z.string())}).strict()).min(1).max(12)}).strict(),
  Calendar: z.object({title,month:z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),events:z.array(z.object({date:z.string().regex(/^\d{4}-\d{2}-\d{2}$/),title}).strict())}).strict(),
  Kanban: z.object({title,columns:z.array(z.string().min(1)).min(1).max(12),items:reactive(z.array(kanbanItem).max(200))}).strict(),
  Schedule: z.object({title,month:z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),items:reactive(z.array(scheduleItem).max(200))}).strict(),
  Diagram: z.object({title,nodes:z.array(z.object({id:itemId,text,detail:text.optional()}).strict()).min(1).max(32),edges:z.array(z.object({from:itemId,to:itemId}).strict()).max(80)}).strict(),
  Chart: z.object({ title, labels: z.array(z.string()), values: z.array(z.number()),unit:z.string().default("") }).strict(),
  Plot: z.object({ title, kind, labels:z.array(z.union([z.string(),z.number()])).min(1),
    series:z.array(z.union([z.object({name:nonempty,values:numbers}).strict(),z.tuple([nonempty,numbers])])).min(1),unit:z.string().default("") }).strict(),
  DataView: z.object({ title,path:nonempty,x:z.string().optional(),series:z.array(nonempty).optional(),kind:kind.default("line"),filter:z.string().default("") }).strict(),
  Comparison: z.object({ title, rows: z.array(z.object({ name: z.string(), value: z.number() }).strict()) }).strict(),
  ChoiceForm: choice(),
  Form: choice(),
  InputForm: z.object({title, fields: formFields, answers: reactive(z.record(z.string(), jsonValue)), submitLabel: z.string().min(1).max(100).default("Submit answers")}).strict(),
  TextInput: z.object({label,value:reactive(z.string())}).strict(),
  TextArea: z.object({label,value:reactive(z.string())}).strict(),
  DatePicker: z.object({label,value:reactive(z.string())}).strict(),
  NumberInput: z.object({label,value:reactive(z.number())}).strict(),
  Checkbox: z.object({label,value:reactive(z.boolean())}).strict(),
  Select: z.object({label,options:optionList,value:reactive(z.string())}).strict(),
  MultiSelect: z.object({label,options:optionList,value:reactive(z.array(z.string()))}).strict(),
  Slider: z.object({label,value:reactive(z.number()),min:z.number(),max:z.number(),step:z.number().positive().default(1)}).strict(),
  Button: z.object({label,fields}).strict(),
  QuickQuestions: z.object({prompts:optionList}).strict(),
  GuidedChoice: z.object({topic:nonempty,options:z.array(z.union([option,optionRow])).min(2).max(5),recommendedId:nonempty.nullish(),fields}).strict(),
  WeightedChoice: z.object({topic:nonempty,criteria:z.array(z.union([criterion,z.tuple([nonempty,nonempty,criterion.shape.weight])])).min(2).max(4),options:z.array(z.union([scoredOption,scoreRow])).min(2).max(5),basis:z.string().trim().default(""),fields}).strict(),
  Todo: z.object({ title, items: reactive(z.array(z.union([todoItem,z.tuple([itemId,text,z.boolean().optional()])]))) }).strict(),
  Plan: z.object({ title, items: reactive(z.array(z.union([planItem,z.tuple([itemId,text,z.string(),z.string()])]))) }).strict(),
  Calculator: z.object({ title, quantity: reactive(z.number()), unitPrice: z.number() }).strict(),
};
type SemanticName = keyof typeof schemas;
const editableProps: Partial<Record<SemanticName,string>> = {
  ChoiceForm: "selected", Form: "selected", Todo: "items", Plan: "items", Calculator: "quantity",
  Kanban: "items", Schedule: "items",
  InputForm: "answers",
  ...Object.fromEntries(controlNames.map(name => [name,"value"])),
};

const components = Object.entries(schemas).map(([name, props]) =>
  defineComponent({ name, props, description: name, component: null }));
const semanticChildren = z.array(z.union(components.map(component => component.ref)));
const card = defineComponent({
  name: "Card", props: z.object({title, children: semanticChildren}).strict(), description: "A titled group", component: null,
});
const row = defineComponent({name:"Row",props:z.object({children:z.array(z.union([...components.map(component=>component.ref),card.ref]))}).strict(),description:"Responsive horizontal group",component:null});
const tabs = defineComponent({name:"Tabs",props:z.object({title,labels:z.array(z.string().min(1)).min(1).max(12),children:z.array(z.union([...components.map(component=>component.ref),card.ref,row.ref])).min(1).max(12)}).strict(),description:"Tabbed content; one child per label",component:null});
const column = defineComponent({
  name: "Column", props: z.object({children: z.array(z.union([...components.map(component => component.ref),card.ref,row.ref,tabs.ref]))}).strict(),
  description: "Vertical group", component: null,
});
const library = createLibrary({components:[...components,card,row,tabs,column],root:"Column"});
const parser = createParser(library.toJSONSchema());
const authoringLibrary = library.extend({components:{remove:["RenderError"]}});
const fullInstructions = () => generateSystemPrompt({
  library:authoringLibrary.toSpec(),
  promptOptions:{bindings:true,toolCalls:false,editMode:true,inlineMode:false,builtinFunctions:false,
    additionalRules:["Root may be one component or a Column.", "Bind editable properties to mutable $variables. Keep explicit ids and update only changed declarations."]},
});

const signatures = [
  ["layout","Column(children[]), Row(children[]), Card(title, children[]), Text(text)"],
  ["work",'Todo(title,$items) [[id,text,done?]] default false; Plan(title,$items) [[id,text,date,status]]. Pane add/remove: {"operation":"update","surfaceId":"plan","expectedRevision":1,"stateEdits":[{"state":"tasks","op":"add","item":{"id":"b","text":"Publish","done":false}},{"state":"tasks","op":"remove","itemId":"a"}]}'],
  ["charts",'Chart(title,labels:string[],values:number[],unit?), Comparison(title,rows:[{name,value:number}]); Plot(title,kind,labels,[[name,values:number[]]],unit?). kind: "line", "stacked", "scatter" (numeric x labels) or "heatmap". Use equal lengths, distinct series names.'],
  ["forms",'ChoiceForm(title,options:string[],$selected) alias Form; $selected="" or exact option. Calculator(title,$quantity,unitPrice:number)'],
  ["input",'InputForm(title,fields:[{id,label,type,required?,hint?,options?:string[]}],$answers,submitLabel?); types: text,textarea,number,select,multiselect,checkbox,date. $answers = {fieldId:value}; empty {} allowed until submit.'],
  ["controls",'TextInput/TextArea/DatePicker(label,$string) date YYYY-MM-DD or "". Checkbox(label,$boolean) NumberInput(label,$number) Slider(label,$number,min,max,step?) default step 1. Select/MultiSelect(label,options,$value) option or "" / unique options or []. Shared state links controls. Button(label,fields?) input IDs or sibling decision/QuickQuestions/input IDs. Example: note=TextArea("Note",$v) then root=Column([note,Button("Apply",["note"])])'],
  ["decisions",`QuickQuestions(prompts): unique visible questions, no count limit. Single alone; multi-select and submit with one sibling decision/form/Button in Column/Card/Row.
GuidedChoice(topic,[[id,title,detail]],recommendedId?,fields?): 2-5 trade-offs, unique IDs and titles. No hidden prompts or preselection. fields: named input IDs only.
WeightedChoice(topic,[[id,title,weight]],[[id,title,detail,[scores]]],basis,fields?): 2-4 weights 0-5. Scores 1-5 in criterion order, higher better. No evidence or incomplete scores: no ranking.
\`\`\`openui-lang
root=Column([GuidedChoice("Plan",[["a","Basic","Cheaper"],["b","Pro","Faster"]]),QuickQuestions(["Cost?","Limits?"])])
\`\`\``],
  ["tabs",'Tabs(title,labels:string[],children[]); one child per label (use Card for a group). Tabs can be root or inside Column. Switching tabs preserves inputs.'],
  ["summary",'Metric(title,value,note?,tone?), Badge(text,tone), Callout(title,text,tone), Progress(title,value,max); tone: neutral|info|good|warn|bad'],
  ["data",'Table(title,columns:string[],rows:scalar[][]) Timeline(title,[{time,title,text}]) DataView(title,path,x?,series?,kind?,filter?): user loads workspace-relative UTF-8 .csv or .json (scalar object rows). x column, series=[numeric column names], Plot kind (default line). Share filter $state with TextInput/Select.'],
  ["organize",'Board(title,columns:[{title,items:string[]}]), Calendar(title,month:"YYYY-MM",events:[{date:"YYYY-MM-DD",title}])'],
  ["planning",'Kanban(title,columns:string[],$items), Schedule(title,month:"YYYY-MM",$items); Kanban items: [{id,text,status}] (status must match a column); Schedule items: [{id,text,date:"YYYY-MM-DD"}]'],
  ["diagram",'Diagram(title,nodes:[{id,text,detail?}],edges:[{from,to}]); nodes in walkthrough order, detail explains a step.'],
];

export function catalogHelp(group?: string): string {
  if (group?.toLowerCase()==="full") return fullInstructions();
  const names=group?.toLowerCase().split(",").map(name=>name.trim());
  const selected=signatures.filter(([key])=>names?.includes(key));
  if(selected.length)return selected.map(([,description])=>description).join("\n");
  return [
    "OpenUI: root=Component(...), $state=JSON. Patch changed declarations only; keep IDs. No JS/tools. SDK: group=full.",
    ...signatures.map(([,description])=>description),
  ].join("\n");
}

export type Program = {source: string; dataModel: State};
export function readDeclarations(program:Program,names?:readonly string[]) {
  const statements=split(tokenize(program.source));
  const ids=new Set(statements.map(statement=>statement.id));
  const requested=new Set((names??statements.map(statement=>statement.id)).map(name=>!ids.has(name)&&!name.startsWith("$")&&ids.has("$"+name)?"$"+name:name));
  const found=new Set(statements.filter(statement=>requested.has(statement.id)).map(statement=>statement.id));
  const missing=[...requested].filter(name=>!found.has(name));
  if(missing.length)throw Error("Unknown declarations: "+missing.join(", "));

  const source=statements.filter(statement=>requested.has(statement.id)).flatMap(statement=>{
    if(statement.id.startsWith("$")&&Object.hasOwn(program.dataModel,statement.id)){
      return [statement.id+" = "+JSON.stringify(program.dataModel[statement.id])];
    }
    return [program.source.slice(statement.start,statement.end).trim()];
  }).join("\n");
  return {source};
}
type Binding = {field:StateField; target:string};
type Evaluated = {components:Component[]; dataModel:State; bindings:Map<string,Binding>;store:Store};

function bindingKey(componentId:string, prop:string): string {
  return JSON.stringify([componentId,prop]);
}
function asState(value:unknown): State {
  return z.record(z.string(),jsonValue).parse(value);
}
function cleanSource(raw:string):string {
  const source=raw.trim();
  const fenced=source.match(/^```(?:openui-lang)?[ \t]*\r?\n([\s\S]*?)\r?\n```$/);
  return fenced ? fenced[1] : source;
}
function statementIds(source:string): string[] {
  return split(tokenize(source)).map(statement=>statement.id);
}

function evaluate(program:Program): Evaluated {
  const parsed=parser.parse(program.source);
  const {incomplete,unresolved,orphaned,errors}=parsed.meta;
  const problems=errors.map(error=>error.message);
  if(incomplete) problems.push("Incomplete OpenUI source");
  if(unresolved.length) problems.push("Unresolved references: "+unresolved.join(", "));
  if(orphaned.length) problems.push("Unreachable statements: "+orphaned.join(", "));
  if(parsed.queryStatements.length || parsed.mutationStatements.length) problems.push("Tool calls are not supported");
  if(problems.length) throw new Error(problems.join("; "));
  const store=createStore();
  const bindings=new Map<string,Binding>();
  const projection:Component[]=[];
  const visited=new Set<string>();
  store.initialize(parsed.stateDeclarations,program.dataModel);
  const ctx={
    getState:(name:string)=>store.get(name),resolveRef:()=>undefined,
    reportError:(message:string)=>problems.push(message),
  };
  try {
    const runtimeErrors:OpenUIError[]=[];
    const evaluated=evaluateRoot(parsed,{ctx,library,store,errors:runtimeErrors});
    function visit(node:ElementNode):string {
      if(!isElementNode(node)) throw new Error("Invalid reachable component");
      const id=node.componentId??node.statementId;
      if(!id || visited.has(id)) throw new Error("Missing or duplicate component ID");
      visited.add(id);
      if(node.typeName==="Column" || node.typeName==="Card" || node.typeName==="Row" || node.typeName==="Tabs"){
        if(!Array.isArray(node.props.children)||!node.props.children.length) throw new Error("Container must have children");
        const props: Record<string, Json> = node.typeName==="Card"?{title:title.parse(node.props.title)}:{};
        if(node.typeName==="Tabs") {
          props.title=title.parse(node.props.title); props.labels=z.array(z.string().min(1)).min(1).max(12).parse(node.props.labels);
          if(props.labels.length!==node.props.children.length || new Set(props.labels).size!==props.labels.length) throw Error("Tabs require unique labels and one child per label");
        }
        const entry:Component={id,type:node.typeName,props,children:[]};
        projection.push(entry);
        entry.children=node.props.children.map(child=>visit(child as ElementNode));
        return id;
      }
      const type=node.typeName as SemanticName;
      const schema=schemas[type];
      if(!schema) throw new Error("Unsupported component "+node.typeName);
      const props:Record<string,unknown>={};
      for(const [key,value] of Object.entries(node.props)){
        if(isReactiveAssign(value)){
          const field=resolveStateField(key,value,store,ctx,()=>undefined,()=>{});
          if(!field.isReactive) throw new Error("Invalid binding for "+key);
          props[key]=field.value;
          bindings.set(bindingKey(id,key),{field,target:value.target});
        }else props[key]=value;
      }
      const mutable=editableProps[type];
      const binding=mutable ? bindings.get(bindingKey(id,mutable)) : undefined;
      if(mutable && !binding) throw new Error(type+"."+mutable+" must bind a mutable variable");
      const checked=schema.parse(props);
      const plain=z.record(z.string(),jsonValue).parse(checked);
      // Expand positional rows once at the boundary. Item edits and reads use stable, named fields.
      if(type==="Todo"||type==="Plan"){
        const items=plain.items as Json[];
        if(items.some(Array.isArray)){
          plain.items=items.map(row=>!Array.isArray(row)?row:type==="Todo"
            ? {id:row[0],text:row[1],done:row[2]??false}
            : {id:row[0],text:row[1],date:row[2],status:row[3]});
          binding!.field.setValue(plain.items);
        }
      }
      if(type==="Plot")plain.series=(plain.series as Json[]).map(row=>Array.isArray(row)?{name:row[0],values:row[1]}:row);
      if(type==="GuidedChoice"||type==="WeightedChoice"){
        if(type==="WeightedChoice")plain.criteria=(plain.criteria as Json[]).map(row=>Array.isArray(row)?{id:row[0],title:row[1],weight:row[2]}:row);
        plain.options=(plain.options as Json[]).map(row=>{
          if(!Array.isArray(row))return row;
          const [id,title,detail,scores]=row;
          if(!Array.isArray(scores))return {id,title,detail};
          const criteria=plain.criteria as {id:string}[];
          if(scores.length!==criteria.length)throw Error("Expected one score per criterion");
          return {id,title,detail,scores:Object.fromEntries(criteria.map((c,i)=>[c.id,scores[i]]))};
        });
      }
      if(mutable==="value" && !validControl(type,plain))throw Error("Invalid "+type+" value or options for "+plain.label);
      if(type==="InputForm") {
        const errors=Object.values(answerErrors(formFields.parse(plain.fields),plain.answers as Record<string,Json>,false));
        if(errors.length) throw Error(errors.join("; "));
      }
      if(type==="Todo" || type==="Plan" || type==="Kanban" || type==="Schedule"){
        const rows=plain.items as {id:string}[];
        if(!uniqueItems(rows)) throw new Error("Duplicate item ID in "+type);
      }
      if(type==="Kanban"){
        const columns=plain.columns as string[];
        if(new Set(columns).size!==columns.length)throw Error("Duplicate Kanban column");
        if((plain.items as {status:string}[]).some(item=>!columns.includes(item.status)))throw Error("Kanban item status must match a column");
      }
      if(type==="Schedule"){
        if((plain.items as {date:string}[]).some(item=>!isIsoDate(item.date)))throw Error("Invalid schedule date");
      }
      if(type==="Diagram"){
        const nodes=plain.nodes as {id:string}[], edges=plain.edges as {from:string;to:string}[];
        const ids=new Set(nodes.map(node=>node.id));
        if(ids.size!==nodes.length||edges.some(edge=>!ids.has(edge.from)||!ids.has(edge.to)||edge.from===edge.to))throw Error("Diagram requires unique nodes and valid distinct edge endpoints");
        if(new Set(edges.map(edge=>JSON.stringify([edge.from,edge.to]))).size!==edges.length)throw Error("Duplicate diagram edge");
      }
      if(type==="ChoiceForm"||type==="Form"){
        if(plain.selected!=="" && !(plain.options as string[]).includes(plain.selected as string)) throw new Error("Selected choice must be an option");
      }
      if(type==="Chart" && (plain.labels as string[]).length!==(plain.values as number[]).length) throw new Error("Chart labels and values must have equal lengths");
      if(type==="Plot"){
        const series=plain.series as {name:string;values:number[]}[];
        if(new Set(series.map(s=>s.name)).size!==series.length)throw Error("Series names must be unique");
        if(series.some(s=>s.values.length!==(plain.labels as Json[]).length))throw Error("Each series needs one value per label");
      }
      if(type==="DataView" && Array.isArray(plain.series) && new Set(plain.series).size!==plain.series.length)throw Error("Data columns must be unique");
      if(type==="Table" && (plain.rows as Json[][]).some(row=>row.length!==(plain.columns as string[]).length)) throw new Error("Table rows must match the column count");
      if(type==="Calculator") plain.total=jsonValue.parse(Number(plain.quantity)*Number(plain.unitPrice));
      projection.push({id,...decisionProps(type,plain),editable:mutable?[mutable]:[],...(binding?{binding:binding.target}:{})});
      return id;
    }
    if(!evaluated) throw new Error("No evaluated root");
    visit(evaluated);
    const byId=new Map(projection.map(component=>[component.id,component]));
    const {groups,attached}=submissionLayout(byId);
    for(const {id,type,props} of projection){
      if(type==="Button" && !attached.has(id))fieldLines(groups.get(id)?.fields ?? props.fields as string[],byId);
      if(type==="WeightedChoice"||type==="GuidedChoice"){
        fieldLines(props.fields as string[],byId);
        const group=groups.get(id);
        if(group?.button)fieldLines(group.fields,byId);
      }
    }
    problems.push(...runtimeErrors.map(error=>error.message));
    if(problems.length) throw new Error(problems.join("; "));
    return {components:projection,dataModel:asState(store.getSnapshot()),bindings,store};
  }catch(error){store.dispose();throw error;}
}

export function project(program:Program): {components:Component[];dataModel:State} {
  const {components,dataModel,store}=evaluate(program);
  store.dispose();
  return {components,dataModel};
}

export function applyProgram(previous:Program|undefined,raw:string):Program {
  const patch=cleanSource(raw);
  if(!patch || autoClose(patch).wasIncomplete) throw new Error("Empty or incomplete OpenUI source");
  const statements=split(tokenize(patch));
  let end=0;
  for(const statement of statements){
    if(statement.start===undefined||statement.end===undefined) throw new Error("Missing statement source offsets");
    if(patch.slice(end,statement.start).trim()) throw new Error("Unparsed text outside OpenUI statements");
    end=statement.end;
  }
  if(patch.slice(end).trim() || !statements.length) throw new Error("No valid OpenUI statements in source");
  const source=mergeStatements(previous?.source??"",patch);
  if(!source) throw new Error("Empty OpenUI program");
  const nextIds=new Set(statementIds(source));
  const oldIds=new Set(statementIds(previous?.source??""));
  const dataModel=structuredClone(previous?.dataModel??{});
  for(const {id} of statements){
    if(!nextIds.has(id) && !oldIds.has(id)) throw new Error("Unreachable new statement: "+id);
    if(id.startsWith("$")) delete dataModel[id];
  }
  const normalized=project({source,dataModel});
  return {source,dataModel:normalized.dataModel};
}

// Never recover an edit: a partial update would overwrite previously good work.
export function applyDisplay(raw:string):Program {
  try { return applyProgram(undefined,raw); }
  catch (original) {
    const source=cleanSource(raw);
    try {
      const parsed=parser.parse(source);
      if(!parsed.queryStatements.length && !parsed.mutationStatements.length) {
        const isolated=isolateLeaves(source,name=>name!=="RenderError"&&Object.hasOwn(schemas,name),candidate=>applyProgram(undefined,candidate));
        if(isolated)return applyProgram(undefined,isolated);
      }
    } catch { /* Report the original diagnostic, not a probe failure. */ }
    throw original;
  }
}

export function boundValue(program:Program,componentId:string,prop:string) {
  const evaluated=evaluate(program);
  const binding=evaluated.bindings.get(bindingKey(componentId,prop));
  const component=evaluated.components.find(item=>item.id===componentId);
  try {
    if(!binding || !component?.editable?.includes(prop)) throw new Error("Property is not writable");
    return {value:jsonValue.parse(binding.field.value),target:binding.target};
  }finally{evaluated.store.dispose();}
}

export function changeValue(program:Program,componentId:string,prop:string,value:Json):Program {
  const evaluated=evaluate(program);
  const binding=evaluated.bindings.get(bindingKey(componentId,prop));
  const component=evaluated.components.find(item=>item.id===componentId);
  try {
    if(!binding || !component?.editable?.includes(prop)) throw new Error("Property is not writable");
    binding.field.setValue(value);
    const dataModel=asState(evaluated.store.getSnapshot());
    const target=project({source:program.source,dataModel});
    return {source:program.source,dataModel:target.dataModel};
  }finally{evaluated.store.dispose();}
}






function stateName(name:string):string {
  return name.startsWith("$")?name:"$"+name;
}

export function patchState(program:Program,edits:readonly StateEdit[]):Program {
  const dataModel=structuredClone(program.dataModel);
  for(const edit of edits){
    const target=stateName(edit.state);
    const list=dataModel[target];
    if(!Object.hasOwn(dataModel,target)||!Array.isArray(list))throw Error("Unknown item state "+target);
    const op=edit.op??(edit.item!==undefined&&edit.itemId===undefined&&edit.field===undefined?"add":"set");
    if(op==="add"){
      if(!edit.item||edit.itemId!==undefined||edit.field!==undefined||edit.value!==undefined)throw Error("State add edit requires item");
      dataModel[target]=[...list,edit.item];
    }else if(op==="remove"){
      if(!edit.itemId||edit.field!==undefined||edit.value!==undefined||edit.item!==undefined)throw Error("State remove edit requires itemId");
      const next=list.filter(item=>!(item&&typeof item==="object"&&!Array.isArray(item)&&item.id===edit.itemId));
      if(next.length===list.length)throw Error("Unknown item "+edit.itemId);
      dataModel[target]=next;
    }else{
      const {itemId,field,value}=edit;
      if(!itemId||!field||value===undefined||edit.item!==undefined)throw Error("State set edit requires itemId, field, and value");
      let found=false;
      dataModel[target]=list.map(item=>{
        if(!item||typeof item!=="object"||Array.isArray(item)||item.id!==itemId)return item;
        if(found||!Object.hasOwn(item,field))throw Error("Invalid item field "+field);
        found=true;
        return {...item,[field]:value};
      });
      if(!found)throw Error("Unknown item "+itemId);
    }
  }
  return {source:program.source,dataModel:project({source:program.source,dataModel}).dataModel};
}
