import {join} from "node:path";
import {unlink} from "node:fs/promises";
import {z} from "zod";
import {agentIdSchema,summarySchema,type PaneEvent,type SurfaceSummary} from "../shared/surface.ts";
import {sha256} from "./identity.ts";
import {OperationLedger} from "./operation-ledger.ts";
import {recordSchema,summary,type SurfaceRecord} from "./surface-record.ts";
import {readText,writeJson} from "./storage.ts";

const paneRef=summarySchema.extend({file:z.string().regex(/^[0-9a-f]{64}$/)}).strict();
const indexSchema=z.discriminatedUnion("schemaVersion",[
  z.object({agentId:agentIdSchema,schemaVersion:z.union([z.literal(1),z.literal(2)]),surfaces:z.array(recordSchema)}),
  z.object({agentId:agentIdSchema,schemaVersion:z.literal(3),surfaces:z.array(paneRef)}),
]);
type Index=z.infer<typeof indexSchema>;
export type PaneChange={
  agentId:string;
  record?:SurfaceRecord;
  nextPosition:number;
  ledger:OperationLedger;
  save:(record:SurfaceRecord)=>Promise<void>;
};

export class PaneStore {
  private saved?:{text:string;index:Index;ledger:OperationLedger};
  constructor(private readonly root:string){}

  private filename(agentId:string){return join(this.root,sha256(agentId)+".json");}
  private paneFile(agentId:string,hash:string){return join(this.root,sha256(agentId)+".panes",hash+".json");}

  private async load(agentId:string){
    agentIdSchema.parse(agentId);
    const text=await readText(this.filename(agentId));
    if(this.saved?.index.agentId===agentId && this.saved.text===text)return this.saved;
    const raw=text===undefined ? {schemaVersion:1,agentId,surfaces:[],operations:[]} : JSON.parse(text);
    const index=indexSchema.parse(raw);
    if(index.agentId!==agentId || index.surfaces.some(s=>s.agentId!==agentId))throw Error("Surface storage ownership mismatch");
    if(new Set(index.surfaces.map(s=>s.surfaceId)).size!==index.surfaces.length)throw Error("Duplicate surface identity in storage");
    return {index,raw};
  }

  async list(agentId:string):Promise<SurfaceSummary[]>{
    const {index}=await this.load(agentId);
    return index.surfaces.filter(s=>!s.deleted).map(summary);
  }

  async paneSnapshot(agentId:string):Promise<PaneEvent>{
    const {index}=await this.load(agentId);
    const event:PaneEvent={deleted:[]};
    // Index slots are append-only, including tombstones. Editing an older pane
    // must not make it newer than a pane the device has already seen.
    index.surfaces.forEach(({surfaceId,presentation,deleted},i)=>{
      if(deleted)event.deleted.push(surfaceId);
      else if(presentation==="pane")event.open={surfaceId,position:i+1};
    });
    return event;
  }

  private async select(index:Index,surfaceId:string){
    const entry=index.surfaces.find(item=>item.surfaceId===surfaceId);
    if(!entry)return;
    if(!("file" in entry))return structuredClone(entry);
    const raw=await readText(this.paneFile(index.agentId,entry.file));
    if(!raw || sha256(raw)!==entry.file)throw Error("Missing or corrupt pane: "+surfaceId);
    const record=recordSchema.parse(JSON.parse(raw));
    if(JSON.stringify(summary(record))!==JSON.stringify(summary(entry)))throw Error("Pane identity or revision mismatch");
    return record;
  }

  async read(agentId:string,surfaceId:string){
    return this.select((await this.load(agentId)).index,surfaceId);
  }

  async change(agentId:string,surfaceId:string):Promise<PaneChange>{
    const loaded=await this.load(agentId);
    // Never share a write transaction with the next request, even if rejected.
    if(this.saved?.index.agentId===agentId)this.saved=undefined;
    const {index}=loaded;
    if("ledger" in loaded)await loaded.ledger.verifyCached();
    const ledger="ledger" in loaded ? loaded.ledger : await OperationLedger.open(this.root,agentId,index.schemaVersion,loaded.raw);
    const record=await this.select(index,surfaceId);
    return {agentId,record,ledger,nextPosition:index.surfaces.length+1,save:changed=>this.save(index,ledger,changed)};
  }

  private async save(index:Index,ledger:OperationLedger,changed:SurfaceRecord){
    const {agentId}=index;
    const parts:{file:string;text:string}[]=[];
    const {archives,operations}=ledger.stage(parts);
    const entries:(SurfaceRecord|z.infer<typeof paneRef>)[]=index.surfaces.slice();
    const position=entries.findIndex(item=>item.surfaceId===changed.surfaceId);
    const previous=entries[position];
    entries[position<0?entries.length:position]=changed;
    // A single pane already owns its file. Migrate legacy books on write only.
    if(index.schemaVersion!==3 && entries.length===1){
      const single={agentId,schemaVersion:archives.length?2 as const:1 as const,surfaces:[changed]};
      const text=await writeJson(this.filename(agentId),{...single,operations,archives:archives.length?archives:undefined},parts);
      if(archives.length)this.saved={text,index:structuredClone(single),ledger};
      return;
    }
    const prior=previous && "file" in previous ? previous.file : undefined;
    const surfaces=entries.map(item=>{
      if("file" in item)return item;
      const text=JSON.stringify(item);
      const file=sha256(text);
      if(file!==prior)parts.push({file:this.paneFile(agentId,file),text});
      return {...summary(item),file};
    });
    const next={agentId,schemaVersion:3 as const,surfaces};
    const text=await writeJson(this.filename(agentId),{...next,archives,operations},parts);
    this.saved={text,index:next,ledger};
    if(prior && !surfaces.some(item=>item.file===prior))
      await unlink(this.paneFile(agentId,prior)).catch(()=>{ /* The index is already committed. */ });
  }
}
