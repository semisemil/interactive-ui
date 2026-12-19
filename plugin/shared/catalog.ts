import {z} from "zod";
import {createLibrary,createParser,defineComponent,generateSystemPrompt} from "./vendor/lang-core/index.mjs";
import {reactive} from "./vendor/lang-core/runtime.mjs";
import {jsonValue,type Component,type Json} from "./surface.ts";
import {bindingKey,type Binding,type UiNode} from "./program.ts";
import { isIsoDate } from "./date.ts";
import { decimalResult } from "./decimal.ts";
import { formFieldRows, formFields, answerErrors } from "./forms.ts";
import { controlNames, validControl } from "./controls.ts";
import { livePreview, previewSyntax } from "./live-preview.ts";
import { linkedDisplay, linkSyntax } from "./links.ts";
import { annotatedSchema, annotatedSyntax } from "./annotated.ts";
import { markdownSyntax, uniqueLabels } from "./markdown.ts";
import { experiences, experienceSyntax } from "./experiences.ts";
import { decisionProps, fieldLines, submissionLayout } from "./choices.ts";
const title = z.string().max(200);
const itemId = z.string().min(1).max(128);
const text = z.string().max(3000);
const todoItem = z.object({ id: itemId, text, done: z.boolean() }).strict();
const planItem = z.object({ id: itemId, text, date: z.string(), status: z.string() }).strict();
const kanbanItem = z.object({id:itemId,text,status:z.string()}).strict();
const scheduleItem = z.object({id:itemId,text,date:z.string().regex(/^\d{4}-\d{2}-\d{2}$/)}).strict();
export const itemColumns = new Map([
  ["Todo",Object.keys(todoItem.shape)],["Plan",Object.keys(planItem.shape)],
  ["Kanban",Object.keys(kanbanItem.shape)],["Schedule",Object.keys(scheduleItem.shape)],
]);
// Fixed display rows use the same order and constraints as the named form.
function displayRow(shape:Record<string,z.ZodType>) {
  const keys=Object.keys(shape);
  const [first,...rest]=Object.values(shape);
  return z.union([z.strictObject(shape),z.tuple([first,...rest])]).overwrite(row=>
    Array.isArray(row)?Object.fromEntries(keys.map((key,i)=>[key,row[i]])):row);
}
function uniqueItems(items: {id:string}[]) {
  return new Set(items.map(item => item.id)).size === items.length;
}
const choice = () => z.object({ title, options: z.array(z.string()).min(1), selected: reactive(z.string()) }).strict();
const tone = z.enum(["neutral","info","good","warn","bad"]);
const cell = z.union([z.string(),z.number(),z.boolean(),z.null()]);
const formula = z.array(jsonValue).length(3);
const label = z.string().trim().min(1).max(200);
const nonempty = z.string().trim().min(1);
const optionList = z.array(nonempty).min(1);
// Native component IDs are opaque. The projected graph checks each target and its type.
const fields = z.array(itemId).default([]);
const diagramNode = z.union([z.object({id:itemId,text,detail:text.optional()}).strict(),z.tuple([itemId,text,text.optional()])]);
const diagramEdge = z.union([z.object({from:itemId,to:itemId}).strict(),z.tuple([itemId,itemId])]);
const option = z.object({id:nonempty,title:nonempty,detail:nonempty}).strict();
const criterion = z.object({id:nonempty,title:nonempty,weight:z.number().int().min(0).max(5).default(1)}).strict();
const scoredOption = option.extend({scores:z.record(z.string(),z.number().int().min(1).max(5)).optional()});
const optionRow=z.tuple([nonempty,nonempty,nonempty]);
const scoreRow=z.tuple([nonempty,nonempty,nonempty,z.array(z.number().int().min(1).max(5)).max(4)]);
const numbers=z.array(z.number());
const kind = z.enum(["line","stacked","scatter","heatmap"]);
export const schemas = {
  ...experiences,
  AnnotatedVisual: annotatedSchema,
  RenderError: z.object({component:z.string().regex(/^[A-Za-z]+$/).max(64)}).strict(),
  Text: z.object({ text }).strict(),
  Metric: z.object({title,value:z.union([cell,formula]),note:z.string().default(""),tone:tone.default("neutral")}).strict(),
  Badge: z.object({text,tone}).strict(),
  Callout: z.object({title,text,tone}).strict(),
  Progress: z.object({title,value:z.number().min(0),max:z.number().positive()}).strict(),
  Table: z.object({title,columns:z.array(z.string()).min(1).max(20),rows:z.array(z.array(cell)).max(200),filter:z.tuple([itemId,text]).optional()}).strict(),
  Timeline: z.object({title,items:z.array(displayRow({time:z.string(),title,text}))}).strict(),
  Board: z.object({title,columns:z.array(displayRow({title,items:z.array(z.string())})).min(1).max(12)}).strict(),
  Calendar: z.object({title,month:z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),events:z.array(displayRow({date:scheduleItem.shape.date,title}))}).strict(),
  Kanban: z.object({title,columns:z.array(z.string().min(1)).min(1).max(12),items:reactive(z.array(z.union([kanbanItem,z.tuple([itemId,text,kanbanItem.shape.status])])).max(200))}).strict(),
  Schedule: z.object({title,month:z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),items:reactive(z.array(z.union([scheduleItem,z.tuple([itemId,text,scheduleItem.shape.date])])).max(200))}).strict(),
  Diagram: z.object({title,nodes:z.array(diagramNode).min(1).max(32),edges:z.array(diagramEdge).max(80)}).strict(),
  Chart: z.object({ title, labels: z.array(z.string()), values: z.array(z.union([z.number(),formula])),unit:z.string().default("") }).strict(),
  Plot: z.object({ title, kind, labels:z.array(z.union([z.string(),z.number()])).min(1),
    series:z.array(z.union([z.object({name:nonempty,values:numbers}).strict(),z.tuple([nonempty,numbers])])).min(1),unit:z.string().default("") }).strict(),
  DataView: z.object({ title,path:nonempty,x:z.string().optional(),series:z.array(nonempty).optional(),kind:kind.default("line"),filter:z.string().default("") }).strict(),
  Comparison: z.object({ title, rows: z.array(displayRow({name:z.string(),value:z.number()})) }).strict(),
  ChoiceForm: choice(),
  Form: choice(),
  InputForm: z.object({title, fields: formFieldRows, answers: reactive(z.record(z.string(), jsonValue)), submitLabel: z.string().min(1).max(100).default("Submit answers")}).strict(),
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
  CardPreview: z.object({title,body:text,inputs:fields.unwrap().length(6)}).strict(),
  CacheCost: z.object({title,requestsId:itemId,hitPctId:itemId,regularPerRequest:z.number().nonnegative(),
    cachedPerRequest:z.number().nonnegative(),unit:label}).strict(),
};
type SemanticName = keyof typeof schemas;
export const editableProps: Readonly<Partial<Record<SemanticName,string>>> = {
  ChoiceForm: "selected", Form: "selected", Todo: "items", Plan: "items", Calculator: "quantity",
  Kanban: "items", Schedule: "items",
  InputForm: "answers",
  ...Object.fromEntries(controlNames.map(name => [name,"value"])),
};

