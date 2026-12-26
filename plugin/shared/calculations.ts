import type {AnswerState,Ast} from "./answer.ts";

export type Formula={start:number;end:number;inputs:string[];freshArray:boolean};
type Cell={literal:string;calls:number};
const globals=new Set(["Math","Number","String","Boolean","Array","undefined","NaN","Infinity"]);
const iterators=new Set(["map","filter","reduce","reduceRight","find","findIndex","every","some","flatMap","toSorted"]);
const methods=new Set(["includes","slice",
  "at","indexOf","lastIndexOf","join","concat","flat","toReversed",
  "isFinite","isInteger","isNaN","parseInt","parseFloat","toFixed","toPrecision","trim","split","toLowerCase","toUpperCase"]);

// Resolve call targets on the original AST. A method safe to read is not
// necessarily safe to invoke, including when another method invokes it.
export function planCalculations(statements:Ast[],root:Ast) {
  const entries=new Map<Ast,Omit<Formula,"start"|"end">>();
  const bindings=new Map<string,Set<string>>();
  const functions=new Set(["Number","String","Boolean"]);
  const arrays=new Set<string>();
  if(statements.some(s=>globals.has(s.id?.name) || s.declarations?.some((d:Ast)=>globals.has(d.id.name))))return entries;
  const inputs=new Set<string>();
  let locals=new Set<string>();
  let captured=new Set<string>();
  function scoped(node:Ast){
    const outer=locals;
    locals=new Set(outer);
    const ok=node.type==="BlockStatement" ? node.body.every(pure) :
      node.init && pure(node.init) && node.test && pure(node.test) && node.update && pure(node.update) && pure(node.body);
    locals=outer;
    return !!ok;
  }
  function unshadowed(name:string){
    return !locals.has(name) && !captured.has(name);
  }
  function callable(fn:Ast){
    return fn.type==="ArrowFunctionExpression" || fn.type==="FunctionExpression" ||
      fn.type==="Identifier" && unshadowed(fn.name) && functions.has(fn.name);
  }
  function arrayResult(node:Ast):boolean {
    if(node.type==="ArrayExpression")return true;
    const fn=node.callee;
    if(node.type!=="CallExpression" || fn.type!=="MemberExpression" || fn.computed)return false;
    return fn.object.name==="Array" && ["of","from"].includes(fn.property.name) ||
      ["map","filter","slice","toReversed","toSorted","flat","flatMap"].includes(fn.property.name);
  }
  function safeCall(node:Ast):boolean {
    const fn=node.callee;
    if(fn.type!=="MemberExpression")return callable(fn);
    if(fn.computed)return false;
    const receiver=fn.object,name=fn.property.name;
    if(receiver.type==="Identifier" && unshadowed(receiver.name)){
      if(receiver.name==="Math")return name!=="random";
      if(receiver.name==="Array")return name==="from" ? node.arguments.length<2 || callable(node.arguments[1]) :
        name==="of" || name==="isArray";
      if(receiver.name==="Number")return methods.has(name);
    }
    // Only native receivers with known provenance can use the built-in rules.
    const known=receiver.type==="Identifier" && unshadowed(receiver.name) && arrays.has(receiver.name) ||
      receiver.type==="MemberExpression" && receiver.object.name==="state" && unshadowed("state") ||
      receiver.type==="Literal" || arrayResult(receiver);
    if(!known)return false;
    if(iterators.has(name))return node.arguments.length ? callable(node.arguments[0]) : name==="toSorted";
    return methods.has(name);
  }
  function pure(node:Ast):boolean {
    switch(node.type){
      case "Literal":return !node.regex;
      case "Identifier":{
        const name=node.name;
        if(locals.has(name)||captured.has(name))return true;
        const deps=bindings.get(name);
        if(deps){for(const dep of deps)inputs.add(dep);return true;}
        if(name==="state" || name==="clock" || name==="serial"){inputs.add(name);return true;}
        return globals.has(name);
      }
      case "MemberExpression":{
        const base=node.object.name;
        const key=node.computed?node.property.value:node.property.name;
        if((base==="state"||base==="clock") && typeof key==="string" &&
          !locals.has(base) && !captured.has(base) && !bindings.has(base)){
          inputs.add(base+"."+key);
          return true;
        }
        return pure(node.object) && (!node.computed || pure(node.property));
      }
      case "CallExpression":{
        return safeCall(node) && pure(node.callee) && node.arguments.every(pure);
      }
      case "ArrowFunctionExpression":case "FunctionExpression":case "FunctionDeclaration":{
        if(node.generator || node.async || node.params.some((p:Ast)=>p.type!=="Identifier"))return false;
        const outer=locals,previous=captured;
        captured=new Set([...captured,...outer]);
        locals=new Set(node.params.map((p:Ast)=>p.name));
        const ok=pure(node.body);
        locals=outer;
        captured=previous;
        return ok;
      }
      case "BlockStatement":case "ForStatement":return scoped(node);
      case "ExpressionStatement":return pure(node.expression);
      case "ReturnStatement":return !node.argument||pure(node.argument);
      case "VariableDeclaration":
        return node.kind!=="var" && node.declarations.every((d:Ast)=>{
          if(d.id.type!=="Identifier" || d.init && !pure(d.init))return false;
          locals.add(d.id.name);
          return true;
        });
      case "IfStatement":case "ConditionalExpression":
        return pure(node.test) && pure(node.consequent) && (!node.alternate||pure(node.alternate));
      case "AssignmentExpression":return locals.has(node.left.name) && pure(node.right);
      case "UpdateExpression":return locals.has(node.argument.name);
      case "UnaryExpression":return node.operator!=="delete" && pure(node.argument);
      case "BinaryExpression":case "LogicalExpression":return pure(node.left)&&pure(node.right);
      case "ArrayExpression":return node.elements.every((e:Ast)=>e && pure(e));
      case "ObjectExpression":return node.properties.every((p:Ast)=>p.type==="Property" &&
        p.kind==="init" && !p.computed && !["valueOf","toString","__proto__"].includes(p.key.name??p.key.value) && pure(p.value));
      case "TemplateLiteral":return node.expressions.every(pure);
      default:return false;
    }
  }
  function record(init:Ast){
    if(!["CallExpression","BinaryExpression","LogicalExpression","ConditionalExpression","TemplateLiteral","UnaryExpression"].includes(init.type))return;
    const method=init.callee,receiver=method?.object;
    const freshArray=method?.type==="MemberExpression" && !method.computed && (
      receiver.name==="Array" && ["from","of"].includes(method.property.name) ||
      receiver.type==="MemberExpression" && receiver.object.name==="state" && !bindings.has("state") &&
        ["map","filter","slice","toReversed","toSorted"].includes(method.property.name));
    entries.set(init,{inputs:[...inputs],freshArray});
  }
  // Visit direct JSX expressions in evaluation order, not inside callbacks
  // or repeated map bodies whose local bindings vary by occurrence.
  function display(node:Ast):boolean{
    if(node.type==="JSXElement" || node.type==="JSXFragment"){
      for(const attr of node.openingElement?.attributes??[]){
        if(attr.type==="JSXSpreadAttribute")return false;
        if(attr.value && !display(attr.value))return false;
      }
      return node.children.every(display);
    }
    if(node.type==="JSXText" || node.type==="JSXEmptyExpression")return true;
    if(node.type==="JSXExpressionContainer")return display(node.expression);
    if(node.type==="ArrowFunctionExpression" || node.type==="FunctionExpression")return true;
    inputs.clear();
    if(!pure(node))return false;
    record(node);
    return true;
  }
  for(const statement of statements){
    const decl=statement.type==="FunctionDeclaration" ? statement : statement.declarations?.[0];
    if(!decl || decl.id?.type!=="Identifier" || decl!==statement &&
      (statement.kind!=="const" || statement.declarations.length!==1))return entries;
    const init=decl===statement ? decl : decl.init;
    const fn=init.type==="ArrowFunctionExpression" || init.type==="FunctionExpression" || init===statement;
    inputs.clear();
    if(!pure(init)){
      if(fn)continue;
      return entries;
    }
    bindings.set(decl.id.name,new Set(inputs));
    if(fn)functions.add(decl.id.name);
    else{
      if(arrayResult(init))arrays.add(decl.id.name);
      record(init);
    }
  }
  display(root);
  return entries;
}

