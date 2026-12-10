import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile, unlink } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import {
  jsonValue, surfaceIdSchema, agentIdSchema, renderInput, editInput, submitInput, presetIdSchema,
  type Json, type Result, type RenderInput, type EditInput, type SubmitInput,
  type SurfaceView, type SurfaceSummary, type SurfaceEvent, type PresetId,
} from "../shared/surface";
import { applyProgram, boundValue, changeValue, project, readDeclarations, patchState } from "../shared/engine";
import { formMessage } from "../shared/forms";

const valueMap=z.record(z.string(),jsonValue);
const draftSchema=z.object({
  componentId:z.string(),prop:z.string(),target:z.string(),baseValue:jsonValue,
  value:jsonValue,version:z.number().int().positive(),conflict:z.boolean(),
});
type Draft=z.infer<typeof draftSchema>;
const recordSchema=z.object({
  agentId:agentIdSchema,surfaceId:surfaceIdSchema,title:z.string(),
  presentation:z.enum(["inline","pane"]),revision:z.number().int().positive(),
  deleted:z.boolean(), updatedAt:z.string(),source:z.string(),dataModel:valueMap,
  drafts:z.array(draftSchema),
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
  let program={source:surface.source,dataModel:surface.dataModel};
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
  return {...summary(surface),components,conflicts};
}
function checkSize(surface:SurfaceRecord) {
  const bytes=Buffer.byteLength(JSON.stringify({source:surface.source,dataModel:surface.dataModel,drafts:surface.drafts}),"utf8");
  if(bytes>byteLimit) throw new Error("Surface exceeds the 60 KiB persisted data limit");
}
function readSnapshot(record:SurfaceRecord,declarations?:readonly string[]) {
  return {surfaceId:record.surfaceId,title:record.title,presentation:record.presentation,revision:record.revision,...readDeclarations(record,declarations)};
}
function checkRevision(surface:SurfaceRecord,expected:number|undefined) {
  if(expected===undefined || surface.revision!==expected)
    throw new Error("Revision conflict: expected "+String(expected)+", current "+surface.revision);
}
function component(surface:SurfaceRecord,id:string) {
  const result=project(effectiveProgram(surface)).components.find(c=>c.id===id);
  if(!result) throw new Error("Component not found: "+id);
  return result;
}
function isForm(type:string){return type==="ChoiceForm"||type==="Form"||type==="InputForm";}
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
  async mutate(agentId:string,input:RenderInput):Promise<Result> {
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
          const program=applyProgram(undefined,input.source);
          record={...program,agentId,surfaceId:input.surfaceId,title:input.title,presentation:input.presentation??"inline",revision:1,
            deleted:false,updatedAt:new Date().toISOString(),drafts:[]};
          book.surfaces.push(record);
        }else{
          record=activeRecord(book,input.surfaceId);
          if(record.revision!==input.expectedRevision)return {...fail("Revision conflict; reapply intent to current state"),snapshot:readSnapshot(record)};
          if(input.operation==="delete"){
            if(input.stateEdits||input.source)throw Error("Delete cannot include changes");
            record.deleted=true;record.drafts=[];record.source="";record.dataModel={};
          }else{
            if(!input.source&&!input.stateEdits)throw new Error("Update requires an OpenUI patch or stateEdits");
            let program=input.source?applyProgram(record,input.source):{source:record.source,dataModel:record.dataModel};
            if(input.stateEdits)program=patchState(program,input.stateEdits);
            Object.assign(record,program);
            if(input.title!==undefined)record.title=input.title;
            if(input.presentation!==undefined)record.presentation=input.presentation;
            markConflict(record);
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
        const draft=findDraft(record,input.componentId,input.prop);
        if(input.resolve){
          if(!draft||!draft.conflict)throw new Error("No draft conflict to resolve");
          if(input.resolve==="server") removeDraft(record,draft);
          else{
            const base=boundValue(record,input.componentId,input.prop);
            changeValue(record,input.componentId,input.prop,draft.value);
            draft.baseValue=base.value;draft.target=base.target;draft.conflict=false;draft.version=record.revision+1;
          }
        }else{
          if(draft?.conflict)throw new Error("Resolve the draft conflict before editing");
          const target=component(record,input.componentId);
          if(!target.editable?.includes(input.prop))throw new Error("Property is not writable");
          const base=boundValue(record,input.componentId,input.prop);
          const next=itemValue(input,target.props[input.prop],target.type);
          if(isForm(target.type)){
            changeValue(record,input.componentId,input.prop,next);
            if(draft){draft.value=next;draft.version=record.revision+1;}
            else record.drafts.push({componentId:input.componentId,prop:input.prop,target:base.target,baseValue:base.value,
              value:next,version:record.revision+1,conflict:false});
          }else Object.assign(record,changeValue(record,input.componentId,input.prop,next));
          markConflict(record);
        }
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
    type Prepared={message:string;draft?:Draft;revision:number};
    const prepared=await this.lock(input.agentId,async():Promise<Prepared|Result>=>{
      let current:SurfaceView|undefined;
      try{
        const book=await this.load(input.agentId);
        const prior=this.prior(book,input.operationId,signature);
        if(prior)return prior;
        const record=activeRecord(book,input.surfaceId);
        current=view(record);checkRevision(record,input.expectedRevision);
        const target=component(record,input.componentId);
        if(!isForm(target.type))throw new Error("Component has no submit action");
        const draft=findDraft(record,input.componentId,target.type==="InputForm"?"answers":"selected");
        if(draft?.conflict)throw new Error("Resolve form conflict before submitting");
        const message=formMessage(target,input.surfaceId,record.revision);
        if(input.destination==="composer") return {ok:true,surface:current,message};
        book.operations.push({operationId:input.operationId,surfaceId:record.surfaceId,fingerprint:signature,status:"pending"});
        await this.save(book);
        return {message,draft:draft?structuredClone(draft):undefined,revision:record.revision};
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
        const draft=prepared.draft?findDraft(record,input.componentId,prepared.draft.prop):undefined;
        let changed=false;
        if(draft&&!record.deleted&&prepared.draft&&draft.version===prepared.draft.version&&!draft.conflict){
          Object.assign(record,changeValue(record,draft.componentId,draft.prop,draft.value));
          removeDraft(record,draft);touch(record);changed=true;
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
