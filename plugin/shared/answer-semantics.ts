import {imageMaxSide,imagePath} from "./image.ts";
import {z} from "zod";
import {jsonValue,type Json} from "./surface.ts";
import type {AnswerNode} from "./answer.ts";
import {answerTag,componentName,answerNodes,viewsOf,type RenderNode} from "./answer-tree.ts";
import {isIsoDate} from "./date.ts";
import {recordId as itemId, recordText as text, month, recordColumns, recordItems} from "./records.ts";
import { formFieldRows, formFields, answerErrors } from "./forms.ts";
import { controlNames, validControl } from "./controls.ts";
import { bindCoordinates,checkGrid,trackMark } from "./coordinates.ts";
import { checkSpans, packing, type Part, type Span } from "./placement.ts";
import {drawing,drawingSources,type Drawing} from "./drawing.ts";
import { checkTranslation,isMarkTrack,measureMarks, markGroup, sceneRanges, sceneValues, type Ranges, type Values } from "./scene.ts";
import { checkScene,sceneTransition } from "./scene-events.ts";
import { sceneRules,type SceneEvent } from "./scene-wire.ts";
import {projectDrawing} from "./geometry.ts";
import { pathsOverlap,writeTarget } from "./model-path.ts";
import { displayInput } from "./links.ts";
import {displayValue} from "./number-format.ts";
import {plainText,textLimit,uniqueLabels} from "./markdown.ts";
import { editableArrays,playback,playbackSpeeds,stateReference } from "./play.ts";
import { sampleTree,sampleStyle } from "./sample.ts";
import { decisionProps, fieldLines, isQuestionForm, submissionLayout } from "./choices.ts";
export const title = z.string().max(200).default("");
const todoItem = z.object({ id: itemId, text, done: z.boolean() }).strict();
const planItem = z.object({ id: itemId, text, date: z.string(), status: z.string() }).strict();
const kanbanItem = z.object({id:itemId,text,status:z.string()}).strict();
const scheduleItem = z.object({id:itemId,text,date:z.string().regex(/^\d{4}-\d{2}-\d{2}$/)}).strict();
export const itemColumns = new Map([
  ["Todo",Object.keys(todoItem.shape)],["Plan",Object.keys(planItem.shape)],
  ["Kanban",Object.keys(kanbanItem.shape)],["Schedule",Object.keys(scheduleItem.shape)],
]);
// Always accumulate the complete column, even if a client is filtering its
// cards. A range is a projection of order and values, not another saved list.
function boardTotals(props:Record<string,Json>){
  const {axis,sizes,limit,unit,notes}=props.quick as {axis?:boolean;sizes?:Record<string,number>;limit?:number;unit?:string;notes?:Record<string,string>};
  const items=props.items as Part[];
  const ids=new Set(items.map(item=>item.id));
  if(notes&&Object.keys(notes).some(id=>!ids.has(id)))throw Error("Unknown Kanban item in notes");
  if(axis && (!sizes || !limit || Object.values(sizes).some(size=>!size)))
    throw Error("A scaled Kanban needs a positive limit and positive item sizes");
  if(!sizes){
    if(limit!==undefined||unit!==undefined)throw Error("Kanban unit or limit needs item sizes");
    return;
  }
  if(Object.keys(sizes).length!==ids.size||items.some(item=>!Object.hasOwn(sizes,item.id)))
    throw Error("Kanban needs a size for every item, keyed by ID");
  Object.assign(props,packing(props.columns as string[],items,sizes));
}

