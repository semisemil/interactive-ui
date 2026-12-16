import {readTarget,writeTarget} from "../shared/model-path";
import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile, unlink } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import {
  jsonValue, selectionsSchema, surfaceIdSchema, agentIdSchema, renderInput, editInput, submitInput, presetIdSchema, historyInput, type HistoryInput,
  type Json, type Result, type RenderInput, type EditInput, type SubmitInput,
  type SurfaceView, type SurfaceSummary, type SurfaceEvent, type PresetId,
} from "../shared/surface";
import { type SavedProgram,type Backend,programFields,persist,createProgram, applyProgram, boundValue, changeValue, project, readDeclarations, patchState } from "../shared/engine";
import { promoteInput, type PromoteInput } from "../shared/inline";
import { submissionLayout, submissionMessage, submissionTargets } from "../shared/choices";
import { changeSchema, describeChange, historyLimit, historyView, type ChangeSet } from "../shared/history";

const draftSchema=z.object({
  componentId:z.string(),prop:z.string(),target:z.string(),baseValue:jsonValue,
  value:jsonValue,version:z.number().int().positive(),conflict:z.boolean(),
});
type Draft=z.infer<typeof draftSchema>;
const contentSchema=z.object({
  title:z.string(),presentation:z.enum(["inline","pane"]),...programFields,
});
const historyStep=z.object({
  change:changeSchema,
  target:z.union([contentSchema,z.object({draftId:z.string(),prop:z.string(),value:jsonValue.optional()})]),
});
type HistoryTarget=z.infer<typeof historyStep>["target"];
const recordSchema=z.object({
  agentId:agentIdSchema,surfaceId:surfaceIdSchema,title:z.string(),
  presentation:z.enum(["inline","pane"]),revision:z.number().int().positive(),
  deleted:z.boolean(), updatedAt:z.string(),...programFields,
  drafts:z.array(draftSchema),selections:selectionsSchema.optional(),
  past:z.array(historyStep).default([]),future:z.array(historyStep).default([]),undone:z.boolean().default(false),
});
type SurfaceRecord=z.infer<typeof recordSchema>;
const operationSchema=z.object({
  operationId:z.string(),surfaceId:surfaceIdSchema,fingerprint:z.string(),
  status:z.enum(["applied","pending","failed"]),error:z.string().optional(),
});
type Operation=z.infer<typeof operationSchema>;
const bookSchema=z.object({
  schemaVersion:z.literal(1),agentId:agentIdSchema,
  surfaces:z.array(recordSchema),operations:z.array(operationSchema),
});
type Book=z.infer<typeof bookSchema>;
type Listener=(event:SurfaceEvent)=>void;
const byteLimit=60*1024;

