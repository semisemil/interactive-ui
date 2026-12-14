import {mergeStatements,isElementNode,type ElementNode,type ParseResult} from "./vendor/lang-core/index.mjs";
import {z} from "zod";
import {jsonValue,surfaceIdSchema,type Json} from "./surface.ts";
import {readTarget,targetFor,writeTarget} from "./model-path.ts";
import type {Program,State,Runtime,UiNode,Binding} from "./program";
import {compactStatements,mergeCompact,readCompact,parseSource} from "./compact";
import {projectTree} from "./catalog";

export const catalogId="https://paseo.sh/interactive-ui/catalog.json";
export const a2uiVersion="1.0";
const version=z.enum([a2uiVersion,"v0.9","v0.9.1"]);
const id=z.string().min(1).max(128);
const component=z.object({id,component:z.string(),"@catalogId":z.literal(catalogId).optional()}).catchall(jsonValue);
const components=z.array(component).min(1);
const model=z.record(z.string(),jsonValue);
const surfaceId=surfaceIdSchema;
const messages=z.array(z.union([
  z.strictObject({version,createSurface:z.strictObject({
    surfaceId,catalogId:z.literal(catalogId).optional(),components:components.optional(),
    dataModel:model.optional(),sendDataModel:z.literal(false).optional(),
  })}),
  z.strictObject({version,updateComponents:z.strictObject({surfaceId,components})}),
  z.strictObject({version,updateDataModel:z.strictObject({surfaceId,path:z.string().optional(),value:jsonValue})}),
])).min(1);
type Definition=z.infer<typeof component>;
type Document={surfaceId:string;components:Definition[]};

export function isA2ui(source:string){return source.trimStart().startsWith("[");}

// Convert only component bindings, never user data or updateDataModel.path.
function upgradeBinding(item:Definition){
  for(const [key,value] of Object.entries(item)){
    if(value&&typeof value==="object"&&!Array.isArray(value)&&"path" in value){
      item[key]={"@path":z.strictObject({path:z.string()}).parse(value).path};
    }
  }
  return item;
}

// Keep live values in dataModel, including when reading old history entries.
function snapshot({surfaceId,components}:Document,dataModel?:State){
  return JSON.stringify([{version:a2uiVersion,createSurface:{surfaceId,catalogId,components,dataModel}}]);
}
export function documentOf(program:Program):Document{
  const [first,second]=JSON.parse(program.runtime??program.source);
  if(first.version===a2uiVersion)return first.createSurface;
  const doc:Document=second.updateComponents;
  return {...doc,components:doc.components.map(upgradeBinding)};
}

export function readA2ui(program:Program,names?:readonly string[]){
  const doc=documentOf(program);
  const model=Object.fromEntries(Object.entries(program.dataModel).map(([key,value])=>[key.slice(1),value]));
  if(names){
    const requested=new Set(names);
    doc.components=doc.components.filter(c=>requested.delete(c.id));
    for(const key of Object.keys(model)){
      if(!requested.delete("/"+key)&&!requested.delete("$"+key)&&!requested.delete(key))delete model[key];
    }
    if(requested.size)throw Error("Unknown A2UI IDs or data keys: "+[...requested].join(", "));
  }
  return {source:snapshot(doc,model)};
}

function rootState(value:State){
  const state:State={};
  for(const [key,item] of Object.entries(value)){
    if(key.includes("/"))throw Error("Expected a single A2UI data key");
    state[targetFor("/"+key)]=item;
  }
  return state;
}

export function applyA2ui(previous:Program|undefined,raw:string):Program{
  const prior=previous&&documentOf(previous);
  const definitions=new Map(prior?.components.map(c=>[c.id,c]));
  let surfaceId=prior?.surfaceId;
  let dataModel:State=structuredClone(previous?.dataModel??{});
  const batch=messages.parse(JSON.parse(raw));
  function merge(items:Definition[],legacy:boolean){
    const ids=new Set<string>();
    for(const item of items){
      if(ids.has(item.id))throw Error("Duplicate A2UI component: "+item.id);
      ids.add(item.id);
      definitions.set(item.id,legacy?upgradeBinding(item):item);
    }
  }
  for(const message of batch){
    if(message.version!==batch[0].version)throw Error("Mixed A2UI versions");
    const legacy=message.version!==a2uiVersion;
    if("createSurface" in message){
      if(surfaceId)throw Error("Duplicate A2UI createSurface");
      const create=message.createSurface;
      surfaceId=create.surfaceId;
      if(create.components)merge(create.components,legacy);
      if(create.dataModel)dataModel=rootState(create.dataModel);
      continue;
    }
    if(!surfaceId||("updateComponents" in message?message.updateComponents:message.updateDataModel).surfaceId!==surfaceId)
      throw Error("Expected matching A2UI createSurface");
    if("updateComponents" in message){
      merge(message.updateComponents.components,legacy);
      continue;
    }
    const {path="/",value}=message.updateDataModel;
    if(path==="/")dataModel=!legacy&&value===null?{}:rootState(model.parse(value));
    else writeTarget(dataModel,targetFor(path),!legacy&&value===null?undefined:value);
  }
  if(!surfaceId||!definitions.has("root"))throw Error("Missing A2UI root");
  return {source:snapshot({surfaceId,components:[...definitions.values()]}),dataModel};
}

