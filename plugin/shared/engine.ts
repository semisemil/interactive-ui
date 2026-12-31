import type {Json,RenderInput,StateEdit} from "./surface.ts";
import {findTarget,rebaseInputLists,writeTarget} from "./model-path.ts";
import {programFields,type Backend,type Program,type SavedProgram,type State} from "./program.ts";
import {readerState} from "./legacy.ts";
import {itemColumns,parser,schemas} from "./catalog.ts";
import {recordColumns,recordItems,recordIndex} from "./records.ts";
import {componentCalls,explicitRoot,joinCallLines} from "./root.ts";
import {compileAnswer,hydrateAnswer,isAnswerSource,type AnswerPlan} from "./answer.ts";
import {answerNodes,viewsOf,componentName,type RenderNode} from "./answer-tree.ts";
import {wireComponents} from "./answer-projection.ts";
import {definitionPlan} from "./answer-plan.ts";
import {compactDefinitions} from "./openui.ts";
import {mergeCompact,readCompact} from "./compact.ts";
import {documentOf,applyDocument,attachDocument,readA2ui,restoreA2ui,isA2ui} from "./a2ui.ts";
import {isolateLeaves} from "./display-recovery.ts";
import {checkTranslation,type Values} from "./scene.ts";
import type {SceneEvent} from "./scene-wire.ts";

export {catalogHelp} from "./catalog.ts";
export {programFields,type State,type Program,type SavedProgram,type Backend} from "./program.ts";

// A state transition carries the declaration opaquely. Only persistence and
// an explicit declaration patch need its original authoring metadata.
type EditedProgram={declaration:SavedProgram;plan:AnswerPlan;dataModel:State;inputLists?:string[]};
type Snapshot=SavedProgram|EditedProgram;
function editable(saved:Snapshot):EditedProgram {
  if("declaration" in saved)return {...saved};
  const plan=saved.plan??compileProgram(saved).plan;
  return {declaration:saved,plan,dataModel:saved.dataModel,inputLists:saved.inputLists};
}

function restore(saved:SavedProgram):Program{
  const {source,dataModel,runtime,inputLists,generated}=saved;
  return typeof runtime==="object"?{...restoreA2ui(source,dataModel,runtime.surfaceId),inputLists}:{source,dataModel,runtime,inputLists,generated};
}
export function persist(snapshot:Snapshot):SavedProgram{
  const {declaration,dataModel,inputLists,plan:compiled}=editable(snapshot);
  const plan={...compiled,initial:{}};
  const {source,runtime}=declaration;
  if(typeof runtime==="object")return {source,runtime,dataModel,inputLists,plan};
  const marker=runtime?{kind:"a2ui" as const,compiler:1 as const,surfaceId:documentOf({source,runtime,dataModel}).surfaceId}:undefined;
  return {source,dataModel,plan,runtime:marker,inputLists,generated:runtime?undefined:declaration.generated};
}
export function readDeclarations(program:SavedProgram,names?:readonly string[]){
  if(isAnswerSource(program.source)){
    const state=program.dataModel;
    if(names?.length){
      const keys=names.map(key=>key.replace(/^\$/,""));
      if(keys.some(key=>!Object.hasOwn(state,key)))throw Error("Unknown state key");
      return {source:"const state="+JSON.stringify(Object.fromEntries(keys.map(key=>[key,state[key]])))+";"};
    }
    const declaration=compileProgram(program).plan.bindings.find(item=>item.id.name==="state");
    const source=program.source;
    return {source:declaration?source.slice(0,declaration.init.start)+JSON.stringify(state)+source.slice(declaration.init.end):source};
  }
  return isA2ui(program.source)?readA2ui(restore(program),names):readCompact(restore(program),names);
}

export function compileProgram(saved:Snapshot,inlineState?:State){
  if(saved.plan)return hydrateAnswer({...saved.plan,initial:saved.dataModel});
  if("declaration" in saved)throw Error("Missing answer plan");
  const program=restore(saved);
  if(isAnswerSource(program.source))return compileAnswer(program.source,program.dataModel);
  const fromDocument=program.runtime||isA2ui(program.source);
  const {items,initial}=fromDocument
    ? {items:documentOf(program).components,initial:structuredClone(program.dataModel)}
    : compactDefinitions(program);
  return hydrateAnswer(definitionPlan(items,initial,program.inputLists,!!program.runtime||!fromDocument,inlineState));
}

