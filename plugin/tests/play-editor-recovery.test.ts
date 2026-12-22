import assert from "node:assert/strict";
import test from "node:test";
import {applyProgram, changeValue, persist, project} from "../shared/engine.ts";
import {frameFields} from "../shared/coordinates.ts";
import {linkedDisplay} from "../shared/links.ts";
import {playFrames} from "../shared/play.ts";
import type {Json} from "../shared/surface.ts";

for(const pane of [undefined,"review"]){
  const runtime=pane?"A2UI":"OpenUI";
  test(runtime+" numeric frame predicates keep quoted editor IDs when multiple editors share a variable",()=>{
    const source=`$cost=2
price=NumberInput("Cost",$cost)
other=Slider("Alternative",$cost,1,5)
show=Play("Check",{amount:2},[{amount:3}],[Metric("Same",["==","@amount","price"]),Chart("Same",["Matches"],[["==","price","@amount"]])])
Column([price,other,show])`;
    const {components}=project(applyProgram(undefined,source,pane));
    const byId=new Map(components.map(c=>[c.id,c]));
    const {initial,next}=byId.get("show")!.props;
    const frames=playFrames(initial as Record<string,Json>,next);
    for(const i of [0,1,0])for(const price of [2,3]){
      const draft=new Map([["price",price],["other",5]]);
      const view=(type:string)=>linkedDisplay(components.find(c=>c.type===type)!,byId,draft,frameFields(frames[i]))!.props;
      const same=Number(i+2===price);
      assert.equal(view("Metric").value,same);
      assert.deepEqual(view("Chart").values,[same]);
    }
  });

  test(runtime+" unavailable initial arithmetic in a nested field does not prevent a corrective input edit",()=>{
    const source=`$n=0
n=NumberInput("Count",$n)
show=Play("Quantity",{job:{size:["/",8,$n]}},[{job:{size:4}}],[Metric("Size","@job.size")])
Column([n,show])`;
    const start=applyProgram(undefined,source,pane);
    assert.equal(project(start).components.find(c=>c.id==="n")!.props.value,0);
    const {components}=project(persist(changeValue(start,"n","value",4)));
    const byId=new Map(components.map(c=>[c.id,c]));
    const {initial,next,reads}=linkedDisplay(byId.get("show")!,byId)!.props;
    const frames=playFrames(initial as Record<string,Json>,next,reads as Record<string,Json>);
    const metric=components.find(c=>c.type==="Metric")!;
    assert.deepEqual([0,1,0].map(i=>linkedDisplay(metric,byId,undefined,frameFields(frames[i]))!.props.value),[2,4,2]);
    assert.throws(()=>applyProgram(undefined,source.replace("@job.size","@job.missing"),pane));
  });
}
