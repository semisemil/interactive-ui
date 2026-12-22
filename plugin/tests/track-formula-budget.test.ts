import assert from "node:assert/strict";
import test from "node:test";
import {applyProgram} from "../shared/engine.ts";

for(const protocol of ["openui","a2ui"]) test(protocol+": a Track title and marks share one formula budget",()=>{
  const sum=(depth:number):string=>depth?'["+",'+sum(depth-1)+','+sum(depth-1)+']':"0";
  const compile=(coordinate:string)=>applyProgram(undefined,
    'Track(["if",'+sum(7)+',"Yes","No"],0,10,{marks:[{label:"A",at:'+coordinate+'}]})',protocol==="a2ui"?"demo":undefined);
  // 258 nodes for the title, plus 254 or 255 for the coordinate.
  compile(sum(7).replace('["+",0,0]','["abs",0]'));
  assert.throws(()=>compile(sum(7)),/Formula exceeds size limit/);
});