// Preserve object identity: only fresh arrays with scalar elements can be
// copied back as literals. Retain the original callback charge on hits.
const capture=`
let __log="";
function __scalar(v){
  return v===null || typeof v==="boolean" ||
    typeof v==="number" && Number.isFinite(v) && !Object.is(v,-0) ||
    typeof v==="string" && v.length<=4096;
}
function __capture(i,start,v,array){
  if(__log.length>=65536)return v;
  if(!__scalar(v)){
    if(!array || !Array.isArray(v) || v.length>2048)return v;
    let size=0;
    for(const item of v){
      if(!__scalar(item))return v;
      size+=typeof item==="string"?item.length*6+3:26;
      if(size+__log.length>65536)return v;
    }
  }
  const part=JSON.stringify([i,__calls-start,v]);
  if(__log.length+part.length<65536)__log+=","+part;
  return v;
}
`;

export function calculations(setup:string,view:string,entries:Formula[]=[]){
  let first=true;
  const source=setup+"\n"+view;
  let prior=new Map<string,string|undefined>();
  let cells=new Map<number,Cell>();
  let moving=new Set<number>();
  return (state:AnswerState,serial:number,clock:object,tick:boolean,live:boolean)=>{
    if(!entries.length)return;
    if(first){
      first=false;
      if(!live)return;
    }
    const count=entries.length;
    const inputs=new Map<string,string|undefined>();
    function unchanged(input:string){
      if(!inputs.has(input)){
        const value=input==="serial"?serial:input==="state"?state:input==="clock"?clock:
          input.startsWith("state.")?state[input.slice(6)]:(clock as Record<string,unknown>)[input.slice(6)];
        inputs.set(input,JSON.stringify(value));
      }
      return prior.get(input)===inputs.get(input);
    }
    let offset=0,body="",prelude:string|undefined,charge=0,logging=false;
    const next=new Map<number,Cell>();
    const changed=new Set<number>();
    for(const [i,item] of entries.entries()){
      if(item.start>setup.length && prelude===undefined){
        if(tick)break;
        prelude=body+setup.slice(offset);
        body="";
        offset=setup.length+1;
      }
      body+=source.slice(offset,item.start);
      const cell=cells.get(i);
      let matches=true;
      for(const input of item.inputs)if(!unchanged(input))matches=false;
      if(!matches && prior.size)changed.add(i);
      if(cell && matches){
        next.set(i,cell);
        charge+=cell.calls;
        body+=cell.literal;
      }else if(tick || !matches && moving.has(i) && !cell?.calls){
        // Don't ship cheap results back across the VM boundary on every
        // sample of a changing input. Capture again when the input settles.
        body+=source.slice(item.start,item.end);
      }
      else{
        logging=true;
        body+="__capture("+i+",__calls,("+source.slice(item.start,item.end)+")"+(item.freshArray?",true":"")+")";
      }
      offset=item.end;
    }
    body+=source.slice(offset,prelude===undefined?setup.length:undefined);
    if(charge>50000)throw Error("Answer callback limit");
    const helpers=(charge?"__calls="+charge+";":"")+(logging?capture:"");
    const script={setup:prelude??body,view:prelude===undefined?view:body,helpers};
    if(!tick){
      prior=inputs;
      cells=next;
      moving=changed;
    }
    if(!logging)return script;
    return {...script,
      result:'const __out=JSON.stringify(__root); __out.length+__log.length<1000000 ? __out+"\\n"+__log : __out;',
      read(raw:string){
        const newline=raw.indexOf("\n");
        if(newline<0)return JSON.parse(raw);
        const root=JSON.parse(raw.slice(0,newline));
        const log=raw.slice(newline+1);
        const scalar=(v:unknown)=>v===null || Number.isFinite(v) || typeof v==="string" || typeof v==="boolean";
        if(log)for(const [id,calls,value] of JSON.parse("["+log.slice(1)+"]")){
          if(Number.isInteger(id) && id>=0 && id<count && Number.isInteger(calls) && calls>=0 && calls<=50000 &&
            (scalar(value) || entries[id].freshArray && Array.isArray(value) && value.every(scalar)))
            next.set(id,{calls,literal:"("+JSON.stringify(value)+")"});
        }
        return root;
      }};
  };
}
