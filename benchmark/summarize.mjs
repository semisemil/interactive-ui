import fs from "node:fs/promises";
import path from "node:path";
import {fileURLToPath} from "node:url";
const root=path.dirname(fileURLToPath(import.meta.url));
const results=path.join(root,"results");
const read=async(tag,name="result.json")=>{try{return JSON.parse(await fs.readFile(path.join(results,tag,name),"utf8"))}catch(e){if(e.code==="ENOENT")return null;throw e;}};
const primary=await read("protocol-final-20261208");
const confirmation=await read("protocol-confirm-20261208");
const directRecovery=await read("direct-recovery-20261208");
const streaming=await read("stream-confirmation-20261208");
const baselines=await read("baselines-verified-20261208") ?? await read("baselines-20261208");
const correctedBaselines=await read("baselines-verified-20261208","corrected-summary.json");
const replay=await read("protocol-final-20261208","replay.json");
const confirmReplay=await read("protocol-confirm-20261208","replay.json");

function summarize(rows){
  const by=[];
  for(const format of [...new Set(rows.map(s=>s.format))]){
    for(const workload of ["inline","persistent"]){
      const sessions=rows.filter(s=>s.format===format&&s.workload===workload);
      if(!sessions.length)continue;
      const done=sessions.filter(s=>s.status==="passed"), allAttempts=sessions.flatMap(s=>s.turns.flatMap(t=>t.attempts));
      const successAttempts=done.flatMap(s=>s.turns.flatMap(t=>t.attempts));
      const providerFailures=allAttempts.flatMap(a=>a.providerFailures??[]);
      const usageOf=a=>a.usage??null;
      const sum=(attempts,k)=>attempts.reduce((n,a)=>n+(usageOf(a)?.[k]??0),0);
      const totalPerSession=done.map(s=>sum(s.turns.flatMap(t=>t.attempts),"total"));
      const latencyPerSession=done.map(s=>s.turns.flatMap(t=>t.attempts).reduce((n,a)=>n+(a.latencyMs??0),0));
      const mean=values=>values.length?values.reduce((n,x)=>n+x,0)/values.length:null;
      by.push({format,workload,sessions:sessions.length,passedSessions:done.length,
        expectedTurns:sessions.length*(workload==="inline"?1:6),passedTurns:sessions.flatMap(s=>s.turns).filter(t=>t.status==="passed").length,
        firstPassTurns:sessions.flatMap(s=>s.turns).filter(t=>t.attempts[0]?.status==="passed").length,
        passedEdits:sessions.flatMap(s=>s.edits??[]).filter(e=>e.status==="passed").length,
        meanInput:done.length?sum(successAttempts,"input")/done.length:null,
        meanOutput:done.length?sum(successAttempts,"output")/done.length:null,
        meanTotal:mean(totalPerSession),minTotal:totalPerSession.length?Math.min(...totalPerSession):null,maxTotal:totalPerSession.length?Math.max(...totalPerSession):null,
        allMeasuredTotal:sum(allAttempts,"total")+providerFailures.reduce((n,f)=>n+(f.response?.usageMetadata?.totalTokenCount??0),0),
        successfulSessionTotal:sum(successAttempts,"total"),
        providerFailureCount:providerFailures.length,providerUsageUnknown:providerFailures.filter(f=>!Number.isFinite(f.response?.usageMetadata?.totalTokenCount)).length,
        missingSuccessUsage:allAttempts.filter(a=>a.raw!==undefined&&!a.usage).length,
        meanModelLatencyMs:mean(latencyPerSession),perSession:totalPerSession,
        cached:sum(allAttempts,"cached"),reasoning:sum(allAttempts,"reasoning")});
    }
  }
  return by;
}
const primaryRows=summarize(primary?.sessions??[]);
const primaryCandidates=primaryRows.filter(x=>x.format!=="direct");
const comparison=["inline","persistent"].map(workload=>{
  const a=primaryCandidates.find(x=>x.format==="express"&&x.workload===workload);
  const b=primaryCandidates.find(x=>x.format==="openui"&&x.workload===workload);
  return {workload,express:a?.meanTotal,openui:b?.meanTotal,savingPct:a&&b?100*(a.meanTotal-b.meanTotal)/a.meanTotal:null};
});
const csum=format=>primaryCandidates.filter(r=>r.format===format).reduce((n,r)=>n+r.successfulSessionTotal,0);
const completeDirect=[...(primary?.sessions??[]).filter(s=>s.format==="direct"&&s.status==="passed"),...(directRecovery?.sessions??[]).filter(s=>s.status==="passed")];
const data={
  model:primary?.model,configuration:primary?.generationConfig,primary:primaryRows,comparison,
  total:{express:csum("express"),openui:csum("openui"),savingPct:100*(csum("express")-csum("openui"))/csum("express")},
  confirmation:summarize(confirmation?.sessions??[]),directRecovered:summarize(completeDirect),
  replay:replay?.sessions,confirmReplay:confirmReplay?.sessions,streaming:streaming?.runs?.map(({trial,format,status,firstTextMs,firstValidMs,durationMs,usage,errorMessage})=>({trial,format,status,firstTextMs,firstValidMs,durationMs,usage,errorMessage})),
  baselines:correctedBaselines??baselines?.summary??null,baselineRaw:baselines?.summary??null,baselineStatus:baselines?.sessions?.map(s=>({format:s.format,trial:s.trial,workload:s.workload,status:s.status}))??null,
};
await fs.writeFile(path.join(results,"selection-summary.json"),JSON.stringify(data,null,2));
console.log(JSON.stringify({model:data.model,comparison:data.comparison,total:data.total,confirmation:data.confirmation,directRecovered:data.directRecovered,streaming:data.streaming,baselines:data.baselines},null,2));


