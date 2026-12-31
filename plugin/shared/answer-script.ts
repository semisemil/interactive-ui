import {calculatedText} from "./number-format.ts";
import {generate,GENERATOR,type State} from "./vendor/astring.js";
import type {AnswerNode,AnswerState,Ast} from "./answer.ts";
import type {Json} from "./surface.ts";
import {runIsolated} from "./answer-vm.ts";
import {planCalculations,calculations,type Formula} from "./calculations.ts";

const quote=JSON.stringify;
// Remove JSX wrapper indentation without flattening Markdown lists or code blocks.
function proseText(value:string){
  const indent=/^[ \t]*\r?\n([ \t]*)/.exec(value)?.[1];
  if(indent===undefined)return value;
  const lines=value.split(/\r?\n/).slice(1);
  if(!lines.at(-1)?.trim())lines.pop();
  return lines.map(line=>line.startsWith(indent)?line.slice(indent.length):line).join("\n");
}
function emit(node:Ast):string {
  return generate(node,{generator});
}

// Only JSX has Answer-specific syntax. Leave JavaScript to the engine,
// including nested functions, destructuring, iteration and local mutation.
function element(node:Ast,out:State,expression=(value:Ast)=>out.write(emit(value))){
  const tag=node.openingElement?.name.name??"box";
  const attrs:Ast[]=node.openingElement?.attributes??[];
  const changes=attrs.filter(attr=>attr.name?.name==="onChange");
  const handler=changes[0]?.value?.expression;
  const field=handler?.body?.properties?.[0];
  // A direct value binding has no closure to recreate. A spread, computed
  // key, default parameter or extra write still needs the original callback.
  const target=tag==="table"?node.targets?.rows:node.targets?.value;
  const direct=typeof target==="string" && changes.length===1 &&
    !attrs.some(attr=>attr.type==="JSXSpreadAttribute") &&
    handler?.type==="ArrowFunctionExpression" && handler.params.length===1 && handler.params[0].type==="Identifier" &&
    handler.body.type==="ObjectExpression" && handler.body.properties.length===1 &&
    field.type==="Property" && !field.computed && field.key.name===target &&
    field.value.type==="Identifier" && field.value.name===handler.params[0].name;
  out.write("__element("+quote(tag)+",{");
  for(const [index,attr] of attrs.entries()){
    if(index)out.write(",");
    if(attr.type==="JSXSpreadAttribute"){
      out.write("...("+emit(attr.argument)+")");
      continue;
    }
    const name=attr.name.name,value=attr.value;
    out.write(quote(name)+":");
    if(value?.type==="JSXExpressionContainer"){
      out.write("(");expression(value.expression);out.write(")");
    }else if(value){
      let text=value.value;
      if(tag==="math" && name==="tex" && /\\\\[a-zA-Z]/.test(text) && !/(^|[^\\])\\[a-zA-Z]/.test(text))
        text=text.replace(/\\\\/g,"\\");
      out.write(quote(text));
    }else out.write("true");
  }
  out.write("},[");
  let comma=false;
  for(const child of node.children){
    if(child.type==="JSXExpressionContainer" && child.expression.type==="JSXEmptyExpression")continue;
    if(child.type==="JSXText" && !child.value.trim())continue;
    if(comma)out.write(",");
    comma=true;
    if(child.type==="JSXText"){
      const prose=tag==="details" || tag==="text";
      out.write(quote(prose ? proseText(child.value) : child.value.replace(/\s*\n\s*/g," ")));
    }
    else if(child.type==="JSXExpressionContainer"){
      out.write("(");expression(child.expression);out.write(")");
    }else element(child,out,expression);
  }
  const lastRows=tag.toLowerCase()==="table" && attrs.findLast(attr=>attr.type==="JSXSpreadAttribute" || attr.name?.name==="rows");
  const override=lastRows && lastRows.type==="JSXSpreadAttribute" ? literalState(lastRows.argument) : undefined;
  const literalRows=override && typeof override==="object" && "rows" in override && Array.isArray(override.rows);
  const flags=lastRows && node.targets?.rows ? ","+!!direct+","+!!literalRows : direct?",true":"";
  out.write("],"+quote(node.viewId??null)+","+quote(node.targets??null)+flags+")");
}
function metered(node:Ast,out:State){
  const statements=node.body.type==="BlockStatement"?node.body.body:[{type:"ReturnStatement",argument:node.body}];
  const enter={type:"ExpressionStatement",expression:{type:"CallExpression",callee:{type:"Identifier",name:"__enter"},arguments:[]}};
  GENERATOR[node.type].call(generator,{...node,body:{type:"BlockStatement",body:[enter,...statements]}},out);
}
// Validate explicit formula calls only. Passing a built-in as a value
// (e.g. to Array.map) must preserve its native JS call semantics.
function call(node:Ast,out:State){
  const member=node.callee;
  if(member.type==="MemberExpression" && member.object.name==="Math" && !member.computed && !member.optional && !node.optional){
    node={...node,callee:{type:"Identifier",name:"__formula"},arguments:[
      member.object,{type:"Literal",value:member.property.name},...node.arguments
    ]};
  }
  GENERATOR.CallExpression.call(generator,node,out);
}
const generator={...GENERATOR,JSXElement:element,JSXFragment:element,CallExpression:call,
  ArrowFunctionExpression:metered,FunctionExpression:metered,FunctionDeclaration:metered};

