import {z} from "zod";
import {jsonValue,type Component,type Json,type StateEdit} from "./surface.ts";
import {findTarget,rebaseInputLists,writeTarget} from "./model-path.ts";
import {bindingKey,type Backend,type Program,type SavedProgram,type Runtime,type State,type Evaluation} from "./program.ts";
import {readerState} from "./legacy.ts";
import {itemColumns,parser,schemas} from "./catalog.ts";
import {recordColumns,recordItems} from "./records.ts";
import {componentCalls,explicitRoot,joinCallLines} from "./root.ts";
import {openui} from "./openui.ts";
import {a2ui,nativeEditors,nativeRuleBindings,restoreA2ui,isA2ui} from "./a2ui.ts";
import {isolateLeaves} from "./display-recovery.ts";
import {checkTranslation,type Values} from "./scene.ts";
import {previewSceneEvent} from "./scene-events.ts";
import {displayInput} from "./links.ts";
import type {SceneEvent} from "./scene-wire.ts";

export {catalogHelp} from "./catalog.ts";
export {programFields,type State,type Program,type SavedProgram,type Backend} from "./program.ts";

function engine(program:SavedProgram):Runtime{
  if(program.source.trimStart().startsWith("<"))throw Error("This document format is no longer supported.");
  return program.runtime||isA2ui(program.source)?a2ui:openui;
}
function restore(saved:SavedProgram):Program{
  const {source,dataModel,runtime,inputLists,generated}=saved;
  return typeof runtime==="object"?{...restoreA2ui(source,dataModel,runtime.surfaceId),inputLists}:{source,dataModel,runtime,inputLists,generated};
}
export function persist(program:SavedProgram):SavedProgram{
  const {source,runtime,dataModel,inputLists}=program;
  if(typeof runtime==="object")return {source,runtime,dataModel,inputLists};
  return {...engine(program).persist({source,runtime,dataModel}),inputLists,generated:runtime?undefined:program.generated};
}
export function readDeclarations(program:SavedProgram,names?:readonly string[]){
  return engine(program).read(restore(program),names);
}
function evaluate(program:SavedProgram){
  return engine(program).evaluate(restore(program));
}
function asState(value:unknown): State {
  return z.record(z.string(),jsonValue).parse(value);
}
function cleanSource(raw:string):string {
  const source=raw.trim();
  const fenced=source.match(/^```(?:openui-lang)?[ \t]*\r?\n([\s\S]*?)\r?\n```$/);
  const body=fenced?.[1]??source;
  if(/^(?:<|```)/.test(body.trimStart()))throw Error("Expected a component program");
  if(!isA2ui(body) && body.includes("RenderError") && componentCalls(body).has("RenderError"))
    throw Error("RenderError is reserved for display recovery");
  return isA2ui(body)?body:joinCallLines(body);
}
export function project(program:SavedProgram) {
  const {components,dataModel,store}=evaluate(program);
  store.dispose();
  return {components,dataModel};
}

// A list can outlive its editor, including when a bound layout changes. Keep
// its origin separate from the current editor map and from model-facing data.
function inputLists(program:Program,components:Pick<Component,"type"|"binding">[]) {
  const paths=new Set<string>();
  for(const {type,binding} of components){
    if(!binding)continue;
    if(type==="MultiSelect")paths.add(binding);
    if(type==="InputForm"){
      const answers=findTarget(program.dataModel,binding);
      if(answers&&typeof answers==="object")for(const [id,answer] of Object.entries(answers))
        if(Array.isArray(answer))paths.add(binding+"/"+id);
    }
    const slash=binding.lastIndexOf("/");
    if(slash>0&&typeof findTarget(program.dataModel,binding)==="string"){
      const parent=binding.slice(0,slash);
      if(Array.isArray(findTarget(program.dataModel,parent)))paths.add(binding);
    }
  }
  // An unanswered field has no data to protect once its editor disappears.
  for(const path of program.inputLists??[])
    if(!paths.has(path)&&findTarget(program.dataModel,path)!==undefined)paths.add(path);
  return paths.size?[...paths]:undefined;
}

// Edits and copies must respect the same constraints, even if another view
// wrote the binding. Agent-authored changes can still replace the layout.
function projectEdit(program:Program, previous:State) {
  const view=project(program);
  for (const scene of view.components) {
    if (scene.type!=="Scene") continue;
    const prior=findTarget(previous,scene.binding!);
    if (prior && typeof prior==="object" && !Array.isArray(prior)) {
      const children=scene.children!.map(id=>view.components.find(c=>c.id===id)!);
      const external=scene.props.rules?displayInput(new Map(view.components.map(c=>[c.id,c]))):undefined;
      checkTranslation(children,prior as Values,scene.props.values as Values,external);
    }
  }
  return view;
}

// Inline RPCs carry a fixed source and the live data, not an edit history.
export function restoreEdits(original:SavedProgram,dataModel:State) {
  const keys=Object.keys(original.dataModel);
  // An inline snapshot from before expansion has no private UI fields.
  // Never fill in missing authored state, including ordinary Scene values.
  if(!isA2ui(original.source) && keys.length>Object.keys(dataModel).length){
    const missing=keys.filter(k=>readerState.test(k) && !Object.hasOwn(dataModel,k));
    if(missing.length)dataModel={...Object.fromEntries(missing.map(k=>[k,original.dataModel[k]])),...dataModel};
  }
  if (Object.keys(dataModel).length!==keys.length || keys.some(key=>!Object.hasOwn(dataModel,key)))
    throw Error("State does not match the response");
  const program={...restore(original),dataModel};
  const edits=nativeEditors(original,dataModel).filter(({binding})=>{
    const value=findTarget(dataModel,binding);
    return value!==undefined&&JSON.stringify(value)!==JSON.stringify(findTarget(original.dataModel,binding));
  });
  if(edits.length)program.inputLists=inputLists(program,edits);
  return {program,edits,view:projectEdit(program,original.dataModel)};
}

// A persisted editor may currently be hidden, or depend on another draft for
// its options. Look up the declaration without rendering a partial layout.
export function editorTarget(program:SavedProgram,componentId:string,prop:string) {
  if(!isA2ui(program.source))return boundValue(program,componentId,prop).target;
  const editor=nativeEditors(program).find(item=>item.id===componentId&&(item.prop===prop||item.prop==="quantity"&&prop==="value"));
  if(!editor)throw Error("Property is not writable");
  return editor.binding;
}

type BoundEdit = {target:string;prop:string;value:Json};

// Only for bindings already validated on edit. Unlike changeValue, an overlay
// or acknowledgement must not validate intermediate combinations of answers.
export function withBindings(saved:SavedProgram,edits:readonly BoundEdit[]) {
  const program={...restore(saved),dataModel:{...saved.dataModel}};
  const editors=edits.map(({target,prop,value})=>{
    writeTarget(program.dataModel,target,value);
    const type=prop==="answers"?"InputForm":prop==="value"&&Array.isArray(value)?"MultiSelect":"";
    return {type,binding:target};
  });
  program.inputLists=inputLists(program,editors);
  return program;
}

// A committed Select can depend on options supplied by a private draft. Use
// the full view for validation only; never persist that view as agent data.
function projectPatch(program:Program,overlay?:readonly BoundEdit[]){
  try{return project(program);}
  catch(error){
    if(!overlay?.length)throw error;
    const {components}=project(withBindings(program,overlay));
    return {components,dataModel:program.dataModel};
  }
}

function restoreForPatch(saved:SavedProgram,overlay?:readonly BoundEdit[]) {
  const program=restore(saved);
  // Old books lack origins. Compact lists come from MultiSelect or InputForm;
  // a native binding can also edit an individual array slot.
  if(!program.inputLists&&(isA2ui(program.source)||/MultiSelect|InputForm/.test(program.source))&&
     Object.values(program.dataModel).some(v=>v&&typeof v==="object"))
    program.inputLists=inputLists(program,projectPatch(program,overlay).components);
  return program;
}

export function applyProgram(previous:SavedProgram|undefined,raw:string,a2uiId?:string,overlay?:readonly BoundEdit[]):Program{
  return applyPatch(previous,cleanSource(raw),a2uiId,overlay);
}

function applyPatch(previous:SavedProgram|undefined,patch:string,a2uiId?:string,overlay?:readonly BoundEdit[]):Program{
  const backend=previous?engine(previous):(a2uiId||isA2ui(patch)?a2ui:openui);
  const program=backend.apply(previous&&restoreForPatch(previous,overlay),patch,a2uiId);
  const {components,dataModel}=projectPatch(program,overlay);
  program.dataModel=dataModel;
  program.inputLists=inputLists(program,components);
  return program;
}

export function createProgram(source:string,backend:Backend="openui",surfaceId?:string,copy=false){
  const program=applyDisplay(source,backend==="a2ui"?(surfaceId??"inline"):undefined);
  return surfaceId?engine(program).attach(program,surfaceId,copy):program;
}

// Never recover an edit: a partial update would overwrite previously good work.
export function applyDisplay(raw:string,a2uiId?:string):Program {
  const source=cleanSource(raw);
  if(isA2ui(source))return applyPatch(undefined,source,a2uiId);
  try { return applyPatch(undefined,source,a2uiId); }
  catch (original) {
    try {
      const parsed=parser.parse(explicitRoot(source));
      if(!parsed.queryStatements.length && !parsed.mutationStatements.length) {
        const isolated=isolateLeaves(source,name=>name!=="RenderError"&&Object.hasOwn(schemas,name),candidate=>applyProgram(undefined,candidate,a2uiId));
        if(isolated)return applyPatch(undefined,isolated,a2uiId);
      }
    } catch { /* Report the original diagnostic, not a probe failure. */ }
    throw original;
  }
}

function writableBinding(evaluation: Evaluation, componentId: string, prop: string) {
  const binding = evaluation.bindings.get(bindingKey(componentId, prop));
  const component = evaluation.components.find(item => item.id === componentId);
  if (!binding || !component?.editable?.includes(prop)) throw Error("Property is not writable");
  return binding;
}

export function boundValue(program: SavedProgram, componentId: string, prop: string) {
  const evaluation = evaluate(program);
  try {
    const binding = writableBinding(evaluation, componentId, prop);
    return { value: jsonValue.parse(binding.field.value), target: binding.target };
  } finally {
    evaluation.store.dispose();
  }
}

export function changeValue(saved: SavedProgram, componentId: string, prop: string, value: Json): Program {
  const program = restore(saved);
  const evaluation = evaluate(program);
  try {
    const {field} = writableBinding(evaluation, componentId, prop);
    if (prop==="values" && evaluation.components.find(c=>c.id===componentId)?.props.rules)
      throw Error("A Scene with rules accepts only events");
    if (prop === "spans") {
      const spans = field.value as Json[][];
      if (!Array.isArray(value) || value.length !== spans.length ||
          value.some((row,i) => !Array.isArray(row) || row[0] !== spans[i][0] || row[1] !== spans[i][1]))
        throw Error("Only Track endpoints can change");
    }
    field.setValue(value);
    const next = { ...program, dataModel: asState(evaluation.store.getSnapshot()) };
    next.inputLists=inputLists(next,evaluation.components);
    const projected=projectEdit(next,saved.dataModel);
    return { ...next, dataModel: projected.dataModel };
  } finally {
    evaluation.store.dispose();
  }
}

// Work only on private snapshots. Each projected step also checks native
// readers of nested paths before the next event is allowed to see that state.
export function changeEvents(saved:SavedProgram,componentId:string,events:readonly SceneEvent[]):Program {
  let program=restore(saved);
  let {components}=project(program);
  const target=components.find(c=>c.id===componentId);
  if (target?.type!=="Scene" || !target.props.rules || !target.binding || !target.editable?.includes("values"))
    throw Error("Events require a writable Scene with rules");
  const limit=target.props.mode==="apply"?64:1;
  if (!Array.isArray(events) || !events.length || events.length>limit) throw Error("Expected 1 to "+limit+" Scene events");
  for (const [index,event] of events.entries()) {
    try {
      const controls=new Map(components.map(c=>[c.id,c]));
      const scene=controls.get(componentId)!;
      const value=previewSceneEvent(scene,controls,scene.props.values as Values,event);
      const next=withBindings(program,[{target:target.binding,prop:"values",value}]);
      const view=projectEdit(next,program.dataModel);
      program={...next,dataModel:view.dataModel};
      components=view.components;
    } catch (error) {
      throw Error("Scene event "+(index+1)+": "+(error instanceof Error?error.message:String(error)));
    }
  }
  return program;
}

export function normalizeStateName(name:string):string {
  return name.startsWith("$")?name:"$"+name;
}

function addedItem(editors:Component[],item:NonNullable<StateEdit["item"]>){
  // A shared list may have several views, but a tuple needs one column order.
  const [columns,...others]=editors.map(c=>recordColumns.parse(c.type==="Table"
    ? c.props.columns : {edit:itemColumns.get(c.type)?.slice(2),month:c.props.month}));
  if(!columns || Array.isArray(item) && others.some(other=>other.edit.join()!==columns.edit.join()))
    throw Error("Adding an item requires an unambiguous item schema");
  return recordItems(columns,[item])[0];
}

export function patchState(saved:SavedProgram,edits:readonly StateEdit[],overlay?:readonly BoundEdit[]):Program {
  const program=restoreForPatch(saved,overlay);
  const dataModel=structuredClone(program.dataModel);
  let editors:Component[]|undefined;
  for(const edit of edits){
    const target=normalizeStateName(edit.state);
    const list=dataModel[target];
    if(!Object.hasOwn(dataModel,target)||!Array.isArray(list))throw Error("Unknown item state "+target);
    const op=edit.op??(edit.item!==undefined&&edit.itemId===undefined&&edit.field===undefined?"add":"set");
    if(op==="add"){
      if(!edit.item||edit.itemId!==undefined||edit.field!==undefined||edit.value!==undefined)throw Error("State add edit requires item");
      // Normalize before any later edits by ID, without projecting a partial batch.
      editors??=projectPatch(program,overlay).components.filter(c=>c.editable?.includes("items"));
      const item=addedItem(editors.filter(c=>c.binding===target),edit.item);
      dataModel[target]=[...list,item];
    }else if(op==="remove"){
      if(!edit.itemId||edit.field!==undefined||edit.value!==undefined||edit.item!==undefined)throw Error("State remove edit requires itemId");
      const next=list.slice();
      for(let i=list.length-1;i>=0;i--){
        const item=list[i];
        if(!item||typeof item!=="object"||Array.isArray(item)||item.id!==edit.itemId)continue;
        next.splice(i,1);
        program.inputLists=rebaseInputLists(program.inputLists,target+"/"+i,true);
      }
      if(next.length===list.length)throw Error("Unknown item "+edit.itemId);
      dataModel[target]=next;
    }else{
      const {itemId,field,value}=edit;
      if(!itemId||!field||!["text","done","date","status"].includes(field)||value===undefined||edit.item!==undefined)throw Error("State set edit requires itemId, field, and value");
      let found=false;
      dataModel[target]=list.map((item,index)=>{
        if(!item||typeof item!=="object"||Array.isArray(item)||item.id!==itemId)return item;
        if(found||!Object.hasOwn(item,field))throw Error("Invalid item field "+field);
        found=true;
        program.inputLists=rebaseInputLists(program.inputLists,target+"/"+index+"/"+field);
        return {...item,[field]:value};
      });
      if(!found)throw Error("Unknown item "+itemId);
    }
  }
  const keys=new Set(edits.map(e=>normalizeStateName(e.state)));
  for(const path of nativeRuleBindings(program)){
    if(keys.has(path.split("/",1)[0]) && JSON.stringify(findTarget(program.dataModel,path))!==JSON.stringify(findTarget(dataModel,path)))
      throw Error("A Scene with rules accepts only events");
  }
  const next={...program,dataModel:engine(program).update(program,dataModel,keys)};
  return {...next,dataModel:projectPatch(next,overlay).dataModel};
}