function errorText(error:unknown):string {return error instanceof Error?error.message:String(error);}
function fail(error:unknown,surface?:SurfaceView):Result {
  return {ok:false,error:errorText(error),...(surface?{surface}:{})};
}
function canonical(value:unknown):string {
  if(value===null || typeof value!=="object") return JSON.stringify(value)??"null";
  if(Array.isArray(value)) return "["+value.map(canonical).join(",")+"]";
  return "{"+Object.entries(value).sort(([a],[b])=>a.localeCompare(b)).map(([key,item])=>JSON.stringify(key)+":"+canonical(item)).join(",")+"}";
}
const equal=(a:unknown,b:unknown)=>canonical(a)===canonical(b);
const hash=(text:string)=>createHash("sha256").update(text).digest("hex");
const fingerprint=(action:string,input:unknown)=>hash(action+"\n"+canonical(input));
const isMissing=(error:unknown)=>typeof error==="object"&&error!==null&&"code" in error&&error.code==="ENOENT";
function touch(surface:SurfaceRecord) {
  surface.revision+=1;
  surface.updatedAt=new Date().toISOString();
}
function getRecord(book:Book,surfaceId:string):SurfaceRecord {
  const surface=book.surfaces.find(s=>s.surfaceId===surfaceId);
  if(!surface) throw new Error("Surface not found: "+surfaceId);
  return surface;
}
function activeRecord(book:Book,surfaceId:string):SurfaceRecord {
  const surface=getRecord(book,surfaceId);
  if(surface.deleted) throw new Error("Surface has been deleted");
  return surface;
}
function summary(surface:SurfaceRecord):SurfaceSummary {
  const {agentId,surfaceId,title,revision,deleted,updatedAt,presentation}=surface;
  return {agentId,surfaceId,title,revision,deleted,updatedAt,presentation};
}
function effectiveProgram(surface:SurfaceRecord) {
  let program:SavedProgram={source:surface.source,runtime:surface.runtime,dataModel:surface.dataModel};
  for(const draft of surface.drafts){
    if(!draft.conflict) program=changeValue(program,draft.componentId,draft.prop,draft.value);
  }
  return program;
}
function view(surface:SurfaceRecord):SurfaceView {
  if(surface.deleted) return {...summary(surface),components:[],conflicts:[]};
  const components=project(effectiveProgram(surface)).components;
  const conflicts=surface.drafts.filter(draft=>draft.conflict).map(draft=>{
    let serverValue:Json=null;
    try{serverValue=boundValue(surface,draft.componentId,draft.prop).value;}catch{}
    return {componentId:draft.componentId,prop:draft.prop,value:draft.value,serverValue};
  });
  return {...summary(surface),components,conflicts,...(surface.selections?{selections:surface.selections}:{}),history:historyView(surface.past,surface.future,surface.undone)};
}
function checkSize(surface:SurfaceRecord) {
  const bytes=Buffer.byteLength(JSON.stringify({source:surface.source,runtime:surface.runtime,dataModel:surface.dataModel,drafts:surface.drafts,selections:surface.selections}),"utf8");
  if(bytes>byteLimit) throw new Error("Surface exceeds the 60 KiB persisted data limit");
}
function readSnapshot(record:SurfaceRecord,declarations?:readonly string[]) {
  return {surfaceId:record.surfaceId,title:record.title,presentation:record.presentation,revision:record.revision,...readDeclarations(record,declarations)};
}
function checkRevision(surface:SurfaceRecord,expected:number|undefined) {
  if(expected===undefined || surface.revision!==expected)
    throw new Error("Revision conflict: expected "+String(expected)+", current "+surface.revision);
}
function isForm(type:string){return type==="ChoiceForm"||type==="Form"||type==="InputForm";}
function validateSelections(components:SurfaceView["components"],selections:PromoteInput["selections"]){
  if(!selections)return;
  const byId=new Map(components.map(c=>[c.id,c]));
  const {attached}=submissionLayout(byId);
  for(const [id,{optionId,weights,promptIndex,promptIndices,answers,included}] of Object.entries(selections)){
    const c=byId.get(id);
    if(promptIndex!==undefined||answers!==undefined||included!==undefined)throw Error("Cannot transfer an action");
    if(c?.type==="QuickQuestions" && attached.has(id)){
      const prompts=c.props.prompts as string[];
      if(optionId||weights||!promptIndices||new Set(promptIndices).size!==promptIndices.length||promptIndices.some(i=>i>=prompts.length))
        throw Error("Invalid follow-up selection");
    }else{
      if(!c||!["GuidedChoice","WeightedChoice"].includes(c.type)||promptIndices||
          (optionId&&!(c.props.options as {id:string}[]).some(o=>o.id===optionId)))throw Error("Invalid decision selection");
      if(weights){
        const criteria=c.props.criteria as {id:string}[]|undefined;
        if(!criteria||criteria.length!==Object.keys(weights).length||criteria.some(k=>!Object.hasOwn(weights,k.id)))
          throw Error("Invalid decision weights");
      }
    }
  }
}
function clearChangedSelections(record:SurfaceRecord,before:SurfaceView["components"]){
  if(!record.selections)return;
  const after=project(effectiveProgram(record)).components;
  const definitions=(components:SurfaceView["components"])=>{
    const byId=new Map(components.map(c=>[c.id,c]));
    const {groups,batch}=submissionLayout(byId);
    const result=new Map<string,unknown>();
    for(const c of components){
      if(c.type==="GuidedChoice"||c.type==="WeightedChoice")result.set(c.id,[c.type,c.props]);
      const questions=groups.get(c.id)?.questions;
      if(questions)result.set(questions.id,[c.id,c.type,questions.props.prompts]);
    }
    if(batch?.questions)result.set(batch.questions.id,[batch.id,"batch",batch.questions.props.prompts]);
    return result;
  };
  const previous=definitions(before),next=definitions(after);
  for(const id of Object.keys(record.selections)){
    if(!next.has(id)||!equal(previous.get(id),next.get(id)))delete record.selections[id];
  }
  if(!Object.keys(record.selections).length)delete record.selections;
}
function findDraft(surface:SurfaceRecord,componentId:string,prop:string):Draft|undefined {
  return surface.drafts.find(d=>d.componentId===componentId&&d.prop===prop);
}
function removeDraft(surface:SurfaceRecord,draft:Draft){
  surface.drafts=surface.drafts.filter(candidate=>candidate!==draft);
}
function markConflict(surface:SurfaceRecord) {
  for(const draft of surface.drafts){
    try {
      const base=boundValue(surface,draft.componentId,draft.prop);
      if(!equal(base.value,draft.baseValue)||base.target!==draft.target) draft.conflict=true;
      if(!draft.conflict) changeValue(surface,draft.componentId,draft.prop,draft.value);
    }catch{draft.conflict=true;}
  }
}

