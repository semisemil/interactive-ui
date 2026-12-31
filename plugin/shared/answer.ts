import { Parser } from "acorn";
import jsx from "acorn-jsx";
import type { Json } from "./surface.ts";
import {bindScript,compileScript,initialize,javascript} from "./answer-script.ts";
import { Decimal } from "./decimal.ts";
import {initialSample,runPlay,runArray,type OnCompare} from "./answer-play.ts";
import type {PlayFrame} from "./play.ts";
import {sourceValue, calculatedText} from "./number-format.ts";
import {answerNodes,type RenderNode} from "./answer-tree.ts";
import {type AnswerState,StateBudget,blocked,json,key,stateValue} from "./answer-state.ts";
import { normalizeAnswer } from "./answer-semantics.ts";
import { readTarget, writeTarget } from "./model-path.ts";
export {isAnswerSource} from "./authoring-source.ts";

export type AnswerNode = {
  id?:string;
  binding?:string;
  editable?:string[];
  sceneInputs?:string[];
  readBindings?:Record<string,string>;
  scope?:string;
  styleRole?:"Chart";
  frames?:PlayFrame[];
  playError?:string;
  missing?:Set<string>;
  preview?:(values:Record<string,number>)=>RenderNode[];
  dispatch?:(index:number,fields:AnswerState)=>Record<string,number>;
  inputs?:string[];
  targets?:Record<string,string>;
  initialRows?:Json[][];
  cells?:Record<number,string>;
  tag: string; props: Record<string, unknown>; children: (AnswerNode | string)[] };
export type {AnswerState} from "./answer-state.ts";

// Acorn's JSX extension does not expose its extended AST types.
export type Ast = { type: string; [key: string]: any };
export type AnswerPlan = {
  version:1; initial:AnswerState; bindings:Ast[]; root:Ast;
  eventBindings?:string[];
  views?:[string,Ast][]; formPaths?:string[]; privateKeys?:string[];
  editors?:{id:string;type:string;prop:string;binding:string}[];
};
type Env = Map<string, any>;
const invalid = Symbol("undefined calculation");
const nodeValue = Symbol("answer node");
const forbidden = new Set(["globalThis", "window", "document", "process", "require", "module", "exports", "eval", "Function", "fetch", "XMLHttpRequest", "WebSocket", "Date", "Promise", "setTimeout", "setInterval"]);
type Samples=WeakMap<Ast,{signature:string;frames:PlayFrame[]}>;
class Budget extends StateBudget {
  samples?:Samples;
  views = new Map<string,Ast>();
  formulas = new Map<string,Ast>();
  onCompare?:OnCompare;
  mounted = new Set<string>();
  depth = 0;
}

function finite(value: any): any { return typeof value === "number" && !Number.isFinite(value) ? invalid : value; }
function frameScope(env:Env,fields:AnswerState){
  const scope=new Map(env);
  scope.set("#fields",fields);
  scope.set("#memo",new Map<string,unknown>());
  return scope;
}
function numberValue(value:any):any{
  return value instanceof Decimal?finite(value.number()):value;
}

