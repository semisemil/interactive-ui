import {generate,GENERATOR,type State} from "./vendor/astring.js";
import type {AnswerNode,AnswerState,Ast} from "./answer.ts";
import {runIsolated} from "./answer-vm.ts";

const quote=JSON.stringify;
function emit(node:Ast):string {
  return generate(node,{generator});
}

// Only JSX has Answer-specific syntax. Leave JavaScript to the engine,
// including nested functions, destructuring, iteration and local mutation.
function element(node:Ast,out:State){
  const tag=node.openingElement?.name.name??"box";
  const properties:string[]=[];
  for(const attr of node.openingElement?.attributes??[]){
    if(attr.type==="JSXSpreadAttribute"){
      properties.push("...("+emit(attr.argument)+")");
      continue;
    }
    const name=attr.name.name;
    const value=attr.value;
    let expression="true";
    if(value?.type==="JSXExpressionContainer")expression="("+emit(value.expression)+")";
    else if(value){
      let text=value.value;
      if(tag==="math" && name==="tex" && /\\\\[A-Za-z]/.test(text) && !/(^|[^\\])\\[A-Za-z]/.test(text))
        text=text.replace(/\\\\/g,"\\");
      expression=quote(text);
    }
    properties.push(quote(name)+":"+expression);
  }
  const children:string[]=[];
  for(const child of node.children){
    if(child.type==="JSXText"){
      const text=child.value.replace(/\s*\n\s*/g," ");
      if(text.trim())children.push(quote(text));
    }else if(child.type==="JSXExpressionContainer"){
      if(child.expression.type!=="JSXEmptyExpression")children.push("("+emit(child.expression)+")");
    }else children.push(emit(child));
  }
  out.write("__element("+quote(tag)+",{"+properties.join(",")+"},["+children.join(",")+"],"+
    quote(node.viewId??null)+","+quote(node.targets??null)+")");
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
const __callbacks=[];
const __nodes=new WeakSet();
function __add(children,v){
  if(Array.isArray(v)){
    for(const c of v)__add(children,c);
  }else if(__nodes.has(v))children.push(v);
  else if(v!=null && typeof v!=="boolean"){
    if(typeof v==="number"){
      if(!Number.isFinite(v))v="\u2014";
      else if(!Number.isInteger(v)){
        const short=Number(v.toPrecision(12));
        if(Math.abs(short-v)<=Number.EPSILON*Math.abs(v))v=short;
      }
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
function __element(tag,props,values,id,targets){
  const node={tag,props,children:values.length?[]:values};
  if(values.length)for(const v of values)__add(node.children,v);
  if(id!==null)node.id=id;
  if(targets)node.targets=targets;
  for(const k in props){
    const v=props[k];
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
function __freeze(value){
  if(value&&typeof value==="object"){
    Object.freeze(value);
    for(const child of Object.values(value))__freeze(child);
  }
  return value;
}
function __patch(value){
  return JSON.stringify(value,(key,item)=>{
    if(!["object","number","string","boolean"].includes(typeof item) ||
       typeof item==="number"&&!Number.isFinite(item) ||
       item && typeof item==="object" && !Array.isArray(item) && ![Object.prototype,null].includes(Object.getPrototypeOf(item)))
      throw Error("Answer state must be finite JSON");
    return item;
  });
}
function __formula(receiver,name,...args){
  const fn=receiver[name];
  if(receiver===Math && !["hypot","max","min"].includes(name) &&
    (args.length!==fn.length || name==="atan2" && args[0]===0 && args[1]===0))return NaN;
  return Reflect.apply(fn,receiver,args);
}
`;

export function compileScript(statements:Ast[],root:Ast){
  const setup:string[]=[];
  let stateIndex=-1;
  for(const statement of statements){
    if(statement.type!=="VariableDeclaration"){setup.push(emit(statement));continue;}
    for(const declaration of statement.declarations){
      if(declaration.id.name==="state")stateIndex=setup.length;
      setup.push(emit({...statement,declarations:[declaration]}));
    }
  }
  let initializer="";
  if(stateIndex>=0){
    // Keep later declarations in scope for JS hoisting, without executing
    // anything after the initial state declaration during initialization.
    const once=setup.slice();
    once.splice(stateIndex+1,0,"return state;");
    initializer="__patch((()=>{"+once.join("\n")+"})());";
    setup.splice(stateIndex,1);
  }
  return {initializer,setup:setup.join("\n"),view:emit(root)};
}

export function initialize(initializer:string):unknown {
  return initializer?JSON.parse(runIsolated(bootstrap+initializer)):{};
}

export function javascript(script:{setup:string;view:string},state:AnswerState,serial:number,clock:object|undefined,dt?:number){
  const input=quote({state,serial,clock:clock??{time:0,position:0,last:0,running:false}});
  const source=bootstrap+"\nconst {state,serial,clock}=__freeze(JSON.parse("+quote(input)+"));\nconst __run=()=>{\n"+script.setup+"\n";
  if(dt!==undefined)return JSON.parse(runIsolated(source+"return tick("+dt+");}; __patch(__run());"));
  const render=source+"return "+script.view+";}; const __root=__run();\n";
  const result=JSON.parse(runIsolated(render+"JSON.stringify(__root);"));
  let count=0;
  function restore(value:any,depth:number):AnswerNode {
    if(depth>64||++count>2048)throw Error("Answer display limit exceeded");
    const {tag,props,children,id,targets,missing,events}=value;
    if(typeof tag!=="string"||!props||typeof props!=="object"||Array.isArray(props)||!Array.isArray(children))throw Error("Invalid answer element");
    const node:AnswerNode={tag,props,children:children.map((child:any)=>typeof child==="string"?child:restore(child,depth+1))};
    if(id)node.id=id;
    if(targets)node.targets=targets;
    if(missing)node.missing=new Set(missing);
    for(const [name,slot] of Object.entries(events??{})){
      if(!Number.isSafeInteger(slot)||!["onClick","onChange","onDrop","onDrag"].includes(name))throw Error("Invalid answer event");
      // A draft can only replace its own field. Never pass private text to a guest callback.
      if(name==="onChange" && tag==="inputform")props[name]=(draft:unknown)=>({[targets.answers]:draft});
      else props[name]=(...args:unknown[])=>JSON.parse(runIsolated(render+"__patch(__callbacks["+slot+"](...JSON.parse("+quote(quote(args))+")));"));
    }
    return node;
  }
  return restore(result,0);
}
