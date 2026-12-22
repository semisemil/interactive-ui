import {z} from "zod";
import {createStore,evaluateRoot,isElementNode,isReactiveAssign,
  resolveStateField,type ElementNode,type OpenUIError} from "./vendor/lang-core/index.mjs";
import {jsonValue} from "./surface.ts";
import {readerLibrary,projectTree} from "./catalog.ts";
import type {Binding,Evaluation,Program,Runtime,State,UiNode} from "./program.ts";
import {mergeCompact,parseSource,readCompact,resolveControlRefs} from "./compact.ts";

function asState(value:unknown): State {
  return z.record(z.string(),jsonValue).parse(value);
}
function evaluate(program:Program):Evaluation{
  const parsed=parseSource(program.source);
  const cellInputs=parsed.root?resolveControlRefs(parsed.root,program.dataModel,program.inputLists,parsed.stateDeclarations):undefined;
  const problems:string[]=[];
  const store=createStore();
  const bindings=new Map<string,Binding>();
  store.initialize(parsed.stateDeclarations,program.dataModel);
  const ctx={
    getState:(name:string)=>store.get(name),resolveRef:()=>undefined,
    reportError:(message:string)=>problems.push(message),
  };
  try {
    const runtimeErrors:OpenUIError[]=[];
    const evaluated=evaluateRoot(parsed,{ctx,library:readerLibrary,store,errors:runtimeErrors});
    if(!evaluated)throw Error("No evaluated root");
    function node(element:ElementNode):UiNode{
      if(!isElementNode(element))throw Error("Invalid reachable component");
      const id=element.componentId??element.statementId;
      if(!id)throw Error("Missing or duplicate component ID");
      const props={...element.props};
      const fields=new Map<string,Binding>();
      for(const [key,value] of Object.entries(props)){
        if(key==="children"&&Array.isArray(value))props[key]=value.map(node);
        else if(isReactiveAssign(value)){
          const field=resolveStateField(key,value,store,ctx,()=>undefined,()=>{});
          if(!field.isReactive)throw Error("Invalid binding for "+key);
          fields.set(key,{field,target:value.target});
          props[key]=field.value;
        }
      }
      return {id,typeName:element.typeName,props,bindings:fields};
    }
    const projection=projectTree(node(evaluated),bindings,program.dataModel,(key,value)=>store.set(key,value),cellInputs);
    problems.push(...runtimeErrors.map(error=>error.message));
    if(problems.length) throw new Error(problems.join("; "));
    return {components:projection,dataModel:asState(store.getSnapshot()),bindings,store};
  }catch(error){store.dispose();throw error;}
}

export const openui:Runtime={
  evaluate,read:readCompact,
  apply(previous,patch){
    if(patch.startsWith("["))throw Error("Cannot change a pane's protocol");
    return mergeCompact(previous,patch);
  },
  attach:program=>program,
  update:(_,model)=>model,
  persist:({source,dataModel})=>({source,dataModel}),
};
