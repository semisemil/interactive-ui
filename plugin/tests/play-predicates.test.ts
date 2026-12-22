import assert from "node:assert/strict";
import test from "node:test";
import {applyProgram,changeValue,persist,project} from "../shared/engine.ts";
import {frameFields,samplePlot} from "../shared/coordinates.ts";
import {linkedDisplay} from "../shared/links.ts";
import {playFrames} from "../shared/play.ts";
import type {Json} from "../shared/surface.ts";

for(const pane of [undefined,"review"]){
  const runtime=pane?"A2UI":"OpenUI";
  function run(source:string,value?:Json){
    const initial=applyProgram(undefined,source,pane);
    const program=value===undefined?initial:persist(changeValue(initial,"control","value",value));
    const {components}=project(program);
    const byId=new Map(components.map(c=>[c.id,c]));
    const {initial:seed,next,reads}=linkedDisplay(components.find(c=>c.type==="Play")!,byId)!.props;
    const frames=playFrames(seed as Record<string,Json>,next,reads as Record<string,Json>);
    const view=(type:string,i:number)=>linkedDisplay(components.find(c=>c.type===type)!,byId,undefined,frameFields(frames[i]))!.props;
    return {frames,view};
  }

  test(runtime+" checkbox predicates agree in updates, metrics and lanes",()=>{
    const source=`$checked=true
control=Checkbox("Active",$checked)
match=["==",$checked,1]
show=Play("Signal",{active:0,inactive:0},[{active:match,inactive:["!=",$checked,1]}],[Metric("Active",match),Plot("Signal","events","@step",[["Active",match]])])
Column([control,show])`;
    for(const checked of [true,false]){
      const {frames,view}=run(source,checked);
      const n=Number(checked);
      assert.deepEqual([frames[1].state.active,frames[1].state.inactive,view("Metric",1).value,
        samplePlot(view("Plot",1),frames).series[0].values[1]],[n,1-n,n,n]);
    }
  });

  test(runtime+" a selected initial label can drive a conditional caption during replay and rewind",()=>{
    const source=`$start="A"
control=Select("Start",["A","B"],$start)
show=Play("Route",{stop:$start},[{stop:"B"}],[Text(["if",["==","@stop","A"],"North","South"])])
Column([control,show])`;
    for(const start of ["A","B"]){
      const {view}=run(source,start);
      const first=start==="A"?"North":"South";
      assert.deepEqual([0,1,0].map(i=>view("Text",i).text),[first,"South",first]);
    }
  });

  test(runtime+" the same 0/1 Select test drives a metric and a plotted event",()=>{
    const source=`$pick="A"
control=Select("Channel",["A","B"],$pick)
hit=["==",$pick,"A"]
show=Play("Survey",{n:0},[{n:1}],[Metric("Enabled",hit),Plot("Enabled","events","@step",[["A",hit]])])
Column([control,show])`;
    for(const pick of ["A","B"]){
      const {frames,view}=run(source,pick);
      const n=Number(pick==="A");
      assert.equal(view("Metric",1).value,n);
      assert.deepEqual(samplePlot(view("Plot",1),frames).series[0].values,[n,n]);
    }
  });

  test(runtime+" adding floor as arithmetic must not change an initial list of vocabulary words",()=>{
    const {frames}=run('Play("Vocabulary",{items:["floor","table","desk"],word:""},["each","@items",{word:"@x"}],[Text("@word")])');
    assert.deepEqual(frames.map(frame=>frame.state.word),["","floor","table","desk"]);
  });
}
