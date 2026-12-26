import type {Ast} from "./answer.ts";
import type {PlayPlan} from "./answer-play.ts";
import {arithmeticArgs} from "./formula.ts";
import {arithmeticArity} from "./decimal.ts";
import {stateReference,validKey} from "./play.ts";
import type {Json} from "./surface.ts";

type Values=Record<string,Json>;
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

function steps(next:Json):{once:boolean;rules:Rule[];walk?:{field:string;pairs:boolean;repeat:boolean}} {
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
export function compilePlay(initial:Values,next:Json,compile:(expr:Json)=>Ast):PlayPlan {
  const keys=Object.keys(initial);
  if(!keys.length || keys.length>24 || !keys.every(validKey))throw Error("Invalid Play state names");
  const {once,rules,walk}=steps(next);
  const locals=walk?(walk.pairs?["i","x","j","y"]:["i","x"]):[];
  if(walk&&(!keys.includes(walk.field)||keys.some(key=>locals.includes(key))))throw Error("Expected a state list and distinct iteration names");
  let remaining=512;
  function check(v:Json,seed:boolean,depth=0):void {
    if(--remaining<0 || depth>10)throw Error("Play exceeds expression limits");
    if(record(v)){
      if(input(v))return;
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
  function lower(value:Json,seed:boolean):Ast {
    if(Array.isArray(value)){
      const op=operation(value,seed);
      if(op===undefined)return {type:"ArrayExpression",elements:value.map(item=>lower(item,seed))};
      if(arity.has(op)&&op!=="if")return {type:"ArrayOperation",operator:op,arguments:value.slice(1).map(item=>lower(item,seed))};
      return compile([op,...value.slice(1)]);
    }
    if(record(value)&&!input(value)&&!Object.getOwnPropertySymbols(value).length){
      return {type:"ObjectExpression",properties:Object.entries(value).map(([key,item])=>({
        type:"Property",key:{type:"Literal",value:key},value:lower(item,seed),
      }))};
    }
    return compile(value);
  }
  const fields=(values:Values,seed:boolean)=>Object.fromEntries(Object.entries(values).map(([key,value])=>[key,lower(value,seed)]));
  return {
    initial:fields(initial,true),once,untilStable:record(next),walk,
    transitions:rules.map(([when,patch,note])=>({when:lower(when,false),patch:fields(patch,false),note})),
  };
}