const leaves = Object.entries(schemas).map(([name, props]) =>
  defineComponent({ name, props, description: name, component: null }));
const condition = z.object({inputId:itemId,equals:cell});
const reveal = defineComponent({name:"Reveal",props:condition.extend({children:z.array(z.union(leaves.map(leaf=>leaf.ref)))}).strict(),
  description:"Show display content when an input equals a literal",component:null});
const components = [...leaves,reveal];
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
export const library = createLibrary({components:[...components,card,row,tabs,column],root:"Column"});
export const parser = createParser(library.toJSONSchema());
const authoringLibrary = library.extend({components:{remove:["RenderError"]}});
const fullInstructions = () => {
  const spec=authoringLibrary.toSpec();
  for(const [name,component] of Object.entries(spec.components))
    if(component.description===name)delete component.description;
  return generateSystemPrompt({
    library:spec,
    promptOptions:{bindings:true,toolCalls:false,editMode:true,inlineMode:false,builtinFunctions:false,
      preamble:"Use openui-lang fences. Interactive UI accepts one bare component call instead of the SDK's root = Column(...) below.",
      additionalRules:[markdownSyntax,previewSyntax,linkSyntax,
        'Row shorthand: Comparison, Timeline, Board, Calendar, Todo, Plan, Kanban and Schedule accept arrays in field order. InputForm: [id,label,type="text",required=false,options?,hint?].',
        "Bind editable properties to mutable $variables. Keep explicit ids and update only changed declarations."]},
  });
};