// Compile the parser tree before evaluation: a StateRef is still a binding,
// including on read-only fields such as DataView.filter or Text.text.
function flatten(parsed:ParseResult){
  const definitions=new Map<string,Record<string,unknown>>();
  function visit(node:ElementNode,root=false):string{
    const id=root?"root":node.componentId??node.statementId;
    if(!id)throw Error("Missing component ID");
    if(definitions.has(id))return id;
    const definition:Record<string,unknown>={id,component:node.typeName};
    definitions.set(id,definition);
    for(const [key,value] of Object.entries(node.props)){
      if(key==="children"&&Array.isArray(value)){
        definition.children=value.map(child=>{
          if(!isElementNode(child))throw Error("Invalid child");
          return visit(child);
        });
      }else if(value&&typeof value==="object"&&"k" in value){
        if(value.k!=="StateRef"||!("n" in value)||typeof value.n!=="string")throw Error("Use literals or direct state bindings in compact UI");
        definition[key]={"@path":"/"+value.n.slice(1)};
      }else definition[key]=value;
    }
    return id;
  }
  if(!parsed.root)throw Error("Missing compact UI root");
  visit(parsed.root,true);
  return [...definitions.values()].map(item=>component.parse(item));
}

function compileA2ui(parsed:ParseResult,surfaceId:string,live:State){
  const definitions=flatten(parsed);
  const dataModel=Object.fromEntries(Object.entries(parsed.stateDeclarations).map(([name,initial])=>
    [name.slice(1),Object.hasOwn(live,name)?live[name]:initial]));
  const createSurface={surfaceId,catalogId,components:definitions,dataModel};
  const compiled=applyA2ui(undefined,JSON.stringify([{version:a2uiVersion,createSurface}]));
  return {runtime:compiled.source,dataModel:compiled.dataModel};
}

function updateA2uiState(program:Program,model:State,keys:Set<string>){
  const {surfaceId}=documentOf(program);
  const updates=[...keys].map(key=>({version:a2uiVersion,updateDataModel:{
    surfaceId,path:"/"+key.slice(1),value:model[key],
  }}));
  return applyA2ui(program,JSON.stringify(updates)).dataModel;
}

function renameA2ui(program:Program,surfaceId:string){
  return snapshot({...documentOf(program),surfaceId});
}

function a2uiTree(program:Program){
  const definitions=new Map(documentOf(program).components.map(c=>[c.id,c]));
  const model=structuredClone(program.dataModel);
  const seen=new Set<string>();
  function node(id:string,depth:number):UiNode{
    if(depth>64||seen.has(id))throw Error("Repeated or deeply nested A2UI component: "+id);
    seen.add(id);
    const definition=definitions.get(id);
    if(!definition)throw Error("Unknown A2UI component ID: "+id);
    const {component,id:_,"@catalogId":_catalog,...props}=definition;
    let typeName=component;
    if(component==="TextField"){
      const variant=z.enum(["shortText","longText","number"]).default("shortText").parse(props.variant);
      typeName=variant==="longText"?"TextArea":variant==="number"?"NumberInput":"TextInput";
      delete props.variant;
    }
    if(component==="CheckBox")typeName="Checkbox";
    if(component==="RenderError"&&!program.runtime)throw Error("Reserved A2UI component");
    const bindings=new Map<string,Binding>();
    for(const [key,value] of Object.entries(props)){
      if(value&&typeof value==="object"&&!Array.isArray(value)&&"@path" in value){
        const {"@path":path}=z.strictObject({"@path":z.string()}).parse(value);
        const target=targetFor(path);
        props[key]=readTarget(model,target);
        bindings.set(key,{target,field:{value:props[key],setValue:next=>writeTarget(model,target,next)}});
      }
    }
    if(component==="Card"&&props.child!==undefined){
      if(props.children!==undefined)throw Error("Use child or children");
      props.children=[props.child];
      props.title??="";
      delete props.child;
    }
    if(["Column","Row","Card","Tabs"].includes(component)){
      const children=z.array(z.string()).parse(props.children);
      const allowed=component==="Tabs"?["children","title","labels"]:component==="Card"?["children","title"]:["children"];
      if(Object.keys(props).some(k=>!allowed.includes(k)))throw Error("Unsupported "+component+" property");
      return {id,typeName,props:{...props,children:children.map(child=>node(child,depth+1))},bindings};
    }
    return {id,typeName,props,bindings};
  }
  return {root:node("root",0),model};
}