// Compatibility plans carry exact decimal formulas, state paths and playback
// samples only. No JavaScript call, function or method is executed here.
function evaluate(ast: Ast, env: Env, budget: Budget): any {
  budget.use();
  switch (ast.type) {
    case "FrameRead": {
      let value=env.get("#fields");
      if(!value)return "@"+ast.path.join(".");
      for(const name of ast.path){
        if(!value || typeof value!=="object" || !Object.hasOwn(value,key(name)))throw Error("Unknown frame field: "+name);
        value=value[name];
      }
      return value;
    }
    case "Axis":return {axis:ast.name,value:readTarget(env.get("#fields"),ast.name)};
    case "ArrayOperation":return runArray(ast.operator,ast.arguments.map((arg:Ast)=>numberValue(evaluate(arg,env,budget))),budget.onCompare);
    case "GridMap":{
      if(!Number.isInteger(ast.rows)||!Number.isInteger(ast.cols)||ast.rows>16||ast.cols>16)throw Error("Invalid grid dimensions");
      return Array.from({length:ast.rows*ast.cols},(_,i)=>evaluate(ast.points,frameScope(env,{r:1+Math.floor(i/ast.cols),c:1+i%ast.cols}),budget));
    }
    case "StateRead": return readTarget(env.get("state"),ast.target);
    case "ViewList": {
      const keys=evaluate(ast.keys,env,budget);
      if(!Array.isArray(keys))throw Error("Expected child IDs");
      const aliases=new Map<string,string>(ast.aliases);
      return keys.map(item=>{
        const id=aliases.get(item)??item;
        const view=budget.views.get(id);
        if(!view)throw Error("Unknown component ID: "+id);
        if(budget.mounted.has(id)||budget.depth>=64)throw Error("Repeated or deeply nested component: "+id);
        budget.mounted.add(id);
        budget.depth++;
        const result=evaluate(view,env,budget);
        budget.depth--;
        return result;
      });
    }
    case "Literal": return ast.value;
    case "Identifier": {
      const expression=budget.formulas.get(ast.name);
      if(expression){
        const cache=env.get("#memo");
        if(!cache.has(ast.name))cache.set(ast.name,evaluate(expression,env,budget));
        return cache.get(ast.name);
      }
      if (!env.has(ast.name)) throw new Error(`Unknown answer name: ${ast.name}`); return env.get(ast.name);
    }
    case "ArrayExpression": return ast.elements.map((item:Ast)=>evaluate(item,env,budget));
    case "ObjectExpression": return Object.fromEntries(ast.properties.map((prop:Ast)=>[key(prop.key.value),evaluate(prop.value,env,budget)]));
    case "UnaryExpression": {
      const value = evaluate(ast.argument, env, budget); if (value === invalid) return invalid;
      return new Decimal(ast.operator,typeof value==="boolean"?Number(value):value);
    }
    case "ConditionalExpression": { const value = numberValue(evaluate(ast.test, env, budget)); return value === invalid ? invalid : evaluate(value ? ast.consequent : ast.alternate, env, budget); }
    case "BinaryExpression": {
      const a = evaluate(ast.left, env, budget), b = evaluate(ast.right, env, budget); if (a === invalid || b === invalid) return invalid;
      if(ast.decimal){
        if(typeof a==="string"||typeof b==="string"){
          if(ast.operator==="=="||ast.operator==="!=")return Number((a===b)===(ast.operator==="=="));
          if(ast.operator!=="+")throw Error("Expected numeric operands");
          const x=numberValue(a),y=numberValue(b);
          if(x===invalid||y===invalid)return invalid;
          const result=sourceValue(x)+sourceValue(y);
          budget.allocate(result.length);
          return result;
        }
        const operand=(value:any)=>{
          if(typeof value==="boolean")return Number(value);
          if(typeof value==="number"||value instanceof Decimal)return value;
          throw Error("Expected numeric operand");
        };
        return new Decimal(ast.operator,operand(a),operand(b));
      }
      throw Error("Expected a formula operator");
    }
    case "JSXElement": case "JSXFragment": {
      const props: Record<string, unknown> = Object.create(null), children: (AnswerNode | string)[] = [];
      const node:AnswerNode={tag:ast.openingElement?.name.name??"box",props,children};
      // Keep an authored dash distinct from an unavailable number, even
      // inside a list of points, series or rows.
      const display=(name:string,value:unknown)=>output(value,budget,()=>{(node.missing??=new Set()).add(name);});
      for (const attr of ast.openingElement?.attributes ?? []) {
        const name=key(attr.name.name);
        const expression=attr.value?.expression;
        if(name==="onChange"){
          // Version-one plans wrapped each bound write in a one-argument arrow.
          const write=expression.type==="ArrowFunctionExpression"?expression.body:expression;
          if(write.type!=="StatePatch")throw Error("Invalid editor binding");
          const target=write.target,field=target.split("/")[0];
          props.onChange=(value:unknown)=>{
            const patch={[field]:env.get("state")[field]};
            writeTarget(patch,target,json(value,new Budget()));
            return patch;
          };
        }else props[name]=display(name,expression?evaluate(expression,env,budget):attr.value.value);
      }
      let childEnv=env;
      if(ast.styleRole)node.styleRole=ast.styleRole;
      if(ast.inputs)node.inputs=ast.inputs;
      if(ast.scope){
        node.scope=ast.scope;
        childEnv=frameScope(env,props[ast.scope] as AnswerState);
        if(ast.transitions){
          props.actions=ast.transitions.map(({guard,assignments,...action}:any)=>({...action,keys:assignments.map((item:Ast)=>item.field)}));
          node.dispatch=(index,fields)=>{
            const action=ast.transitions[index],scope=frameScope(env,fields);
            const current=new Budget();
            current.formulas=budget.formulas;
            if(action.guard){
              const allowed=numberValue(evaluate(action.guard,scope,current));
              if(allowed===invalid || !allowed)throw Error(action.reason??"Invalid action");
            }
            return Object.fromEntries(action.assignments.map(({field,value}:Ast)=>{
              const result=evaluate(value,scope,current),n=numberValue(result);
              if(!Number.isFinite(n)||result instanceof Decimal&&!result.exact())throw Error("Invalid Scene assignment");
              return [field,n];
            }));
          };
        }
      }
      if(ast.playback){
        const cursor=props.playback as {position?:number;edits?:Record<string,string>};
        const playBudget=new Budget();
        playBudget.formulas=budget.formulas;
        const scopes=new WeakMap<AnswerState,Env>();
        const calculate=(expr:Ast,fields:AnswerState,compare?:OnCompare)=>{
          playBudget.onCompare=compare;
          let scope=scopes.get(fields);
          if(!scope){scope=frameScope(env,fields);scopes.set(fields,scope);}
          const value=numberValue(evaluate(expr,scope,playBudget));
          if(["ArrayExpression","ObjectExpression"].includes(expr.type))return output(value,playBudget);
          if(value===invalid)throw invalid;
          return value;
        };
        let seed:AnswerState|undefined;
        try{
          const signature=JSON.stringify([cursor.edits,...ast.playback.dependencies.map((path:string)=>readTarget(env.get("state"),path))]);
          const prior=budget.samples?.get(ast);
          if(prior?.signature===signature)node.frames=prior.frames;
          else{
            seed=initialSample(ast.playback,calculate);
            node.frames=runPlay(ast.playback,calculate,seed,cursor.edits);
            budget.samples?.set(ast,{signature,frames:node.frames});
          }
        }catch(error){
          node.playError=error instanceof RangeError?"Playback limit reached":"Cannot compute this step. Check the inputs and state.";
          if(!seed && error!==invalid)throw error;
        }
        budget.use(playBudget.operations);
        budget.allocate(playBudget.allocation);
        // A failed transition may still expose its editable seed, but never
        // paint that seed as the value at a later playback position.
        const frames=node.frames;
        props.initial=frames?.[0].state??seed??{};
        if(frames){
          const frame=frames[Math.min(cursor.position??0,frames.length-1)];
          childEnv=frameScope(env,{...frame.state,step:frame.step});
          // Only views that show a trajectory need scopes for the other frames.
          let samples:Env[]|undefined;
          childEnv.set("#frames",()=>samples??=frames.map(value=>value===frame?childEnv:frameScope(env,{...value.state,step:value.step})));
        }
      }
      if(env.has("#frames")&&(node.tag==="track" || node.tag==="plot"&&!Array.isArray(props.labels) || node.tag==="diagram"&&typeof props.focus==="string")){
        const frames:Env[]=env.get("#frames")();
        const samples=frames.map(fields=>{
          const row:AnswerState={};
          for(const attr of ast.openingElement.attributes){
            const name=attr.name.name;
            if(["mark","focus","labels","series","options"].includes(name))
              row[name]=fields===env?props[name] as Json:display(name,evaluate(attr.value.expression,fields,budget));
          }
          return row;
        });
        if(node.tag==="diagram")props.visits=samples.map(row=>row.focus);
        else props.samples=samples;
      }
      const add = (value: any): void => {
        budget.use(); budget.allocate(1);
        if (Array.isArray(value)) for (const child of value) add(child);
        else if (value === invalid) children.push("—");
        else if (value?.[nodeValue]) children.push(value);
        else if (value != null && typeof value !== "boolean") { const text = typeof value==="number"?calculatedText(value):String(value); budget.allocate(text.length); children.push(text); }
      };
      for (const child of ast.children) {
        if(node.playError && child.type==="ViewList")continue;
        add(evaluate(child,childEnv,budget));
      }
      if(ast.viewId)node.id=ast.viewId;
      if(ast.targets)node.targets=ast.targets;
      if(ast.cells)node.cells=ast.cells;
      return {...node,[nodeValue]:true};
    }
  }
  throw new Error(`Unsupported answer syntax: ${ast.type}`);
}