function uniqueItems(items: {id:string}[]) {
  return new Set(items.map(item => item.id)).size === items.length;
}
const choice = () => z.object({ title, options: z.array(z.string()).min(1), selected: z.string() }).strict();
const tone = z.enum(["neutral","info","good","warn","bad"]);
const cell = z.union([z.string(),z.number(),z.boolean(),z.null()]);
const formula = z.array(jsonValue).min(2).max(4);
const displayRows=z.array(z.array(z.union([cell,formula]))).max(200);
const label = z.string().trim().min(1).max(200);
const nonempty = z.string().trim().min(1);
const optionList = z.array(nonempty).min(1);
// Native component IDs are opaque. The projected graph checks each target and its type.
const fields = z.array(itemId).default([]);
const diagramNode = z.union([z.object({id:itemId,text,detail:text.optional()}).strict(),z.tuple([itemId,text,text.optional()])]);
const gate=z.union([z.boolean(),z.strictObject({$:itemId})]);
const diagramEdge=z.union([z.strictObject({from:itemId,to:itemId,open:gate.optional()}),z.tuple([itemId,itemId,gate.optional()])]);
const option = z.object({id:nonempty,title:nonempty,detail:nonempty}).strict();
const criterion = z.object({id:nonempty,title:nonempty,weight:z.number().int().min(0).max(5).default(1)}).strict();
const scoredOption = option.extend({scores:z.record(z.string(),z.number().int().min(1).max(5)).optional()});
const optionRow=z.tuple([nonempty,nonempty,nonempty]);
const criteria=z.array(z.union([criterion,z.tuple([nonempty,nonempty,criterion.shape.weight])])).min(2).max(4);
const basis=z.string().trim().default("");
const scoreRow=z.tuple([nonempty,nonempty,nonempty,z.array(z.number().int().min(1).max(5)).max(4)]);
const numbers=z.array(z.number());
const liveNumber=z.union([formula,stateReference,z.strictObject({$:itemId})]);
const coordinate=z.union([z.number(),liveNumber]);
const focus=z.union([stateReference,z.strictObject({$:itemId})]);
const eventLabels=z.strictObject({at:z.array(z.union([z.string().max(100),z.number()])).max(128)});
const seriesData=z.union([numbers,coordinate,eventLabels]);
const plotOptions=z.strictObject({
  rule:z.number().optional(),focus:z.strictObject({$:itemId}).optional(),
  flows:z.array(z.tuple([label,label,coordinate])).min(1).max(32).optional(),
});
const gridSize=z.number().int().min(1).max(16);
const cellPosition=z.tuple([gridSize,gridSize]);
const gridWindow=z.strictObject({window:cellPosition,marks:z.array(cellPosition).max(256)});
const stateFields=z.record(z.string(),jsonValue);
export const playViews=new Set(["Text","Metric","Chart","Sample","Swatch","Diagram","Plot","Track","Drawing"]);
export const sceneViews=new Set(["Drawing","Track","Text","Metric","Swatch","Chart"]);
const kind = z.enum(["line","stacked","scatter","heatmap"]);
// Read-only signatures for stored documents. Keep original binding names
// (especially scalar selected drafts) out of the public authoring library.
export const savedCalls={
  Schedule: z.object({title,month,items:z.array(z.union([scheduleItem,z.tuple([itemId,text,scheduleItem.shape.date])])).max(200)}).strict(),
  ChoiceForm: choice(),
  Form: choice(),
  QuickQuestions: z.object({prompts:optionList}).strict(),
  WeightedChoice: z.object({topic:nonempty,criteria,options:z.array(z.union([scoredOption,scoreRow])).min(2).max(5),basis,fields}).strict(),
  Todo: z.object({ title, items: z.array(z.union([todoItem,z.tuple([itemId,text,z.boolean().optional()])])) }).strict(),
  Plan: z.object({ title, items: z.array(z.union([planItem,z.tuple([itemId,text,z.string(),z.string()])])) }).strict(),
};
export const schemas = {
  Drawing:drawing,
  Scene:z.strictObject({title:label,values:sceneValues,ranges:sceneRanges,
    mode:z.enum(["live","apply"]).default("live"),rules:sceneRules.optional()}),
  Play:z.strictObject({playback,title:label,initial:stateFields,next:z.union([stateFields,z.array(jsonValue)])}),
  Swatch:z.strictObject({title,rgb:z.tuple([coordinate,coordinate,coordinate])}),
  Sample:z.strictObject({markup:z.string().min(1).max(8192),styles:stateFields}),
  RenderError: z.object({failedComponent:z.string().regex(/^[A-Za-z]+$/).max(64)}).strict(),
  Text: z.object({text:z.union([z.string().max(textLimit),formula])}).strict(),
  Metric: z.object({title,value:z.union([cell,formula]),note:z.string().default(""),tone:tone.default("neutral")}).strict(),
  Table: z.object({title,columns:z.union([z.array(z.string()).min(1).max(20),recordColumns]),rows:z.array(z.union([z.array(jsonValue),z.record(z.string(),cell)])).max(200),filter:z.tuple([itemId,text]).optional()}).strict(),
  Kanban: z.object({title,columns:z.array(z.string().min(1)).min(1).max(12),items:z.array(z.union([kanbanItem,z.tuple([itemId,text,kanbanItem.shape.status])])).max(200),
    quick:z.strictObject({filter:z.boolean().optional(),order:z.boolean().optional(),axis:z.boolean().optional(),notes:z.record(z.string(),text).optional(),
      sizes:z.record(itemId,z.number().nonnegative()).optional(),limit:z.number().nonnegative().optional(),unit:z.string().max(32).optional()}).optional()}).strict(),
  Diagram: z.object({title,nodes:z.array(diagramNode).min(1).max(32),edges:z.array(diagramEdge).max(80),
    focus:z.union([focus,z.strictObject({source:itemId})]).optional()}).strict(),
  Chart: z.object({ title, labels: z.array(z.string()), values: z.array(z.union([z.number(),z.boolean(),formula,stateReference])),unit:z.string().default("") }).strict(),
  Plot: z.strictObject({title,kind:z.union([kind,z.literal("bar"),z.enum(["events","units"])]),
    labels:z.union([z.array(z.union([z.string(),z.number()])).min(1),stateReference]),
    series:z.array(z.union([z.strictObject({name:nonempty,values:seriesData}),z.tuple([nonempty,seriesData])])).min(1),
    unit:z.string().default(""),options:plotOptions.optional()}),
  Track:z.strictObject({title:z.union([title,z.tuple([z.literal("if"),jsonValue,jsonValue,jsonValue])]),min:z.number(),max:z.number(),mark:z.union([
    markGroup,
    z.strictObject({at:coordinate,dir:coordinate.optional(),via:coordinate.nullish()}),
    z.strictObject({from:coordinate,to:coordinate}),
    z.strictObject({step:z.number().positive(),unit:z.string().max(32).optional()}),
  ]),spans:z.array(z.tuple([itemId,text.regex(/\S/),z.number(),z.number()])).min(1).max(32).optional()}),
  DataView: z.object({ title,path:nonempty,x:z.string().optional(),series:z.array(nonempty).optional(),kind:kind.default("line"),filter:z.string().default("") }).strict(),
  InputForm: z.object({title, fields: formFieldRows, answers: z.record(z.string(), jsonValue), submitLabel: z.string().min(1).max(100).default("Submit answers")}).strict(),
  TextInput: z.object({label,value:z.string()}).strict(),
  TextArea: z.strictObject({label,value:z.string(),lineLimit:z.number().int().positive().max(100000).optional()}),
  Grid:z.strictObject({label,value:z.union([z.array(cellPosition).max(256),cellPosition]),rows:gridSize,cols:gridSize,
    transforms:z.union([z.array(z.tuple([coordinate,coordinate])).max(8),gridWindow]).optional(),counts:z.enum(["empty","selected"]).optional()}),
  DatePicker: z.object({label,value:z.string()}).strict(),
  NumberInput: z.object({label,value:z.union([z.number(),z.literal("")],{error:"Expected a number or empty string"})}).strict(),
  Checkbox: z.object({label,value:z.boolean()}).strict(),
  Select: z.object({label,options:optionList,value:z.string()}).strict(),
  MultiSelect: z.object({label,options:optionList,value:z.array(z.string())}).strict(),
  Slider: z.object({label,value:z.number(),min:z.number(),max:z.number(),step:z.number().positive().default(1)}).strict(),
  Button: z.object({label:z.union([label,optionList]),fields}).strict(),
  GuidedChoice: z.object({topic:nonempty,options:z.array(z.union([scoredOption,optionRow,scoreRow])).min(2).max(5),recommendedId:z.union([nonempty,z.strictObject({criteria,basis})]).nullish(),fields}).strict(),
};
const stepStatus=z.enum(["pending","active","done","warn","bad"]);
const stepDetail=z.string().max(2000);
const stepItem=z.union([
  z.object({title:label,detail:stepDetail.optional(),status:stepStatus.optional()}).strict(),
  z.tuple([label]),
  z.tuple([label,stepDetail]),
  z.tuple([label,stepDetail,stepStatus]),
]);
const detailsProps=z.object({title:label,open:z.boolean().default(false)}).strict();
const inputOptions=z.array(z.union([nonempty,z.tuple([nonempty,nonempty])])).min(1);
// Answer JSX-only leaf schemas kept out of exported `schemas` so legacy
// `catalog.ts` (`leaves`/`parser`) and `engine.ts` (`isolateLeaves`) stay untouched.
const answerSchemas={
  Select:schemas.Select.extend({options:inputOptions}),
  MultiSelect:schemas.MultiSelect.extend({options:inputOptions}),
  Image:z.strictObject({path:imagePath,alt:nonempty}),
  Steps:z.object({title,items:z.array(stepItem).min(1).max(24),current:z.number().int().nonnegative().optional()}).strict(),
};
const readerSchemas={...schemas,...savedCalls,...answerSchemas};
const renderedPlay=schemas.Play.omit({next:true});
const tabLabels=z.array(z.string().min(1)).min(1);
const sampledPlot=schemas.Plot.extend({labels:z.union([z.string(),z.number()])});
const visitedDiagram=schemas.Diagram.extend({focus:z.string().optional()});
const mermaidDiagram=z.strictObject({title,mermaid:z.string().regex(/\S/),details:z.strictObject({
  nodes:z.record(itemId,text).optional(),messages:z.array(text).optional(),
}).optional()});
const renderedSample=schemas.Sample.extend({markup:z.string().max(16384)});
type SemanticName = keyof typeof readerSchemas;
const editableProps: Readonly<Partial<Record<SemanticName,string>>> = {
  ChoiceForm: "selected", Form: "selected", Todo: "items", Plan: "items",
  Kanban: "items", Schedule: "items",
  InputForm: "answers", Play:"playback", Scene:"values",
  ...Object.fromEntries(controlNames.map(name => [name,"value"])),
};

