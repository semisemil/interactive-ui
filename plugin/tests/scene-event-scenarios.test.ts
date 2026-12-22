import assert from "node:assert/strict";
import test from "node:test";
import {fixture,formats,lighting,rehearsal,type Event,type Example,type Format,type Values} from "./scene-fixtures.ts";
import {projectInline} from "../server/inline.ts";
import {editSurface,moveHistory} from "../server/surface-changes.ts";
import {copySurface,view} from "../server/surface-record.ts";
import {inlineProjectRpc} from "../shared/inline.ts";
import {editInput} from "../shared/surface.ts";

function trial(format:Format,example:Example){
  const {source,protocol,componentId}=fixture(format,example);
  const initial=projectInline({source,protocol});
  const record=copySurface({agentId:"owner",operationId:"copy",source,dataModel:initial.dataModel},"work",protocol);
  const current=()=>view(record).components[0].props.values;
  const pending:Event[]=[];
  let dataModel=initial.dataModel;
  const edit=(events:Event[])=>({componentId,prop:"values",events});
  const send=(events:Event[])=>editSurface(record,view(record).components,editInput.parse({
    agentId:"owner",surfaceId:"work",expectedRevision:record.revision,operationId:"commit"+record.past.length,...edit(events),
  }));
  return {
    step(event:Event,expected:Values,reject=false){
      const run=()=>projectInline(inlineProjectRpc.input.parse({source,protocol,dataModel,edit:edit([event])}));
      if(reject){
        assert.throws(run);
        assert.throws(()=>send([...pending,event]));
      }else{
        dataModel=run().dataModel;
        if(example.mode==="live")send([event]);
        else pending.push(event);
      }
      assert.deepEqual(dataModel,{$s:expected});
      assert.deepEqual(current(),example.mode==="live"?expected:example.values);
    },
    finish(expected:Values,units:number){
      if(pending.length){
        const saved=projectInline(inlineProjectRpc.input.parse({source,protocol,dataModel:initial.dataModel,edit:edit(pending)}));
        assert.deepEqual(saved.dataModel,{$s:expected});
        send(pending);
      }
      assert.deepEqual(current(),expected);
      assert.equal(record.past.length,units);
      for(let i=0;i<units;i++)moveHistory(record,"undo");
      assert.deepEqual(current(),example.values);
      assert.deepEqual(projectInline({source,protocol,dataModel:initial.dataModel}).components[0].props.values,example.values);
    },
  };
}

for(const format of formats){
  test(format+" Stage Lighting: one armed XY drop consumes one cue and remembers the prior X",()=>{
    const {step,finish}=trial(format,lighting);
    const pick:Event={on:"pick",target:"spot"};
    const drop=(x:number,y:number):Event=>({on:"move",target:"spot",proposal:{x,y}});
    step(pick,{x:20,y:30,armed:1,priorX:0,cues:0});
    step(drop(80,40),{x:20,y:30,armed:1,priorX:0,cues:0},true);
    step(drop(60,40),{x:60,y:40,armed:0,priorX:20,cues:1});
    step(pick,{x:60,y:40,armed:1,priorX:20,cues:1});
    step(drop(30,50),{x:30,y:50,armed:0,priorX:60,cues:2});
    step(pick,{x:30,y:50,armed:1,priorX:60,cues:2});
    step(drop(40,40),{x:30,y:50,armed:1,priorX:60,cues:2},true);
    finish({x:30,y:50,armed:1,priorX:60,cues:2},5);
  });

  test(format+" Rehearsal Scheduling: both edges of the break permit contact, not overlap; cost overflow cannot enter Apply",()=>{
    const {step,finish}=trial(format,rehearsal);
    const slot=(a:number,b:number):Event=>({on:"move",target:"slot",proposal:{a,b}});
    step({on:"pick",target:"slot"},{a:8,b:10,chosen:1,last:8,cost:0});
    step(slot(10,12),{a:10,b:12,chosen:1,last:8,cost:2});
    step(slot(11,13),{a:10,b:12,chosen:1,last:8,cost:2},true);
    step(slot(14,16),{a:14,b:16,chosen:1,last:10,cost:6});
    step(slot(8,10),{a:14,b:16,chosen:1,last:10,cost:6},true);
    finish({a:14,b:16,chosen:1,last:10,cost:6},1);
  });
}
