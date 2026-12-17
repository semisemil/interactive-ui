import {z} from "zod";
import {jsonValue,type Json,type StateEdit} from "./surface.ts";
import {bindingKey,type Backend,type Program,type SavedProgram,type Runtime,type State,type Evaluation} from "./program.ts";
import {parser,schemas} from "./catalog.ts";
import {openui} from "./openui.ts";
import {a2ui,restoreA2ui,isA2ui} from "./a2ui.ts";
import {isolateLeaves} from "./display-recovery.ts";

export {catalogHelp} from "./catalog.ts";
export {programFields,type State,type Program,type SavedProgram,type Backend} from "./program.ts";

function engine(program:SavedProgram):Runtime{
  return program.runtime||isA2ui(program.source)?a2ui:openui;
}
function restore(saved:SavedProgram):Program{
  const {source,dataModel,runtime}=saved;
  return typeof runtime==="object"?restoreA2ui(source,dataModel,runtime.surfaceId):{source,dataModel,runtime};
}
export function persist(program:SavedProgram):SavedProgram{
  const {source,runtime,dataModel}=program;
  if(typeof runtime==="object")return {source,runtime,dataModel};
  return engine(program).persist({source,runtime,dataModel});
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

export function applyProgram(previous:SavedProgram|undefined,raw:string,a2uiId?:string):Program{
  const patch=cleanSource(raw);
  const backend=previous?engine(previous):(a2uiId||isA2ui(patch)?a2ui:openui);
  const program=backend.apply(previous&&restore(previous),patch,a2uiId);
  return {...program,dataModel:project(program).dataModel};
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
      const parsed=parser.parse(source);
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
    return { ...next, dataModel: project(next).dataModel };
  } finally {
    evaluation.store.dispose();
  }
}

export function normalizeStateName(name:string):string {
  return name.startsWith("$")?name:"$"+name;
}

export function patchState(saved:SavedProgram,edits:readonly StateEdit[]):Program {
  const program=restore(saved);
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
      const next=list.filter(item=>!(item&&typeof item==="object"&&!Array.isArray(item)&&item.id===edit.itemId));
      if(next.length===list.length)throw Error("Unknown item "+edit.itemId);
      dataModel[target]=next;
    }else{
      const {itemId,field,value}=edit;
      if(!itemId||!field||value===undefined||edit.item!==undefined)throw Error("State set edit requires itemId, field, and value");
      let found=false;
      dataModel[target]=list.map(item=>{
        if(!item||typeof item!=="object"||Array.isArray(item)||item.id!==itemId)return item;
        if(found||!Object.hasOwn(item,field))throw Error("Invalid item field "+field);
        found=true;
        return {...item,[field]:value};
      });
      if(!found)throw Error("Unknown item "+itemId);
    }
  }
  const keys=new Set(edits.map(e=>normalizeStateName(e.state)));
  const next={...program,dataModel:engine(program).update(program,dataModel,keys)};
  return {...next,dataModel:project(next).dataModel};
}