// The protocol is JSON in both directions. Only an event slot crosses the
// boundary, never a function, object reference or live guest realm.
const bootstrap=String.raw`
"use strict";
// JS engines charge built-in iteration differently from explicit loops.
let __calls=0;
function __enter(){if(++__calls>50000)throw Error("Answer callback limit");}
`;
const displayHelpers=String.raw`
const __callbacks=[];
const __nodes=new WeakSet();
function __add(children,v){
  if(Array.isArray(v)){
    for(const c of v)__add(children,c);
  }else if(__nodes.has(v))children.push(v);
  else if(v!=null && typeof v!=="boolean"){
    if(typeof v==="number"){
      if(!Number.isFinite(v))v="\u2014";
      else { children.push(v); return; }
    }
    children.push(String(v));
  }
}
function __display(value,node,key){
  if(typeof value==="number"&&!Number.isFinite(value)){
    (node.missing??=[]).push(key);
    return "\u2014";
  }
  if(Array.isArray(value))return value.map(v=>__display(v,node,key));
  if(value&&typeof value==="object")return Object.fromEntries(Object.entries(value).map(([k,v])=>[k,__display(v,node,key)]));
  return value;
}
function __element(tag,props,values,id,targets,direct,literalRows){
  const node={tag,props,children:values.length?[]:values};
  if(values.length)for(const v of values)__add(node.children,v);
  if(id!==null)node.id=id;
  // A spread can replace rows after JSX recorded the target. Resolve the final array before serialization.
  if(tag.toLowerCase()==="table" && Array.isArray(props.rows)){
    const declared=targets?.rows;
    if(!declared || state[declared]!==props.rows){
      const actual=Object.keys(state).find(key=>state[key]===props.rows);
      // Older saved plans omitted the flag. Their stored rows already include any initial override.
      if(literalRows!==false && declared && typeof props.onChange==="function" && !actual)node.literalRows=true;
      else{
        const conflict=declared && typeof props.onChange==="function";
        targets={...targets,rows:!conflict && actual && /^[\w$-]+$/.test(actual) ? actual : undefined};
      }
    }
  }
  if(targets)node.targets=targets;
  if(direct)node.direct=tag==="table"?targets.rows:targets.value;
  for(const k in props){
    const v=props[k];
    // JSON drops undefined keys. Never turn an invalid source into a plain drawing.
    if(v===undefined && tag.toLowerCase()==="drawing" && k==="src")throw Error("Missing drawing source");
    if(typeof v==="function"){
      (node.events??={})[k]=__callbacks.push(v)-1;
      delete props[k];
    }else if(typeof v==="object" || typeof v==="number"&&!Number.isFinite(v)){
      props[k]=__display(v,node,k);
    }
  }
  __nodes.add(node);
  return node;
}
`;
const freezeHelper=String.raw`
function __freeze(value){
  if(value&&typeof value==="object"){
    Object.freeze(value);
    if(Array.isArray(value)){
      for(let i=0;i<value.length;i++)if(typeof value[i]==="object")__freeze(value[i]);
    }else{
      for(const child of Object.values(value))if(typeof child==="object")__freeze(child);
    }
  }
  return value;
}
`;
const patchHelper=String.raw`
function __patch(value){
  return JSON.stringify(value,(key,item)=>{
    if(!["object","number","string","boolean"].includes(typeof item) ||
       typeof item==="number"&&!Number.isFinite(item) ||
       item && typeof item==="object" && !Array.isArray(item) && ![Object.prototype,null].includes(Object.getPrototypeOf(item)))
      throw Error("Answer state must be finite JSON");
    return item;
  });
}
`;
const formulaHelper=String.raw`
function __formula(receiver,name,...args){
  const fn=receiver[name];
  if(receiver===Math && !["hypot","max","min"].includes(name) &&
    (args.length!==fn.length || name==="atan2" && args[0]===0 && args[1]===0))return NaN;
  return Reflect.apply(fn,receiver,args);
}
`;