const signatures = [
  ["explore",markdownSyntax,experienceSyntax+" Compare: scalar values, baseline index defaults to 0. InlineExploration: expand. KnowledgeCheck: hint/check/retry.\n"+annotatedSyntax+". Existing workspace PNG/JPEG/GIF only; no hidden paths, URLs, SVG or substitutes. User loads locally and selects a point; no image bytes sent."],
  ["preview",previewSyntax,'Optional last argument: submit label. CardPreview accepts [padding,radius,gap,font,width,shadow] before submit, e.g. [16,12,8,14,320,"Soft"]. For existing controls use six IDs or $refs in the array; CacheCost also accepts two Slider IDs or $refs.'],
  ["links",linkSyntax+" Table arg4 [$select,column]. Each $ref must identify one editor; quote a component ID to disambiguate."],
  ["layout",markdownSyntax,"Column(children[]), Row(children[]), Card(title, children[]), Text(text)"],
  ["work",'Todo(title,$items) [[id,text,done?]] default false; Plan(title,$items) [[id,text,date,status]]. Pane add/remove: {"operation":"update","surfaceId":"plan","expectedRevision":1,"stateEdits":[{"state":"tasks","op":"add","item":{"id":"b","text":"Publish","done":false}},{"state":"tasks","op":"remove","itemId":"a"}]}'],
  ["charts",'Chart(title,labels:string[],values:number[],unit?), Comparison(title,[[name,value:number]]); Plot(title,kind,labels,[[name,values:number[]]],unit?). kind: "line", "stacked", "scatter" (numeric x labels) or "heatmap". Use equal lengths, distinct series names.'],
  ["forms",'ChoiceForm(title,options:string[],$selected) alias Form; $selected="" or exact option. Calculator(title,$quantity,unitPrice:number) fixes price.',previewSyntax],
  ["input",'InputForm(title,[[id,label,type="text",required=false,options?,hint?]],$a,submit?) $a={} or {id:value}. textarea/number/select/multiselect/checkbox/date. ["s","Size","select",["S","M"]]'],
  ["controls",'TextInput/TextArea/DatePicker(label,$string) date YYYY-MM-DD or "". Checkbox(label,$boolean) NumberInput(label,$number) Slider(label,$number,min,max,step?) default step 1. Select/MultiSelect(label,options,$value) option or "" / unique options or []. Shared state links controls. Button(label,fields?) [$input,...] or quoted sibling decision/form/QuickQuestions/input IDs. Example: $v="" then Column([TextArea("Note",$v),Button("Apply",[$v])])'],
  ["decisions",`QuickQuestions(prompts): unique visible questions, no count limit. Single alone; multi-select and submit with sibling decision(s)/form/Button in Column/Card/Row.
GuidedChoice(topic,[[id,title,detail]],recommendedId?,fields?): 2-5 trade-offs, unique IDs and titles. No hidden prompts or preselection. fields: input $refs or quoted input IDs.
WeightedChoice(topic,[[id,title,weight]],[[id,title,detail,[scores]]],basis,fields?): 2-4 weights 0-5. Scores 1-5 in criterion order, higher better. No evidence or incomplete scores: no ranking.
Multiple GuidedChoice/WeightedChoice/InputForm/ChoiceForm in one view share one combined submit (or bind to one Button).
\`\`\`openui-lang
Column([GuidedChoice("Plan",[["a","Basic","Cheaper"],["b","Pro","Faster"]]),QuickQuestions(["Cost?","Limits?"])])
\`\`\``],
  ["tabs",'Tabs(title,labels:string[],children[]); one child per label (use Card for a group). Tabs can be root or inside Column. Switching tabs preserves inputs.'],
  ["summary",'Metric(title,value,note?,tone?), Badge(text,tone), Callout(title,text,tone), Progress(title,value,max); tone: neutral|info|good|warn|bad'],
  ["data",'Table(title,columns:string[],rows:scalar[][]) Timeline(title,[[time,title,text]]) DataView(title,path,x?,series?,kind?,filter?): user loads workspace-relative UTF-8 .csv or .json (scalar object rows). x column, series=[numeric column names], Plot kind (default line). Share filter $state with TextInput/Select.'],
  ["organize",'Board(title,[[title,items:string[]]]), Calendar(title,month:"YYYY-MM",[[date:"YYYY-MM-DD",title]])'],
  ["planning",'Kanban(title,columns:string[],$items) [[id,text,status]] status must match a column. Schedule(title,month:"YYYY-MM",$items) [[id,text,date:"YYYY-MM-DD"]]'],
  ["diagram",'Diagram(title,[[id,text,detail?]],[[from,to]]) also accepts [{id,text,detail?}] and [{from,to}]; nodes in walkthrough order, detail explains a step.'],
];

