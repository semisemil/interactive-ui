import {z} from "zod";
import {createLibrary,createParser,defineComponent} from "./vendor/lang-core/index.mjs";
import {reactive} from "./vendor/lang-core/runtime.mjs";
import {jsonValue,type Component,type Json} from "./surface.ts";
import {bindingKey,type Binding,type UiNode} from "./program.ts";
import {isIsoDate} from "./date.ts";
import {recordId as itemId, recordText as text, month, recordColumns, recordItems} from "./records.ts";
import { formFieldRows, formFields, answerErrors } from "./forms.ts";
import { controlNames, validControl } from "./controls.ts";
import { historical,historicalReader,historicalViews } from "./legacy.ts";
import { authoring, paneCreate, sceneViewNames } from "./authoring.ts";
import { checkGrid } from "./coordinates.ts";
import { checkSpans, packing, type Part, type Span } from "./placement.ts";
import {drawing,drawingSources,type Drawing} from "./drawing.ts";
import { isMarkTrack, markGroup, sceneRanges, sceneValues, type Ranges, type Values } from "./scene.ts";
import { checkScene } from "./scene-events.ts";
import { sceneRules } from "./scene-wire.ts";
import { pathsOverlap } from "./model-path.ts";
import { checkSceneViews, linkedDisplay } from "./links.ts";
import { markdownSyntax, textLimit, uniqueLabels } from "./markdown.ts";
import { initialPlayState,playback,playInputs,stateReference } from "./play.ts";
import { sampleTree,sampleStyle } from "./sample.ts";
import { decisionProps, fieldLines, isQuestionForm, submissionLayout } from "./choices.ts";
const title = z.string().max(200);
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
const choice = () => z.object({ title, options: z.array(z.string()).min(1), selected: reactive(z.string()) }).strict();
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
const playViews=new Set(["Text","Metric","Chart","Sample","Swatch","Diagram","Plot","Track","Drawing"]);
const sceneViews=new Set<string>(sceneViewNames);
const kind = z.enum(["line","stacked","scatter","heatmap"]);
// Read-only signatures for stored documents. Keep original binding names
// (especially scalar selected drafts) out of the public authoring library.
const savedCalls={
  Schedule: z.object({title,month,items:reactive(z.array(z.union([scheduleItem,z.tuple([itemId,text,scheduleItem.shape.date])])).max(200))}).strict(),
  ChoiceForm: choice(),
  Form: choice(),
  QuickQuestions: z.object({prompts:optionList}).strict(),
  WeightedChoice: z.object({topic:nonempty,criteria,options:z.array(z.union([scoredOption,scoreRow])).min(2).max(5),basis,fields}).strict(),
  Todo: z.object({ title, items: reactive(z.array(z.union([todoItem,z.tuple([itemId,text,z.boolean().optional()])]))) }).strict(),
  Plan: z.object({ title, items: reactive(z.array(z.union([planItem,z.tuple([itemId,text,z.string(),z.string()])]))) }).strict(),
};
export const schemas = {
  Drawing:drawing,
  Scene:z.strictObject({title:label,values:reactive(sceneValues),ranges:sceneRanges,
    mode:z.enum(["live","apply"]).default("live"),rules:sceneRules.optional()}),
  Play:z.strictObject({playback:reactive(playback),title:label,initial:stateFields,next:z.union([stateFields,z.array(jsonValue)])}),
  Swatch:z.strictObject({title,rgb:z.tuple([coordinate,coordinate,coordinate])}),
  Sample:z.strictObject({markup:z.string().min(1).max(8192),styles:stateFields}),
  RenderError: z.object({failedComponent:z.string().regex(/^[A-Za-z]+$/).max(64)}).strict(),
  Text: z.object({text:z.union([z.string().max(textLimit),formula])}).strict(),
  Metric: z.object({title,value:z.union([cell,formula]),note:z.string().default(""),tone:tone.default("neutral")}).strict(),
  Table: z.object({title,columns:z.union([z.array(z.string()).min(1).max(20),recordColumns]),rows:reactive(z.array(z.union([z.array(jsonValue),z.record(z.string(),cell)])).max(200)),filter:z.tuple([itemId,text]).optional()}).strict(),
  Kanban: z.object({title,columns:z.array(z.string().min(1)).min(1).max(12),items:reactive(z.array(z.union([kanbanItem,z.tuple([itemId,text,kanbanItem.shape.status])])).max(200)),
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
  ]),spans:reactive(z.array(z.tuple([itemId,text.regex(/\S/),z.number(),z.number()])).min(1).max(32).optional())}),
  DataView: z.object({ title,path:nonempty,x:z.string().optional(),series:z.array(nonempty).optional(),kind:kind.default("line"),filter:z.string().default("") }).strict(),
  InputForm: z.object({title, fields: formFieldRows, answers: reactive(z.record(z.string(), jsonValue)), submitLabel: z.string().min(1).max(100).default("Submit answers")}).strict(),
  TextInput: z.object({label,value:reactive(z.string())}).strict(),
  TextArea: z.strictObject({label,value:reactive(z.string()),lineLimit:z.number().int().positive().max(100000).optional()}),
  Grid:z.strictObject({label,value:reactive(z.union([z.array(cellPosition).max(256),cellPosition])),rows:gridSize,cols:gridSize,
    transforms:z.union([z.array(z.tuple([coordinate,coordinate])).max(8),gridWindow]).optional(),counts:z.enum(["empty","selected"]).optional()}),
  DatePicker: z.object({label,value:reactive(z.string())}).strict(),
  NumberInput: z.object({label,value:reactive(z.number())}).strict(),
  Checkbox: z.object({label,value:reactive(z.boolean())}).strict(),
  Select: z.object({label,options:optionList,value:reactive(z.string())}).strict(),
  MultiSelect: z.object({label,options:optionList,value:reactive(z.array(z.string()))}).strict(),
  Slider: z.object({label,value:reactive(z.number()),min:z.number(),max:z.number(),step:z.number().positive().default(1)}).strict(),
  Button: z.object({label:z.union([label,optionList]),fields}).strict(),
  GuidedChoice: z.object({topic:nonempty,options:z.array(z.union([scoredOption,optionRow,scoreRow])).min(2).max(5),recommendedId:z.union([nonempty,z.strictObject({criteria,basis})]).nullish(),fields}).strict(),
};
const readerSchemas={...schemas,...savedCalls};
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
  return Object.hasOwn(editableProps,type) ? editableProps[type as SemanticName] : undefined;
}

