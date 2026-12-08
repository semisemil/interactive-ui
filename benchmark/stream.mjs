import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { performance } from "node:perf_hooks";
import { createSession as express } from "./a2ui.mjs";
import { createSession as openui } from "./openui.mjs";
import { commonInstruction, workloads, verifySnapshot } from "./tasks.mjs";
import { model, config, message, minCallIntervalMs } from "./provider.mjs";

const root=path.dirname(fileURLToPath(import.meta.url));
const flags = Object.fromEntries(process.argv.slice(2).map(arg=>arg.replace(/^--/,"").split("=")));
const tag = flags.tag || "stream-" + new Date().toISOString().replaceAll(":","-");
if (!/^[a-zA-Z0-9_.-]+$/.test(tag)) throw Error("invalid tag");
const trials = Number(flags.trials || 2);
if (!Number.isInteger(trials)||trials<1||trials>10) throw Error("invalid trials");
const out=path.join(root,"results",tag);
await fs.mkdir(out,{recursive:true});
const task=workloads.find(w=>w.id==="inline").turns[0];
const adapters={express,openui};
const evidence={model,generationConfig:config,method:"SSE first text chunk and earliest fully correct UI using strict official-SDK adapter on received prefix; not partial component mount latency",runs:[]};
let nextCall=0;
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
for(let trial=1;trial<=trials;trial++){
  const order=trial%2===1?["express","openui"]:["openui","express"];
  for(const format of order){
    const r={trial,format,status:"running",chunks:[]};
    evidence.runs.push(r);
    try{
      await sleep(Math.max(0,nextCall-Date.now()));nextCall=Date.now()+minCallIntervalMs;
      const system=adapters[format]().prompt+"\n\n"+commonInstruction;
      r.system=system;
      const start=performance.now();
      const response=await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`,{
        method:"POST",headers:{"x-goog-api-key":process.env.GEMINI_API_KEY,"Content-Type":"application/json"},
        body:JSON.stringify({systemInstruction:{parts:[{text:system}]},contents:[message("user",task.message)],generationConfig:config}),
        signal:AbortSignal.timeout(90000),
      });
      if(!response.ok){r.error=await response.json();throw Error("HTTP "+response.status);}
      let pending="",source="";
      const decoder=new TextDecoder();
      const handle=async line=>{
        if(!line.startsWith("data:"))return;
        const event=JSON.parse(line.slice(5).trim());
        const ms=Math.round(performance.now()-start);
        const text=event.candidates?.[0]?.content?.parts?.filter(p=>typeof p.text==="string"&&!p.thought).map(p=>p.text).join("")??"";
        r.chunks.push({ms,event});
        if(event.usageMetadata)r.usage=event.usageMetadata;
        if(event.candidates?.[0]?.finishReason)r.finishReason=event.candidates[0].finishReason;
        if(!text)return;
        if(r.firstTextMs==null)r.firstTextMs=ms;
        source+=text;
        if(r.firstValidMs==null){
          const candidate=adapters[format]();
          const applied=await candidate.apply(source);
          try{if(applied.ok){verifySnapshot(applied.snapshot,task.expected);r.firstValidMs=ms;}}catch{}
        }
      };
      for await(const chunk of response.body){
        pending+=decoder.decode(chunk,{stream:true});
        let end;
        while((end=pending.indexOf("\n"))>=0){const line=pending.slice(0,end).trim();pending=pending.slice(end+1);await handle(line);}
      }
      pending+=decoder.decode();
      if(pending.trim())await handle(pending.trim());
      r.durationMs=Math.round(performance.now()-start);
      r.raw=source;
      const adapter=adapters[format]();
      const applied=await adapter.apply(source);
      if(!applied.ok)throw Error(applied.errors.join("; "));
      verifySnapshot(applied.snapshot,task.expected);
      if(r.finishReason!=="STOP")throw Error("Incomplete model finish");
      r.status="passed";
    }catch(error){r.status="failed";r.errorMessage=error.message;}
    await fs.writeFile(path.join(out,"result.json"),JSON.stringify(evidence,null,2));
    console.log(JSON.stringify({format,trial,status:r.status,firstTextMs:r.firstTextMs,firstValidMs:r.firstValidMs,durationMs:r.durationMs,error:r.errorMessage}));
  }
}

