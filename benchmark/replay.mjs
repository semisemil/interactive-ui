import fs from "node:fs/promises";
import path from "node:path";
import { createSession as express,createDirectSession as direct } from "./a2ui.mjs";
import { createSession as openui } from "./openui.mjs";
import { workloads, verifySnapshot, verifyEdit } from "./tasks.mjs";
import assert from "node:assert/strict";

const resultPath=process.argv[2];
if (!resultPath) throw Error("Usage: node replay.mjs result.json");
const input=JSON.parse(await fs.readFile(resultPath,"utf8"));
const adapters={express,openui,direct};
const sessions=[];
for(const session of input.sessions){
  if(!adapters[session.format])continue;
  const adapter=adapters[session.format]();
  const workload=workloads.find(w=>w.id===session.workload);
  const audit={format:session.format,trial:session.trial,workload:session.workload,recordedStatus:session.status,replayedTurns:0,replayedEdits:0,strictStatus:"incomplete"};
  let ids;
  try{
    for(const t of session.turns){
      let passed=false;
      for(const attempt of t.attempts){
        if(!attempt.raw)continue;
        const applied=await adapter.apply(attempt.raw);
        if(attempt.status==="passed"){
          assert.ok(applied.ok,applied.errors?.join("; "));
          ids=verifySnapshot(applied.snapshot,workload.turns[t.index].expected,ids);
          audit.replayedTurns++;
          passed=true;
        }
      }
      if(!passed)break;
      for(const edit of workload.editsAfter[t.index]||[]){
        const before=adapter.snapshot();
        const c=before.components.find(c=>c.type===edit.type);
        const changed=await adapter.edit(c.id,edit.prop,structuredClone(edit.value));
        assert.ok(changed.ok,changed.errors?.join("; "));
        verifyEdit(changed.snapshot,edit,before);
        audit.replayedEdits++;
      }
    }
    if(session.status==="passed" && audit.replayedTurns===workload.turns.length){
      // Future editability is independently exercised after the final model update.
      for(const c of adapter.snapshot().components){
        let prop,value;
        if(c.type==="Todo"){prop="items";value=structuredClone(c.props.items);value[0].done=!value[0].done;}
        if(c.type==="Plan"){prop="items";value=structuredClone(c.props.items);value[0].status="pending";}
        if(c.type==="ChoiceForm"){prop="selected";value=c.props.options.find(x=>x!==c.props.selected);}
        if(c.type==="Calculator"){prop="quantity";value=c.props.quantity+1;}
        if(!prop)continue;
        const before=adapter.snapshot();
        const changed=await adapter.edit(c.id,prop,value);
        assert.ok(changed.ok,changed.errors?.join("; "));
        verifyEdit(changed.snapshot,{type:c.type,prop,expected:value,...(c.type==="Calculator"?{calculation:value*c.props.unitPrice}:{})},before);
      }
      audit.strictStatus="passed";
    }
  }catch(e){audit.strictStatus="failed";audit.error=e.message;}
  sessions.push(audit);
}
const output={source:resultPath,method:"Frozen recorded model trajectories, stringent offline SDK replay; no changed repair prompts or extra model usage",sessions};
await fs.writeFile(path.join(path.dirname(resultPath),"replay.json"),JSON.stringify(output,null,2));
console.log(JSON.stringify(sessions.map(({format,trial,workload,strictStatus,error})=>({format,trial,workload,strictStatus,error}))));
if(sessions.some(s=>s.recordedStatus==="passed"&&s.strictStatus!=="passed"))process.exitCode=1;
