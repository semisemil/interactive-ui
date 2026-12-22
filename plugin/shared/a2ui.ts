import {historical,readerId,readerState} from "./legacy.ts";
import {mergeStatements,isElementNode,type ElementNode,type ParseResult} from "./vendor/lang-core/index.mjs";
import {z} from "zod";
import {jsonValue,surfaceIdSchema} from "./surface.ts";
import {findTarget,pathsOverlap,readTarget,rebaseInputLists,targetFor,writeTarget} from "./model-path.ts";
import type {Program,State,Runtime,UiNode,Binding,PresetOwnership,SavedProgram} from "./program.ts";
import {compactStatements,encodeControlRefs,mapControlRefs,mergeCompact,readCompact,parseSource,resolveControlRefs,sceneReadPaths} from "./compact.ts";
import {isQuestionForm} from "./choices.ts";
import {explicitRoot} from "./root.ts";
import {normalizeSyntax} from "./syntax-normalize.ts";
import {controlSource} from "./control-presets.ts";
import {checkSceneRead,editableProp,projectTree} from "./catalog.ts";
import {formFields} from "./forms.ts";

export const catalogId="https://paseo.sh/interactive-ui/catalog.json";
export const a2uiVersion="1.0";
const version=z.enum([a2uiVersion,"v0.9","v0.9.1"]);
const maxIdLength=128;
const id=z.string().min(1).max(maxIdLength);
const pathBinding=z.strictObject({"@path":z.string()});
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

// Native definitions can be detached from the current layout. Inspect their
// bindings without requiring an unmounted branch to be ready to render.
function declaredTarget(value:unknown) {
  if(!value||typeof value!=="object"||!("@path" in value)||typeof value["@path"]!=="string")return;
  try{return targetFor(value["@path"]);}catch{return;}
}

function declaredEditor(item:Definition) {
  const type=item.component;
  const prop=type==="TextField"||type==="CheckBox"?"value":editableProp(type,item);
  if(typeof prop!=="string")return;
  const binding=declaredTarget(item[prop]);
  if(binding)return {id:item.id,type,prop:prop==="rows"?"items":prop,binding};
}

// A native document can bind a ruled scene below a list item, including
// while that scene is detached. Removing/replacing an ancestor is a write.
export function nativeRuleBindings(program:Program){
  if(!isA2ui(program.source))return [];
  return documentOf(program).components.flatMap(item=>{
    const target=item.component==="Scene" && item.rules!==undefined && declaredTarget(item.values);
    return target?[target]:[];
  });
}