// The original Track point and interval are display-only, including in Play.
export function editableProp(type:string, props:Record<string,unknown>) {
  if(type==="Table" && props.columns && typeof props.columns==="object" && "edit" in props.columns)return "rows";
  if(type==="Calculator")return "quantity";
  if(type==="Track")return props.spans!==undefined ? "spans" : undefined;
  if(type==="Steps")return "onChange" in props && props.onChange!==undefined ? "current" : undefined;
  return Object.hasOwn(editableProps,type) ? editableProps[type as SemanticName] : undefined;
}

export const condition = z.object({inputId:itemId,equals:cell});
export function checkSceneRead(target:string,formPaths:string[]){
  if(formPaths.some(form=>pathsOverlap(form,target)))throw Error("A Scene with rules cannot read a private form: "+target);
}

const callback = z.custom(value => typeof value === "function").optional();
const shapeCoordinate = z.number().min(-1e6).max(1e6);
const shapeId = z.union([z.string(),z.number()]).optional();
const identity = {key:shapeId, id:shapeId};
const rect = z.strictObject({
  ...identity, x:shapeCoordinate, y:shapeCoordinate, width:shapeCoordinate.positive(), height:shapeCoordinate.positive(),
  fill:z.string().optional(), stroke:z.string().optional(), label:nonempty.optional(), onClick:callback,
});
const overlays = {
  rect,
  circle:z.strictObject({
    ...identity, cx:shapeCoordinate, cy:shapeCoordinate, r:shapeCoordinate.nonnegative(),
    fill:z.string().optional(), label:nonempty.optional(), onClick:callback, onDrag:callback, onDrop:callback,
  }),
  line:z.strictObject({
    ...identity, x1:shapeCoordinate, y1:shapeCoordinate, x2:shapeCoordinate, y2:shapeCoordinate, stroke:z.string().optional(),
  }),
  label:z.strictObject({...identity, x:shapeCoordinate, y:shapeCoordinate, color:z.string().optional()}),
};
const axis = z.number().min(1).max(imageMaxSide).optional();
const background = z.strictObject({src:imagePath, width:axis, height:axis, label:nonempty.optional(), onClick:callback})
  .refine(p => (p.width === undefined) === (p.height === undefined), "Supply both drawing dimensions or neither");