// JSX can also occur in a helper declared before the root element.
function calculationHelpers(source:string) {
  return (source.includes("__element") ? displayHelpers : "") +
    (source.includes("__formula") ? formulaHelper : "");
}

// Only the first declaration can be initialized without running preceding code.
// Leave expressions, spreads, computed keys and non-JSON literals to QuickJS.
function literalState(node:Ast):Json|undefined {
  if(node.type==="Literal"){
    const v=node.value;
    return v===null || typeof v==="boolean" || typeof v==="string" || Number.isSafeInteger(v) ? v : undefined;
  }
  if(node.type==="ArrayExpression"){
    const values=[];
    for(const element of node.elements){
      const value=element ? literalState(element) : undefined;
      if(value===undefined)return;
      values.push(value);
    }
    return values;
  }
  if(node.type==="ObjectExpression"){
    const values:AnswerState={};
    for(const prop of node.properties){
      if(prop.type!=="Property" || prop.computed || prop.kind!=="init")return;
      const name=prop.key.type==="Identifier"?prop.key.name:prop.key.value;
      if(typeof name!=="string" || name==="__proto__")return;
      const value=literalState(prop.value);
      if(value===undefined)return;
      values[name]=value;
    }
    return values;
  }
}

export function compileScript(statements:Ast[],root:Ast){
  const declarations=statements.flatMap(statement=>statement.type==="VariableDeclaration"
    ? statement.declarations.map((decl:Ast)=>({...statement,declarations:[decl]})) : [statement]);
  const stateIndex=declarations.findIndex(s=>s.declarations?.[0].id.name==="state");
  const setup=declarations.filter((_,i)=>i!==stateIndex);
  const candidates=planCalculations(setup,root);
  const formulas:Formula[]=[];
  let code="";
  function expression(node:Ast){
    const start=code.length;
    code+=emit(node);
    const info=candidates.get(node);
    if(info)formulas.push({...info,start,end:code.length});
  }
  const lines:string[]=[];
  for(const statement of setup){
    if(lines.length)code+="\n";
    const start=code.length;
    const decl=statement.declarations?.[0];
    if(decl && candidates.has(decl.init)){
      code+="const "+emit(decl.id)+" = ";
      expression(decl.init);
      code+=";";
    }else code+=emit(statement);
    lines.push(code.slice(start));
  }
  const init=stateIndex===0 ? declarations[0].declarations[0].init : undefined;
  let initializer=init?.type==="ObjectExpression" ? literalState(init) : undefined;
  if(stateIndex>=0 && initializer===undefined){
    // Keep later declarations in scope for hoisting, without executing them.
    lines.splice(stateIndex,0,emit(declarations[stateIndex]),"return state;");
    initializer="__patch((()=>{"+lines.join("\n")+"})());";
  }
  const body=code;
  code+="\n";
  element(root,{write:s=>{code+=s;}},expression);
  return {initializer,setup:body,view:code.slice(body.length+1),formulas};
}