const leaves = Object.entries(schemas).filter(([name])=>name!=="Play" && name!=="Scene").map(([name, props]) =>
  defineComponent({ name, props, description: name, component: null }));
const play=defineComponent({
  name:"Play",description:"Replay state changes in linked displays",component:null,
  props:schemas.Play.extend({children:z.array(z.union(leaves.filter(leaf=>playViews.has(leaf.name)).map(leaf=>leaf.ref))).max(16).optional()}),
});
const scene = defineComponent({
  name:"Scene",description:"Edit local numbers by gestures or local actions",component:null,
  props:schemas.Scene.omit({mode:true,rules:true}).extend({
    children:z.array(z.union(leaves.filter(leaf=>sceneViews.has(leaf.name)).map(leaf=>leaf.ref))).min(1).max(16),
    mode:schemas.Scene.shape.mode,
    rules:schemas.Scene.shape.rules,
  }),
});
const condition = z.object({inputId:itemId,equals:cell});
const reveal = defineComponent({name:"Reveal",props:condition.extend({children:z.array(z.union(leaves.map(leaf=>leaf.ref)))}).strict(),
  description:"Show display content when an input equals a literal",component:null});
const components = [...leaves,reveal,play,scene];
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
const definitions = [...components,card,row,tabs,column];
export const library = createLibrary({components:definitions,root:"Column"});
export const parser = createParser(library.toJSONSchema());
const oldDefinitions=Object.entries({...historical,...savedCalls}).map(([name,props])=>defineComponent({name,props,description:name,component:null}));
export const readerLibrary=createLibrary({components:[...definitions,...oldDefinitions],root:"Column"});
export const readerParser=createParser(readerLibrary.toJSONSchema());