function checkShapes(node: AnswerNode, jsx: boolean) {
  const { id, key, ...props } = node.props;
  const backed = "src" in props;
  if (backed) {
    if (!jsx) throw Error("Image backgrounds require JSX");
    background.parse(props);
  }
  for (const child of node.children) {
    const tag = typeof child === "string" ? "" : child.tag.toLowerCase();
    if (typeof child === "string" || !Object.hasOwn(overlays,tag)) {
      if (backed) throw Error("Expected a drawing shape");
      continue;
    }
    child.tag = tag;
    if (!backed && tag !== "rect") continue;
    if (child.tag === "rect" && (!jsx || "parts" in props || "layers" in props)) throw Error("Expected a JSX rectangle leaf");
    if (child.children.some(item => child.tag !== "label" || typeof item !== "string")) throw Error("Invalid shape children");
    overlays[child.tag as keyof typeof overlays].parse(child.props);
  }
}

// Only the controls emitted inline by definitionPlan may bypass normal view validation.
// User declarations can supply an owner property, but not the compiler's node role.
function ownedControl(child:AnswerNode, owner:string, scene:boolean, inRow=false):boolean {
  const {tag,props,children}=child;
  if(child.styleRole!=="Chart" || props.owner!==owner || !child.id?.startsWith(owner+":"))return false;
  if(tag==="row" && !inRow && props.command===undefined)
    return children.length>0 && children.every(c=>typeof c!=="string" && ownedControl(c,owner,scene,true));
  if(children.length)return false;
  const command=props.command;
  if(inRow){
    if(tag==="select")return command===(scene?"axis":"speed");
    const buttons=scene?["command","stepDown","stepUp","cancel","apply","undo"]:["first","previous","play","next"];
    return tag==="button" && typeof command==="string" && buttons.includes(command);
  }
  if(scene)return tag==="text" && command==="message";
  return tag==="snapshot" && command===undefined || tag==="input" && command==="arrays" ||
    tag==="metric" && command==="detail" || tag==="slider" && command==="position";
}