function output(value:any,budget:Budget,missing?:()=>void):any {
  value=numberValue(value);
  if(value===invalid){
    if(!missing)throw invalid;
    missing();
    return "\u2014";
  }
  if (typeof value === "string") budget.allocate(value.length);
  if (Array.isArray(value)) return value.map(item => { budget.use(); return output(item,budget,missing); });
  if (value && typeof value === "object") {
    const result = Object.create(null);
    for (const name of Object.keys(value)) { budget.use(); result[key(name)] = output(value[name],budget,missing); }
    return result;
  }
  return value;
}

type Clock={running:boolean;position:number;last:number;time:number};
const parser = Parser.extend(jsx());
export function compileAnswer(source:string,saved?:AnswerState) {
  if (source.length > 100000) throw new Error("Answer source limit exceeded");
  // Tokenization is iterative and excludes brackets in prose, strings and comments.
  let nesting = 0, tokens = 0, previous = "", previousEnd=0;
  const tags: { closing: boolean }[] = [];
  const options={ecmaVersion:"latest",sourceType:"module"} as const;
  let scanner=parser.tokenizer(source,options),separated=false;
  for (;;) {
    const token=scanner.getToken();
    if(token.type.label==="eof")break;
    const label = token.type.label;
    // In the answer grammar the root is a separate statement. JavaScript
    // would otherwise parse the opening angle as a less-than operator.
    if(!separated && !nesting && !tags.length && label==="</>/<=/>=" && source[token.start]==="<" &&
       /[\r\n]/.test(source.slice(previousEnd,token.start)) &&
       /^<(?:[a-zA-Z]\w*(?:\s+(?:[a-zA-Z]\w*|\{\.\.\.)|\s*\/?>)|>)/.test(source.slice(token.start))) {
      source=source.slice(0,token.start)+";"+source.slice(token.start);
      scanner=parser.tokenizer(source,options);
      tokens=previousEnd=0;
      previous="";
      separated=true;
      continue;
    }
    previousEnd=token.end;
    if (++tokens > 12000) throw new Error("Answer token limit exceeded");
    if (["(", "[", "{", "${"].includes(label)) nesting++;
    if ([")", "]", "}"].includes(label)) nesting--;
    if (label === "jsxTagStart") tags.push({ closing: false });
    if (label === "/" && previous === "jsxTagStart") tags[tags.length - 1].closing = true;
    if (label === "jsxTagEnd") { const tag = tags.pop()!; nesting += tag.closing ? -1 : previous === "/" ? 0 : 1; }
    if (nesting + tags.length > 200) throw new Error("Answer nesting limit exceeded");
    previous = label;
  }
  const ast = parser.parse(source,options) as unknown as Ast;
  let nodes = 0;
  const editors:NonNullable<AnswerPlan["editors"]>=[];
  const forms:Ast[]=[];
  const check = (node: Ast, depth: number, property=false) => {
    if (++nodes > 12000 || depth > 100) throw new Error("Answer syntax limit exceeded");
    if (node.type==="JSXElement") {
      const tag=node.openingElement.name.name;
      if(["scene","play","snapshot","form","choiceform","todo","plan","schedule","quickquestions","weightedchoice","rendererror","unsupported"].includes(tag.toLowerCase()))
        throw Error("Unsupported answer element: "+tag);
      const targets:Record<string,string>={};
      const attrs=node.openingElement.attributes;
      for(const attr of attrs){
        const expr=attr.value?.expression;
        if(expr?.type==="MemberExpression" && expr.object.name==="state"){
          const target=expr.computed?expr.property.value:expr.property.name;
          if(typeof target==="string"&&/^[\w$-]+$/.test(target))targets[key(attr.name.name)]=key(target);
        }
      }
      if(Object.keys(targets).length)node.targets=targets;
      if(tag.toLowerCase()==="inputform"){
        const id=attrs.find((a:Ast)=>a.name?.name==="id")?.value;
        const binding=targets.answers;
        if(!binding || id&&typeof id.value!=="string")throw Error("A form needs a direct answers binding and a stable ID");
        node.viewId=id?.value??"form-"+node.start;
        if(attrs.some((a:Ast)=>a.type==="JSXSpreadAttribute"))throw Error("A form needs explicit fields");
        forms.push(node);
        editors.push({id:node.viewId,type:"InputForm",prop:"answers",binding});
      }
    }
    if (["ImportExpression","ImportDeclaration","MetaProperty","AwaitExpression","WithStatement"].includes(node.type)||node.async)
      throw Error("Answers use synchronous local calculations");
    if(node.type==="Identifier" && (!property && forbidden.has(node.name)||blocked.has(node.name)||node.name.startsWith("__")))
      throw Error("Unsafe answer name");
    if(node.type==="MemberExpression" && node.computed){
      const name=(item:Ast):string=>item.type==="Literal"?String(item.value):
        item.type==="BinaryExpression" && item.operator==="+"?name(item.left)+name(item.right):"";
      if(blocked.has(name(node.property)))throw Error("Unsafe property access");
    }
    for (const [field,value] of Object.entries(node)) {
      const propertyKey=!node.computed && (node.type==="Property" && field==="key" || node.type==="MemberExpression" && field==="property");
      if (value && typeof value === "object" && typeof value.type === "string") check(value, depth + 1,propertyKey);
      else if (Array.isArray(value)) for (const item of value) if (item?.type) check(item, depth + 1);
    }
  };
  check(ast, 0);
  const statements: Ast[] = ast.body;
  const final = statements.at(-1);
  if (final?.type !== "ExpressionStatement" || !["JSXElement", "JSXFragment"].includes(final.expression.type)) throw new Error("Answer must end with JSX");
  const setup = statements.slice(0, -1);
  const bindings:Ast[]=[];
  for(const statement of setup){
    const declarations=statement.type==="VariableDeclaration"?statement.declarations:
      statement.type==="FunctionDeclaration"?[{id:statement.id}]:[];
    for(const declaration of declarations){
      const name=declaration.id.name;
      if(["tick","state","autoplay","clock"].includes(name))
        bindings.push({type:"VariableDeclarator",id:{name},init:{value:declaration.init?.value,start:declaration.init?.start,end:declaration.init?.end}});
    }
  }
  // A private editor is the only place its draft may be read, and its
  // change handler may write only that draft, not copy it into public state.
  for(const form of forms){
    const target=form.targets.answers;

    const attrs=form.openingElement.attributes;
    const change=attrs.find((a:Ast)=>a.name.name==="onChange")?.value?.expression;
    const property=change?.body?.properties?.[0];
    if(change?.type!=="ArrowFunctionExpression" || change.params.length!==1 ||
       change.body.type!=="ObjectExpression" || change.body.properties.length!==1 || property.computed ||
       (property.key?.name??property.key?.value)!==target || property.value?.type!=="Identifier" ||
       property.value.name!==change.params[0].name)throw Error("A form must update only its own answers");
    attrs.find((a:Ast)=>a.name.name==="answers").value.expression={type:"ObjectExpression",properties:[]};
  }
  const {initializer,...script}=compileScript(setup,final.expression);
  const initial=stateValue(initialize(initializer),new Budget());
  if(saved && (Object.keys(initial).length!==Object.keys(saved).length || Object.keys(initial).some(name=>!Object.hasOwn(saved,name))))
    throw Error("State does not match the response");
  for(const {binding} of editors)if(!Object.hasOwn(initial,binding))throw Error("Unknown form state");
  return hydrateAnswer({version:1,initial:saved??initial,bindings,root:{type:"Script",...script},editors,privateKeys:editors.map(item=>item.binding)});
}

export function hydrateAnswer(data:unknown) {
  const plan=data as AnswerPlan;
  if(!plan || plan.version!==1 || !Array.isArray(plan.bindings) || !plan.root)throw Error("Invalid answer plan");
  const {bindings,initial}=plan;
  const views=new Map(plan.views);
  const samples:Samples=new WeakMap();
  // Earlier saved JSX plans contain ESTree declarations. Compile those once
  // through the same backend, without needing to read their original source.
  const source=plan.views?undefined:plan.root.type==="Script"?{setup:plan.root.setup,view:plan.root.view,formulas:plan.root.formulas}:
    compileScript([{type:"VariableDeclaration",kind:"const",declarations:bindings}],plan.root);
  const script=source && bindScript(source);
  const autoplay=bindings.find(d=>d.id.name==="autoplay")?.init.value!==false;
  function snapshot(state:AnswerState,serial:number,budget:Budget){
    if (!Number.isSafeInteger(serial) || serial < 0) throw new Error("Invalid answer serial");
    const fields=stateValue(state,budget);
    for(const name of plan.privateKeys??[])delete fields[name];
    return fields;
  }
  const tick=bindings.some(d=>d.id.name==="tick");
  const timed=tick || !!plan.root.playback || [...views.values()].some(view=>view.playback);

  const program={
    plan, initial, timed, autoplay:tick && autoplay,
    render(state:AnswerState, serial:number, clock?:Clock):RenderNode {
      // A bounded display may evaluate per-mark functions for up to 2,048 nodes.
      const budget = new Budget(250000);
      budget.views=views;
      budget.samples=samples;
      const fields=snapshot(state,serial,budget);
      let root:AnswerNode;
      if(script)root=javascript(script,fields,serial,clock);
      else{
        for(const binding of bindings)budget.formulas.set(binding.id.name,binding.init);
        root=evaluate(plan.root,new Map<string,any>([["state",fields],["#memo",new Map()]]),budget);
      }
      // A small shared subtree may occur many times in the actual rendered tree.
      let count=0, equations=0;
      const reservedIds=new Set<string>();
      function visit(node:AnswerNode,depth:number,parent?:string) {
        // Visit every occurrence before normalization can skip internal controls or display leaves.
        const tag=node.tag.toLowerCase();
        if(!script && (tag==="image" || tag==="rect" || tag==="drawing" && "src" in node.props))
          throw Error("Workspace images and rectangles require JSX");
        if(tag==="rect" && parent!=="drawing")throw Error("A rectangle must be a direct drawing child");
        if(++count>2048 || depth>64 || (node.tag==="math" && ++equations>64))throw Error("Answer display limit exceeded");
        const id=node.id??node.props.id;
        if(id!=null && parent!=="drawing")reservedIds.add(String(id));
        for(const v of Object.values(node.props)){
          if(typeof v==="string")budget.allocate(v.length);
          if(v!==null && typeof v==="object")json(v,budget);
        }
        for(const child of node.children){
          if(typeof child==="string")budget.allocate(child.length);
          else visit(child,depth+1,tag);
        }
      }
      visit(root,0);
      const result={...root,props:{...root.props}};
      normalizeAnswer(result,state,plan.formPaths,next=>program.render(next,serial,clock),!!script,reservedIds);
      return result as RenderNode;
    },
    step(state:AnswerState, serial:number, dt:number, clock?:Clock,playerId?:string,currentView?:RenderNode):AnswerState {
      if (!Number.isFinite(dt) || dt < 0) throw new Error("Invalid answer time step");
      if(timed&&!tick){
        const nodes=answerNodes(currentView??program.render(state,serial,clock));
        let next=state;
        for(const [id,node] of nodes){
          if(!node.frames||playerId!==undefined&&playerId!==id)continue;
          const cursor=node.props.playback as {position?:number};
          const position=(cursor.position??0)+1;
          if(position<node.frames.length && node.binding && typeof node.props.onChange==="function"){
            const patch=node.props.onChange({...cursor,position});
            if(next===state)next={...state};
            writeTarget(next,node.binding,readTarget(patch,node.binding));
          }
        }
        return next;
      }
      const budget = new Budget(), fields = snapshot(state, serial, budget);
      if (!timed) return stateValue(state, budget);
      const patch = stateValue(javascript(script!,fields,serial,clock,dt),budget);
      if(Object.keys(patch).length===0)return state;
      if(Object.keys(patch).some(name=>!Object.hasOwn(state,name)))throw Error("Unknown state key");
      return stateValue({ ...state, ...patch }, budget);
    },
  };
  return program;
}