function content(surface:SurfaceRecord) {
  return {title:surface.title,presentation:surface.presentation,...persist(surface)};
}
function draftTarget(surface:SurfaceRecord,draftId:string,prop:string) {
  return {draftId,prop,value:findDraft(surface,draftId,prop)?.value};
}
function forgetDraftSteps(surface:SurfaceRecord,id:string) {
  surface.past=surface.past.filter(({target})=>!("draftId" in target && target.draftId===id));
  surface.future=[];
}
function remember(surface:SurfaceRecord,target:HistoryTarget,before:SurfaceView["components"],by:ChangeSet["by"]) {
  const after=project(effectiveProgram(surface)).components;
  const draft="draftId" in target;
  if(draft?equal(target.value,findDraft(surface,target.draftId,target.prop)?.value):equal(target,content(surface)))return;
  const change=describeChange(before,after,by,draft?surface.title:target.title,surface.title);
  surface.past.push({target,change});
  surface.past=surface.past.slice(-historyLimit);
  surface.future=[];surface.undone=false;
}
// Only a draft edit can move that draft. Restoring the rest of a pane leaves
// unsent inputs in place and never replays delivery or external file reads.
function moveHistory(surface:SurfaceRecord,direction:HistoryInput["direction"]) {
  if(surface.drafts.some(d=>d.conflict))throw Error("Resolve input conflicts before changing history");
  const undo=direction==="undo";
  const step=(undo?surface.past:surface.future).pop();
  if(!step)throw Error("Nothing to "+direction);
  const {target,change}=step;
  let inverse:HistoryTarget;
  if("draftId" in target) {
    const {draftId:componentId,prop,value}=target;
    inverse=draftTarget(surface,componentId,prop);
    const current=findDraft(surface,componentId,prop);
    if(current)removeDraft(surface,current);
    if(value!==undefined) {
      const base=boundValue(surface,componentId,prop);
      changeValue(surface,componentId,prop,value);
      surface.drafts.push({componentId,prop,target:base.target,baseValue:base.value,value,version:surface.revision+1,conflict:false});
    }
  }else{
    inverse=content(surface);
    const before=surface.selections?project(effectiveProgram(surface)).components:undefined;
    Object.assign(surface,{runtime:undefined},target);
    markConflict(surface);
    if(before)clearChangedSelections(surface,before);
    if(surface.drafts.some(d=>d.conflict))throw Error("This change would replace an unsent input. Finish the input first.");
  }
  (undo?surface.future:surface.past).push({target:inverse,change});
  surface.undone=undo;
}
function itemValue(input:EditInput,current:Json,type:string):Json {
  if(input.itemId===undefined && input.field===undefined) return input.value;
  if(input.prop!=="items" || input.itemId===undefined || input.field===undefined || !Array.isArray(current))
    throw new Error("Item edit requires items, itemId, and field");
  const fields=type==="Todo"?["text","done"]:type==="Plan"?["text","date","status"]:type==="Kanban"?["text","status"]:type==="Schedule"?["text","date"]:[];
  if(!fields.includes(input.field)) throw new Error("Item field is not writable: "+input.field);
  let found=false;
  const result=current.map(item=>{
    if(typeof item==="object"&&item!==null&&!Array.isArray(item)&&item.id===input.itemId){
      found=true;
      return {...item,[input.field!]:input.value};
    }
    return item;
  });
  if(!found) throw new Error("Item not found: "+input.itemId);
  return result;
}