// Resolve and validate semantic primitives on each answer snapshot. The wire
// view is derived from these very nodes; it never provides an execution path.
export function normalizeAnswer(root:AnswerNode,model:Record<string,Json>,formPaths:string[]|undefined,render:(state:Record<string,Json>)=>AnswerNode,jsx:boolean,reservedIds:ReadonlySet<string>){
  // Keep existing paths unless an explicit ID claims one. Escaped IDs have no
  // dots, so they cannot collide with another parent's generated child paths.
  function generatedId(path:string,key?:unknown){
    if(key!==undefined)path=path.slice(0,path.lastIndexOf(".")+1)+"key:"+key;
    if(!reservedIds.has(path))return path;
    let id="auto:"+path.replaceAll("%","%25").replaceAll(".","%2E");
    while(reservedIds.has(id))id="~"+id;
    return id;
  }
  function visit(node:AnswerNode,path:string,scenePath?:string) {
    const {id:authorId,key,disabled:off,samples,visits,actions,...props}=node.props;
    const id=node.id??(authorId!=null?String(authorId):generatedId(path,key));
    node.id=id;
    if(props.owner!==undefined||props.command!==undefined)throw Error("Reserved answer binding");
    let name=componentName(node.tag);
    if(name==="Column" && props.title!==undefined)name="Card";
    else if(name==="Column" && props.row)name="Row";
    if(name==="TextInput" && typeof props.type==="string"){
      const inputs=new Map([["text","TextInput"],["textarea","TextArea"],["number","NumberInput"],["date","DatePicker"],
        ["checkbox","Checkbox"],["select","Select"],["multiselect","MultiSelect"]]);
      const type=inputs.get(props.type);
      if(!type)throw Error("Unknown input type");
      name=type;
      delete props.type;
    }
    node.tag=answerTag(name);
    function descendants(views?:Set<string>) {
      node.children=node.children.map((child,index)=>{
        if(typeof child==="string")return {tag:"text",id:generatedId(id+"."+index),props:{text:child,literal:true},children:[child]};
        const type=componentName(child.tag);
        if(views && child.props.owner===id){
          if(jsx || !ownedControl(child,id,!!node.scope))throw Error("Reserved answer binding");
          return child;
        }
        if(views && (!views.has(type)||editableProp(type,child.props)))throw Error(name+" accepts display views only");
        if(name==="Reveal" && (editableProp(type,child.props)||["Button","GuidedChoice"].includes(type)))throw Error("Reveal accepts display leaves only");
        // Repeated expressions can share a value but not an occurrence ID.
        const instance={...child,props:{...child.props}};
        visit(instance,id+"."+index,node.scope?node.binding:undefined);
        return instance;
      });
    }
    if(node.scope || node.frames || node.playError){
      const field=node.scope??"playback";
      const binding=node.targets?.[field];
      const change=props.onChange;
      if(!binding||typeof change!=="function")throw Error("Expected a bound state transition");
      const views=node.children.filter(child=>typeof child!=="string"&&child.props.owner!==id);
      if(views.length>16)throw Error("Expected up to 16 views");
      delete props.onChange;
      if(node.scope){
        if(!views.length)throw Error("Scene needs views");
        if(actions!==undefined && props.mode===undefined)throw Error("Scene rules need live or apply mode");
        node.props={...schemas.Scene.parse(props),...(actions?{actions}:{})};
      }else node.props=renderedPlay.parse(props);
      node.props.onChange=change;
      node.tag="box";
      node.binding=binding;
      node.editable=[field];
      descendants(node.scope?sceneViews:playViews);
      return;
    }
    if(["Column","Card","Row","Tabs","Reveal","Details"].includes(name)){
      if(name==="Card")node.props.title=title.parse(props.title??"");
      if(name==="Reveal")condition.parse(props);
      if(name==="Details"){
        const parsed=detailsProps.parse(props);
        if(!node.children.length)throw Error("Details requires at least one child");
        node.props={...parsed,...(authorId!==undefined?{id:authorId}:{}),...(key!==undefined?{key}:{})};
      }
      if(name==="Tabs"){
        node.props.title=title.parse(props.title??"");
        const labels=tabLabels.parse(props.labels);
        if(labels.length!==node.children.length || new Set(labels).size!==labels.length)throw Error("Tabs require unique labels and one child per label");
      }
      descendants();
      return;
    }
    // Text and table cells can display the missing-value mark in place.
    // A numeric renderer must not coerce it to zero or keep a prior plot.
    const missing=node.missing;
    if(name==="Image" && (!jsx || node.children.length))throw Error("Expected a JSX image leaf");
    if(name==="Diagram" && ("mermaid" in props || !("nodes" in props && "edges" in props))){
      const source=typeof props.mermaid==="string"?props.mermaid:"";
      const parsed=mermaidDiagram.safeParse(props);
      const invalid=!parsed.success || visits!==undefined || missing?.has("mermaid");
      node.props=invalid || source.length>10000
        ? {title:typeof props.title==="string"?props.title:"",mermaid:source.slice(0,10000),diagramError:invalid?"invalid-input":"limit"}
        : parsed.data;
      if(authorId!==undefined)node.props.id=authorId;
      if(key!==undefined)node.props.key=key;
      if(scenePath && node.targets)node.readBindings=node.targets;
      return;
    }
    if(missing && ["Image","Chart","Plot","Swatch","Sample","Track","Diagram","Drawing"].includes(name) &&
      [...missing].some(field=>!["title","label","unit","note"].includes(field))){
      const title=typeof props.title==="string"?props.title:typeof props.label==="string"?props.label:"";
      const text=title?title+": \u2014":"\u2014";
      node.tag="text";
      node.props={title,text,literal:true,unavailable:true,failedComponent:name};
      if(authorId!==undefined)node.props.id=authorId;
      node.children=[text];
      return;
    }
    if(name==="Image"){
      const {id,key,...attributes}=node.props;
      Object.assign(node.props,answerSchemas.Image.parse(attributes));
      return;
    }
    if(name==="Drawing")checkShapes(node,jsx);
    if(name==="Text" && props.text===undefined){
      node.props.text=node.children.filter(child=>typeof child==="string").join("");
      node.props.literal=true;
      return;
    }
    if(name==="Button" && (typeof props.onClick==="function" || props.label===undefined && props.fields===undefined)){
      node.props.label??=node.children.join("");
      return;
    }
    if(name==="Math"||name==="Bar"||name==="Unsupported"||name==="Drawing"&&!props.parts)return;
    if(name==="Plot" && props.kind==="grouped-bar")props.kind="bar";
    if(name==="Table" && typeof props.fields==="string"){
      props.columns={...(Array.isArray(props.columns)?{headers:props.columns}:{}),edit:props.fields.trim().split(/\s+/).filter(Boolean)};
      delete props.fields;
    }
    const type=name as SemanticName;
    const schema=readerSchemas[type];
    if(!Object.hasOwn(readerSchemas,type))throw Error("Unsupported component "+name);
    const mutable=editableProp(type,props);
    let change=props.onChange;
    if(type==="Table" && mutable){
      const target=node.targets?.rows;
      if(!target)throw Error("Editable table needs rows={state.rows} referencing the original list, not a literal or computed copy");
      if(change===undefined)change=(rows:Json)=>({[target]:rows});
    }
    delete props.onChange;
    const binding=mutable && typeof change==="function" ? node.targets?.[mutable]??"#"+id : undefined;
    if(mutable && mutable!=="value" && (!binding || binding.startsWith("#")))throw Error(type+"."+mutable+" must bind a mutable variable");
    if(type==="InputForm" && binding && Object.hasOwn(model,binding))props.answers=model[binding];
    if(type==="Slider"){
      props.min??=0;props.max??=100;props.step??=1;
    }
    if(mutable==="value")props.label??=id;
    if(type==="Text" && (typeof props.text==="number" || typeof props.text==="boolean"))props.text=displayValue(props.text);
    const cells=type==="Grid"&&Array.isArray(props.transforms)&&props.transforms.length===Number(props.rows)*Number(props.cols)&&Array.isArray(props.transforms[0]?.[0])?props.transforms:undefined;
    if(cells)delete props.transforms;
    const filterAll=props.filterAll;
    delete props.filterAll;
    const checked=type==="Plot" && samples ? sampledPlot.parse(props) :
      type==="Diagram"&&visits?visitedDiagram.parse(props):
      type==="Metric" && "max" in props ? props : type==="Sample"
      ? renderedSample.parse(props)
      : schema.parse(props);
    const plain=stateFields.parse(checked);
    if(typeof filterAll==="string")plain.filterAll=filterAll;
    if(cells)plain.cells=cells as Json;
    if(samples)plain.samples=samples as Json;
    if(visits)plain.visits=visits as Json;
    if(actions)plain.actions=actions as Json;
    if(type==="Sample"){
      plain.tree=sampleTree(String(plain.markup));
      delete plain.markup;
      for(const [name,expr] of Object.entries(plain.styles as Record<string,Json>)){
        sampleStyle(name,typeof expr==="string"&&!expr.startsWith("@")||typeof expr==="number"?expr:0);
      }
    }
    // Headerless lists use named records; labeled tables retain their row order.
    const columns=itemColumns.get(type);
    let projectedType:string=type;
    let prop=mutable;
    if(type==="Table" && mutable){
      if(plain.filter)throw Error("Editable records cannot use a display filter");
      const columns=recordColumns.parse(plain.columns);
      plain.items=recordItems(columns,plain.rows);
      delete plain.rows;
      if(node.targets?.columns)throw Error("Expected a literal editable schema");
      prop="items";
    }else if(type==="Table"){
      const rows=displayRows.parse(plain.rows);
      if(rows.some(row=>row.length!==(plain.columns as string[]).length))throw Error("Table rows must match the column count");
    }
    if(columns){
      const items=plain.items as Json[];
      if(items.some(Array.isArray)){
        plain.items=items.map(row=>Array.isArray(row)
          ? Object.fromEntries(columns.map((key,i)=>[key,key==="done"?row[i]??false:row[i]]))
          : row);
      }
      if(!uniqueItems(plain.items as {id:string}[]))throw Error("Duplicate item ID in "+type);
      if(type!=="Kanban"){
        projectedType="Table";
        plain.columns={edit:columns.slice(2),...(plain.month?{month:plain.month}:{})};
      }
      if(type==="Schedule" && (plain.items as {date:string}[]).some(item=>!isIsoDate(item.date)))
        throw Error("Invalid schedule date");
    }
    if(type==="Steps"){
      plain.items=(plain.items as Json[]).map(row=>Array.isArray(row)
        ? {title:row[0],...(row[1]!==undefined?{detail:row[1]}:{}),...(row[2]!==undefined?{status:row[2]}:{})}
        : row);
      const items=plain.items as Json[];
      if(plain.current!==undefined && Number(plain.current)>=items.length)throw Error("Steps current index out of range");
    }
    if(type==="Plot")plain.series=(plain.series as Json[]).map(row=>Array.isArray(row)?{name:row[0],values:row[1]}:row);
    if(type==="QuickQuestions" || type==="Button" && Array.isArray(plain.label)){
      if((plain.fields as string[]|undefined)?.length)throw Error("Follow-up prompts cannot include fields");
      projectedType="Button";
      plain.prompts??=plain.label;
      delete plain.label;
      plain.fields=[];
    }
    if(type==="GuidedChoice"||type==="WeightedChoice"){
      projectedType="GuidedChoice";
      if(plain.recommendedId && typeof plain.recommendedId==="object"){
        Object.assign(plain,plain.recommendedId);
        delete plain.recommendedId;
      }
      if(plain.criteria)plain.criteria=(plain.criteria as Json[]).map(row=>Array.isArray(row)?{id:row[0],title:row[1],weight:row[2]}:row);
      plain.options=(plain.options as Json[]).map(row=>{
        if(!Array.isArray(row))return row;
        const [id,title,detail,scores]=row;
        if(!Array.isArray(scores))return {id,title,detail};
        const criteria=plain.criteria as {id:string}[];
        if(!criteria || scores.length>criteria.length || type==="WeightedChoice" && scores.length!==criteria.length)throw Error("Expected one score per criterion");
        return {id,title,detail,scores:Object.fromEntries(criteria.slice(0,scores.length).map((c,i)=>[c.id,scores[i]]))};
      });
    }
    if(mutable==="value" && !validControl(type,plain) && !(type==="Slider"&&plain.min===plain.max&&plain.min===plain.value))throw Error("Invalid "+type+" value or options for "+plain.label);
    if(type==="Track"){
      const {step}=plain.mark as Record<string,Json>;
      if((step!==undefined)!==(plain.spans!==undefined))throw Error("An editable Track needs step and bound spans together");
      if(typeof step==="number")checkSpans(plain.spans as Span[],Number(plain.min),Number(plain.max),step);
    }
    if(type==="Grid")checkGrid(plain);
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
      if(plain.quick)boardTotals(plain);
    }
    if(type==="Diagram"){
      plain.nodes=(plain.nodes as Json[]).map(row=>!Array.isArray(row)?row:
        {id:row[0],text:row[1],...(row.length===3?{detail:row[2]}:{})});
      plain.edges=(plain.edges as Json[]).map(row=>Array.isArray(row)?{from:row[0],to:row[1],...(row.length>2?{open:row[2]}:{})}:row);
      const nodes=plain.nodes as {id:string}[], edges=plain.edges as {from:string;to:string}[];
      const ids=new Set(nodes.map(node=>node.id));
      if(ids.size!==nodes.length||edges.some(edge=>!ids.has(edge.from)||!ids.has(edge.to)||edge.from===edge.to))throw Error("Diagram requires unique nodes and valid distinct edge endpoints");
      const source=(plain.focus as {source?:string}|undefined)?.source;
      if(source!==undefined){
        if(!ids.has(source))throw Error("Unknown diagram source");
      }else{
        if(edges.some(edge=>"open" in edge))throw Error("Switched links need a diagram source");
        if(new Set(edges.map(edge=>JSON.stringify([edge.from,edge.to]))).size!==edges.length)throw Error("Duplicate diagram edge");
      }
    }
    if(type==="ChoiceForm"||type==="Form"){
      projectedType="InputForm";
      if(!uniqueLabels(plain.options as string[]))throw new Error("Choice options must be unique");
      if(plain.selected!=="" && !(plain.options as string[]).includes(plain.selected as string)) throw new Error("Selected choice must be an option");
    }
    if(type==="Chart"){
      if((plain.labels as string[]).length!==(plain.values as Json[]).length)throw new Error("Chart labels and values must have equal lengths");
    }
    const inputs=node.cells;
    if(inputs)plain.inputs=inputs;
    if(type==="Plot"){
      const series=plain.series as {name:string}[];
      if(new Set(series.map(s=>s.name)).size!==series.length)throw Error("Series names must be unique");
    }
    if(type==="DataView" && Array.isArray(plain.series) && new Set(plain.series).size!==plain.series.length)throw Error("Data columns must be unique");
    const result=decisionProps(projectedType,plain);
    node.tag=answerTag(result.type);
    node.props=result.props;
    if(authorId!==undefined)node.props.id=authorId;
    if(key!==undefined)node.props.key=key;
    if(off!==undefined)node.props.disabled=off;
    if(mutable==="value"&&!binding)node.props.disabled=true;
    if(binding && prop){
      node.binding=binding;
      node.props.onChange=change;
      node.editable=[prop];
      if(type==="NumberInput" && node.targets?.quantity)node.editable.push("quantity");
    }else node.editable=[];
    if(scenePath){
      if(node.targets)node.readBindings=node.targets;
    }
  }
  visit(root,"root");
  const byId=answerNodes(root);
  const elements=[...byId.values()];
  const {groups,attached}=submissionLayout(byId);
  const input=displayInput(byId);
  const owners=new Map<string,Values>();
  for(const node of elements){
    const {id,props}=node;
    if(props.owner!==undefined){
      if(props.command)bindCommand(node,byId.get(props.owner)!);
      continue;
    }
    const type=componentName(node.tag);
    if((node.frames||node.playError) && node.inputs?.length && node.binding){
      const cursor=props.playback as Record<string,Json>;
      for(const control of elements){
        if(!control.binding || !node.inputs.some(input=>byId.get(input)?.binding===control.binding))continue;
        const source=control;
        const change=source.props.onChange;
        if(typeof change!=="function")continue;
        source.props.onChange=(value:Json)=>{
          const patch=change(value);
          if(cursor.position && value!==control.props.value){
            const path=node.binding!,key=path.split("/")[0];
            if(!Object.hasOwn(patch,key))patch[key]=model[key];
            writeTarget(patch,path,{...cursor,position:0});
          }
          return patch;
        };
      }
    }
    if(node.scope){
      if(props.actions && elements.some(other=>other!==node && other.binding && pathsOverlap(node.binding!,other.binding)))
        throw Error("A Scene needs an exclusive binding: "+node.binding);
      const views=viewsOf(node);
      checkScene(node,views);
      const update=node.props.onChange;
      if(typeof update!=="function")throw Error("A Scene needs a values handler");
      const state=props.values as Values;
      const preview=(values:Values)=>{
        if(values===state)return views;
        const updated=answerNodes(render({...model,...update(values)}));
        return views.map(view=>updated.get(view.id)!);
      };
      node.preview=preview;
      if(props.actions){
        node.props.onEvent=(event:SceneEvent,prior:Values=state)=>{
          const before=preview(prior);
          const next=sceneTransition(node,before,prior,event,node.dispatch!);
          checkTranslation(preview(next),prior,next,true,before);
          return update(next);
        };
        delete node.props.onChange;
      }else{
        node.props.onChange=(values:Values)=>{
          checkTranslation(views,state,values);
          return update(values);
        };
      }
      const inputs=new Set<string>();
      for(const view of views){
        owners.set(view.id,state);
        for(const input of view.inputs??[])inputs.add(input);
      }
      if(props.actions && inputs.size){
        formPaths??=elements.filter(isQuestionForm).map(c=>c.binding!);
        for(const input of inputs)checkSceneRead(byId.get(input)!.binding!,formPaths);
        node.sceneInputs=[...inputs];
      }
    }
    const fields=owners.get(id);
    if(type==="Drawing" && props.parts){
      if(!fields&&!drawingSources(props as Drawing).next().done)throw Error("Drawing handles and targets require a Scene");
      props.layers=projectDrawing<Json>(props as Drawing,coordinate=>{
        const value=coordinate&&typeof coordinate==="object"&&!Array.isArray(coordinate)?coordinate.value:coordinate;
        if(typeof value!=="number")throw Error("Expected a numeric drawing coordinate");
        return value;
      }).layers;
    }
    if(type==="Track"&&!props.spans){
      if(Number(props.min)>=Number(props.max))throw Error("Track needs an increasing range");
      if(isMarkTrack(props)){
        if(!fields&&props.mark.marks.some(mark=>mark.drag||mark.id))throw Error("Draggable marks require a Scene");
        props.measured=measureMarks(props);
      }else trackMark(props);
    }
    if(type==="Text"&&!props.literal)node.children=[String(props.text)];
    if(type==="Reveal")props.hidden=input(props.inputId,["Checkbox","Select","Slider","NumberInput"])!==props.equals;
    if(type==="Table"&&Array.isArray(props.filter)){
      const [target,column]=props.filter,selected=input(target,["Select"]);
      const index=(props.columns as string[]).findIndex(name=>plainText(name)===plainText(String(column)));
      if(index<0)throw Error("Missing filter column: "+column);
      if(selected&&selected!==props.filterAll)props.rows=(props.rows as Json[][]).filter(row=>
        plainText(displayValue(row[index]))===plainText(String(selected))||String(row[index])===selected);
    }
    if(type==="Metric"&&typeof props.max==="number"&&typeof props.value==="number")
      props.note=Math.min(100,Math.round(props.value/props.max*100))+"%";
    if(type==="Swatch")props.rgb=(props.rgb as number[]).map(n=>Math.round(n));
    if(type==="Diagram"||type==="Plot")Object.assign(props,bindCoordinates(node,input).props);
    if(type==="Button" && Array.isArray(props.fields) && !attached.has(id))fieldLines(groups.get(id)?.fields ?? props.fields as string[],byId);
    if(type==="GuidedChoice"){
      fieldLines(props.fields as string[],byId);
      const group=groups.get(id);
      if(group?.button)fieldLines(group.fields,byId);
    }
  }
}

