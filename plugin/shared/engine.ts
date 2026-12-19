import {z} from "zod";
import {jsonValue,type Component,type Json,type StateEdit} from "./surface.ts";
import {findTarget,rebaseInputLists,writeTarget} from "./model-path.ts";
import {bindingKey,type Backend,type Program,type SavedProgram,type Runtime,type State,type Evaluation} from "./program.ts";
import {parser,schemas} from "./catalog.ts";
import {explicitRoot} from "./root.ts";
import {openui} from "./openui.ts";
import {a2ui,nativeEditors,restoreA2ui,isA2ui} from "./a2ui.ts";
import {isolateLeaves} from "./display-recovery.ts";

export {catalogHelp} from "./catalog.ts";
export {programFields,type State,type Program,type SavedProgram,type Backend} from "./program.ts";

function engine(program:SavedProgram):Runtime{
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
  return fenced ? fenced[1] : source;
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

// Inline RPCs carry a fixed source and the live data, not an edit history.
export function restoreEdits(original:SavedProgram,dataModel:State) {
  const program={...restore(original),dataModel};
  const edits=nativeEditors(original,dataModel).filter(({binding})=>{
    const value=findTarget(dataModel,binding);
    return value!==undefined&&JSON.stringify(value)!==JSON.stringify(findTarget(original.dataModel,binding));
  });
  if(edits.length)program.inputLists=inputLists(program,edits);
  return {program,edits};
}

// A persisted editor may currently be hidden, or depend on another draft for
// its options. Look up the declaration without rendering a partial layout.
export function editorTarget(program:SavedProgram,componentId:string,prop:string) {
  if(!isA2ui(program.source))return boundValue(program,componentId,prop).target;
  const editor=nativeEditors(program).find(item=>item.id===componentId&&item.prop===prop);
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
  const patch=cleanSource(raw);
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
  if(isA2ui(raw))return applyProgram(undefined,raw,a2uiId);
  try { return applyProgram(undefined,raw,a2uiId); }
  catch (original) {
    const source=cleanSource(raw);
    try {
      const parsed=parser.parse(explicitRoot(source));
      if(!parsed.queryStatements.length && !parsed.mutationStatements.length) {
        const isolated=isolateLeaves(source,name=>name!=="RenderError"&&Object.hasOwn(schemas,name),candidate=>applyProgram(undefined,candidate,a2uiId));
        if(isolated)return applyProgram(undefined,isolated,a2uiId);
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
    writableBinding(evaluation, componentId, prop).field.setValue(value);
    const next = { ...program, dataModel: asState(evaluation.store.getSnapshot()) };
    next.inputLists=inputLists(next,evaluation.components);
    return { ...next, dataModel: project(next).dataModel };
  } finally {
    evaluation.store.dispose();
  }
}

export function normalizeStateName(name:string):string {
  return name.startsWith("$")?name:"$"+name;
}

export function patchState(saved:SavedProgram,edits:readonly StateEdit[],overlay?:readonly BoundEdit[]):Program {
  const program=restoreForPatch(saved,overlay);
  const dataModel=structuredClone(program.dataModel);
  for(const edit of edits){
    const target=normalizeStateName(edit.state);
    const list=dataModel[target];
    if(!Object.hasOwn(dataModel,target)||!Array.isArray(list))throw Error("Unknown item state "+target);
    const op=edit.op??(edit.item!==undefined&&edit.itemId===undefined&&edit.field===undefined?"add":"set");
    if(op==="add"){
      if(!edit.item||edit.itemId!==undefined||edit.field!==undefined||edit.value!==undefined)throw Error("State add edit requires item");
      dataModel[target]=[...list,edit.item];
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
      if(!itemId||!field||value===undefined||edit.item!==undefined)throw Error("State set edit requires itemId, field, and value");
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
  const next={...program,dataModel:engine(program).update(program,dataModel,keys)};
  return {...next,dataModel:projectPatch(next,overlay).dataModel};
}