// SDK signatures complement the compact reference. Don't emit unfiltered
// child unions, internal playback state, or schema alternatives that depend
// on a second switch (e.g. a bar plot or a draggable mark).
function fullInstructions(disabled:readonly string[]) {
  const {on,scene,reveal}=authoring(disabled);
  const overrides:Record<string,string> = {
    Column:"Column(children: component[])", Row:"Row(children: component[])",
    Card:"Card(title: string, children: component[])", Tabs:"Tabs(title: string, labels: string[], children: component[])",
    Button:"Button(label: string, fields?: string[]) or Button(prompts: string[])",
    Play:"Play(title: string, initial: object, next: object | array, views?: component[])",
    Table:"Table(title: string, columns: string[] | {edit:string[],statuses?:string[],month?:string}, rows: array"+
      (on("Select")?", filter?: [input,column]":"")+")",
  };
  // These have more precise switch-aware descriptions in the groups below.
  const detailed=new Set(["RenderError","Scene","Reveal","Plot","Diagram","Track","Drawing"]);
  const typed=Object.entries(library.toSpec().components)
    .filter(([name])=>!disabled.includes(name) && !detailed.has(name))
    .map(([name,{signature}])=>overrides[name]??signature);
  return [
    "Use positional arguments in order. ? marks optional values. Bind $binding properties to mutable $variables. For streaming, declare root first; forward references are allowed. To remove a child, patch its parent.",
    ...typed,
    scene && "Scene(title,$s={x:[init,min,max,step?]},views,mode?,rules?)",
    reveal && "Reveal(input,equals,children: display[])",
  ].filter(Boolean).join("\n");
}

const example=(source:string)=>'```openui-lang\n'+source+'\n```';

const inputExamples={
  text:'Input("Name",$name="")',
  number:'Input("Seats",$n=2)',
  checkbox:'Input("Ready",$ready=false)',
  date:'Input("Due",$due="","date")',
  textarea:'Input("Notes",$note="","textarea",3)',
  select:'Input("Size",$size="S",["S","M"])',
  multiselect:'Input("Tags",$tags=[],["A","B"])',
};