// Bind the declared action to the current snapshot. A host supplies transient
// gesture state and persistence, never the formula for a state transition.
function bindCommand(node:RenderNode,owner:RenderNode){
  const {props}=node;
  const {command,field}=props;
  const target=owner.id;
  if(owner.scope){
    if(command==="command"){
      props.event={on:"action",target:props.target};
      props.onClick=(prior?:Values)=>owner.props.onEvent(props.event,prior);
    }else if(command==="axis"){
      props.onChange=(value:string)=>({target,command,value});
    }else if(node.tag==="button"){
      props.onClick=()=>({target,command});
    }
    return;
  }
  const state=owner.props.playback as z.infer<typeof playback>;
  const last=Math.max(0,(owner.frames?.length??1)-1);
  const at=Math.min(state.position??0,last);
  const update=(patch:Partial<typeof state>)=>owner.props.onChange({...state,...patch});
  const move=(position:number)=>{
    if(!Number.isInteger(position)||position<0||position>last)throw Error("Invalid frame");
    return update({position});
  };
  switch(command){
    case "position":
      Object.assign(props,{min:1,max:last+1,step:1,value:at+1,disabled:!last,onChange:(value:number)=>move(value-1)});
      break;
    case "first":case "previous":case "next":{
      const destination=command==="next"?at+1:command==="first"?0:at-1;
      props.disabled=destination<0 || destination>last || destination===at;
      props.onClick=()=>move(Math.max(0,Math.min(last,destination)));
      break;
    }
    case "play":
      props.disabled=!last;
      props.onClick=(playing=false)=>({$play:!playing,$owner:target});
      break;
    case "speed":
      props.options=playbackSpeeds.map(speed=>speed+"×");
      props.value=(state.speed??1)+"×";
      props.onChange=(value:string)=>{
        const speed=playbackSpeeds[props.options.indexOf(value)];
        if(!speed)throw Error("Invalid playback speed");
        return update({speed});
      };
      break;
    case "arrays":{
      const values=editableArrays(owner.props.initial).find(([name])=>name===field)?.[1];
      if(!values){props.hidden=true;break;}
      props.value=state.edits?.[field]??values.join(",");
      props.onChange=(text:string)=>update({edits:{...state.edits,[field]:text},position:0});
      break;
    }
  }
}
