import {z} from "zod";
import {arithmeticArgs} from "./formula.ts";
import {arithmeticArity,decimalNumber,decimalResult,type Calculation} from "./decimal.ts";
import type {Json} from "./surface.ts";

type Values=Record<string,Json>;
const name=/^[a-zA-Z_][a-zA-Z0-9_]*$/;
const validKey=(key:string)=>name.test(key) && !["__proto__","constructor","prototype","step"].includes(key);
export const stateReference=z.string().regex(/^@[a-zA-Z_]\w*(?:\.[a-zA-Z0-9_]+)*$/);
export const playbackSpeeds=[0.5,1,2,3,4,5] as const;
export const playback=z.strictObject({
  position:z.number().int().min(0).max(512).optional(),
  speed:z.literal(playbackSpeeds).optional(),
  edits:z.record(z.string().refine(validKey),z.string().max(320)).optional(),
});
export type PlayFrame={
  state:Values;
  step:number;
  orders:Record<string,number[]>;
  focus?:{field:string;indices:number[]};
  kind:"start"|"min"|"max"|"swap"|"set"|"mark"|"step";
  detail:string;
};

export function stateValue(state:Values,ref:string):Json {
  let value:Json=state;
  for(const key of ref.slice(1).split(".")){
    if(!value || typeof value!=="object" || !Object.hasOwn(value,key) || (Array.isArray(value)&&!/^\d+$/.test(key)))
      throw Error("Unknown state reference: "+ref);
    value=(value as Values)[key];
  }
  return value;
}

const record=(v:Json):v is Values=>!!v && typeof v==="object" && !Array.isArray(v);
const input=(v:Values)=>typeof v.$==="string" && Object.keys(v).length===1;
const arity=new Map([["len",[1]],["at",[2]],["set",[3]],["swap",[3]],["argmin",[1,2,3]],["argmax",[1,2,3]],["if",[3]]]);
type Rule=[test:Json,patch:Values,note?:string];

// Initial lists may contain labels. Changes, on the other hand, must not
// silently interpret a misspelled operation as a literal list.
function operation(value:Json[],seed:boolean) {
  const key=value[0];
  if(typeof key!=="string"||key.startsWith("@"))return;
  // Only trim an operator slot. Never change strings in an initial list.
  if(!seed)return key.trim();
  // An initial vocabulary list must not change meaning when a named
  // operation is added. Such operations need at least one non-label operand.
  if(/^[a-z]+$/.test(key)&&value.every(item=>typeof item==="string"))return;
  return arithmeticArity(key)||arity.has(key)?key:undefined;
}

function arithmetic(v:Json):v is [string,...Json[]] {
  return Array.isArray(v)&&typeof v[0]==="string"&&arithmeticArity(v[0].trim())>0;
}

function plan(next:Json):{once:boolean;rules:Rule[];walk?:{field:string;pairs:boolean;repeat:boolean}} {
  if(record(next))return {once:false,rules:[[true,next]]};
  if(!Array.isArray(next)||!next.length)throw Error("Play needs a state change");
  if(next[0]==="each"||next[0]==="pairs"){
    const [mode,source,patch,repeat]=next;
    if(typeof source!=="string"||!source.startsWith("@")||!validKey(source.slice(1))||!record(patch)||
      next.length>4||(repeat!==undefined&&repeat!=="repeat"))throw Error("Expected [each or pairs,@list,changes,repeat?]");
    return {once:false,rules:[[true,patch]],walk:{field:source.slice(1),pairs:mode==="pairs",repeat:repeat==="repeat"}};
  }
  if(next.every(record)&&!input(next[0]))return {once:true,rules:next.map(patch=>[true,patch])};
  const rows=record(next[1])?[next]:next;
  const rules=rows.map((row):Rule=>{
    if(!Array.isArray(row)||!record(row[1])||row.length>3||
      (row.length===3 && (typeof row[2]!=="string"||row[2].length>200)))throw Error("Expected [condition,changes,note?]");
    return [row[0],row[1],row[2] as string|undefined];
  });
  return {once:false,rules};
}