export function nativeEditors({source,dataModel}:SavedProgram,inlineState?:State) {
  if(!isA2ui(source))return [];
  const {components}=documentOf({source,dataModel});
  const editors=components.map(declaredEditor).filter(item=>item!==undefined);
  if(!inlineState)return editors;

  // Inline snapshots have no history. A selector can change a layout, another
  // selector's options or a form field's ID, then return to its original value.
  // Accumulate possible strings only from reachable editors until stable.
  const definitions=new Map(components.map(c=>[c.id,c]));
  const reachable=new Set(["root"]);
  const pending=new Set(editors);
  // A single child ID and a list of children accept different values. A
  // scalar edit can still affect a list by writing one of its indexed slots.
  const scalars=new Map<string,Set<string>|null>(),lists=new Map<string,Set<string>|null>();
  let changed=false;
  const strings=(value:unknown,path?:string,expected=Array.isArray(value)?lists:scalars)=>{
    const values=new Set<string>();
    function include(raw:unknown){
      for(const part of Array.isArray(raw)?raw:[raw])if(typeof part==="string")values.add(part);
    }
    if(!path)include(value);
    else {
      include(findTarget(dataModel,path));
      include(findTarget(inlineState,path));
      for(const writes of [scalars,lists])for(const [target,allowed] of writes){
        if(!pathsOverlap(path,target)||path===target&&writes!==expected)continue;
        if(!allowed)return null; // unrestricted text
        for(const option of allowed)values.add(option);
      }
    }
    return values;
  };
  function allow(writes:typeof scalars,path:string,values:Set<string>|null){
    const current=writes.get(path);
    if(current===null)return;
    if(!values){writes.set(path,null);changed=true;return;}
    const options=current??new Set<string>();
    for(const value of values)if(!options.has(value)){
      options.add(value);
      changed=true;
    }
    writes.set(path,options);
  }
  do {
    changed=false;
    let dynamic=false;
    for(const id of reachable){
      const item=definitions.get(id);
      if(!item)continue;
      const children=item.children??item.child;
      if(!children)continue;
      const path=declaredTarget(children);
      if(path)dynamic=true;
      const ids=strings(children,path,item.children!==undefined?lists:scalars);
      if(!ids)return editors; // Free text can name any child.
      for(const child of ids)reachable.add(child);
    }
    if(!dynamic)break;
    for(const editor of pending){
      const {id,type,binding}=editor;
      if(!reachable.has(id))continue;
      const item=definitions.get(id)!;
      const config=declaredTarget(type==="InputForm"?item.fields:item.options);
      if(!config)pending.delete(editor);
      if(type!=="InputForm"){
        if(["Checkbox","CheckBox","NumberInput","Slider","Calculator","Play","Scene","Grid"].includes(type)||
           type==="TextField"&&item.variant==="number")continue;
        allow(type==="MultiSelect"?lists:scalars,binding,item.options?strings(item.options,config,lists):null);
        continue;
      }
      // Labels and hints cannot change which answer supplies the child IDs.
      const rows=config?findTarget(dataModel,config):item.fields;
      const fields=formFields.safeParse(rows);
      if(!fields.success){allow(scalars,binding,null);continue;}
      for(const [index,field] of fields.data.entries()){
        const prefix=config&&config+"/"+index;
        const row=Array.isArray(rows)&&rows[index];
        const tuple=Array.isArray(row);
        const optionKey=tuple?(Array.isArray(row[3])?"/3":"/4"):"/options";
        const ids=strings(field.id,prefix&&prefix+(tuple?"/0":"/id"));
        const types=strings(field.type,prefix&&prefix+(tuple?"/2":"/type"));
        const options=strings(field.options,prefix&&prefix+optionKey);
        for(const name of ids??[""]){
          const target=name?binding+"/"+name:binding;
          if(!types||types.has("multiselect"))allow(lists,target,options);
          if(!types||types.has("text")||types.has("textarea")||types.has("date"))allow(scalars,target,null);
          else if(types.has("select"))allow(scalars,target,options);
        }
      }
    }
  }while(changed);
  return editors.filter(item=>reachable.has(item.id));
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

// JSON.parse validates syntax but keeps only the last occurrence of a key.
// Match complete strings so braces, escaped quotes and colons in labels are data.
function parseMessages(raw:string) {
  const parsed=JSON.parse(raw);
  const objects:Set<string>[]=[];
  for (const [token] of raw.matchAll(/"(?:[^"\\]|\\.)*"\s*:?|[{}]/g)) {
    if (token==="{") objects.push(new Set());
    else if (token==="}") objects.pop();
    else if (token.endsWith(":")) {
      const key=JSON.parse(token.slice(0,-1));
      const keys=objects.at(-1)!;
      if (keys.has(key) || key==="__proto__") throw Error("Duplicate or invalid A2UI object key: "+key);
      keys.add(key);
    }
  }
  return messages.parse(parsed);
}

export function applyA2ui(previous:Program|undefined,raw:string,compiled=false):Program{
  const prior=previous&&documentOf(previous);
  const definitions=new Map(prior?.components.map(c=>[c.id,c]));
  let surfaceId=prior?.surfaceId;
  let dataModel:State=structuredClone(previous?.dataModel??{});
  let inputLists=previous?.inputLists;
  let generated=previous?.generated;
  const batch=parseMessages(raw);
  function merge(items:Definition[],legacy:boolean){
    const ids=new Set<string>();
    for(const item of items){
      if(!compiled && item.component==="RenderError")throw Error("Reserved A2UI component: RenderError");
      if(ids.has(item.id))throw Error("Duplicate A2UI component: "+item.id);
      ids.add(item.id);
      definitions.set(item.id,legacy?upgradeBinding(item):item);
    }
    // A native update can take over an anonymous node by its exact ID.
    if(generated)generated=Object.fromEntries(Object.entries(generated).map(([name,owned])=>
      [name,{keys:owned.keys,nodes:owned.nodes.filter(id=>!ids.has(id))}]));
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
    if(path==="/"){
      dataModel=!legacy&&value===null?{}:rootState(model.parse(value));
      inputLists=undefined;
    }else{
      const target=targetFor(path);
      const spliced=writeTarget(dataModel,target,!legacy&&value===null?undefined:value);
      inputLists=rebaseInputLists(inputLists,target,spliced);
    }
  }
  if(!surfaceId||!definitions.has("root"))throw Error("Missing A2UI root");
  return {source:snapshot({surfaceId,components:[...definitions.values()]}),dataModel,inputLists,generated};
}