export function evaluate(program:Snapshot){
  const compiled=compileProgram(program);
  const root=compiled.render(compiled.initial,1);
  const nodes=answerNodes(root);
  const dataModel={...compiled.initial};
  let hasLists=false;
  for(const control of nodes.values()){
    if(!control.binding || !control.props.items || !control.editable?.includes("items"))continue;
    hasLists=true;
    writeTarget(dataModel,control.binding,control.props.items);
  }
  const snapshot=programFields.dataModel.parse(dataModel);
  // Compare exactly what the script sees, including key order. A positional
  // table usually writes back the same rows; a compact list can change shape.
  const normalized=hasLists && !sameScriptInput(compiled.plan,compiled.initial,snapshot);
  return {nodes,dataModel:snapshot,plan:{...compiled.plan,initial:snapshot},normalized};
}

function sameScriptInput(plan:AnswerPlan,left:State,right:State){
  return plan.root.type==="Script" && JSON.stringify(left)===JSON.stringify(right);
}

export function reusableView(view:ReturnType<typeof evaluate>){
  return view.normalized ? undefined : view;
}
function cleanSource(raw:string):string {
  const source=raw.trim();
  const fenced=source.match(/^```(?:openui-lang|answer)?[ \t]*\r?\n([\s\S]*?)\r?\n```$/);
  const body=fenced?.[1]??source;
  if(isAnswerSource(body))return body;
  if(/^(?:<|```)/.test(body.trimStart()))throw Error("Expected a component program");
  if(!isA2ui(body) && body.includes("RenderError") && componentCalls(body).has("RenderError"))
    throw Error("RenderError is reserved for display recovery");
  return isA2ui(body)?body:joinCallLines(body);
}
export function project(program:Snapshot) {
  const {nodes,dataModel,plan}=evaluate(program);
  return {components:wireComponents(nodes.values()),dataModel,plan};
}

// A list can outlive its editor, including when a bound layout changes. Keep
// its origin separate from the current editor map and from model-facing data.
function inputLists(program:Snapshot,components:Iterable<{type:string;binding?:string}|RenderNode>) {
  const paths=new Set<string>();
  for(const control of components){
    const {binding}=control;
    const type="tag" in control?componentName(control.tag):control.type;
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
function projectEdit(program:EditedProgram, previous:State) {
  const view=evaluate(program);
  for (const scene of view.nodes.values()) {
    if (!scene.preview) continue;
    const prior=findTarget(previous,scene.binding!);
    if (prior && typeof prior==="object" && !Array.isArray(prior)) {
      const children=viewsOf(scene);
      checkTranslation(children,prior as Values,scene.props.values as Values,!!scene.props.actions);
    }
  }
  return view;
}

// Inline RPCs carry a fixed source and the live data, not an edit history.
export function restoreEdits(original:SavedProgram,dataModel:State,initial?:ReturnType<typeof evaluate>) {
  if(initial && sameScriptInput(initial.plan,original.dataModel,dataModel))
    return {program:editable(original),edits:[],view:initial};
  const keys=Object.keys(original.dataModel);
  // An inline snapshot from before expansion has no private UI fields.
  // Never fill in missing authored state, including ordinary Scene values.
  if(keys.length>Object.keys(dataModel).length){
    const missing=keys.filter(k=>readerState.test(k) && !Object.hasOwn(dataModel,k));
    if(missing.length)dataModel={...Object.fromEntries(missing.map(k=>[k,original.dataModel[k]])),...dataModel};
  }
  if (Object.keys(dataModel).length!==keys.length || keys.some(key=>!Object.hasOwn(dataModel,key)))
    throw Error("State does not match the response");
  const program={...editable(original),dataModel};
  const editors=program.plan.editors??[];
  const edits=editors.filter(({binding})=>{
    const value=findTarget(dataModel,binding);
    return value!==undefined&&JSON.stringify(value)!==JSON.stringify(findTarget(original.dataModel,binding));
  });
  if(edits.length)program.inputLists=inputLists(program,edits);
  const view=projectEdit(program,original.dataModel);
  return {program,edits,view};
}

// A persisted editor may currently be hidden, or depend on another draft for
// its options. Look up the declaration without rendering a partial layout.
export function editorTarget(program:SavedProgram,componentId:string,prop:string) {
  const editor=compileProgram(program).plan.editors?.find(item=>item.id===componentId&&(item.prop===prop||item.prop==="quantity"&&prop==="value"));
  if(!editor)return boundValue(program,componentId,prop).target;
  return editor.binding;
}

type BoundEdit = {target:string;prop:string;value:Json};

// Only for bindings already validated on edit. Unlike changeValue, an overlay
// or acknowledgement must not validate intermediate combinations of answers.
export function withBindings(saved:Snapshot,edits:readonly BoundEdit[]) {
  const program={...editable(saved),dataModel:{...saved.dataModel}};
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
function projectPatch(program:Snapshot,overlay?:readonly BoundEdit[]){
  try{return evaluate(program);}
  catch(error){
    if(!overlay?.length)throw error;
    const view=evaluate(withBindings(program,overlay));
    return {...view,dataModel:program.dataModel};
  }
}

function restoreForPatch(saved:SavedProgram,overlay?:readonly BoundEdit[]) {
  const program=editable(saved);
  // Recover the list origins of older snapshots from their declared bindings.
  if(!program.inputLists && program.plan.editors?.length &&
     Object.values(program.dataModel).some(v=>v&&typeof v==="object"))
    program.inputLists=inputLists(program,projectPatch(program,overlay).nodes.values());
  return program;
}

export function applyProgram(previous:SavedProgram|undefined,raw:string,a2uiId?:string,overlay?:readonly BoundEdit[]):Program{
  return applyPatch(previous,cleanSource(raw),a2uiId,overlay).program;
}

function applyPatch(previous:SavedProgram|undefined,patch:string,a2uiId?:string,overlay?:readonly BoundEdit[],inlineState?:State){
  let program:Program;
  const retained=new Set<string>();
  if(isAnswerSource(patch)){
    // Historical standalone documents began with "<". Persist an explicit
    // empty state for bare JSX so those documents can remain archived.
    if(patch.trimStart().startsWith("<"))patch="const state={};\n"+patch;
    const {initial,plan}=compileAnswer(patch);
    const dataModel={...initial};
    if(previous)for(const key of Object.keys(initial)){
      const prior=isAnswerSource(previous.source)?key:normalizeStateName(key);
      if(Object.hasOwn(previous.dataModel,prior)){
        dataModel[key]=previous.dataModel[prior];
        retained.add(key);
      }
    }
    program={source:patch,dataModel,plan};
  }else{
    if(previous && isAnswerSource(previous.source))throw Error("Expected answer source");
    const prior=previous&&restore(previous);
    if(prior && previous)prior.inputLists=restoreForPatch(previous,overlay).inputLists;
    const native=previous?previous.runtime||isA2ui(previous.source):a2uiId||isA2ui(patch);
    if(!native && isA2ui(patch))throw Error("Cannot change a pane's protocol");
    program=native?applyDocument(prior,patch,a2uiId):mergeCompact(prior,patch);
    const compiled=compileProgram(program,inlineState);
    program.plan=compiled.plan;
    program.dataModel=compiled.initial;
  }
  let view=projectPatch(program,overlay);
  // A literal positional override seeds a new list once. Re-rendering must never undo a saved edit.
  let seeded=false;
  for(const {initialRows,binding,props} of view.nodes.values()){
    if(!initialRows || !binding || retained.has(binding))continue;
    const rows=props.items;
    if(!props.columns.headers || initialRows.length!==rows.length ||
       !initialRows.every((row,i)=>Array.isArray(row) && row[0]===rows[i][0]))throw Error("Table override must preserve row IDs");
    program.dataModel[binding]=recordItems(props.columns,initialRows);
    seeded=true;
  }
  if(seeded)view=projectPatch(program,overlay);
  program.dataModel=view.dataModel;
  program.inputLists=inputLists(program,view.nodes.values());
  return {program,view};
}

export function createProgram(source:string,backend:Backend="openui",surfaceId?:string,copy=false,inlineState?:State){
  return prepareProgram(source,backend,surfaceId,copy,inlineState).program;
}

export function prepareProgram(source:string,backend:Backend="openui",surfaceId?:string,copy=false,inlineState?:State){
  const {program,view}=prepareDisplay(source,backend==="a2ui"?(surfaceId??"inline"):undefined,inlineState);
  if(surfaceId&&(program.runtime||isA2ui(program.source)))return {program:attachDocument(program,surfaceId,copy)};
  return {program,frame:reusableView(view)};
}

// Never recover an edit: a partial update would overwrite previously good work.
export function applyDisplay(raw:string,a2uiId?:string,inlineState?:State):Program {
  return prepareDisplay(raw,a2uiId,inlineState).program;
}

export function prepareDisplay(raw:string,a2uiId?:string,inlineState?:State) {
  const source=cleanSource(raw);
  if(isA2ui(source)||isAnswerSource(source))return applyPatch(undefined,source,a2uiId,undefined,inlineState);
  try { return applyPatch(undefined,source,a2uiId,undefined,inlineState); }
  catch (original) {
    try {
      const parsed=parser.parse(explicitRoot(source));
      if(!parsed.queryStatements.length && !parsed.mutationStatements.length) {
        const isolated=isolateLeaves(source,name=>name!=="RenderError"&&Object.hasOwn(schemas,name),candidate=>applyProgram(undefined,candidate,a2uiId));
        if(isolated)return applyPatch(undefined,isolated,a2uiId,undefined,inlineState);
      }
    } catch { /* Report the original diagnostic, not a probe failure. */ }
    throw original;
  }
}

function writableBinding(evaluation:ReturnType<typeof evaluate>,componentId:string,prop:string){
  const component=evaluation.nodes.get(componentId);
  const handler=evaluation.nodes.get(componentId)?.props.onChange;
  if(!component?.binding || !component.editable?.includes(prop) || component.props.disabled || typeof handler!=="function")
    throw Error("Property is not writable");
  return {value:component.props[prop==="quantity"?"value":prop],target:component.binding,handler};
}

export function boundValue(program:SavedProgram,componentId:string,prop:string){
  const {value,target}=writableBinding(evaluate(program),componentId,prop);
  return {value,target};
}

export function changeValue(saved:Snapshot,componentId:string,prop:string,value:Json){
  return projectValue(saved,componentId,prop,value,evaluate(saved)).program;
}

export function projectValue(saved:Snapshot,componentId:string,prop:string,value:Json,evaluation:ReturnType<typeof evaluate>){
  const program=editable(saved);
  const field=writableBinding(evaluation,componentId,prop);
  if(prop==="values" && evaluation.nodes.get(componentId)?.props.actions)
    throw Error("A Scene with rules accepts only events");
  if(prop==="spans"){
    const spans=field.value as Json[][];
    if(!Array.isArray(value) || value.length!==spans.length ||
        value.some((row,i)=>!Array.isArray(row) || row[0]!==spans[i][0] || row[1]!==spans[i][1]))
      throw Error("Only Track endpoints can change");
  }
  const patch=field.handler(value);
  if(Object.keys(patch).some(name=>!Object.hasOwn(evaluation.dataModel,name)))throw Error("Unknown state key");
  const next={...program,dataModel:{...evaluation.dataModel,...patch}};
  next.inputLists=inputLists(next,evaluation.nodes.values());
  const view=projectEdit(next,saved.dataModel);
  return {program:{...next,dataModel:view.dataModel},view};
}

// Work only on private snapshots. Each projected step also checks native
// readers of nested paths before the next event is allowed to see that state.
export function changeEvents(saved:Snapshot,componentId:string,events:readonly SceneEvent[]){
  return projectEvents(saved,componentId,events,evaluate(saved)).program;
}

export function projectEvents(saved:Snapshot,componentId:string,events:readonly SceneEvent[],frame:ReturnType<typeof evaluate>){
  let program=editable(saved);
  const target=frame.nodes.get(componentId);
  if (!target?.preview || !target.props.actions || !target.binding || !target.editable?.includes("values"))
    throw Error("Events require a writable Scene with rules");
  const limit=target.props.mode==="apply"?64:1;
  if (!Array.isArray(events) || !events.length || events.length>limit) throw Error("Expected 1 to "+limit+" Scene events");
  for (const [index,event] of events.entries()) {
    try {
      const handler=frame.nodes.get(componentId)?.props.onEvent;
      if(typeof handler!=="function")throw Error("Scene is no longer reachable");
      const patch=handler(event);
      if(Object.keys(patch).some(name=>!Object.hasOwn(frame.dataModel,name)))throw Error("Unknown state key");
      const next={...program,dataModel:{...frame.dataModel,...patch}};
      frame=projectEdit(next,program.dataModel);
      program={...next,dataModel:frame.dataModel};
    } catch (error) {
      throw Error("Scene event "+(index+1)+": "+(error instanceof Error?error.message:String(error)));
    }
  }
  return {program,view:frame};
}

export function normalizeStateName(name:string):string {
  return name.startsWith("$")?name:"$"+name;
}

function addedItem(editors:RenderNode[],item:NonNullable<StateEdit["item"]>){
  // A shared list may have several views, but a tuple needs one column order.
  const [columns,...others]=editors.map(c=>recordColumns.parse(c.tag==="table"
    ? c.props.columns : {edit:itemColumns.get(componentName(c.tag))?.slice(2),month:c.props.month}));
  if(!columns || Array.isArray(item) && others.some(other=>other.edit.join()!==columns.edit.join() || other.headers?.length!==columns.headers?.length))
    throw Error("Adding an item requires an unambiguous item schema");
  return recordItems(columns,[item])[0];
}

export function patchState(saved:SavedProgram,edits:readonly StateEdit[],overlay?:readonly BoundEdit[]){
  return projectState(saved,edits,overlay).program;
}

// Only the last operation's view can describe the stored result of a relayout
// and field edits sent together.
export function prepareUpdate(saved:SavedProgram,{source,stateEdits}:Pick<RenderInput,"source"|"stateEdits">,overlay?:readonly BoundEdit[]){
  const layout=source ? applyPatch(saved,cleanSource(source),undefined,overlay) : undefined;
  if(stateEdits)return projectState(layout?.program??saved,stateEdits,overlay);
  if(!layout)throw Error("Update requires a source patch or stateEdits");
  return layout;
}

function projectState(saved:SavedProgram,edits:readonly StateEdit[],overlay?:readonly BoundEdit[]){
  const program=restoreForPatch(saved,overlay);
  const dataModel=structuredClone(program.dataModel);
  let editors:RenderNode[]|undefined;
  const editorsFor=(target:string)=>{
    editors??=[...projectPatch(program,overlay).nodes.values()].filter(c=>c.editable?.includes("items"));
    return editors.filter(c=>c.binding===target);
  };
  const targetForName=(name:string)=>Object.hasOwn(program.dataModel,name.replace(/^\$/,""))?name.replace(/^\$/,""):normalizeStateName(name);
  for(const edit of edits){
    const target=targetForName(edit.state);
    if((!edit.op||edit.op==="set") && edit.value!==undefined && !edit.itemId && !edit.field && !edit.item){
      if(!Object.hasOwn(dataModel,target))throw Error("Unknown state "+target);
      dataModel[target]=edit.value;
      program.inputLists=rebaseInputLists(program.inputLists,target);
      continue;
    }
    const list=dataModel[target];
    if(!Object.hasOwn(dataModel,target)||!Array.isArray(list))throw Error("Unknown item state "+target);
    const op=edit.op??(edit.item!==undefined&&edit.itemId===undefined&&edit.field===undefined?"add":"set");
    const tables=op!=="add" && list.some(Array.isArray) ? editorsFor(target).filter(c=>c.props.columns?.headers) : [];
    if(op==="add"){
      if(!edit.item||edit.itemId!==undefined||edit.field!==undefined||edit.value!==undefined)throw Error("State add edit requires item");
      // Normalize before any later edits by ID, without projecting a partial batch.
      const item=addedItem(editorsFor(target),edit.item);
      dataModel[target]=[...list,item];
    }else if(op==="remove"){
      if(!edit.itemId||edit.field!==undefined||edit.value!==undefined||edit.item!==undefined)throw Error("State remove edit requires itemId");
      const next=list.slice();
      for(let i=list.length-1;i>=0;i--){
        const item=list[i];
        if(!item||typeof item!=="object"||(Array.isArray(item)?!tables.length||item[0]!==edit.itemId:item.id!==edit.itemId))continue;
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
        if(tables.length && Array.isArray(item) && item[0]===itemId){
          // A pane patch names the field, not the table. Ignore display-only
          // views and require every editor of that field to agree on its slot.
          const positions=new Set(tables.map(c=>recordIndex(c.props.columns,field)).filter(i=>i>0));
          if(positions.size>1)throw Error("Ambiguous item field "+field);
          const [column]=positions;
          if(found||column===undefined)throw Error("Invalid item field "+field);
          found=true;
          program.inputLists=rebaseInputLists(program.inputLists,target+"/"+index+"/"+column);
          return item.with(column,value);
        }
        if(!item||typeof item!=="object"||Array.isArray(item)||item.id!==itemId)return item;
        if(found||!Object.hasOwn(item,field))throw Error("Invalid item field "+field);
        found=true;
        program.inputLists=rebaseInputLists(program.inputLists,target+"/"+index+"/"+field);
        return {...item,[field]:value};
      });
      if(!found)throw Error("Unknown item "+itemId);
    }
  }
  const keys=new Set(edits.map(e=>targetForName(e.state)));
  for(const path of program.plan.eventBindings??[]){
    if(keys.has(path.split("/",1)[0]) && JSON.stringify(findTarget(program.dataModel,path))!==JSON.stringify(findTarget(dataModel,path)))
      throw Error("A Scene with rules accepts only events");
  }
  const next={...program,dataModel};
  const view=projectPatch(next,overlay);
  return {program:{...next,dataModel:view.dataModel},view};
}