// Older script plans have no proof of reusable ranges. Execute them in full.
export function bindScript(source:{setup:string;view:string;formulas?:Formula[]}){
  const {setup,view,formulas}=source;
  return {setup,view,calculate:calculations(setup,view,formulas)};
}

export function initialize(initializer:Json|undefined):unknown {
  if(typeof initializer!=="string")return initializer??{};
  return JSON.parse(runIsolated(bootstrap+calculationHelpers(initializer)+patchHelper+initializer));
}

export function javascript(script:ReturnType<typeof bindScript>,state:AnswerState,serial:number,clock:object|undefined,dt?:number){
  const live=clock!==undefined;
  clock??={time:0,position:0,last:0,running:false};
  const input=quote({state,serial,clock});
  const calculation=script.calculate(state,serial,clock,dt!==undefined,live);
  const source=freezeHelper+(calculation?.helpers??"")+"\nconst {state,serial,clock}=__freeze(JSON.parse("+quote(input)+"));\nconst __run=()=>{\n"+(calculation?.setup??script.setup)+"\n";
  if(dt!==undefined)return JSON.parse(runIsolated(bootstrap+calculationHelpers(script.setup)+patchHelper+source+"return tick("+dt+");}; __patch(__run());"));
  const formula=script.setup.includes("__formula") || script.view.includes("__formula") ? formulaHelper : "";
  const render=bootstrap+displayHelpers+formula+source+"return "+(calculation?.view??script.view)+";}; const __root=__run();\n";
  const logging=calculation && "read" in calculation ? calculation : undefined;
  const output=runIsolated(render+(logging?.result??"JSON.stringify(__root);"));
  const result=logging?logging.read(output):JSON.parse(output);
  let count=0;
  function restore(value:any,depth:number):AnswerNode {
    if(depth>64||++count>2048)throw Error("Answer display limit exceeded");
    const {tag,props,children,id,targets,missing,events,direct}=value;
    if(typeof tag!=="string"||!props||typeof props!=="object"||Array.isArray(props)||!Array.isArray(children))throw Error("Invalid answer element");
    const node:AnswerNode={tag,props,children:children.map((child:any)=>typeof child==="number"?calculatedText(child):typeof child==="string"?child:restore(child,depth+1))};
    if(value.literalRows && targets?.rows && (typeof props.fields==="string" || props.columns?.edit)){
      node.initialRows=props.rows;
      props.rows=state[targets.rows];
    }
    if(id)node.id=id;
    if(targets)node.targets=targets;
    if(missing)node.missing=new Set(missing);
    for(const [name,slot] of Object.entries(events??{})){
      if(!Number.isSafeInteger(slot)||!["onClick","onChange","onDrop","onDrag"].includes(name))throw Error("Invalid answer event");
      // A draft can only replace its own field. Never pass private text to a guest callback.
      if(name==="onChange" && tag==="inputform")props[name]=(draft:unknown)=>({[targets.answers]:draft});
      else props[name]=(...args:unknown[])=>{
        const input=args[0];
        if(name==="onChange" && typeof direct==="string" && Object.hasOwn(state,direct)){
          if(tag==="table" && direct===targets?.rows && Array.isArray(input)){
            // Preserve the JSON boundary: a caller may still hold and mutate the edited rows.
            const rows=quote(input);
            if(rows.length<=65536)return {[direct]:JSON.parse(rows)};
          }else if(direct===targets?.value && (typeof input==="boolean" ||
            typeof input==="number" && Number.isFinite(input) || typeof input==="string" && input.length<=65536)){
            return {[direct]:Object.is(input,-0)?0:input};
          }
        }
        return JSON.parse(runIsolated(render+patchHelper+"__patch(__callbacks["+slot+"](...JSON.parse("+quote(quote(args))+")));"));
      };
    }
    return node;
  }
  return restore(result,0);
}