// Compile the parser tree before evaluation: a StateRef is still a binding,
// including on read-only fields such as DataView.filter or Text.text.
function flatten(parsed:ParseResult,generated:PresetOwnership,owners?:ReadonlyMap<string,string|null>){
  const definitions=new Map<string,Record<string,unknown>>();
  function visit(node:ElementNode,owner?:string):string{
    const preferred=owner ? node.componentId??node.statementId : "root";
    if(!preferred)throw Error("Missing component ID");
    let id=preferred;
    if(owner&&!node.statementId&&owners?.has(id)){
      // Moving a control into or out of a row keeps its ID within the same
      // declaration. Other declarations and detached definitions own theirs.
      for(let n=1;definitions.has(id)||owners.has(id)&&owners.get(id)!==owner;n++){
        const suffix="~"+n;
        id=preferred.slice(0,maxIdLength-suffix.length)+suffix;
      }
    }
    if(definitions.has(id))return id;
    if(owner&&!node.statementId)generated[owner]?.nodes.push(id);
    const definition:Record<string,unknown>={id,component:node.typeName};
    definitions.set(id,definition);
    encodeControlRefs(node);
    for(const [key,value] of Object.entries(node.props)){
      if(key==="children"&&Array.isArray(value)){
        definition.children=value.map(child=>{
          if(!isElementNode(child))throw Error("Invalid child");
          return visit(child,node.statementId??owner??id);
        });
      }else if(value&&typeof value==="object"&&"k" in value &&
        (!(node.typeName==="Play"||node.typeName==="Scene"||node.typeName==="Sample") || value.k==="StateRef")){
        if(value.k!=="StateRef"||!("n" in value)||typeof value.n!=="string")throw Error("Use literals or direct state bindings in compact UI");
        definition[key]={"@path":"/"+value.n.slice(1)};
      }else definition[key]=value;
    }
    return id;
  }
  if(!parsed.root)throw Error("Missing compact UI root");
  visit(parsed.root);
  return [...definitions.values()].map(item=>component.parse(item));
}

function compileA2ui(source:string,surfaceId:string,live:State){
  const generated:PresetOwnership=Object.create(null);
  const parsed=parseSource(source,generated);
  const definitions=flatten(parsed,generated);
  const dataModel=Object.fromEntries(Object.entries(parsed.stateDeclarations).map(([name,initial])=>
    [name.slice(1),Object.hasOwn(live,name)?live[name]:initial]));
  // Recompiling a sibling must not discard bindings created at projection
  // time. Only keep state belonging to surviving historical declarations.
  const owners=new Set(definitions.filter(c=>Object.hasOwn(historical,c.component)).map(c=>readerId(c.id)));
  if(owners.size)for(const [key,value] of Object.entries(live)){
    const match=readerState.exec(key);
    if(match && owners.has(match[1]))dataModel[key.slice(1)]=value;
  }
  const createSurface={surfaceId,catalogId,components:definitions,dataModel};
  const compiled=applyA2ui(undefined,JSON.stringify([{version:a2uiVersion,createSurface}]),true);
  return {runtime:compiled.source,dataModel:compiled.dataModel,generated:Object.keys(generated).length?generated:undefined};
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
  // The mounted tree is not the set of writers. Detached definitions and
  // hidden forms can be reattached without redeclaring their bindings.
  const ruled=[...definitions.values()].filter(item=>item.component==="Scene" && item.rules!==undefined);
  const formPaths:string[]=[];
  const sceneReads=new Map<string,Record<string,string>>();
  if (ruled.length) {
    const editors=[...definitions.values()].map(declaredEditor);
    for(const editor of editors)if(editor && isQuestionForm(editor))formPaths.push(editor.binding);
    for (const scene of ruled) {
      if (!Array.isArray(scene.rules) || (scene.mode!=="live" && scene.mode!=="apply"))
        throw Error("Scene rules require a literal rule list and explicit live or apply mode");
      const binding=declaredTarget(scene.values);
      if (!binding || editors.some(other=>other && other.id!==scene.id && pathsOverlap(binding,other.binding)))
        throw Error("A Scene with rules needs an exclusive binding: "+scene.id);
      if(formPaths.length)for(const [,target] of sceneReadPaths(scene))checkSceneRead(target,formPaths);
      const children=declaredTarget(scene.children);
      const ids=children?findTarget(program.dataModel,children):scene.children;
      if(Array.isArray(ids))for(const id of ids){
        if(typeof id!=="string")continue;
        const reads:Record<string,string>={};
        for(const [key,target] of sceneReadPaths(definitions.get(id))){
          checkSceneRead(target,formPaths);
          // Top-level @path bindings already survive projection. Keep local
          // operands inside marks and formulas as well, without making them writers.
          if(key.includes("/"))reads[key]=target;
        }
        sceneReads.set(id,reads);
      }
    }
  }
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
        const target=targetFor(pathBinding.parse(value)["@path"]);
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
    if((component==="Play"||component==="Scene") && props.children!==undefined){
      const children=z.array(z.string()).parse(props.children);
      return {id,typeName,props:{...props,children:children.map(child=>node(child,depth+1))},bindings};
    }
    if(["Column","Row","Card","Tabs","Reveal"].includes(component)){
      const children=z.array(z.string()).parse(props.children);
      const allowed=component==="Tabs"?["children","title","labels"]:component==="Card"?["children","title"]:
        component==="Reveal"?["children","inputId","equals"]:["children"];
      if(Object.keys(props).some(k=>!allowed.includes(k)))throw Error("Unsupported "+component+" property");
      return {id,typeName,props:{...props,children:children.map(child=>node(child,depth+1))},bindings};
    }
    return {id,typeName,props,bindings,readTargets:sceneReads.get(id)};
  }
  const root=node("root",0);
  const cellInputs=resolveControlRefs(root,model,program.inputLists);
  return {root,model,cellInputs,formPaths};
}