// Check the whole declaration once, including inactive branches. Input values
// are data, not expressions: only references emitted at compilation are read.
export function playInputs(initial:Values,next:Json) {
  const keys=Object.keys(initial);
  if(!keys.length || keys.length>24 || !keys.every(validKey))throw Error("Invalid Play state names");
  const {rules,walk}=plan(next);
  const locals=walk?(walk.pairs?["i","x","j","y"]:["i","x"]):[];
  if(walk&&(!keys.includes(walk.field)||keys.some(key=>locals.includes(key))))throw Error("Expected a state list and distinct iteration names");
  const inputs=new Set<string>();
  let remaining=512;
  function check(v:Json,seed:boolean,depth=0):void {
    if(--remaining<0 || depth>10)throw Error("Play exceeds expression limits");
    if(record(v)){
      if(input(v)){inputs.add(v.$ as string);return;}
      for(const [key,child] of Object.entries(v)){
        if(!validKey(key))throw Error("Invalid state key: "+key);
        check(child,seed,depth+1);
      }
    }else if(Array.isArray(v)){
      const args=v.slice(1),op=operation(v,seed);
      if(op!==undefined){
        const n=arithmeticArity(op);
        if(n?arithmeticArgs(op,args).length!==n:!arity.get(op)?.includes(args.length))throw Error("Invalid Play operation: "+op);
        for(const arg of args)check(arg,seed,depth+1);
      }else{
        if(v.length>64)throw Error("Play list is too long");
        for(const item of v)check(item,seed,depth+1);
      }
    }else if(typeof v==="string"&&v.startsWith("@")){
      const root=v.slice(1).split(".")[0];
      if(seed || !stateReference.safeParse(v).success || (root!=="step" && !keys.includes(root)&&!locals.includes(root)))throw Error("Unknown state reference: "+v);
    }
  }
  check(initial,true);
  for(const [test,patch] of rules){
    if(!Object.keys(patch).length||Object.keys(patch).some(key=>!keys.includes(key)))throw Error("Change only declared state fields");
    check(test,false);
    check(patch,false);
  }
  return [...inputs];
}

export function numbers(text:string) {
  const values=text.split(",").map(decimalNumber);
  if(values.length>=2 && values.length<=12 && values.every((v):v is number=>typeof v==="number"))return values;
}

export function editableArrays(initial:Values) {
  return Object.entries(initial).filter((pair):pair is [string,number[]]=>Array.isArray(pair[1])&&
    pair[1].length>=2 && pair[1].length<=12 && pair[1].every(n=>typeof n==="number"));
}

// A short expression can repeatedly reference the same previous subtree.
// Bound the expanded tree before serializing it or handing it to a view.
function snapshot(state:Values) {
  let remaining=65536;
  function visit(value:Json,depth:number) {
    if(typeof value==="string")remaining-=value.length;
    if(--remaining<0||depth>16)throw new RangeError("State size limit");
    if(Array.isArray(value))for(const child of value)visit(child,depth+1);
    else if(record(value))for(const [key,child] of Object.entries(value)){
      remaining-=key.length;
      visit(child,depth+1);
    }
  }
  visit(state,0);
  return JSON.stringify(state);
}

// Every right hand side sees the same immutable frame. A single rule repeats
// until stable, guarded rows choose the first match, literal patches run once.
export function playFrames(initial:Values,next:Json,inputs:Values={},edits:Record<string,string>={}):PlayFrame[] {
  return run(initial,next,inputs,edits);
}

// Projection only needs the first frame. Use the same evaluator as playback
// without running the transition rules, including nonterminating ones.
export function initialPlayState(initial:Values,inputs:Values) {
  return run(initial,undefined,inputs,{})[0].state;
}