function signatures(disabled:readonly string[]) {
  const {on,call,names,types,table,kanban,plot,grid,track,scene,drawing,play,sample,diagram,reveal,swatch}=authoring(disabled);
  const markdown=on("Text") ? markdownSyntax : on("Table") && markdownSyntax.replace("Text/cells","Cells");
  const shared=names("GuidedChoice","InputForm");
  const inputs=[
    types.length>0 && "Input(label,$v,type?,options?) standalone types: "+types.join(", ")+
      ". Infer once from the literal initial value, or specify a quoted type. Set options as an array for choices. An editable $v=JSON may be inline or a separate declaration.",
    ...types.map(type=>example(inputExamples[type])),
  ];
  const forms=[
    on("InputForm") && 'InputForm(title,[[id,label,type="text",required=false,options?,hint?]],$a,submit?) $a={} or {id:value}. Field types: text, textarea, number, select, multiselect, checkbox, date. Answers are private until submitted.',
    on("InputForm") && example('InputForm("Pick",[["size","Size","select",true,["S","M"]]],$a={})'),
  ];
  const rgb=swatch && "Swatch(title,[r,g,b]) channels 0–255.";
  const metric=on("Metric") && "Metric(title,value,note?,tone?) tone: neutral|info|good|warn|bad";
  const links=[
    "Live math: +-*/% < <= == != >= > && || ! ?: min max abs floor ceil round. Each $ref must identify one editor; quote a component ID to disambiguate. Keep titles literal. round(value,places?) defaults to zero decimal places.",
    on("Checkbox") && "Checkbox bool=0/1.",
    metric,
    reveal && "Reveal($v,equals,[display leaves]) reads "+names("Checkbox","Select","NumberInput","Slider")+".",
    rgb,
    on("Column") && on("Slider") && on("Select") && table && example('$x=2\n$m="A"\nn=($m=="A"?2:3)*$x\nColumn([Select("Mode",["A","B"],$m),Slider("Level",$x,1,5),Table("Result",["Load","State"],[[n,n>8?"High":"OK"]])])'),
    on("Column") && on("Slider") && metric && example('Column([Slider("N",$n=2,1,5),Metric("Double",$n*2)])'),
  ];
  const views=[...playViews].filter(name=>!disabled.includes(name));
  const playHelp=play && 'Play(title,initial,next,views?) external $inputs, @key and @step from 0. '+
    (views.length?'Views: '+views.join('/')+'. Keep controls outside. ':'')+
    'Up to 512 steps. Omit views for automatic values and editable lists (2–12 numbers). Each patch reads the same prior state. A patch repeats until stable; [test,patch,note?] repeats while true; [patch,...] runs once; guarded rows choose the first true row. '+
    'each(@a,patch) visits each list entry (@i index, @x item); pairs(@a,patch,"repeat") visits neighbors (@j,@y) until a stable pass or list length passes. Omit "repeat" for one pass. Use an object patch or a replacement list expression. '+
    'Lists: len(@a), at(@a,i), set(@a,i,value), swap(@a,i,j), argmin(@a,from?,to?) or argmax. Quote nested paths like "@x.qty".';
  const seriesHelp=plot && play && 'In Play use Plot(title,kind,@step,[[name,expr]],unit?,options?). Use line history, events lanes (0/1 or {at:[1,4]}), units counts. '+
    'Units may use {flows:[[fromName,toName,amount]]}; amounts from the previous frame must sum to each new count.'+
    (on("Select")?' Use {focus:$choice} to highlight the matching series without seeking.':'');
  const seriesExample=seriesHelp && example('Play("Steps",{n:3},[@n>0,{n:@n-1}],[Plot("Left","line",@step,[["Remaining",@n]])])');
  const diagramHelp=diagram && [play && 'Diagram arg4 @node follows node IDs during replay.',
    on("Checkbox") && 'Diagram arg4 {source:"id"} shows reachability over [from,to] and [from,to,$gate] edges bound to Checkbox.',
    on("Select") && 'Diagram arg4 can instead be a Select reference $focus matching node IDs, without seeking.'].filter(Boolean).join(" ");
  const axisHelp=track && track+' Fixed numeric bounds. dir is signed; via is the turning point since the previous frame, or null. For edits use [step,unit],$spans=[[id,text,start,end]] with positive step and unique IDs; min <= start < end <= max, both endpoints on step from min. Drag interval or ends, step with buttons, then apply. '+
    'Align 1–12 marks; a point can use {label,at}. Optional color: red/blue/green/orange/purple. Keep endpoints visible. inside=[lo,hi] measures outside lengths, compare=[i,j] shows gap, contact or overlap (1-based). Use null to skip compare.';
  const sceneHelp=scene && scene+' Up to 16 views: '+names(...sceneViewNames)+'. Each key needs a rule assignment'+
    (track || drawing?' or a direct @key drag. With rules give each movable target a unique ID. pick(id,set,when?,reason?) handles selection. Movement may omit set or use null. Only movement reads @next.key for proposed coordinates. ':'. ')+
    (track?'Use "move" for at/center or both endpoints together (equal steps); "resize" for radius or individual ends; "both" for move and resize; "start"/"end" for one end. Omit drag for fixed marks. ':'')+
    'Use a rules array with one rule per event and ID. action(id,label,set,when?,reason?) creates a local action. "live" (default) commits immediately, "apply" stages. Each set is an object reading prior values. A false guard rejects the entire change and shows the reason.';
  const picture=drawing && drawing+' Top left origin. Optional final shape color defaults to ink; use #rrggbb/ink/paper/muted/accent. Points are [x,y]. A polygon uses 3+ vertices and even-odd fill. Quadratic curve: start, control, end. One group level; pivot, clockwise degrees, positive scale. Limit 96 items including wrappers and polygon vertices.'+
    (scene?' Only inside Scene: wrap a part once with target(id,name,part); x/y/xy handles take direct @keys on moving axes, outside groups.':'');
  const spatial=[
    axisHelp,
    track && example('Track("Bands",0,12,[["A",1,4],["B",8,"±",2]],[1,2],[1,10])'),
    track && example('Track("Hours",0,12,[1,"h"],$spans=[["a","Run",1,4]])'),
    sceneHelp,picture,
    drawing && example('Drawing(80,60,[circle(12,12,6),group([40,30],15,1,[polygon([[20,20],[30,40],[40,20]]),curve([40,20],[60,10],[70,40],"accent")])])'),
    scene && drawing && example('Scene("Move",$s={x:[5,0,10]},[Drawing(10,10,[x(@x,5,"X")])])'),
    scene && track && example('Scene("Range",$s={r:[2,1,4]},[Track("",0,12,[["A",1,4],["B",8,"±",@r,"resize"]],[1,2])])'),
    scene && on("Metric") && example('Scene("Switch",$s={n:[0,0,1]},[Metric("On",@n)],[action("flip","Flip",{n:1-@n})])'),
    scene && drawing && example('Scene("Limit",$s={x:[5,0,10]},[Drawing(10,10,[target("pin","Pin",x(@x,5,"X"))])],"apply",[move("pin",null,@next.x<9,"Below 9 only"),action("reset","Reset",{x:5})])'),
  ];
  const dynamics=[playHelp,
    play && example('Play("HP",{hp:10},{hp:max(0,@hp-2)})'),
    play && example('Play("Sort",{a:[3,1]},each(@a,swap(@a,@i,argmin(@a,@i))))'),
    seriesHelp,seriesExample,diagramHelp,...spatial,
    sample && 'Sample(staticHTML,{paddingInline:$x}) applies bound CSS to the supplied root element only; numeric lengths in px. Allow nested text/containers and inline styles, no event handlers, scripts or resources.',
    sample && example(on("Column") && on("Slider")
      ? 'Column([Slider("Padding",$x=8,0,24),Sample("<button>Save</button>",{paddingInline:$x})])'
      : 'Sample("<button>Save</button>",{paddingInline:8})'),
  ];
  const records=[
    table && 'Table(title,"date status",$items) edits [[id,text,date,status]]. Choose any ordered subset of done (boolean, default false), date (YYYY-MM-DD or empty), status (string, optional statuses:string[] in schema). For a dated grid use {edit:["date"],month:"YYYY-MM"} with valid dates. IDs unique and stable. Patch [state,itemId,field,value].',
    table && example('Table("Work","done date status",$rows=[["a","Draft",false,"2027-01-01","New"]])'),
  ];
  const filter=table && on("Select") && "Table arg4 [$filter,column] uses a Select value; display rows only.";
  const groups = {
    play:dynamics,
    explore:[markdown,...dynamics],
    preview:dynamics,
    links:[...links,filter,...dynamics],
    layout:[markdown,on("Column") && "Column(children[])",on("Row") && "Row(children[])",on("Card") && "Card(title, children[])",
      on("Text") && "Text(text)"],
    work:[...records,'One openui-pane per reply: [id,title] then source; [id,rev] then changed declarations only. Or use [id,rev,...stateEdits] without source. Revision starts at 1, +1 per success.',
      table && paneCreate,
      table && '```openui-pane\n["plan",1,["tasks","a","done",true],["tasks","+",{"id":"b","text":"Ship"}],["tasks","-","a"]]\n```',
      table && '```openui-pane\n["plan",2]\nroot=Table("Shipping","done",$tasks)\n```'],
    charts:[...spatial,seriesHelp,seriesExample,rgb,on("Chart") && "Chart(title,labels:string[],values:number[],unit?)",
      !plot && on("Chart") && example('Chart("Sales",["A","B"],[2,3],"USD")'),
      plot && plot+'. Use equal lengths and distinct series names. Lines accept {rule:number} for a reference level. Scatter needs numeric x labels.',
      plot && example('Plot("Trend","line",[1,2],[3,5])'),
      plot && on("Chart") && 'For "bar", flat values accept live formulas; named series group side by side.',
      plot && on("Chart") && example('Plot("Sales","bar",["A","B"],[2,3],"USD")'),
      plot && on("Chart") && example('Plot("Sales","bar",["Q1","Q2"],[["A",[2,3]],["B",[4,1]]])')],
    forms,
    input:[...inputs,...forms],
    controls:[...inputs,...spatial,grid && grid+' Rows and columns 1–16. Counts per row and column; use [] for no transforms. $cells=[[row,col]] is 1-based. Each transform adds a cell. Drag a rectangle or use arrows with $origin=[r,c] and [h,w,marks] instead of counts.',
      grid && example('Grid("Mirror",$cells=[],5,5,[[@r,6-@c]],"selected")'),
      grid && example('Grid("Window",$origin=[1,1],4,4,[2,2,[[3,3]]])'),
      on("TextArea") && "TextArea(label,$string,lineLimit?) counts characters including spaces per line without truncation.",
      call(["TextInput","DatePicker"],"(label,$string)"),on("DatePicker") && 'date YYYY-MM-DD or "".',
      on("Checkbox") && "Checkbox(label,$boolean)",on("NumberInput") && "NumberInput(label,$number)",
      on("Slider") && "Slider(label,$number,min,max,step?) default step 1.",call(["Select","MultiSelect"],'(label,options,$value)'),
      on("Select") && 'Select: option or "".',on("MultiSelect") && "MultiSelect: unique options or [].",
      "Shared state links controls.",on("Button") && "Button(label,fields?) [$input,...] or quoted sibling decision/form/input IDs.",
      on("Column") && on("TextArea") && on("Button") && example('Column([TextArea("Note",$v=""),Button("Apply",[$v])])')],
    decisions:[on("Button") && "Button(prompts[]): unique visible questions, no count limit. Single alone; multi-select and submit with sibling decisions or forms.",
      on("GuidedChoice") && "GuidedChoice(topic,[[id,title,detail]],recommendedId?,fields?): 2-5 trade-offs, unique IDs and titles. No hidden prompts or preselection. fields: input $refs or quoted input IDs.",
      on("GuidedChoice") && "GuidedChoice(topic,[[id,title,detail,scores]],{criteria:[[id,title,weight]],basis},fields?): 2-4 weights 0-5. Scores 1-5 in criterion order, higher better. No evidence or incomplete scores: no ranking.",
      shared && "Multiple "+shared+" in one view share one combined submit"+(on("Button")?" (or bind to one Button).":"."),
      on("Column") && on("GuidedChoice") && on("Button") && example('Column([GuidedChoice("Tier",[["a","Basic","Cheaper"],["b","Pro","Faster"]]),Button(["Cost?","Limits?"])])')],
    tabs:[on("Tabs") && "Tabs(title,labels:string[],children[]); one child per label. Switching tabs preserves inputs.",
      on("Tabs") && on("Card") && "Use Card for a group.",on("Tabs") && on("Column") && "Tabs can be root or inside Column."],
    summary:[metric],
    data:[...records,filter,table && "Table(title,columns:string[],rows:(scalar|formula)[][])",
      on("DataView") && "DataView(title,path,x?,series?,kind?,filter?): user loads workspace-relative UTF-8 .csv or .json (scalar object rows). x column, series=[numeric column names], chart kind (default line).",
      on("DataView") && call(["TextInput","Select"]," can share filter $state.")],
    planning:[kanban && kanban+' Status must match a column. Omit flags for full editing. Use "" for moves. Combine flags as needed. The axis uses positive sizes+limit and insert/swap/apply (no drag). Supply sizes={id:number} for every item; notes={id:text}. Use null to skip options. Totals include filtered items.',
      kanban && example('Kanban("Load",["A","B"],$items=[["a","Box","A"]],"order filter axis",{a:2},6,"kg",{a:"Fragile"})'),...records],
    diagram:[diagram,diagramHelp,diagram && 'Also accepts [{id,text,detail?}] and [{from,to}]; nodes in walkthrough order, detail explains a step.',
      diagram && on("Checkbox") && on("Column") && example('Column([Input("Open",$gate=true),Diagram("Route",[["a","A"],["b","B"]],[["a","b",$gate]],{source:"a"})])')],
  };
  return Object.entries(groups).map(([key,parts])=>[key,...parts.filter((part):part is string=>!!part)]);
}