// The empty ID cannot name a component. Its entries are retired preset parts
// still referenced elsewhere; a later patch can release the last reference.
const retiredOwner="";

function withoutParts(program:Program,nodes:Set<string>,keys:Set<string>){
  const doc=documentOf(program);
  doc.components=doc.components.filter(item=>!nodes.has(item.id));
  const dataModel={...program.dataModel};
  for(const key of keys)delete dataModel[key];
  return {...program,source:snapshot(doc),dataModel};
}

// Follow the *updated* graph, including disconnected native definitions. Do
// not infer ownership from an ID, a string literal or the visible subtree.
function collectRetired(program:Program,rebuild?:(nodes:Set<string>,keys:Set<string>)=>Program){
  const retired=program.generated?.[retiredOwner];
  if(!retired)return program;
  const nodes=new Set(retired.nodes),keys=new Set(retired.keys);
  const doc=documentOf(program);
  const definitions=new Map(doc.components.map(item=>[item.id,item]));
  const retained=doc.components.filter(item=>!nodes.has(item.id));
  const editors=new Map<string,string[]>();
  for(const id of nodes){
    const item=definitions.get(id);
    const editor=item&&declaredEditor(item);
    if(editor)editors.set(editor.binding,[...(editors.get(editor.binding)??[]),id]);
  }
  function keepNode(id:unknown){
    if(typeof id==="string"&&nodes.delete(id)&&definitions.has(id))retained.push(definitions.get(id)!);
    return id;
  }
  function keepBinding(value:unknown){
    if(Array.isArray(value))return value.forEach(keepBinding);
    if(!value||typeof value!=="object")return;
    const path="@path" in value?value["@path"]:"@input" in value?value["@input"]:null;
    if(typeof path==="string")keys.delete("$"+path.split("/")[1]);
    if("@input" in value&&typeof path==="string")editors.get("$"+path.slice(1))?.forEach(keepNode);
  }
  for(const item of retained){
    const props:Record<string,unknown>={...item};
    for(const [key,value] of Object.entries(item)){
      keepBinding(value);
      const target=declaredTarget(value);
      if(target)props[key]=findTarget(program.dataModel,target);
    }
    const children=props.children??props.child;
    if(Array.isArray(children))children.forEach(keepNode);
    else keepNode(children);
    // Keep nested references only in input slots, not lookalikes in arbitrary data.
    mapControlRefs({id:item.id,typeName:item.component,props},value=>{
      if(value&&typeof value==="object")keepBinding(value);
      return keepNode(value);
    });
  }
  if(!nodes.size&&!keys.size)return program;
  const next=rebuild?rebuild(nodes,keys):withoutParts(program,nodes,keys);
  const generated=Object.assign(Object.create(null),next.generated);
  const kept={keys:retired.keys.filter(key=>!keys.has(key)),nodes:retired.nodes.filter(id=>!nodes.has(id))};
  if(kept.keys.length||kept.nodes.length)generated[retiredOwner]=kept;
  else delete generated[retiredOwner];
  return {...next,generated:Object.keys(generated).length?generated:undefined};
}