function run(initial:Values,next:Json|undefined,inputs:Values,edits:Record<string,string>):PlayFrame[] {
  let state:Values={},step=0,orders:PlayFrame["orders"]={};
  let iteration:Values|undefined,selfSwap=false;
  const frames:PlayFrame[]=[];
  let budget=65536,storage=0,signature="";
  let kind:PlayFrame["kind"]="step", detail="", focus:PlayFrame["focus"];
  // Identity follows a list through nested moves and aliases, not a field
  // name that may later hold a different list.
  const identities=new WeakMap<Json[],number[]>();
  function save(frame:PlayFrame) {
    storage+=signature.length;
    if(frames.length>512||storage>524288)throw new RangeError("Playback limit");
    frames.push(frame);
  }
  function num(value:Json):number {
    if(typeof value!=="number"||!Number.isFinite(value))throw Error("Play expects a finite number");
    return value;
  }
  function operand(v:Json) {
    const value=read(v);
    return typeof value==="boolean"?Number(value):value;
  }
  function calc(v:Json):Calculation {
    if(arithmetic(v)){
      const op=v[0].trim(),args=arithmeticArgs(op,v.slice(1));
      if(args.length===1)return [op,calc(args[0])];
      const [a,b]=args;
      if((op==="=="||op==="!=")&&!arithmetic(a)&&!arithmetic(b)){
        // A scan emits comparison frames. Evaluate each side exactly once.
        const left=operand(a),right=operand(b);
        return (op==="==")===(left===right)?1:0;
      }
      return [op,calc(a),calc(b)];
    }
    return num(operand(v));
  }
  function index(v:Json,length:number) {
    const i=num(read(v));
    if(!Number.isInteger(i)||i<0||i>=length)throw Error("Invalid list position");
    return i;
  }
  // While checking view references, only the failing value is unavailable.
  // Keep the surrounding records and lists so a bad input can be corrected
  // and a misspelled path is still rejected. Playback itself remains strict.
  function member(value:Json,key=""):Json {
    if(next!==undefined)return read(value,key);
    try {return read(value,key);}
    catch {return null;}
  }
  function fields(obj:Values):Values {
    return Object.fromEntries(Object.entries(obj).map(([key,value])=>[key,member(value,key)]));
  }
  function read(v:Json,target=""):Json {
    if(--budget<0)throw new RangeError("Calculation limit");
    if(typeof v==="string"&&v.startsWith("@"))return v==="@step"?step:stateValue(iteration??state,v);
    if(record(v)){
      if(!input(v))return fields(v);
      const id=v.$ as string;
      if(!Object.hasOwn(inputs,id))throw Error("Missing input: "+id);
      return inputs[id];
    }
    if(!Array.isArray(v))return v;
    const [,a,b,c]=v,op=operation(v,!frames.length);
    if(op===undefined)return v.map(item=>member(item));
    if(op==="if")return read(read(a)?b:c,target);
    if(arithmeticArity(op))return num(decimalResult(calc(v)));
    const list=read(a);
    if(!Array.isArray(list))throw Error("Expected a list");
    if(op==="len")return list.length;
    if(op==="at")return list[index(b,list.length)];
    const p=b===undefined?0:index(b,list.length);
    if(op==="argmin"||op==="argmax"){
      const field=typeof a==="string"?a.slice(1):target;
      const end=c===undefined?list.length-1:index(c,list.length);
      if(end<p)throw Error("Invalid range");
      const values=list.map(num),min=op==="argmin";
      let best=p;
      for(let i=p+1;i<=end;i++){
        const previous=best;
        if(min?values[i]<values[best]:values[i]>values[best])best=i;
        if(!frames.length)continue; // No earlier frame when computing the initial state.
        const indices=[best,best===i?previous:i];
        save({state,step,orders,focus:{field,indices},kind:min?"min":"max",detail:String(values[best])});
      }
      return best;
    }
    const result=list.slice();
    const order=identities.get(list)?.slice()??list.map((_,i)=>i);
    if(op==="swap"){
      const q=index(c,list.length);
      if(p===q){selfSwap=true;return list;}
      [result[p],result[q]]=[result[q],result[p]];
      [order[p],order[q]]=[order[q],order[p]];
      focus={field:target,indices:[q,p]};
      kind="swap";detail=list[p]+" ↔ "+list[q];
    }else if(op==="set"){
      result[p]=read(c);
      focus={field:target,indices:[p]};
      kind="set";detail=list[p]+" → "+result[p];
    }else throw Error("Unknown array operation");
    identities.set(result,order);
    return result;
  }
  state=fields(initial);
  if(next===undefined)return [{state,step,orders,kind:"start",detail:""}];
  const {rules,once,walk}=plan(next),untilStable=record(next);
  for(const [field] of editableArrays(initial)){
    if(!Object.hasOwn(edits,field))continue;
    const values=numbers(edits[field]);
    if(!values)throw Error("Invalid numeric list");
    state[field]=values;
  }
  signature=snapshot(state);
  save({state,step,orders,kind:"start",detail:""});
  function apply(rule:Rule,visit?:PlayFrame["focus"]){
    kind=visit?"mark":"step";detail="";focus=visit;selfSwap=false;
    const count=frames.length;
    const candidate={...state,...fields(rule[1])};
    const key=snapshot(candidate);
    const changed=signature!==key;
    if(!changed&&untilStable)return false;
    state=candidate;
    signature=key;
    orders={};
    for(const [name,value] of Object.entries(state)){
      const order=Array.isArray(value)&&identities.get(value);
      if(order)orders[name]=order;
    }
    if(++step>512)throw new RangeError("Playback limit");
    if(!changed&&(frames.length>count||(walk&&selfSwap))&&!rule[2]){
      // The last comparison already shows the result of a no-op swap.
      if(frames.length>count)frames[frames.length-1].step=step;
    }else save({state,step,orders,focus,kind:rule[2]?"step":kind,detail:rule[2]??detail});
    return changed;
  }
  if(walk){
    const {field,pairs,repeat}=walk;
    const list=state[field];
    if(!Array.isArray(list))throw Error("Expected a list to traverse");
    // Each visit sees the last update. Bound repeated passes even if the values never settle.
    const count=pairs?list.length-1:list.length;
    let items=list;
    for(let pass=0;pass<(repeat?list.length:1);pass++){
      let changed=false;
      for(let i=0;i<count;i++){
        iteration={...state,i,x:items[i],...(pairs?{j:i+1,y:items[i+1]}:{})};
        if(apply(rules[0],{field,indices:pairs?[i,i+1]:[i]}))changed=true;
        const current=state[field];
        if(!Array.isArray(current)||current.length!==list.length)throw Error("Cannot resize the list during a sweep");
        items=current;
      }
      if(!changed)break;
    }
  }else while(true){
    const rule=once?rules[step]:rules.find(([test])=>read(test));
    if(!rule||(!apply(rule)&&untilStable))break;
  }
  return frames;
}