// Native panes may contain non-DSL IDs, nested bindings and catalog-specific
// properties. Compile only the changed definitions. Existing names are opaque
// references: never round-trip untouched native components through the DSL.
function patchNative(previous:Program,patch:string):Program{
  const doc=documentOf(previous);
  const statements=compactStatements(patch);
  const changed=new Set(statements.map(s=>s.id).filter(id=>!id.startsWith("$")));
  const states=statements.filter(s=>s.id.startsWith("$"));
  const updates:unknown[]=[];
  if(changed.size){
    const existing=new Set(doc.components.map(c=>c.id));
    const opaque=new Set([...existing].filter(id=>!changed.has(id)&&/^[a-zA-Z_]\w*$/.test(id)&&id!=="root"));
    const stubs=[...opaque].map(id=>id+'=Text("")').join("\n");
    const roots=[...changed].filter(id=>existing.has(id));
    if(!roots.length)throw Error("No existing A2UI component to update");
    const wrapper=changed.has("root")?"":"\nroot=Column(["+roots.join(",")+"])";
    const source=mergeStatements(stubs||'root=Text("")',patch+wrapper);
    if(wrapper)opaque.add("root");
    const definitions=flatten(parseSource(source)).filter(c=>!opaque.has(c.id));
    for(const id of changed)if(!definitions.some(c=>c.id===id))throw Error("Unreachable A2UI component: "+id);
    updates.push({version:a2uiVersion,updateComponents:{surfaceId:doc.surfaceId,components:definitions}});
  }
  if(states.length){
    const declarations=states.map(s=>patch.slice(s.start,s.end)).join("\n");
    const parsed=parseSource(declarations+'\nroot=Text("")');
    for(const {id} of states){
      const value=parsed.stateDeclarations[id];
      if(value===undefined)throw Error("Invalid state declaration: "+id);
      updates.push({version:a2uiVersion,updateDataModel:{surfaceId:doc.surfaceId,path:"/"+id.slice(1),value}});
    }
  }
  return applyA2ui(previous,JSON.stringify(updates));
}

export function restoreA2ui(source:string,dataModel:State,surfaceId:string):Program{
  const {runtime}=compileA2ui(parseSource(source),surfaceId,dataModel);
  return {source,dataModel,runtime};
}

export const a2ui:Runtime={
  apply(previous,patch,surfaceId){
    if(isA2ui(patch)){
      const next=applyA2ui(previous,patch);
      // Native data updates do not change the compact authoring tree.
      if(previous?.runtime&&next.source===previous.runtime)return {...previous,dataModel:next.dataModel};
      return next;
    }
    if(previous&&isA2ui(previous.source))return patchNative(previous,patch);
    const id=previous?documentOf(previous).surfaceId:surfaceId;
    if(!id)throw Error("Missing A2UI surface ID");
    const {source,dataModel}=mergeCompact(previous,patch);
    return {source,...compileA2ui(parseSource(source),id,dataModel)};
  },
  evaluate(program){
    const {root,model}=a2uiTree(program);
    const bindings=new Map<string,Binding>();
    const components=projectTree(root,bindings);
    return {components,dataModel:model,bindings,store:{getSnapshot:()=>model,dispose:()=>{}}};
  },
  read(program,names){
    return program.runtime?readCompact(program,names):readA2ui(program,names);
  },
  update:updateA2uiState,
  attach(program,surfaceId,copy){
    if(documentOf(program).surfaceId===surfaceId)return program;
    if(!copy)throw Error("A2UI surfaceId must match pane ID");
    return {...program,source:renameA2ui(program,surfaceId)};
  },
  persist(program){
    const {source,dataModel}=program;
    const runtime=program.runtime?{kind:"a2ui" as const,compiler:1 as const,surfaceId:documentOf(program).surfaceId}:undefined;
    return {source,dataModel,runtime};
  },
};