// Native panes may contain non-DSL IDs and detached definitions. Reserve all
// prior names until we know which ones the replacement still references.
function patchNative(previous:Program,raw:string):Program{
  const statements=compactStatements(raw);
  const changed=new Set(statements.map(s=>s.id).filter(id=>!id.startsWith("$")));
  const assigned=new Set(statements.map(s=>s.id).filter(id=>id.startsWith("$")));
  const retained:PresetOwnership=Object.create(null);
  const retired:PresetOwnership[string]={keys:[],nodes:[]};
  for(const [owner,parts] of Object.entries(previous.generated??{})){
    if(owner!==retiredOwner&&!changed.has(owner))retained[owner]=parts;
    else {
      retired.keys.push(...parts.keys.filter(key=>!assigned.has(key)));
      retired.nodes.push(...parts.nodes);
    }
  }
  if(retired.nodes.length||retired.keys.length)retained[retiredOwner]=retired;
  const root=changed.size?a2uiTree(previous).root:undefined;
  function compile(base:Program):Program{
    const doc=documentOf(base);
    const generated:PresetOwnership=Object.assign(Object.create(null),retained);
    const patch=controlSource(raw,{reserve:base.dataModel,generated});
    const states=(patch===raw?statements:compactStatements(patch)).filter(s=>s.id.startsWith("$"));
    const updates:unknown[]=[];
    if(root){
      const owners=new Map<string,string|null>(doc.components.map(c=>[c.id,null]));
      const opaque=new Set([...owners.keys()].filter(id=>!changed.has(id)&&/^[a-zA-Z_]\w*$/.test(id)&&id!=="root"));
      const stubs=[...opaque].map(id=>id+'=Text("")').join("\n");
      const roots=[...changed].filter(id=>owners.has(id));
      if(!roots.length)throw Error("No existing A2UI component to update");
      const wrapper=changed.has("root")?"":"\nroot=Column(["+roots.join(",")+"])";
      const source=mergeStatements(stubs||'root=Text("")',patch+wrapper);
      if(wrapper)opaque.add("root");
      // Includes the named stubs kept by the patch. Their subtrees are not
      // being replaced, even when their enclosing layout changes.
      const boundaries=new Set(compactStatements(source).map(s=>s.id).filter(id=>!id.startsWith("$")));
      function markOwner(node:UiNode,owner:string){
        if(boundaries.has(node.id))owner=node.id;
        if(!previous.generated?.[owner]||!changed.has(owner)||!owners.has(node.id))owners.set(node.id,owner);
        if(Array.isArray(node.props.children))for(const child of node.props.children)markOwner(child,owner);
      }
      markOwner(root,"root");
      const definitions=flatten(parseSource(source),generated,owners).filter(c=>!opaque.has(c.id));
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
    const next=applyA2ui(base,JSON.stringify(updates));
    return {...next,generated:Object.keys(generated).length?generated:undefined};
  }
  const merged=compile(previous);
  // Reuse the original private names when safe. This keeps identical updates
  // byte-stable instead of alternating between colliding IDs.
  const createsPreset=[...changed].some(id=>merged.generated?.[id]);
  return collectRetired(merged,createsPreset?(nodes,keys)=>compile(withoutParts(previous,nodes,keys)):undefined);
}

export function restoreA2ui(source:string,dataModel:State,surfaceId:string):Program{
  const {runtime,generated}=compileA2ui(source,surfaceId,dataModel);
  return {source,dataModel,runtime,generated};
}

export const a2ui:Runtime={
  apply(previous,patch,surfaceId){
    if(isA2ui(patch)){
      const next=applyA2ui(previous,patch);
      // Native data updates do not change the compact authoring tree.
      if(previous?.runtime&&next.source===previous.runtime)return {...previous,dataModel:next.dataModel,inputLists:next.inputLists};
      return collectRetired(next);
    }
    if(previous&&isA2ui(previous.source))return patchNative(previous,explicitRoot(normalizeSyntax(patch)));
    const id=previous?documentOf(previous).surfaceId:surfaceId;
    if(!id)throw Error("Missing A2UI surface ID");
    const {source,dataModel,inputLists}=mergeCompact(previous,patch);
    return {source,...compileA2ui(source,id,dataModel),inputLists};
  },
  evaluate(program){
    const {root,model,cellInputs,formPaths}=a2uiTree(program);
    const bindings=new Map<string,Binding>();
    const components=projectTree(root,bindings,model,(key,value)=>{model[key]=value;},cellInputs,formPaths);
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