export const catalogGroups = signatures([]).map(([key])=>key).join(",");

export function catalogHelp(group?: string, fallback?: string, disabled:readonly string[]=[]) {
  const full=group?.toLowerCase()==="full";
  const names=group?.toLowerCase().split(",").map(name=>name.trim());
  const groups=signatures(disabled);
  const selected=groups.filter(([key])=>names?.includes(key));
  if(!full&&!selected.length&&fallback!==undefined)return fallback;
  const sections=new Set((selected.length?selected:groups).flatMap(([, ...parts])=>parts));
  if(selected.length)return [...sections].join("\n") || "No enabled components in this group.";
  return [
    "OpenUI: Component(...) or root=Component(...), $state=JSON. t=title; optional tails. Patch changed declarations only; keep IDs. No JS/tools inside openui-lang.",
    full ? fullInstructions(disabled) : "SDK: group=full.",
    ...sections,
  ].filter(Boolean).join("\n");
}

export function checkSceneRead(target:string,formPaths:string[]){
  if(formPaths.some(form=>pathsOverlap(form,target)))throw Error("A Scene with rules cannot read a private form: "+target);
}

export function projectTree(root:UiNode,bindings:Map<string,Binding>,model:Record<string,Json>,set:(key:string,value:Json)=>void,cellInputs?:ReadonlyMap<string,Record<number,string>>,formPaths?:string[]){
  const projection:Component[]=[];
  const frameState=new Map<string,Record<string,Json>>();
  const sceneChildren=new Set<string>();
  const visited=new Set<string>();
  const expand=historicalReader(root,model,set);
  function visit(node:UiNode,scenePath?:string):string {
    const legacy=Object.hasOwn(historical,node.typeName);
    if(legacy)node=expand(node);
    const {id}=node;
    if(!id || visited.has(id)) throw new Error("Missing or duplicate component ID");
    visited.add(id);
    if(node.typeName==="Column" || node.typeName==="Card" || node.typeName==="Row" || node.typeName==="Tabs" || node.typeName==="Reveal"){
      if(!Array.isArray(node.props.children)||!node.props.children.length) throw new Error("Container must have children");
      const props: Record<string, Json> = node.typeName==="Card"?{title:title.parse(node.props.title)}:{};
      if(node.typeName==="Reveal"){
        Object.assign(props,condition.parse(node.props));
        for(const child of node.props.children as UiNode[]){
          if((!Object.hasOwn(schemas,child.typeName) && !Object.hasOwn(historical,child.typeName)) || editableProp(child.typeName,child.props) ||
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
    if(legacy && node.typeName==="Unsupported"){
      projection.push({id,type:"Unsupported",props:{title:"Unsupported view"},editable:[]});
      return id;
    }
    const type=node.typeName as SemanticName;
    const schema=readerSchemas[type];
    if(!Object.hasOwn(readerSchemas,type)) throw new Error("Unsupported component "+node.typeName);
    const props={...node.props};
    const children=type==="Play"||type==="Scene"?props.children:undefined;
    if(type==="Scene" && (!Array.isArray(children)||!children.length))throw Error("Scene needs views");
    if(type==="Scene" && props.rules!==undefined && props.mode===undefined)throw Error("Scene rules need live or apply mode");
    if(children!==undefined)delete props.children;
    for(const [key,binding] of node.bindings??[])bindings.set(bindingKey(id,key),binding);
    const mutable=editableProp(type,props);
    const binding=mutable ? bindings.get(bindingKey(id,mutable)) : undefined;
    if(mutable && !binding) throw new Error(type+"."+mutable+" must bind a mutable variable");
    // Only the reader can supply a validated metric bound or expand an
    // escaped card template beyond the authored Sample markup limit.
    const checked=legacy && type==="Metric" && "max" in props ? props : legacy && type==="Sample"
      ? schemas.Sample.extend({markup:z.string().max(16384)}).parse(props)
      : schema.parse(props);
    const plain=z.record(z.string(),jsonValue).parse(checked);
    if(node.filterAll)plain.filterAll=node.filterAll;
    if(type==="Play"){
      plain.inputs=playInputs(plain.initial as Record<string,Json>,plain.next);
    }else if(type==="Sample"){
      plain.tree=sampleTree(String(plain.markup));
      delete plain.markup;
      for(const [name,expr] of Object.entries(plain.styles as Record<string,Json>)){
        sampleStyle(name,typeof expr==="string"&&!expr.startsWith("@")||typeof expr==="number"?expr:0);
      }
    }
    // Edits and saved state use named fields regardless of the author's notation.
    const columns=itemColumns.get(type);
    let projectedType:string=type;
    let prop=mutable;
    if(type==="Table" && mutable){
      if(plain.filter)throw Error("Editable records cannot use a display filter");
      const columns=recordColumns.parse(plain.columns);
      plain.items=recordItems(columns,plain.rows);
      delete plain.rows;
      if(node.bindings?.has("columns"))throw Error("Expected a literal editable schema");
      binding!.field.setValue(plain.items);
      prop="items";
      bindings.set(bindingKey(id,prop),binding!);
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
        binding!.field.setValue(plain.items);
      }
      if(!uniqueItems(plain.items as {id:string}[]))throw Error("Duplicate item ID in "+type);
      // Saved lists retain their original wire type and shape for replay.
      if(type==="Schedule" && (plain.items as {date:string}[]).some(item=>!isIsoDate(item.date)))
        throw Error("Invalid schedule date");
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
    if(mutable==="value" && !validControl(type,plain))throw Error("Invalid "+type+" value or options for "+plain.label);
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
    const inputs=cellInputs?.get(id);
    if(inputs)plain.inputs=inputs;
    if(type==="Plot"){
      const series=plain.series as {name:string}[];
      if(new Set(series.map(s=>s.name)).size!==series.length)throw Error("Series names must be unique");
    }
    if(type==="DataView" && Array.isArray(plain.series) && new Set(plain.series).size!==plain.series.length)throw Error("Data columns must be unique");
    const entry:Component={id,...decisionProps(projectedType,plain),editable:prop?[prop]:[],...(binding?{binding:binding.target}:{})};
    if(type==="NumberInput" && node.bindings?.has("quantity"))entry.editable!.push("quantity");
    // Keep read-only path identity separate from the editable binding. A
    // Scene-local read uses the same @field convention as compact views.
    if(scenePath){
      const prefix=scenePath+"/";
      function read(key:string,target:string){
        (entry.readBindings??={})[key]=target.startsWith(prefix)?"@"+target.slice(prefix.length):target;
      }
      for(const [key,{target}] of node.bindings??[])read(key,target);
      for(const [key,target] of Object.entries(node.readTargets??{}))read(key,target);
    }
    projection.push(entry);
    if(children!==undefined){
      const views=type==="Scene"?sceneViews:playViews;
      if(!Array.isArray(children)||children.length>16)throw Error("Expected up to 16 "+type+" views");
      entry.children=children.map((child:UiNode)=>{
        if((!views.has(child.typeName) && !historicalViews.has(child.typeName)) || editableProp(child.typeName,child.props))throw Error(type+" accepts display views only");
        return visit(child,type==="Scene"?binding!.target:undefined);
      });
    }
    return id;
  }
  visit(root);
  const byId=new Map(projection.map(component=>[component.id,component]));
  const {groups,attached}=submissionLayout(byId);
  for(const component of projection){
    const {id,type,props}=component;
    if(sceneChildren.has(id))continue;
    if(type==="Scene"){
      if(props.rules && projection.some(other=>other!==component && other.binding && pathsOverlap(component.binding!,other.binding)))
        throw Error("A Scene with rules needs an exclusive binding: "+component.binding);
      const views=component.children!.map(child=>byId.get(child)!);
      checkScene(component,views);
      const inputs=new Set<string>();
      checkSceneViews(views,props.values as Values,props.ranges as Ranges,byId,undefined,inputs);
      if(props.rules && inputs.size){
        // A named control can alias a field below a private answers object.
        formPaths??=projection.filter(isQuestionForm).map(c=>c.binding!);
        for(const input of inputs)checkSceneRead(byId.get(input)!.binding!,formPaths);
        component.sceneInputs=[...inputs];
      }
      for(const view of views)sceneChildren.add(view.id);
    }
    if(type==="Drawing" && !drawingSources(props as Drawing).next().done)
      throw Error("Drawing handles and targets require a Scene");
    if(type==="Track" && isMarkTrack(props) && props.mark.marks.some(mark=>mark.drag || mark.id))
      throw Error("Draggable marks require a Scene");
    const linked=linkedDisplay(component,byId,undefined,frameState.get(id));
    // Parents precede their children, but the control may follow the player.
    // Resolve after building byId, never use the seed syntax as field data.
    if(type==="Play"&&component.children?.length){
      const start=initialPlayState(props.initial as Record<string,Json>,linked!.props.reads as Record<string,Json>);
      const fields={...start,step:0};
      for(const child of component.children)frameState.set(child,fields);
    }
    if(type==="Button" && !attached.has(id))fieldLines(groups.get(id)?.fields ?? props.fields as string[],byId);
    if(type==="GuidedChoice"){
      fieldLines(props.fields as string[],byId);
      const group=groups.get(id);
      if(group?.button)fieldLines(group.fields,byId);
    }
  }
  return projection;
}
