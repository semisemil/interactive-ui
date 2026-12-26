import {join} from "node:path";
import {stat} from "node:fs/promises";
import {z} from "zod";
import {surfaceIdSchema,agentIdSchema} from "../shared/surface.ts";
import {readText} from "./storage.ts";
import {sha256} from "./identity.ts";

const operationSchema = z.object({
  operationId: z.string(), surfaceId: surfaceIdSchema, fingerprint: z.string(),
  status: z.enum(["applied", "pending", "failed"]), error: z.string().optional(),
});
type Operation=z.infer<typeof operationSchema>;
const archiveSchema=z.object({agentId:agentIdSchema,operations:z.array(operationSchema)});
const receiptSchema=z.object({
  archives:z.array(z.string().regex(/^[0-9a-f]{64}$/)).optional(),
  operations:z.array(operationSchema),
});
const batchSize=512;

// Read only when a request can modify storage or send a message.
export class OperationLedger {
  private readonly archived=new Map<string,Operation>();
  private readonly verified=new Map<string,string>();
  private constructor(private readonly root:string,private readonly agentId:string,
    private readonly archives:string[],private recent:Operation[]) {}

  static async open(root:string,agentId:string,version:number,raw:unknown){
    const {archives,operations}=receiptSchema.parse(raw);
    if(version===3 ? !archives : (version===2)!==!!archives?.length)throw Error("Invalid operation archive list");
    const ledger=new OperationLedger(root,agentId,archives??[],operations);
    for(const hash of ledger.archives){
      const text=await ledger.verify(hash);
      if(text===undefined)throw Error("Duplicate operation archive");
      const batch=archiveSchema.parse(JSON.parse(text));
      if(batch.agentId!==agentId)throw Error("Operation archive ownership mismatch");
      for(const op of batch.operations){
        if(op.status==="pending" || ledger.archived.has(op.operationId))throw Error("Invalid archived operation");
        ledger.archived.set(op.operationId,op);
      }
    }
    const ids=new Set(operations.map(op=>op.operationId));
    if(ids.size!==operations.length || operations.some(op=>ledger.archived.has(op.operationId)))
      throw Error("Duplicate operation identity in storage");
    return ledger;
  }

  private filename(hash:string){return join(this.root,hash+".operations.json");}

  private async verify(hash:string){
    const file=this.filename(hash);
    const info=await stat(file,{bigint:true}).catch((error:NodeJS.ErrnoException)=>{
      if(error.code==="ENOENT")throw Error("Missing or corrupt operation archive");
      throw error;
    });
    const stamp=[info.ino,info.size,info.mtimeNs,info.ctimeNs].join(":");
    if(this.verified.get(hash)===stamp)return;
    const text=await readText(file);
    if(!text || sha256(text)!==hash)throw Error("Missing or corrupt operation archive");
    this.verified.set(hash,stamp);
    return text;
  }

  async verifyCached(){
    for(const hash of this.archives)await this.verify(hash);
  }

  previous(operationId:string,signature:string){
    const existing=this.archived.get(operationId) ?? this.recent.find(op=>op.operationId===operationId);
    if(!existing)return;
    if(existing.fingerprint!==signature)throw Error("Operation ID has already been used for another request");
    if(existing.status==="pending")throw Error("Submission delivery is uncertain; request was not resent");
    if(existing.status==="failed")throw Error(existing.error??"Previous submission failed");
    return existing.surfaceId;
  }

  record(operationId:string,surfaceId:string,fingerprint:string,status:"applied"|"pending"){
    this.recent.push({operationId,surfaceId,fingerprint,status});
  }

  finish(operationId:string,error?:string){
    const op=this.recent.find(item=>item.operationId===operationId);
    if(op?.status!=="pending")throw Error("Submission record unavailable");
    if(!error){op.status="applied";return;}
    op.status="failed";
    op.error="Submission failed; original input was retained: "+error;
    return op.error;
  }

  // Pending deliveries must remain writable. Publish a new batch together
  // with the pane index, never ahead of it as a separate commit.
  stage(parts:{file:string;text:string}[]){
    if(this.recent.length>=batchSize){
      const done=this.recent.filter(op=>op.status!=="pending");
      if(done.length>=batchSize){
        const text=JSON.stringify({agentId:this.agentId,operations:done});
        const hash=sha256(text);
        parts.push({file:this.filename(hash),text});
        this.archives.push(hash);
        for(const op of done)this.archived.set(op.operationId,op);
        this.recent=this.recent.filter(op=>op.status==="pending");
      }
    }
    return {operations:this.recent,archives:this.archives};
  }
}
