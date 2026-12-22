import {tokenize} from "./vendor/lang-core/index.mjs";
import {arithmeticArity} from "./decimal.ts";
import {formulaDepth,formulaNodes} from "./formula.ts";

// The SDK parser deliberately recovers from missing operands and ignores some
// punctuation. Read compact expressions *before* that recovery. Keep strings
// as source tokens: neither their contents nor user data are parsed as code.
const token=/"(?:\\[\s\S]|[^"\\])*(?:"|\\?$)|'(?:\\[\s\S]|[^'\\])*(?:'|\\?$)|(?:\/\/|#)[^\n]*|\n|@next\.[A-Za-z_]\w*|[$@]?[A-Za-z_]\w*|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?|==|!=|<=|>=|&&|\|\||\S/g;
const identifier=/^[A-Za-z_]\w*$/;
const state=/^\$[A-Za-z_]\w*$/;
const numeric=/^-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?$/;
function* tokens(source:string) {
  for(const [text] of source.matchAll(token))
    if(!text.startsWith("#")&&!text.startsWith("//"))yield text;
}

// Inspection must work even for incomplete declarations and malformed siblings.
// The lower-case helpers never stand for a component (including text vs Text).
export function componentCalls(source:string) {
  const names=new Set<string>();
  let previous="";
  for(const text of tokens(source)){
    if(text==="\n")continue;
    if(text==="(" && /^[A-Z]/.test(previous))names.add(previous);
    previous=text;
  }
  return names;
}

type Fields=[string,Term][];
type Call={call:string;args:Term[]};
type Term=string|Term[]|{fields:Fields}|Call;
type Statement={id:string;value:Term};
const object=(v:Term):v is {fields:Fields}=>typeof v==="object" && "fields" in v;
const number=(v:Term)=>typeof v==="string" && numeric.test(v);
function literal(v:Term) {
  if(typeof v==="string" && /^["']/.test(v))return String(tokenize(v)[0].v);
}
function count(name:string,args:Term[],min:number,max=min) {
  if(args.length<min || args.length>max)throw Error("Invalid arguments for "+name);
}
function options(names:string[],args:Term[]):Fields {
  return args.flatMap((v,i):Fields=>v==="null"?[]:[[names[i],v]]);
}

const editSlots=new Map([
  ["Input",1],["TextInput",1],["TextArea",1],["NumberInput",1],["Checkbox",1],["DatePicker",1],
  ["Select",2],["MultiSelect",2],["Slider",1],["InputForm",2],["Grid",1],["Kanban",2],["Scene",1],
]);
function editableSlot(name:string,args:Term[]) {
  const has=(v:Term,key:string)=>object(v) && v.fields.some(([k])=>(literal(k)??k)===key);
  if(name==="Table")return args.length===2 && (literal(args[1])!==undefined || has(args[1],"edit"));
  if(name==="Track"){
    const mark=args[3];
    return args.length===4 && (has(mark,"step") || Array.isArray(mark) && number(mark[0]));
  }
  return editSlots.get(name)===args.length;
}

// Inline state is data, never a binding, a component or an expression.
function checkInitializer(value:Term):void {
  if(Array.isArray(value))return value.forEach(checkInitializer);
  if(object(value)){
    const seen=new Set<string>();
    for(const [raw,child] of value.fields){
      const name=literal(raw)??raw;
      if(seen.has(name)||name==="__proto__")throw Error("Duplicate or invalid initializer key: "+name);
      seen.add(name);
      checkInitializer(child);
    }
    return;
  }
  if(typeof value!=="string" || !(literal(value)!==undefined || number(value) && Number.isFinite(Number(value)) ||
    ["true","false","null"].includes(value)))throw Error("Expected a literal state initializer");
}

const inputTypes=new Map([
  ["text","TextInput"],["number","NumberInput"],["checkbox","Checkbox"],["date","DatePicker"],
  ["textarea","TextArea"],["select","Select"],["multiselect","MultiSelect"],
]);
function inputControl(args:Term[],resolve:(v:Term)=>Term,declarations:Map<string,Statement>):Call {
  count("Input",args,2,4);
  const [title,key,third,fourth]=args;
  const binding=resolve(key);
  if(typeof binding!=="string" || !state.test(binding))throw Error("Input needs a mutable $state binding");
  const initial=declarations.get(binding)?.value;
  function optionList(value:Term){
    const list=resolve(value);
    return Array.isArray(typeof list==="string"?declarations.get(list)?.value:list);
  }
  let type:string|undefined, choices:Term|undefined, lines:Term|undefined;
  function config(value:{fields:Fields}) {
    for(const [raw,v] of value.fields){
      const name=literal(raw)??raw;
      if(name==="type" && type===undefined && literal(v)!==undefined)type=literal(v);
      else if(name==="options" && choices===undefined)choices=v;
      else if(name==="lineLimit" && lines===undefined)lines=v;
      else throw Error("Invalid or duplicate Input option: "+name);
    }
  }
  if(third!==undefined){
    if(object(third) && fourth===undefined)config(third);
    else if(fourth===undefined && optionList(third))choices=third;
    else {
      type=literal(third);
      if(!type)throw Error("Expected an Input type or options");
      if(object(fourth))config(fourth);
      else if(type==="textarea")lines=fourth;
      else choices=fourth;
    }
  }
  // Infer once from the submitted declaration. Never inspect a live model
  // (in particular a private answer) or infer a date from a string's text.
  if(type===undefined && initial!==undefined){
    if(literal(initial)!==undefined)type=choices!==undefined?"select":lines!==undefined?"textarea":"text";
    else if(number(initial))type="number";
    else if(initial==="true" || initial==="false")type="checkbox";
    else if(Array.isArray(initial) && initial.every(v=>literal(v)!==undefined))type="multiselect";
  }
  if(type===undefined)throw Error("Input needs a literal state declaration or an explicit type");
  const call=inputTypes.get(type);
  if(!call)throw Error("Unknown Input type: "+type);
  if(call==="Select" || call==="MultiSelect"){
    if(choices===undefined || !optionList(choices) || lines!==undefined)throw Error("Expected options for "+type);
    return {call,args:[title,choices,key]};
  }
  if(choices!==undefined || call!=="TextArea" && lines!==undefined)throw Error("Invalid Input options for "+type);
  return {call,args:lines!==undefined?[title,key,lines]:[title,key]};
}

// A tuple [name, values] is a series even when the name is "min" or "abs".
// An arithmetic tuple is a single Chart cell, including a nested unary op.
function barCell(value:Term,resolve:(v:Term)=>Term) {
  if(!Array.isArray(value))return typeof value==="string";
  const op=literal(value[0])?.trim();
  if(!op || !(op==="if" || arithmeticArity(op)))return false;
  const operand=resolve(value[1]);
  return value.length!==2 || !Array.isArray(operand) || literal(operand[0])!==undefined;
}
function lowerPlot(view:Call,kind:string|undefined,resolve:(term:Term)=>Term) {
  const {args}=view;
  const values=resolve(args[3]);
  if(!Array.isArray(values))return false;
  if(kind==="bar" && values.every(v=>barCell(resolve(v),resolve))){
    count("Plot",args,4,6);
    if(args.length===6){
      if(!object(args[5]) || args[5].fields.length)throw Error("Invalid bar plot options");
      args.pop();
    }
    // Plot also permits numeric category labels; Chart takes display text.
    const labels=resolve(args[2]);
    if(Array.isArray(labels) && labels.some(number))
      args[2]=labels.map(v=>number(v)?JSON.stringify(v):v);
    view.call="Chart";
    args.splice(1,1);
    return true;
  }
  if(kind && ["line","stacked","scatter","heatmap"].includes(kind) && values.every(v=>number(resolve(v)))){
    args[3]=[[literal(resolve(args[0]))?.trim()===""?'"Value"':args[0],args[3]]];
    return true;
  }
  return false;
}

const precedence=new Map(["?","||","&&","== !=","< <= > >=","+ -","* / %"].flatMap(
  (group,i)=>group.split(" ").map(op=>[op,i+1] as const)));
const operators=new Map([["?","if"],["||","or"],["&&","and"],["%","mod"]]);
const functions=new Map<string,[number,number?]>([
  ["min",[2,3]],["max",[2,3]],["abs",[1]],["floor",[1]],["ceil",[1]],["round",[1,2]],
  ["len",[1]],["at",[2]],["set",[3]],["swap",[3]],["argmin",[1,3]],["argmax",[1,3]],["mod",[2]],
]);

function aliasResolver(statements:Statement[],includeState=true) {
  const aliases=new Map<string,Term>();
  for(const {id,value} of statements)if(id && (includeState || !state.test(id))){
    aliases.set(id,value);
    if(identifier.test(id))aliases.set("@"+id,value); // SDK local reference spelling
  }
  return function resolve(value:Term):Term {
    if(typeof value!=="string" || !aliases.has(value))return value;
    const chain=new Set<string>();
    while(typeof value==="string" && aliases.has(value)){
      if(chain.has(value))throw Error("Circular formula alias: "+value);
      chain.add(value);
      value=aliases.get(value)!;
    }
    for(const id of chain)aliases.set(id,value);
    return value;
  };
}

// Charge each occurrence, even via a forward alias, before the SDK or a view
// copies a shared subtree. Only compact operations are roots for this check:
// e.g. a literal table row starting with "min" is not an expression.
function checkExpressions(expressions:Term[][],statements:Statement[]) {
  if(!expressions.length)return;
  const resolve=aliasResolver(statements);
  const atom={nodes:1,depth:0};
  const costs=new WeakMap<Term[],{depth:number;nodes:number}>();
  function cost(term:Term,level:number):typeof atom {
    if(level>formulaDepth)throw Error("Formula exceeds size limit");
    const value=resolve(term);
    if(!Array.isArray(value))return atom;
    const cached=costs.get(value);
    if(cached)return cached;
    const op=literal(value[0])?.trim();
    if(!op || !(op==="if"||arithmeticArity(op)||functions.has(op)))return atom;
    // Account for arithmeticArgs: min/max(a,b,c) nests (a,b); round(a) adds 0.
    const expanded=(op==="min"||op==="max") && value.length===4;
    let nodes=expanded || op==="round" && value.length===2 ? 2 : 1, depth=0;
    for(let i=1;i<value.length;i++){
      const child=cost(value[i],level+1);
      nodes+=child.nodes;
      depth=Math.max(depth,child.depth+(expanded && i<3?2:1));
      if(depth>formulaDepth || nodes>formulaNodes)throw Error("Formula exceeds size limit");
    }
    const result={depth,nodes};
    costs.set(value,result);
    return result;
  }
  for(const root of expressions)cost(root,0);
}

const inkAt=new Map([["circle",3],["ring",3],["box",4],["line",4],["arrow",4],["polygon",1],["curve",3]]);
const shapes=new Set([...inkAt.keys(),"text","group","target","handle","x","y","xy"]);
const events=new Set(["action","pick","move","start","end"]);
type Slot="parts"|"part"|"rules"|"rule"|"iteration"|"proposal"|undefined;
function rule(name:string,args:Term[]):Term {
  const action=name==="action", movement=!action && name!=="pick";
  const keys=action?["target","label","set","when","reason"]:["target","set","when","reason"];
  count(name,args,movement?1:action?3:2,keys.length);
  // A patch is always an object. A guard and its reason can follow the
  // movement target directly, or use null to reserve the patch position.
  if(movement && (args.length===2 || args.length===3 && literal(args[2])!==undefined) &&
    !object(args[1]) && args[1]!=="null")
    args.splice(1,0,"null");
  // Only the helper has an implicit reason. An explicit blank, null or an
  // unpaired field on a canonical rule must reach the strict rule validator.
  if(args.length===keys.length-1)args.push('"Condition not met"');
  const fields:Fields=[["on",JSON.stringify(name)]];
  args.forEach((v,i)=>{
    if(!(movement && keys[i]==="set" && v==="null"))fields.push([keys[i],v]);
  });
  return {fields};
}
function iteration(name:string,args:Term[]):Term {
  count(name,args,2,3);
  const [list,body]=args;
  const ref=literal(list)??list;
  if(typeof ref!=="string" || !/^@[A-Za-z_]\w*$/.test(ref))throw Error(name+" needs a direct @list");
  const key=ref.slice(1);
  if(!object(body))args[1]={fields:[[JSON.stringify(key),body]]};
  return [JSON.stringify(name),...args];
}
function mark(row:Term):Term {
  if(object(row))return row;
  if(!Array.isArray(row))throw Error("Expected a Track mark tuple");
  const radius=literal(row[2])==="±", offset=radius?4:3;
  count("Track mark",row,offset,offset+2);
  const fields:Fields=[["label",row[0]], [radius?"center":"from",row[1]], [radius?"radius":"to",row[offset-1]]];
  for(const [i,v] of row.slice(offset).entries()){
    if(v==="null")continue;
    if(object(v)){
      for(const [raw,value] of v.fields){
        const key=literal(raw)??raw;
        if(key!=="id"&&key!=="drag")throw Error("Expected Track mark id or drag");
        fields.push([key,value]);
      }
    }else fields.push([i===0?"drag":"id",v]);
  }
  if(new Set(fields.map(([key])=>key)).size!==fields.length)throw Error("Duplicate Track mark option");
  return {fields};
}
function track(value:Term[],args:Term[]):Term {
  const first=value[0];
  if(!Array.isArray(first) && !object(first)){
    count("Track spans",value,2);
    count("Track spans",args,5);
    return {fields:[["step",value[0]],["unit",value[1]]]};
  }
  // A list of rows can be followed by compare/inside, or the list and
  // those options can themselves be wrapped in a single legacy argument.
  const wrapped=Array.isArray(first) && (Array.isArray(first[0]) || object(first[0]));
  count("Track marks",args,4,wrapped?4:6);
  const rows=wrapped?first:value, opts=wrapped?value.slice(1):args.splice(4);
  count("Track options",opts,0,2);
  return {fields:[["marks",rows.map(mark)],...options(["compare","inside"],opts)]};
}
function quick(value:Term[]):Term {
  count("Kanban quick",value,1,5);
  const flags=literal(value[0]);
  if(flags===undefined)throw Error("Expected a Kanban flags string");
  const fields:Fields=[];
  for(const flag of new Set(flags.split(/\s+/).filter(Boolean))){
    if(!["order","filter","axis"].includes(flag))throw Error("Unknown Kanban flag: "+flag);
    fields.push([flag,"true"]);
  }
  return {fields:[...fields,...options(["sizes","limit","unit","notes"],value.slice(1))]};
}

// Only a Scene whose third argument is the views array claims an initializer.
// A similarly shaped object stored in any other declaration is ordinary data.
function expandScenes(scenes:Term[][],declarations:Map<string,Statement>) {
  const ranges=new Map<string,Term>();
  for(const args of scenes){
    count("Scene",args,3,5);
    const key=args[1];
    if(typeof key!=="string" || !state.test(key))throw Error("Expected a Scene $state");
    if(!ranges.has(key)){
      const declaration=declarations.get(key);
      if(!declaration || !object(declaration.value))throw Error("Expected a Scene initializer for "+key);
      const initial:Fields=[], bounds:Fields=[];
      for(const [field,tuple] of declaration.value.fields){
        if(!Array.isArray(tuple) || tuple.length<3 || tuple.length>4 || !tuple.every(number))
          throw Error("Expected Scene [initial,min,max,step?] for "+field);
        initial.push([field,tuple[0]]);
        bounds.push([field,tuple.slice(1)]);
      }
      declaration.value={fields:initial};
      ranges.set(key,{fields:bounds});
    }
    args.splice(2,0,ranges.get(key)!);
    if(args.length===4 || Array.isArray(args[4]))args.splice(4,0,'"live"');
    count("Scene",args,5,6);
  }
}

function slotFor(name:string,args:Term[],slot:Slot):Slot {
  const index=args.length;
  if(name==="Scene" && (Array.isArray(args[2]) ? index===3||index===4 : index===5))return "rules";
  if(name==="Drawing" && index===2)return "parts";
  if(name==="Play" && index===2)return "iteration";
  if(slot==="part" && name==="group" && index===3)return "parts";
  if(slot==="part" && name==="target" && index===2)return "part";
  if(slot==="rule" && ["move","start","end"].includes(name) && (index===1||index===2))return "proposal";
  if(slot==="proposal")return slot;
}
function arraySlot(slot:Slot,items:Term[]):Slot {
  if(slot==="parts")return "part";
  if(slot==="rules")return "rule";
  if(slot==="proposal")return slot;
  if(slot==="part"){
    const tag=literal(items[0]);
    if(tag==="group" && items.length===4)return "parts";
    if(tag==="target" && items.length===3)return "part";
  }
}

const viewExpressions=new Map<string,number[]>([
  ["Text",[0]],["Metric",[1]],["Swatch",[1]],["Sample",[1]],["Drawing",[2]],
  ["Chart",[2]],["Track",[0,3]],["Plot",[2,3,5]],["Diagram",[3]],
]);

// The SDK reads bare @x as a declaration reference. Only frame expressions
// use the string "@x". Follow local helpers from their use sites, including
// forward aliases and separately declared views, without expanding the tree.
function lowerScopedReferences(statements:Statement[],referenced:Map<string,number>) {
  const locals=new Map(statements.filter(s=>identifier.test(s.id)).map(s=>[s.id,s]));
  const outer=new Set(statements.filter(s=>!referenced.has(s.id)||s.id==="root"));
  const frame=new Set<Statement>();
  function visit(value:Term,scope:boolean|"rules",depth=0):Term {
    // A long flat infix chain can have a deep tree before cost checking.
    if(depth>128)throw Error("UI exceeds nesting limit");
    if(typeof value==="string"){
      if(scope && value.startsWith("@")){
        referenced.set(value,(referenced.get(value)??1)-1);
        return JSON.stringify(value);
      }
      const alias=locals.get(value.startsWith("@")?value.slice(1):value);
      if(alias)(scope?frame:outer).add(alias);
    }else if(Array.isArray(value)){
      for(let i=0;i<value.length;i++)value[i]=visit(value[i],scope,depth+1);
    }else if("fields" in value){
      for(const field of value.fields){
        const scoped=scope==="rules"?["set","when"].includes(literal(field[0])??field[0]):scope;
        field[1]=visit(field[1],scoped,depth+1);
      }
    }else if("call" in value){
      const {call,args}=value;
      args.forEach((child,i)=>{
        const scoped=call==="Scene"?(i===5?"rules":i===3):
          call==="Play"?i===2||i===3:call==="Grid"?i===4&&!object(child):
          !!scope && !!viewExpressions.get(call)?.includes(i);
        args[i]=visit(child,scoped,depth+1);
      });
    }
    return value;
  }
  // A shared declaration has one meaning. Never capture a helper also
  // consumed outside a frame, where @name must resolve in the SDK.
  for(const s of outer)s.value=visit(s.value,false);
  for(const s of frame)if(!outer.has(s))s.value=visit(s.value,true);
}

const limit=61440;
function render(statements:Statement[]) {
  let source="";
  function append(value:string){
    if(source.length+value.length>limit)throw Error("Expanded UI exceeds size limit");
    source+=value;
  }
  function write(v:Term) {
    if(typeof v==="string"){append(v);return;}
    const array=Array.isArray(v);
    append(array?"[":"fields" in v?"{":v.call+"(");
    if(!array && "fields" in v)v.fields.forEach(([key,value],i)=>{
      if(i)append(",");
      append(key+":");
      write(value);
    });
    else (array?v:v.args).forEach((value,i)=>{
      if(i)append(",");
      write(value);
    });
    append(array?"]":"fields" in v?"}":")");
  }
  for(const {id,value} of statements){
    if(source)append("\n");
    if(id)append(id+"=");
    write(value);
  }
  return source;
}

// Skip the stricter grammar when no extension (or forbidden expression syntax)
// occurs. In particular, the SDK can still isolate an old malformed table.
function needsParser(input:string[]) {
  return input.some((s,i)=>{
    if(/^["']/.test(s)||numeric.test(s))return false;
    if(identifier.test(s)||state.test(s))return input[i+1]==="(" &&
      (!/^[A-Z]/.test(s)||["Input","Plot","Table","Scene","Track","Grid","Kanban"].includes(s));
    if(s==="(" && i && !identifier.test(input[i-1]))return true;
    if(s==="[")return i>0 && (/^[\w$"']/.test(input[i-1]) || [")","]","}"].includes(input[i-1]));
    return !["\n","(",")","]","{","}",":",",","="].includes(s);
  });
}

// Normalize a submitted compact patch once. Never run this on native messages,
// the previous pane, a stored record being replayed, or the live data model.
export function normalizeSyntax(source:string,overloads?:Set<string>):string {
  if(source.length>limit)throw Error("UI exceeds size limit");
  const input:string[]=[];
  let nesting=0, changed=false;
  for(const s of tokens(source)){
    const prev=input.at(-1)??"";
    if(s==="\n"){
      if(nesting || prev==="\n")continue;
      if(precedence.has(prev)||prev===":"||prev==="!"||prev==="="){
        changed=true;
        continue;
      }
    }
    // The SDK permits top-level calls and conditional expressions to continue
    // across comment lines. Never let a line break disguise a function call.
    if(input.at(-1)==="\n" && (s==="?" || s===":" || s==="(" && identifier.test(input.at(-2)??"")))input.pop();
    if(["(","[","{"].includes(s) && ++nesting>64)throw Error("UI exceeds nesting limit");
    if([")","]","}"].includes(s))nesting--;
    if(s==="=" && nesting)changed=true;
    // Keep contiguous negative literals on the SDK's unchanged-source path.
    // After an operand the same spelling is subtraction, e.g. @hp-2.
    if(/^-\d/.test(s) && !["=",",","[","(",":"].includes(prev))input.push("-",s.slice(1));
    else input.push(s);
  }
  if(!changed && !needsParser(input))return source;

  let pos=0, hasRefs=false;
  const referenced=new Map<string,number>();
  function reference(name:string){
    referenced.set(name,(referenced.get(name)??0)+1);
    return name;
  }
  const scenes:Term[][]=[], expressions:Term[][]=[], statements:Statement[]=[], hoisted:Statement[]=[];
  const inputs:Call[]=[], plots:Call[]=[];
  function operation(op:string,args:Term[]){
    changed=true;
    const result=[JSON.stringify(op),...args];
    expressions.push(result);
    return result;
  }
  function consume(s:string) {
    if(input[pos]!==s)return false;
    pos++;
    return true;
  }
  function expect(s:string) {
    if(!consume(s))throw Error("Expected "+s+" in compact source");
  }
  function list(end:string,read:()=>void){
    while(!consume(end)){
      read();
      if(consume(end))break;
      expect(",");
    }
  }
  function call(name:string,slot:Slot):Term {
    const args:Term[]=[];
    list(")",()=>{
      const child=slotFor(name,args,slot);
      if(state.test(input[pos]) && input[pos+1]==="="){
        if(!editableSlot(name,args))throw Error("Inline initialization needs an editable slot in "+name);
        const id=input[pos], before=expressions.length;
        pos+=2;
        const value=expression();
        if(before!==expressions.length)throw Error("Expected a literal state initializer");
        checkInitializer(value);
        hoisted.push({id,value});
        args.push(id);
        changed=true;
      }else args.push(expression(child));
    });
    const arity=functions.get(name);
    if(arity){
      count(name,args,...arity);
      return operation(name,args);
    }
    if(!/^[A-Z]/.test(name)){
      changed=true;
      if(slot==="part" && shapes.has(name)){
        if(inkAt.get(name)===args.length)args.push('"ink"');
        if(name==="x"||name==="y"||name==="xy"){
          count(name,args,3);
          args.splice(2,0,JSON.stringify(name));
          name="handle";
        }
        return [JSON.stringify(name),...args];
      }
      if(slot==="rule" && events.has(name))return rule(name,args);
      if(slot==="iteration" && (name==="each"||name==="pairs"))return iteration(name,args);
      throw Error("Unknown or misplaced compact function: "+name);
    }
    const view={call:name,args};
    if(name==="Input"){
      changed=true;
      inputs.push(view);
    }else if(name==="Plot"){
      plots.push(view);
    }else if(name==="Scene" && Array.isArray(args[2])){
      changed=true;
      scenes.push(args);
    }else if(name==="Track" && Array.isArray(args[3])){
      changed=true;
      args[3]=track(args[3],args);
    }else if(name==="Table" && literal(args[1])!==undefined){
      changed=true;
      const edit=literal(args[1])!.split(/\s+/).filter(Boolean);
      for(const field of edit)if(!["done","date","status"].includes(field))throw Error("Unknown Table edit: "+field);
      args[1]={fields:[["edit",edit.map(v=>JSON.stringify(v))]]};
    }else if(name==="Kanban" && literal(args[3])!==undefined){
      changed=true;
      args[3]=quick(args.splice(3));
    }else if(name==="Kanban" && Array.isArray(args[3])){
      changed=true;
      args[3]=quick(args[3]);
    }else if(name==="Grid" && Array.isArray(args[4])){
      const [h,w,marks]=args[4];
      if(args[4].length===3 && number(h) && number(w) && Array.isArray(marks)){
        changed=true;
        args[4]={fields:[["window",[h,w]],["marks",marks]]};
      }
    }
    return view;
  }
  function primary(slot:Slot,depth:number):Term {
    const s=input[pos++];
    if(!s)throw Error("Incomplete compact expression");
    if(s==="["){
      const values:Term[]=[];
      list("]",()=>values.push(expression(arraySlot(slot,values))));
      return values;
    }
    if(s==="{"){
      const fields:Fields=[];
      list("}",()=>{
        const key=input[pos++];
        if(!key || !(/^["']/.test(key)||identifier.test(key)||state.test(key)||numeric.test(key)))throw Error("Expected object key");
        expect(":");
        const proposal=slot==="proposal"||slot==="rule" && ["set","when"].includes(literal(key)??key);
        fields.push([key,expression(proposal?"proposal":undefined)]);
      });
      return {fields};
    }
    if(s==="("){
      changed=true;
      const inner=expression(slot,0,depth);
      expect(")");
      return inner;
    }
    if(s==="!"||s==="-"||s==="+"){
      changed=true;
      const value=expression(slot,8,depth+1);
      if(s==="+" && number(value))return value;
      if(s==="-" && typeof value==="string" && number(value) && !value.startsWith("-"))return "-"+value;
      return s==="!"?operation("not",[value]):operation(s,["0",value]);
    }
    if(/^["']/.test(s)){
      if(s.length<2 || s.at(-1)!==s[0])throw Error("Incomplete compact string");
      return s;
    }
    if(s.startsWith("@")){
      if(s==="@" || s.includes(".") && slot!=="proposal")throw Error("Expected @key or a Scene proposal @next.key");
      hasRefs=true;
      return reference(s);
    }
    if(identifier.test(s) && consume("("))return call(s,slot);
    if(identifier.test(s))return reference(s);
    if(state.test(s)||numeric.test(s))return s;
    throw Error("Invalid compact expression: "+s);
  }
  // Precedence climbing: only the false branch of ?: may take another
  // operator at the same precedence. Both branches are always parsed.
  function expression(slot?:Slot,min=0,depth=0):Term {
    // Bound recursive parsing separately from the lowered operator tree.
    if(depth>64)throw Error("UI exceeds nesting limit");
    let left=primary(slot,depth);
    while((precedence.get(input[pos])??0)>min){
      const op=input[pos++],args=[left];
      if(op==="?"){
        args.push(expression(slot,0,depth+1));
        expect(":");
      }
      args.push(expression(slot,op==="?"?0:precedence.get(op),depth+1));
      left=operation(operators.get(op)??op,args);
    }
    return left;
  }
  while(pos<input.length){
    if(consume("\n"))continue;
    if(consume(";")){changed=true;continue;}
    let id="";
    if((identifier.test(input[pos])||state.test(input[pos])) && input[pos+1]==="="){
      id=input[pos];
      pos+=2;
    }else if(!/^[A-Z]/.test(input[pos])||input[pos+1]!=="(")
      throw Error("Expected a component or declaration: "+input[pos]);
    statements.push({id,value:expression()});
    if(pos<input.length && input[pos]!=="\n" && input[pos]!==";")throw Error("Unexpected compact token: "+input[pos]);
  }
  // Resolve overloads after collecting *all* statements, including states
  // supplied by a later sibling or a forward component declaration.
  if(hoisted.length)statements.unshift(...hoisted);
  if(hoisted.length || inputs.length || scenes.length){
    const declarations=new Map<string,Statement>();
    for(const stmt of statements)if(state.test(stmt.id)){
      if(declarations.has(stmt.id))throw Error("Duplicate state declaration: "+stmt.id);
      declarations.set(stmt.id,stmt);
    }
    expandScenes(scenes,declarations);
    if(inputs.length){
      const resolve=aliasResolver(statements,false);
      for(const view of inputs){
        Object.assign(view,inputControl(view.args,resolve,declarations));
        overloads?.add(view.call);
      }
    }
  }
  // In a Scene, @x is a scalar even if a top-level x names a series.
  // Establish that scope before classifying Plot rows through aliases.
  if(hasRefs)lowerScopedReferences(statements,referenced);
  let output=statements;
  if(plots.length){
    const resolve=aliasResolver(statements);
    const folded:Term[]=[];
    for(const view of plots){
      const arg=view.args[1], labels=view.args[2], kind=literal(resolve(arg));
      overloads?.add(kind==="bar"?"Chart":"Plot");
      if(lowerPlot(view,kind,resolve))changed=true;
      if(view.call==="Chart"){
        if(literal(arg)===undefined)folded.push(arg);
        if(view.args[1]!==labels)folded.push(labels);
      }
    }
    // If folding the kind or numeric labels consumed the last use of a
    // local constant (possibly forwarded), do not emit a dangling alias.
    // Never prune state declarations or aliases still used by another view.
    if(folded.length){
      const locals=new Map(statements.filter(s=>identifier.test(s.id)).map(s=>[s.id,s]));
      for(const ref of folded){
        if(typeof ref!=="string")continue;
        const id=ref.replace(/^@/,""), declaration=locals.get(id);
        if(!declaration || id==="root")continue;
        referenced.set(ref,(referenced.get(ref)??1)-1);
        if(referenced.get(id) || referenced.get("@"+id))continue;
        locals.delete(id);
        folded.push(declaration.value);
      }
      output=statements.filter(s=>!identifier.test(s.id) || locals.has(s.id));
    }
  }
  if(!changed && !hasRefs)return source;
  checkExpressions(expressions,statements);
  return render(output);
}
