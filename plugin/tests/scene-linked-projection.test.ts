import assert from "node:assert/strict";
import test from "node:test";
import {projectInline} from "../server/inline.ts";
import {applyProgram} from "../shared/engine.ts";

const point='Track("",0,10,{marks:[{label:"배율",at:"@x",drag:"move"}]})';
const scene=(view:string,x=1)=>'$s={x:'+x+'}\nScene("변환",$s,{x:[0,10]},['+point+','+view+'])';

// A valid edit on the primary scale must not commit an invalid linked view.
const invalid=[
  ['Track("출력",0,5,{at:"@x"})',6],
  ['Track("출력",0,10,{from:"@x",to:4})',5],
  ['Swatch("색",[["*",50,"@x"],0,0])',6],
  ['Metric("역수",["/",1,"@x"])',0],
  ['Progress("진행",1,"@x")',0],
  ['Chart("비율",["항목"],[["/",1,"@x"]])',0],
  ['Text(["/",1,"@x"])',0],
] as const;
for(const protocol of ["openui","a2ui"] as const) {
  for(const [view,x] of invalid) test(protocol+": a Scene cannot save a broken projection: "+view,()=>{
    const input={source:scene(view),protocol};
    const edit={componentId:"root",prop:"values",value:{x:2}};
    const saved=projectInline({...input,edit});
    assert.deepEqual(saved.dataModel,{$s:{x:2}});
    assert.throws(()=>projectInline({...input,dataModel:saved.dataModel,edit:{...edit,value:{x}}}));
    assert.deepEqual(saved.dataModel,{$s:{x:2}});
  });
  test(protocol+": a read-only Track must fit its viewport on initial projection and restore",()=>{
    const view='Track("출력",0,5,{at:"@x"})';
    const source=scene(view);
    const dataModel=projectInline({source:scene(view,5),protocol}).dataModel;
    assert.deepEqual(projectInline({source,protocol,dataModel}).dataModel,{$s:{x:5}});
    assert.throws(()=>projectInline({source,protocol,dataModel:{$s:{x:6}}}));
    assert.throws(()=>applyProgram(undefined,scene(view,6),protocol==="a2ui"?"demo":undefined));
  });
}