export class SurfaceRepository {
  private queues=new Map<string,Promise<void>>();
  private listeners=new Map<string,Set<Listener>>();
  constructor(private readonly root:string){}

  private async load(agentId:string):Promise<Book> {
    agentIdSchema.parse(agentId);
    const file=this.filename(agentId);
    try{
      const book=bookSchema.parse(JSON.parse(await readFile(file,"utf8")));
      if(book.agentId!==agentId||book.surfaces.some(surface=>surface.agentId!==agentId))
        throw new Error("Surface storage ownership mismatch");
      if(new Set(book.surfaces.map(s=>s.surfaceId)).size!==book.surfaces.length) throw new Error("Duplicate surface identity in storage");
      if(new Set(book.operations.map(op=>op.operationId)).size!==book.operations.length) throw new Error("Duplicate operation identity in storage");
      return book;
    }catch(error){if(isMissing(error)) return {schemaVersion:1,agentId,surfaces:[],operations:[]};throw error;}
  }
  private filename(agentId:string){return join(this.root,hash(agentId)+".json");}
  private async save(book:Book) {
    await mkdir(this.root,{recursive:true});
    const file=this.filename(book.agentId);
    const temporary=file+"."+randomUUID()+".tmp";
    try {
      await writeFile(temporary,JSON.stringify(book),"utf8");
      await rename(temporary,file);
    }finally{
      await unlink(temporary).catch(error=>{if(!isMissing(error)) throw error;});
    }
  }
  private async lock<T>(agentId:string,work:()=>Promise<T>):Promise<T> {
    const previous=this.queues.get(agentId)??Promise.resolve();
    const next=previous.catch(()=>{}).then(work);
    const settled=next.then(()=>{},()=>{});
    this.queues.set(agentId,settled);
    try{return await next;}finally{if(this.queues.get(agentId)===settled)this.queues.delete(agentId);}
  }
  private publish(agentId:string,event:SurfaceEvent) {
    for(const listener of this.listeners.get(agentId)??[]){
      try{listener(event);}catch{ /* Subscriber errors cannot roll back committed storage. */ }
    }
  }
  subscribe(agentId:string,listener:Listener):()=>void {
    agentIdSchema.parse(agentId);
    const group=this.listeners.get(agentId)??new Set<Listener>();
    group.add(listener);this.listeners.set(agentId,group);
    return ()=>{group.delete(listener);if(!group.size)this.listeners.delete(agentId);};
  }
  async list(agentId:string):Promise<SurfaceSummary[]> {
    return this.lock(agentId,async()=> (await this.load(agentId)).surfaces.filter(s=>!s.deleted).map(summary));
  }
  async get(agentId:string,surfaceId:string):Promise<Result> {
    return this.lock(agentId,async()=>{
      try{surfaceIdSchema.parse(surfaceId);return {ok:true,surface:view(getRecord(await this.load(agentId),surfaceId))};}
      catch(error){return fail(error);}
    });
  }
  async read(agentId:string,surfaceId:string,declarations?:readonly string[]) {
    return this.lock(agentId,async()=>{
      surfaceIdSchema.parse(surfaceId);
      const record=(await this.load(agentId)).surfaces.find(s=>s.surfaceId===surfaceId&&!s.deleted);
      if(!record)return null;
      return readSnapshot(record,declarations);
    });
  }
  private prior(book:Book,operationId:string,expectedFingerprint:string):Result|undefined {
    const existing=book.operations.find(op=>op.operationId===operationId);
    if(!existing)return undefined;
    if(existing.fingerprint!==expectedFingerprint) return fail("Operation ID has already been used for another request");
    if(existing.status==="pending")return fail("Submission delivery is uncertain; request was not resent");
    if(existing.status==="failed")return fail(existing.error??"Previous submission failed");
    return {ok:true,surface:view(getRecord(book,existing.surfaceId))};
  }
  private async commit(book:Book,record:SurfaceRecord,operation:Operation,open=false):Promise<Result>{
    checkSize(record);
    const surface=view(record);
    book.operations.push(operation);
    await this.save(book);
    this.publish(book.agentId,{type:"changed",surface});
    if(open)this.publish(book.agentId,{type:"open",surface,requestId:operation.operationId});
    return {ok:true,surface};
  }
  async promote(input:PromoteInput,protocol?:Backend):Promise<Result>{
    return this.lock(input.agentId,async()=>{
      try{
        const {agentId,operationId,source,dataModel,selections}=promoteInput.parse(input);
        const book=await this.load(agentId);
        const signature=fingerprint("promote",input);
        const prior=this.prior(book,operationId,signature);
        if(prior)return prior;
        const surfaceId="chat-"+hash(operationId).slice(0,16);
        const program=createProgram(source,protocol,surfaceId,true);
        const original=project(program).components;
        const live=project({...program,dataModel});
        if(!equal(Object.keys(program.dataModel).sort(),Object.keys(dataModel).sort()))throw Error("State does not match the response");
        validateSelections(live.components,selections);
        const title=original.map(c=>c.props.title||c.props.topic||c.props.label).find(v=>typeof v==="string"&&v.trim());
        if(book.surfaces.some(s=>s.surfaceId===surfaceId))throw Error("Surface ID already exists");
        const record:SurfaceRecord={agentId,surfaceId,title:typeof title==="string"?title.slice(0,160):"Interactive UI",
          presentation:"pane",revision:1,deleted:false,updatedAt:new Date().toISOString(),...persist({...program,dataModel:live.dataModel}),selections,drafts:[],past:[],future:[],undone:false};
        // A form's unsent value must never become agent-readable through a shared input.
        for(const c of original){
          const target=c.binding,prop=c.editable?.[0];
          if(!target||!prop||!isForm(c.type))continue;
          const baseValue=readTarget(program.dataModel,target),value=readTarget(record.dataModel,target);
          if(equal(baseValue,value))continue;
          record.drafts.push({componentId:c.id,prop,target,baseValue,value,version:1,conflict:false});
          writeTarget(record.dataModel,target,baseValue);
        }
        book.surfaces.push(record);
        return await this.commit(book,record,{operationId,surfaceId,fingerprint:signature,status:"applied"});
      }catch(error){return fail(error);}
    });
  }
  async mutate(agentId:string,input:RenderInput,protocol?:Backend):Promise<Result> {
    return this.lock(agentId,async()=>{
      try{
        input=renderInput.parse(input);
        if(input.stateEdits){
          input={...input,stateEdits:input.stateEdits.map(edit=>({...edit,state:edit.state.startsWith("$")?edit.state:"$"+edit.state}))};
        }
        const book=await this.load(agentId);
        const signature=fingerprint("render",input);
        const prior=this.prior(book,input.operationId,signature);
        if(prior)return prior;
        let record:SurfaceRecord;
        if(input.operation==="create"){
          if(book.surfaces.some(s=>s.surfaceId===input.surfaceId)) throw new Error("Surface ID already exists");
          if(!input.title||!input.source||input.expectedRevision!==undefined||input.stateEdits)throw new Error("Create requires title/source and no expectedRevision");
          const program=createProgram(input.source,protocol,input.surfaceId);
          record={...persist(program),agentId,surfaceId:input.surfaceId,title:input.title,presentation:input.presentation??"inline",revision:1,
            deleted:false,updatedAt:new Date().toISOString(),drafts:[],past:[],future:[],undone:false};
          book.surfaces.push(record);
        }else{
          record=activeRecord(book,input.surfaceId);
          if(record.revision!==input.expectedRevision)return {...fail("Revision conflict; reapply intent to current state"),snapshot:readSnapshot(record)};
          if(input.operation==="delete"){
            if(input.stateEdits||input.source)throw Error("Delete cannot include changes");
            record.deleted=true;record.drafts=[];delete record.selections;record.source="";delete record.runtime;record.dataModel={};
            record.past=[];record.future=[];record.undone=false;
          }else{
            if(!input.source&&!input.stateEdits)throw new Error("Update requires a source patch or stateEdits");
            const priorContent=content(record),before=project(effectiveProgram(record)).components;
            const program=input.source?applyProgram(record,input.source):record;
            const updated=input.stateEdits?patchState(program,input.stateEdits):program;
            Object.assign(record,persist(updated));
            if(input.title!==undefined)record.title=input.title;
            if(input.presentation!==undefined)record.presentation=input.presentation;
            markConflict(record);
            clearChangedSelections(record,before);
            remember(record,priorContent,before,"agent");
          }
          touch(record);
        }
        return await this.commit(book,record,{operationId:input.operationId,surfaceId:record.surfaceId,fingerprint:signature,status:"applied"},
          input.operation==="create"&&record.presentation==="pane");
      }catch(error){return fail(error);}
    });
  }
  async edit(input:EditInput):Promise<Result> {
    return this.lock(input.agentId,async()=>{
      let current:SurfaceView|undefined;
      try{
        input=editInput.parse(input);
        const book=await this.load(input.agentId);
        const signature=fingerprint("edit",input);
        const prior=this.prior(book,input.operationId,signature);
        if(prior)return prior;
        const record=activeRecord(book,input.surfaceId);
        current=view(record);
        checkRevision(record,input.expectedRevision);
        const target=current.components.find(item=>item.id===input.componentId);
        const form=target?.binding?current.components.find(c=>c.binding===target.binding&&isForm(c.type)):undefined;
        const draft=findDraft(record,input.componentId,input.prop)??(form?record.drafts.find(d=>d.target===form.binding):undefined);
        if(input.resolve){
          if(!draft||!draft.conflict)throw new Error("No draft conflict to resolve");
          forgetDraftSteps(record,draft.componentId);
          if(input.resolve==="server") removeDraft(record,draft);
          else{
            const base=boundValue(record,draft.componentId,draft.prop);
            changeValue(record,draft.componentId,draft.prop,draft.value);
            draft.baseValue=base.value;draft.target=base.target;draft.conflict=false;draft.version=record.revision+1;
          }
        }else{
          if(draft?.conflict)throw new Error("Resolve the draft conflict before editing");
          if(!target)throw Error("Component not found: "+input.componentId);
          if(!target.editable?.includes(input.prop))throw new Error("Property is not writable");
          const componentId=draft?.componentId??form?.id??target.id,prop=draft?.prop??form?.editable?.[0]??input.prop;
          const base=boundValue(record,componentId,prop);
          const next=itemValue(input,target.props[input.prop],target.type);
          const previous=form?draftTarget(record,componentId,prop):content(record);
          if(form){
            changeValue(record,input.componentId,input.prop,next);
            if(draft){draft.value=next;draft.version=record.revision+1;}
            else record.drafts.push({componentId,prop,target:base.target,baseValue:base.value,
              value:next,version:record.revision+1,conflict:false});
          }else Object.assign(record,persist(changeValue(record,input.componentId,input.prop,next)));
          markConflict(record);
          remember(record,previous,current.components,"user");
        }
        touch(record);
        return await this.commit(book,record,{operationId:input.operationId,surfaceId:record.surfaceId,fingerprint:signature,status:"applied"});
      }catch(error){return fail(error,current);}
    });
  }
  async history(input:HistoryInput):Promise<Result> {
    return this.lock(input.agentId,async()=>{
      let current:SurfaceView|undefined;
      try{
        input=historyInput.parse(input);
        const book=await this.load(input.agentId);
        const signature=fingerprint("history",input);
        const prior=this.prior(book,input.operationId,signature);
        if(prior)return prior;
        const record=activeRecord(book,input.surfaceId);
        current=view(record);
        checkRevision(record,input.expectedRevision);
        moveHistory(record,input.direction);
        touch(record);
        return await this.commit(book,record,{operationId:input.operationId,surfaceId:record.surfaceId,fingerprint:signature,status:"applied"});
      }catch(error){return fail(error,current);}
    });
  }
  async createPreset(agentId:string,presetId:PresetId,title:string,operationId:string):Promise<Result> {
    if(!presetIdSchema.safeParse(presetId).success)return fail("Unknown preset");
    const args=[JSON.stringify(title)];
    if(presetId==="Kanban")args.push('["To do","In progress","Done"]');
    if(presetId==="Schedule")args.push(JSON.stringify(new Date().toISOString().slice(0,7)));
    args.push("$items");
    return this.mutate(agentId,{
      operation:"create",operationId,surfaceId:"preset-"+hash(operationId).slice(0,24),
      title,presentation:"pane",source:'$items = []\nroot = '+presetId+"("+args.join(",")+")",
    });
  }
  async submit(input:SubmitInput,send:(message:string)=>Promise<void>):Promise<Result>{
    let signature:string;
    try{input=submitInput.parse(input);signature=fingerprint("submit",input);}catch(error){return fail(error);}
    type Prepared={message:string;drafts:Draft[];revision:number};
    const prepared=await this.lock(input.agentId,async():Promise<Prepared|Result>=>{
      let current:SurfaceView|undefined;
      try{
        const book=await this.load(input.agentId);
        const prior=this.prior(book,input.operationId,signature);
        if(prior)return prior;
        const record=activeRecord(book,input.surfaceId);
        current=view(record);checkRevision(record,input.expectedRevision);
        const targets=submissionTargets(current.components,input.componentId,input).filter(c=>isForm(c.type));
        const seenDrafts=new Set<Draft>();
        const drafts:Draft[]=[];
        for(const target of targets){
          const draft=record.drafts.find(d=>d.target===target.binding||d.componentId===target.id);
          if(draft&&!seenDrafts.has(draft)){seenDrafts.add(draft);drafts.push(draft);}
        }
        if(drafts.some(d=>d.conflict))throw new Error("Resolve form conflict before submitting");
        const message=submissionMessage(current.components,input.componentId,input);
        if(input.destination==="composer") return {ok:true,surface:current,message};
        book.operations.push({operationId:input.operationId,surfaceId:record.surfaceId,fingerprint:signature,status:"pending"});
        await this.save(book);
        return {message,drafts:drafts.map(d=>structuredClone(d)),revision:record.revision};
      }catch(error){return fail(error,current);}
    });
    if("ok" in prepared)return prepared;
    let deliveryError:string|undefined;
    try{await send(prepared.message);}catch(error){deliveryError=errorText(error);}
    return this.lock(input.agentId,async()=>{
      try{
        const book=await this.load(input.agentId);
        const record=getRecord(book,input.surfaceId);
        const operation=book.operations.find(op=>op.operationId===input.operationId);
        if(!operation||operation.status!=="pending")throw new Error("Submission record unavailable");
        if(deliveryError){
          operation.status="failed";operation.error="Submission failed; original input was retained: "+deliveryError;
          await this.save(book);return fail(operation.error,view(record));
        }
        operation.status="applied";
        let changed=false;
        if(!record.deleted&&prepared.drafts.length){
          const activeDrafts=prepared.drafts
            .map(saved=>({saved,live:findDraft(record,saved.componentId,saved.prop)}))
            .filter((entry):entry is {saved:Draft;live:Draft}=>Boolean(entry.live&&entry.live.version===entry.saved.version&&!entry.live.conflict));
          if(activeDrafts.length){
            const previous=content(record);
            const before=project(effectiveProgram(record)).components;
            for(const {live} of activeDrafts){
              forgetDraftSteps(record,live.componentId);
              removeDraft(record,live);
              Object.assign(record,persist(changeValue(record,live.componentId,live.prop,live.value)));
            }
            remember(record,previous,before,"user");
            touch(record);changed=true;
          }
        }
        checkSize(record);
        const surface=view(record);
        await this.save(book);
        if(changed)this.publish(record.agentId,{type:"changed",surface});
        return {ok:true,surface};
      }catch(error){return fail(error);}
    });
  }
}
export { catalogHelp } from "../shared/engine";
