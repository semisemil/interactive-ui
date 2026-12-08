// Run after installing plugin dependencies. Counts synthetic read responses, not session bills.
import { registerHooks } from "node:module";
import { mkdtemp,rm,writeFile,mkdir } from "node:fs/promises";
import { dirname,join,resolve,sep } from "node:path";
import { fileURLToPath } from "node:url";
import { tmpdir } from "node:os";

const root=resolve(dirname(fileURLToPath(import.meta.url)),"../plugin");
registerHooks({resolve(specifier,context,next){
  try{return next(specifier,context);}catch(error){
    if(error.code!=="ERR_MODULE_NOT_FOUND"||!specifier.startsWith(".")||!context.parentURL?.startsWith("file:")||!fileURLToPath(context.parentURL).startsWith(root))throw error;
    return next(specifier+".ts",context);
  }
}});
const {SurfaceRepository}=await import("../plugin/server/repository.ts");
const key=process.env.GEMINI_API_KEY;
const model=process.env.BENCHMARK_MODEL||"gemini-3.5-flash-lite";
if(!key)throw Error("Set GEMINI_API_KEY for provider token counting");
async function count(text){
  const response=await fetch("https://generativelanguage.googleapis.com/v1beta/models/"+encodeURIComponent(model)+":countTokens",{
    method:"POST",headers:{"x-goog-api-key":key,"Content-Type":"application/json"},
    body:JSON.stringify({contents:[{parts:[{text}]}]}),signal:AbortSignal.timeout(30000),
  });
  const data=await response.json();
  if(!response.ok||typeof data.totalTokens!=="number")throw Error("Provider token count failed: HTTP "+response.status);
  return data.totalTokens;
}
const directory=await mkdtemp(join(tmpdir(),"interactive-ui-read-benchmark-"));
const repo=new SurfaceRepository(directory),agent="synthetic-agent";
const results=[];
try{
  for(const size of [3,12,30]){
    const items=Array.from({length:size},(_,i)=>({id:"t"+(i+1),text:"Implement and verify task "+(i+1),done:i%4===0}));
    const milestones=Array.from({length:size},(_,i)=>({id:"m"+(i+1),text:"Review release milestone "+(i+1),date:"2026-12-"+String(i%28+1).padStart(2,"0"),status:"pending"}));
    const source=['$tasks = '+JSON.stringify(items),'$milestones = '+JSON.stringify(milestones),'todo = Todo("Tasks",$tasks)','plan = Plan("Milestones",$milestones)','root = Column([todo,plan])'].join("\n");
    const id="work-"+size;
    const created=await repo.mutate(agent,{operation:"create",operationId:"create-"+size,surfaceId:id,title:"Synthetic workspace",presentation:"pane",source});
    if(!created.ok)throw Error(created.error);
    const full=JSON.stringify(await repo.read(agent,id)),scoped=JSON.stringify(await repo.read(agent,id,["$tasks"]));
    const fullTokens=await count(full),scopedTokens=await count(scoped);
    const fullRequest=await count(JSON.stringify({surfaceId:id})),scopedRequest=await count(JSON.stringify({surfaceId:id,declarations:["$tasks"]}));
    results.push({name:size+" tasks + "+size+" milestones",fullTokens,scopedTokens,fullRequest,scopedRequest,responseReductionPercent:Number((100*(1-scopedTokens/fullTokens)).toFixed(1))});
  }
  const output={model,scope:"Provider countTokens for individual synthetic tool argument and response JSON strings; not actual full session usage",results};
  const out=resolve(process.argv[2]??"benchmark/results/scoped-read/final-summary.json");
  await mkdir(dirname(out),{recursive:true});await writeFile(out,JSON.stringify(output,null,2)+"\n");
  console.log(JSON.stringify(output));
}finally{if(resolve(directory).startsWith(resolve(tmpdir())+sep))await rm(directory,{recursive:true,force:true});}