export const catalogGroups = signatures.map(([key])=>key).join(",");

export function catalogHelp(group?: string, fallback?: string): string {
  if (group?.toLowerCase()==="full") return fullInstructions();
  const names=group?.toLowerCase().split(",").map(name=>name.trim());
  const selected=signatures.filter(([key])=>names?.includes(key));
  if(!selected.length&&fallback!==undefined)return fallback;
  const sections=new Set((selected.length?selected:signatures).flatMap(([, ...parts])=>parts));
  if(selected.length)return [...sections].join("\n");
  return [
    "OpenUI: Component(...) or root=Component(...), $state=JSON. Patch changed declarations only; keep IDs. No JS/tools. SDK: group=full.",
    ...sections,
  ].join("\n");
}

export function projectTree(root:UiNode,bindings:Map<string,Binding>,chartInputs?:ReadonlyMap<string,Record<number,string>>){
  const projection:Component[]=[];
  const visited=new Set<string>();
  function visit(node:UiNode):string {
    const {id}=node;
    if(!id || visited.has(id)) throw new Error("Missing or duplicate component ID");
    visited.add(id);
    if(node.typeName==="Column" || node.typeName==="Card" || node.typeName==="Row" || node.typeName==="Tabs" || node.typeName==="Reveal"){
      if(!Array.isArray(node.props.children)||!node.props.children.length) throw new Error("Container must have children");
      const props: Record<string, Json> = node.typeName==="Card"?{title:title.parse(node.props.title)}:{};
      if(node.typeName==="Reveal"){
        Object.assign(props,condition.parse(node.props));
        for(const child of node.props.children as UiNode[]){
          if(!Object.hasOwn(schemas,child.typeName) || Object.hasOwn(editableProps,child.typeName) ||
            ["Button","QuickQuestions","GuidedChoice","WeightedChoice"].includes(child.typeName))
            throw Error("Reveal accepts display leaves only");
        }
      }
      if(node.typeName==="Tabs") {
        props.title=title.parse(node.props.title); props.labels=z.array(z.string().min(1)).min(1).max(12).parse(node.props.labels);
        if(props.labels.length!==node.props.children.length || new Set(props.labels).size!==props.labels.length) throw Error("Tabs require unique labels and one child per label");
      }
      const entry:Component={id,type:node.typeName,props,children:[]};
      projection.push(entry);
      entry.children=node.props.children.map(child=>visit(child as UiNode));
      return id;
    }
    const type=node.typeName as SemanticName;
    const schema=schemas[type];
    if(!Object.hasOwn(schemas,type)) throw new Error("Unsupported component "+node.typeName);
    const props=node.props;
    for(const [key,binding] of node.bindings??[])bindings.set(bindingKey(id,key),binding);
    const mutable=editableProps[type];
    const binding=mutable ? bindings.get(bindingKey(id,mutable)) : undefined;
    if(mutable && !binding) throw new Error(type+"."+mutable+" must bind a mutable variable");
    const checked=schema.parse(props);
    const plain=z.record(z.string(),jsonValue).parse(checked);
    // Edits and saved state use named fields regardless of the author's notation.
    const columns=itemColumns.get(type);
    if(columns){
      const items=plain.items as Json[];
      if(items.some(Array.isArray)){
        plain.items=items.map(row=>Array.isArray(row)
          ? Object.fromEntries(columns.map((key,i)=>[key,key==="done"?row[i]??false:row[i]]))
          : row);
        binding!.field.setValue(plain.items);
      }
      if(!uniqueItems(plain.items as {id:string}[]))throw Error("Duplicate item ID in "+type);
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
      const fields=formFields.parse(plain.fields);
      plain.fields=fields;
      const errors=Object.values(answerErrors(fields,plain.answers as Record<string,Json>,false));
      if(errors.length) throw Error(errors.join("; "));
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
      plain.nodes=(plain.nodes as Json[]).map(row=>!Array.isArray(row)?row:
        {id:row[0],text:row[1],...(row.length===3?{detail:row[2]}:{})});
      plain.edges=(plain.edges as Json[]).map(row=>Array.isArray(row)?{from:row[0],to:row[1]}:row);
      const nodes=plain.nodes as {id:string}[], edges=plain.edges as {from:string;to:string}[];
      const ids=new Set(nodes.map(node=>node.id));
      if(ids.size!==nodes.length||edges.some(edge=>!ids.has(edge.from)||!ids.has(edge.to)||edge.from===edge.to))throw Error("Diagram requires unique nodes and valid distinct edge endpoints");
      if(new Set(edges.map(edge=>JSON.stringify([edge.from,edge.to]))).size!==edges.length)throw Error("Duplicate diagram edge");
    }
    if(type==="ChoiceForm"||type==="Form"){
      if(!uniqueLabels(plain.options as string[]))throw new Error("Choice options must be unique");
      if(plain.selected!=="" && !(plain.options as string[]).includes(plain.selected as string)) throw new Error("Selected choice must be an option");
    }
    if(type==="Chart"){
      if((plain.labels as string[]).length!==(plain.values as Json[]).length)throw new Error("Chart labels and values must have equal lengths");
      const inputs=chartInputs?.get(id);
      if(inputs)plain.inputs=inputs;
    }
    if(type==="Plot"){
      const series=plain.series as {name:string;values:number[]}[];
      if(new Set(series.map(s=>s.name)).size!==series.length)throw Error("Series names must be unique");
      if(series.some(s=>s.values.length!==(plain.labels as Json[]).length))throw Error("Each series needs one value per label");
    }
    if(type==="DataView" && Array.isArray(plain.series) && new Set(plain.series).size!==plain.series.length)throw Error("Data columns must be unique");
    if(type==="Table" && (plain.rows as Json[][]).some(row=>row.length!==(plain.columns as string[]).length)) throw new Error("Table rows must match the column count");
    if(type==="Calculator") plain.total=jsonValue.parse(decimalResult(["*",Number(plain.quantity),Number(plain.unitPrice)]));
    projection.push({id,...decisionProps(type,plain),editable:mutable?[mutable]:[],...(binding?{binding:binding.target}:{})});
    return id;
  }
  visit(root);
  const byId=new Map(projection.map(component=>[component.id,component]));
  const {groups,attached}=submissionLayout(byId);
  for(const component of projection){
    const {id,type,props}=component;
    if(type==="CardPreview"||type==="CacheCost")livePreview(component,byId);
    linkedDisplay(component,byId);
    if(type==="Button" && !attached.has(id))fieldLines(groups.get(id)?.fields ?? props.fields as string[],byId);
    if(type==="WeightedChoice"||type==="GuidedChoice"){
      fieldLines(props.fields as string[],byId);
      const group=groups.get(id);
      if(group?.button)fieldLines(group.fields,byId);
    }
  }
  return projection;
}
