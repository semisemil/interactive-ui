import { createHash } from "node:crypto";
import { mkdir,readFile,writeFile,rename } from "node:fs/promises";
import { join } from "node:path";
import type { PluginHandlerContext } from "@getpaseo/plugin/server";
import type { SurfaceView } from "../shared/surface";
import { z } from "zod";

type Paseo=PluginHandlerContext["paseo"];
const marker=z.object({row:z.string(),surfaceId:z.string(),title:z.string(),revision:z.number().int(),presentation:z.enum(["inline","pane"]),retired:z.boolean().optional()});
const slot=z.object({latest:marker.optional(),live:marker.optional(),settling:marker.optional(),retire:z.array(marker).default([])});
const journalSchema=z.object({agentId:z.string(),slots:z.record(z.string(),slot)});
type Journal=z.infer<typeof journalSchema>;
type Marker=z.infer<typeof marker>;
const digest=(value:string)=>createHash("sha256").update(value).digest("hex").slice(0,32);
const failure=(error:unknown)=>error instanceof Error?error.message:String(error);

export class TimelineProjection {
  private queues=new Map<string,Promise<unknown>>();
  constructor(private readonly directory:string){}
  private file(agentId:string){return join(this.directory,digest(agentId)+".projection.json");}
  private async load(agentId:string):Promise<Journal>{
    try{
      const journal=journalSchema.parse(JSON.parse(await readFile(this.file(agentId),"utf8")));
      if(journal.agentId!==agentId)throw Error("Projection owner mismatch");
      return journal;
    }catch(e){if((e as NodeJS.ErrnoException).code==="ENOENT")return {agentId,slots:{}};throw e;}
  }
  private async save(journal:Journal){
    await mkdir(this.directory,{recursive:true});
    const file=this.file(journal.agentId),tmp=file+".tmp";
    await writeFile(tmp,JSON.stringify(journal),"utf8");
    await rename(tmp,file);
  }
  private exclusive<T>(agentId:string, work:()=>Promise<T>):Promise<T>{
    const previous=this.queues.get(agentId)??Promise.resolve();
    const next=previous.catch(()=>undefined).then(work);
    this.queues.set(agentId,next);
    void next.finally(()=>{if(this.queues.get(agentId)===next)this.queues.delete(agentId);}).catch(()=>undefined);
    return next;
  }
  private async append(paseo:Paseo,agentId:string,item:Marker){
    const {row,...data}=item;
    await paseo.agents.ref(agentId).timeline.append({type:"plugin",id:row,kind:"surface",version:1,data});
  }
  private async flush(paseo:Paseo,journal:Journal){
    for(const entry of Object.values(journal.slots)){
      // Pending markers are written before the SDK call; retrying the same row id is safe.
      if(entry.live)await this.append(paseo,journal.agentId,entry.live);
      if(entry.settling){
        await this.append(paseo,journal.agentId,entry.settling);
        if(entry.latest&&entry.latest.row!==entry.settling.row)entry.retire.push(entry.latest);
        if(entry.live&&entry.live.row!==entry.settling.row)entry.retire.push(entry.live);
        entry.latest=entry.settling;
        entry.live=undefined;
        entry.settling=undefined;
        await this.save(journal);
      }
      while(entry.retire.length){
        const old=entry.retire[0];
        await this.append(paseo,journal.agentId,{...old,retired:true});
        entry.retire.shift();
        await this.save(journal);
      }
    }
  }
  async publish(paseo:Paseo,surface:SurfaceView,turnId:string|null,operationId:string){
    return this.exclusive(surface.agentId,async()=>{
      const journal=await this.load(surface.agentId);
      const key=digest(surface.surfaceId);
      const entry=journal.slots[key]??(journal.slots[key]={retire:[]});
      // A pane has one durable chat reference; further edits are delivered directly
      // to its subscribed view, never appended as additional chat UI.
      if(surface.presentation==="pane" && (entry.latest?.presentation==="pane" || entry.live?.presentation==="pane" || entry.settling?.presentation==="pane")){
        await this.flush(paseo,journal);
        return;
      }
      // Settle interrupted earlier turns first so a row is never silently lost.
      if(entry.live&&entry.live.row!==this.liveId(surface.surfaceId,turnId)){
        entry.settling={...entry.live,row:"iui-final-"+digest(entry.live.row)};
        await this.save(journal);
        await this.flush(paseo,journal);
      }
      if(Math.max(entry.latest?.revision??0,entry.live?.revision??0,entry.settling?.revision??0)>=surface.revision){await this.flush(paseo,journal);return;}
      const row=turnId&&surface.presentation!=="pane"?this.liveId(surface.surfaceId,turnId):"iui-final-"+digest(surface.surfaceId+":"+operationId);
      const item:Marker={row,surfaceId:surface.surfaceId,title:surface.title,revision:surface.revision,presentation:surface.presentation};
      if(turnId&&surface.presentation!=="pane")entry.live=item;else entry.settling=item;
      await this.save(journal);
      await this.flush(paseo,journal);
    });
  }
  private liveId(surfaceId:string,turnId:string|null){return "iui-live-"+digest(surfaceId+":"+String(turnId));}
  async settle(paseo:Paseo,agentId:string,turnId:string|null){
    return this.exclusive(agentId,async()=>{
      const journal=await this.load(agentId);
      for(const entry of Object.values(journal.slots)){
        if(entry.live&&(!turnId||entry.live.row===this.liveId(entry.live.surfaceId,turnId))){
          entry.settling={...entry.live,row:"iui-final-"+digest(entry.live.row)};
        }
      }
      await this.save(journal);
      await this.flush(paseo,journal);
    });
  }
}
export const projectionError=failure;

