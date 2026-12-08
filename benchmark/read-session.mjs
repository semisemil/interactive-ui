import { registerHooks } from "node:module";
import { mkdtemp,rm,mkdir,writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname,join,resolve } from "node:path";
import { fileURLToPath } from "node:url";
const root=resolve(dirname(fileURLToPath(import.meta.url)),"../plugin");
registerHooks({resolve(specifier,context,next){
  try{return next(specifier,context);}catch(error){
    if(error.code!=="ERR_MODULE_NOT_FOUND"||!specifier.startsWith(".")||!context.parentURL?.startsWith("file:")||!fileURLToPath(context.parentURL).startsWith(root))throw error;
    return next(specifier+".ts",context);
  }
}});
const {SurfaceRepository}=await import("../plugin/server/repository.ts");
const {applyProgram}=await import("../plugin/shared/engine.ts");
const {isDeepStrictEqual}=await import("node:util");
let nextCall=0;
const key=process.env.GEMINI_API_KEY,model=process.env.BENCHMARK_MODEL||"gemini-3.5-flash-lite";
if(!key)throw Error("GEMINI_API_KEY is required");
const tasks=Array.from({length:12},(_,i)=>({id:"t"+(i+1),text:"Implement and verify task "+(i+1),done:false}));
const milestones=Array.from({length:12},(_,i)=>({id:"m"+(i+1),text:"Review release milestone "+(i+1),date:"2026-12-"+String(i+1).padStart(2,"0"),status:"pending"}));
const originalSource=['$tasks = '+JSON.stringify(tasks),'$milestones = '+JSON.stringify(milestones),'todo = Todo("Tasks",$tasks)','plan = Plan("Milestones",$milestones)','root = Column([todo,plan])'].join("\n");
const tools=[{functionDeclarations:[
  {name:"read",description:"Read one surface, including current dataModel values and revision.",parameters:{type:"OBJECT",properties:{surfaceId:{type:"STRING"}},required:["surfaceId"]}},
  {name:"patch",description:"Update changed OpenUI declarations only. Use current revision and a unique operationId. On conflict reconsider user intent with current state; read only if not available.",parameters:{type:"OBJECT",properties:{surfaceId:{type:"STRING"},operationId:{type:"STRING"},expectedRevision:{type:"INTEGER"},source:{type:"STRING"}},required:["surfaceId","operationId","expectedRevision","source"]}}
]}];
async function execute(mode,conflict,trial){
  const directory=await mkdtemp(join(tmpdir(),"interactive-ui-session-"));
  const repo=new SurfaceRepository(directory),agentId="synthetic-agent",surfaceId="work";
  const trace=[]; let injected=false;
  try{
    const created=await repo.mutate(agentId,{operation:"create",operationId:"create",surfaceId,title:"Work",presentation:"pane",source:originalSource});
    if(!created.ok)throw Error(created.error);
    const contents=[{role:"user",parts:[{text:"The existing surface ID is work. Rename task t7 to Verify accessibility and reschedule milestone m4 to 2026-12-30. Preserve all other values and IDs. Apply both changes in a single patch. Read the surface once if needed."}]}];
    for(let i=0;i<8;i++){
      await new Promise(r=>setTimeout(r,Math.max(0,nextCall-Date.now())));nextCall=Date.now()+5000;
      const response=await fetch("https://generativelanguage.googleapis.com/v1beta/models/"+encodeURIComponent(model)+":generateContent",{
        method:"POST",headers:{"x-goog-api-key":key,"Content-Type":"application/json"},signal:AbortSignal.timeout(90000),
        body:JSON.stringify({systemInstruction:{parts:[{text:"You are editing an OpenUI program. Each mutable named declaration is $name = JSON. The read response contains the OpenUI source; if dataModel is included it contains the current values and overrides initial literals. Patch $state declarations, not the component bindings. Preserve unrelated items and user edits. On conflict reapply intent using current state. When done give a brief confirmation."}]},contents,tools,generationConfig:{temperature:0,maxOutputTokens:4096,thinkingConfig:{thinkingLevel:"MINIMAL"}}})
      });
      const data=await response.json();
      if(!response.ok)throw Error("Provider HTTP "+response.status+": "+data.error?.message);
      const content=data.candidates?.[0]?.content;
      if(!content)throw Error("No candidate");
      const calls=content.parts.filter(p=>p.functionCall).map(p=>p.functionCall);
      trace.push({usage:data.usageMetadata,calls,finishReason:data.candidates[0].finishReason});
      contents.push(content);
      if(!calls.length)break;
      const parts=[];
      for(const call of calls){
        let result;
        if(call.name==="read"){
          result=await repo.read(agentId,surfaceId);
          if(mode==="baseline")result={agentId,...result,source:originalSource,dataModel:applyProgram(undefined,result.source).dataModel};
          if(conflict&&!injected){
            const changed=await repo.edit({agentId,surfaceId,componentId:"todo",prop:"items",itemId:"t1",field:"done",value:true,expectedRevision:result.revision,operationId:"user-check"});
            if(!changed.ok)throw Error(changed.error);
            injected=true;
          }
        }else{
          const patch=await repo.mutate(agentId,{operation:"update",...call.args});
          result=patch.ok?{surfaceId,revision:patch.surface.revision}:{error:patch.error,...(mode==="compact"&&patch.snapshot?patch.snapshot:{})};
        }
        parts.push({functionResponse:{name:call.name,response:result}});
      }
      contents.push({role:"user",parts});
    }
    const snapshot=await repo.read(agentId,surfaceId);
    const expectedTasks=tasks.map(t=>({...t,...(t.id==="t7"?{text:"Verify accessibility"}:{}),...(conflict&&t.id==="t1"?{done:true}:{})}));
    const expectedMilestones=milestones.map(m=>({...m,...(m.id==="m4"?{date:"2026-12-30"}:{})}));
    const actual=applyProgram(undefined,snapshot.source).dataModel;
    const passed=isDeepStrictEqual(actual.$tasks,expectedTasks)&&isDeepStrictEqual(actual.$milestones,expectedMilestones);
    return {mode,conflict,trial,passed,toolCalls:trace.reduce((n,t)=>n+t.calls.length,0),providerCalls:trace.length,inputTokens:trace.reduce((n,t)=>n+(t.usage?.promptTokenCount??0),0),outputTokens:trace.reduce((n,t)=>n+(t.usage?.candidatesTokenCount??0),0),cachedTokens:trace.reduce((n,t)=>n+(t.usage?.cachedContentTokenCount??0),0),totalTokens:trace.reduce((n,t)=>n+(t.usage?.totalTokenCount??0),0),trace};
  }finally{if(dirname(resolve(directory))===resolve(tmpdir()))await rm(directory,{recursive:true,force:true});}
}
const results=[];
const output=resolve(process.argv[2]??"benchmark/results/scoped-read/session-final.json");
await mkdir(dirname(output),{recursive:true});
for(let trial=1;trial<=Number(process.env.BENCHMARK_TRIALS??1);trial++)for(const conflict of [false,true])for(const mode of ["baseline","compact"]){
  try{const result=await execute(mode,conflict,trial);results.push(result);console.log(JSON.stringify({...result,trace:undefined}));}
  catch(error){results.push({mode,conflict,trial,error:String(error)});console.error(String(error));}
  await writeFile(output,JSON.stringify({model,scope:"Actual Gemini tool-calling sessions against synthetic repository; controlled API harness, not Paseo host billing",results},null,2)+"\n");
}
