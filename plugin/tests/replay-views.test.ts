import test from "node:test";
import assert from "node:assert/strict";
import {applyProgram,changeValue,persist,project,readDeclarations} from "../shared/engine.ts";
import {linkedDisplay} from "../shared/links.ts";
import {playFrames} from "../shared/play.ts";
import {decimalResult} from "../shared/decimal.ts";
import {diagramVisits,frameFields,gridTargets,nearestVisit,samplePlot,toggleCells,trackMark} from "../shared/coordinates.ts";
import {fieldLines} from "../shared/choices.ts";
import {catalogHelp} from "../shared/catalog.ts";
import {disabledCall} from "../shared/component-usage.ts";
import {buildHint} from "../server/session.ts";
import type {Json} from "../shared/surface.ts";

const linked=`$focus="upper"
$distance=2
go=Play("Delivery",{x:0,site:"gate"},[["<","@step",3],{x:["+","@x",$distance],site:["if",["==","@step",1],"gate","upper"]}],[Track("Corridor",0,12,{at:"@x",dir:1}),Plot("Load","line","@x",[["gate",["-",12,"@x"]],["upper","@x"]],"kg",{focus:$focus,rule:4}),Diagram("Visit",[["gate","Door"],["upper","Loft"],["roof","Roof"]],[["gate","upper"]],"@site"),Diagram("Selection",[["gate","Door"],["upper","Loft"]],[],$focus)])
Column([Select("Site",["gate","upper"],$focus),Slider("Stride",$distance,1,4),go])`;
const cells=`$cells=[]
Column([Grid("Pins",$cells,5,5,[["@r",["-",6,"@c"]],[["-",6,"@r"],"@c"]]),Button("Apply",[$cells])])`;
const board=`$jobs=[["alpha","Alpha","New"],["beta","Beta","New"]]
Kanban("Queue",["New","Ready"],$jobs,{filter:true,order:true,notes:{alpha:"Next"}})`;

for(const id of [undefined,"rd"]){
  const name=id?"A2UI":"OpenUI";
  const compile=(source:string)=>applyProgram(undefined,source,id);
  function replay(source:string,drafts?:Map<string,Json>) {
    const {components}=project(compile(source));
    const byId=new Map(components.map(c=>[c.id,c]));
    const play=linkedDisplay(components.find(c=>c.type==="Play")!,byId,drafts)!;
    const {initial,next,reads}=play.props;
    const frames=playFrames(initial as Record<string,Json>,next,reads as Record<string,Json>);
    const views=(at:number)=>play.children!.map(key=>linkedDisplay(byId.get(key)!,byId,drafts,frameFields(frames[at]))!.props);
    return {frames,views,reads};
  }

  test(name+" selection is shared with the graph but only driving inputs own the trajectory",()=>{
    const {frames,views,reads}=replay(linked);
    assert.deepEqual(reads,{"root.1":2});
    const [position,path,visit,highlight]=views(2);
    const points=samplePlot(path,frames);
    assert.deepEqual(points.labels,["0","2","4","6"]);
    assert.deepEqual(points.series[0].values,[12,10,8,6]);
    assert.equal(trackMark(position,frameFields(frames[2])).at,4);
    assert.equal(trackMark(position,frameFields(frames[1])).at,2);
    const visits=diagramVisits(frames,String(visit.focus),["gate","upper","roof"]);
    assert.deepEqual(visits,["gate","upper","gate","upper"]);
    assert.equal(nearestVisit(visits,"upper",2),1);
    assert.equal(nearestVisit(visits,"roof",1),undefined);
    assert.equal(highlight.selected,"upper");
    const switched=replay(linked,new Map([["root.0","gate"]]));
    assert.deepEqual(switched.frames,frames);
    assert.deepEqual(switched.views(2)[1].options,{focus:"gate",rule:4});
    assert.equal(switched.views(2)[3].selected,"gate");
    const changed=replay(linked,new Map([["root.1",3]]));
    assert.deepEqual(samplePlot(changed.views(0)[1],changed.frames).labels,["0","3","6","9"]);
    const moved=changeValue(compile(linked),"go","playback",{position:2});
    const saved=persist(changeValue(moved,"root.0","value","gate"));
    assert.deepEqual(project(saved).components.find(c=>c.id==="go")!.props.playback,{position:2});
  });

  test(name+" step numbers are labels, not ordinal keys; boolean events and level lines keep a common domain",()=>{
    const result=replay('Play("Scan",{a:[9,4,2],found:0},["each","@a",{found:["argmin","@a","@i"]}],[Plot("Events","events","@step",[["Even",["==",["mod","@step",2],0]]]),Plot("Index","line","@step",[["Lowest","@found"],["Fixed",2]])])');
    const {frames,views}=result;
    const trace=samplePlot(views(0)[0],frames);
    assert.ok(new Set(trace.labels).size<trace.labels.length);
    assert.deepEqual(trace.series[0].values,frames.map(f=>Number(f.step%2===0)));
    assert.deepEqual(samplePlot(views(0)[1],frames).series[1].values,frames.map(()=>2));
    assert.deepEqual(samplePlot(views(1)[0],frames),trace);
    const flags=replay('Play("Visits",{flag:false},[{flag:true},{flag:false}],[Plot("Arrival","events","@step",[["here","@flag"]])])');
    assert.deepEqual(samplePlot(flags.views(1)[0],flags.frames).series[0].values,[0,1,0]);
  });

  test(name+" equal group totals cannot invent the previous groups or hide inconsistent flows",()=>{
    const example=(transfers:string)=>replay('Play("Crates",{a:4,b:4},[{a:4,b:4}],[Plot("Bins","units","@step",[["top","@a"],["base","@b"]],"",{flows:'+transfers+'})])');
    const run=(transfers:string)=>{const {frames,views}=example(transfers);return samplePlot(views(0)[0],frames);};
    const same=run('[["top","top","@a"],["base","base","@b"]]');
    const exchanged=run('[["base","top","@b"],["top","base","@a"]]');
    assert.deepEqual(same.series,exchanged.series);
    assert.notDeepEqual(same.flows,exchanged.flows);
    assert.deepEqual(exchanged.flows![0],{from:"base",to:"top",values:[4]});
    assert.throws(()=>run('[["top","base","@a"]]'),/destination/);
    assert.throws(()=>run('[["top","unknown",0]]'),/pairs/);
    assert.throws(()=>run('[["top","base",2],["top","base",2]]'),/pairs/);
    assert.throws(()=>run('[["top","top",4.1],["base","base",4]]'),/integer/);
    const counts=replay('Play("Crates",{a:5,b:1},[{a:2,b:5}],[Plot("Move","units","@step",[["top","@a"],["base","@b"]],"",{flows:[["top","base","@a"],["base","top",["*",2,"@b"]]]})])');
    assert.deepEqual(samplePlot(counts.views(1)[0],counts.frames).flows!.map(s=>s.values),[[5],[2]]);
  });

  test(name+" static and interactive axes check endpoints; input previews do not mutate projected data",()=>{
    const {components}=project(compile('$pos=2\nColumn([NumberInput("Depth",$pos),Track("Window",-2,10,{from:$pos,to:["+",2,$pos]})])'));
    const controls=new Map(components.map(c=>[c.id,c]));
    const view=(n:number)=>linkedDisplay(components[2],controls,new Map([["root.0",n]]))!.props;
    assert.deepEqual(trackMark(view(3)),{from:3,to:5});
    assert.deepEqual(trackMark(view(8)),{from:8,to:10});
    assert.throws(()=>trackMark(view(10)),/outside/);
    assert.deepEqual(trackMark(view(-2)),{from:-2,to:0});
    assert.deepEqual(components[2].props.mark,{from:{$:"root.0"},to:["+",2,{$:"root.0"}]});
    const turn=replay('Play("Walk",{p:2,turn:null},[{p:3,turn:4}],[Track("Route",0,4,{at:"@p",via:"@turn",dir:-3})])');
    assert.equal(trackMark(turn.views(0)[0],frameFields(turn.frames[0])).via,undefined);
    assert.deepEqual(trackMark(turn.views(1)[0],frameFields(turn.frames[1])),{at:3,via:4,dir:-1});
  });

  test(name+" grid sets a deduplicated transformed group atomically, preserves other coordinates and delivers only on request",()=>{
    const program=compile(cells);
    const grid=project(program).components[1];
    const targets=gridTargets(1,2,grid.props);
    assert.deepEqual(targets,[[1,2],[1,4],[5,2]]);
    assert.deepEqual(gridTargets(3,3,grid.props),[[3,3]]);
    const next=toggleCells([[4,4],[1,4]],targets);
    assert.deepEqual(next,[[4,4],...targets]);
    assert.deepEqual(toggleCells(next,targets),[[4,4]]);
    const saved=persist(changeValue(program,grid.id,"value",next));
    const map=new Map(project(saved).components.map(c=>[c.id,c]));
    assert.deepEqual(map.get(grid.id)!.props.value,next);
    assert.deepEqual(fieldLines([grid.id],map),["Pins: "+JSON.stringify(next)]);
    assert.throws(()=>changeValue(saved,grid.id,"value",[[3,3],[3,3]]));
    assert.throws(()=>changeValue(saved,grid.id,"value",[[0,1]]));
  });

  test(name+" compact direct moves round-trip through the same item store and preserve titles and IDs",()=>{
    const program=compile(board);
    const items=[{id:"beta",text:"Beta",status:"New"},{id:"alpha",text:"Alpha",status:"Ready"}];
    const saved=persist(changeValue(program,"root","items",items));
    const view=project(saved).components[0];
    assert.deepEqual(view.props.items,items);
    assert.deepEqual(view.props.quick,{order:true,filter:true,notes:{alpha:"Next"}});
    assert.deepEqual(JSON.parse(readDeclarations(saved,["jobs"]).source.split("=")[1]),[["beta","Beta","New"],["alpha","Alpha","Ready"]]);
    assert.throws(()=>changeValue(saved,"root","items",[items[0],items[0]]));
    const text=compile('$caption="ab"\nTextArea("Caption",$caption,2)');
    const raw=" A\r\n\n🌒x 🎶\n";
    assert.equal(project(persist(changeValue(text,"root","value",raw))).components[0].props.value,raw);
  });

  test(name+" arithmetic reads checkbox truth without treating a text control as a number",()=>{
    const source=`$open=false
Column([Checkbox("Add lamp",$open),Metric("Power",["if",$open,3,1]),Chart("Circuit",["Switch","Meter"],[$open,["*",2,$open]])])`;
    const view=project(compile(source)).components;
    const byId=new Map(view.map(c=>[c.id,c]));
    const check=view.find(c=>c.type==="Checkbox")!;
    const output=(type:string,checked?:boolean)=>linkedDisplay(view.find(c=>c.type===type)!,byId,
      checked===undefined?undefined:new Map([[check.id,checked]]))!.props;
    assert.equal(output("Metric").value,1);
    assert.equal(output("Metric",true).value,3);
    assert.deepEqual(output("Chart").values,[0,0]);
    assert.deepEqual(output("Chart",true).values,[1,2]);
    assert.throws(()=>compile('$s="1"\nColumn([TextInput("String",$s),Metric("Not numeric",["*",$s,3])])'));
  });

  test(name+" state labels and live choices agree across captions, metrics, columns, lanes and tracks",()=>{
    // A label can spell a component ID. A selected label beginning with @
    // is user data, not another read from the frame.
    const routes=`$start="A"
$category="A"
match=["==","@route",$category]
hit=["==","A","@route"]
show=Play("Route",{route:["if",["==",$start,"A"],"A","B"]},[{route:"B"},{route:"A"}],[Text(["if",match,"Match","Other"]),Metric("A",hit),Chart("Selected",["A","Same"],[hit,match]),Plot("Events","events","@step",[["A",hit],["Selected",match],["Other",["!=",$category,"@route"]]]),Track("Selected",0,1,{at:match})])
A=Select("Start",["A","B"],$start)
choice=Select("Compare",["A","B","@route"],$category)
Column([show,A,choice])`;
    for(const start of ["A","B"])for(const choice of ["A","B","@route"]){
      const {frames,views,reads}=replay(routes,new Map([["A",start],["choice",choice]]));
      assert.deepEqual(reads,{A:start});
      const expected=[start,"B","A"].map(v=>Number(v===choice));
      const onA=[start,"B","A"].map(v=>Number(v==="A"));
      const events=samplePlot(views(1)[3],frames);
      assert.deepEqual(events.series.map(r=>r.values),[onA,expected,expected.map(x=>1-x)]);
      for(const at of [0,1,2,1,0]){
        const [caption,metric,chart,,track]=views(at);
        assert.deepEqual([caption.text,metric.value,chart.values,trackMark(track,frameFields(frames[at])).at],
          [expected[at]?"Match":"Other",onA[at],[onA[at],expected[at]],expected[at]]);
      }
    }
    assert.throws(()=>compile(routes.replace("{at:match}",'{at:["+",$category,1]}')));
    assert.throws(()=>compile(routes.replace('["A",hit]','["A",["==","@missing","A"]]')));
  });

  test(name+" named arithmetic still initializes values; unavailable initial math leaves inputs editable",()=>{
    const source=`$n=0
n=NumberInput("Count",$n)
show=Play("Units",{d:["/",8,$n],s:["floor",2.75],labels:["ceil","max"],first:""},["each","@labels",{first:"@x"}],[Metric("Size","@d"),Text("@first")])
Column([n,show])`;
    const start=compile(source);
    const fixed=persist(changeValue(start,"n","value",4));
    const {components}=project(fixed),map=new Map(components.map(c=>[c.id,c]));
    const {initial,next,reads}=linkedDisplay(map.get("show")!,map)!.props;
    const frames=playFrames(initial as Record<string,Json>,next,reads as Record<string,Json>);
    assert.equal(frames[0].state.d,2);
    assert.equal(frames[0].state.s,2);
    assert.deepEqual(frames.map(f=>f.state.first),["","ceil","max"]);
  });

  test(name+" nested list data remains addressable after failed initial math, and plot comparisons can name an editor",()=>{
    const source=`$n=0
n=NumberInput("Count",$n)
second=Slider("Second",$n,0,8)
show=Play("Reading",{jobs:[{size:["/",8,2],ok:"yes"},{size:1}],limit:4},[{limit:3}],[Text("@jobs.0.ok"),Metric("Size","@jobs.0.size"),Plot("Hits","events","@step",[["N",["==","@limit","n"]]]),Track("Current",0,1,{at:["==","n","@limit"]})])
Column([n,second,show])`;
    for(const n of [3,4]){
      const {views,frames}=replay(source,new Map([["n",n],["second",1]]));
      const result=samplePlot(views(0)[2],frames);
      assert.deepEqual(result.series[0].values,n===4?[1,0]:[0,1]);
      assert.equal(trackMark(views(1)[3],frameFields(frames[1])).at,Number(n===3));
    }
    const nested=source.replace('["/",8,2]','["/",8,$n]').replace("n,second,show","n,show").replace(/^second=.*\n/m,"");
    const saved=compile(nested);
    assert.throws(()=>compile(nested.replace("@jobs.0.size","@jobs.0.unknown")),/Unknown state reference/);
    assert.doesNotThrow(()=>project(persist(changeValue(saved,"n","value",4))));
    assert.throws(()=>replay(nested),/finite/);
    const fixed=replay(nested,new Map([["n",4]]));
    assert.deepEqual(fixed.views(0).slice(0,2).map(v=>v.text??v.value),["yes",2]);
  });

  test(name+" sparse events follow actual labels on the common axis",()=>{
    const source=`Play("Sequence",{tick:10},[{tick:40},{tick:10},{tick:60}],[Plot("Hits","events","@tick",[["A",{at:[10,40]}],["B",["==","@tick",40]]])])`;
    const {views,frames}=replay(source);
    const sample=samplePlot(views(0)[0],frames);
    assert.deepEqual(sample.labels,["10","40","10","60"]);
    assert.deepEqual(sample.series.map(s=>s.values),[[1,1,1,0],[0,1,0,0]]);
    assert.throws(()=>compile(source.replace('"events"','"line"')));
    assert.throws(()=>compile(source.replace("[10,40]",JSON.stringify(Array(129).fill(1)))));
    const marks=`$c=[[2,1]]
Grid("Seats",$c,3,4,[],"empty")`;
    assert.equal(project(compile(marks)).components[0].props.counts,"empty");
    assert.throws(()=>compile(marks.replace('"empty"','"extra"')));
  });

  test(name+" cumulative ranges follow IDs through reorder and group moves, independent of display filtering",()=>{
    const source=`$items=[["a","Intro","Live"],["b","Demo","Live"],["c","Q&A","Later"]]
Kanban("Meetup",["Live","Later"],$items,{order:true,filter:true,sizes:{b:0.2,a:0.1,c:0.4},limit:0.3,unit:"h"})`;
    const program=compile(source);
    const {props}=project(program).components[0];
    assert.deepEqual(props.totals,[0.3,0.4]);
    assert.deepEqual(props.ranges,{a:[0,0.1],b:[0.1,0.3],c:[0,0.4]});
    const [a,b,c]=props.items as {id:string;status:string;text:string}[];
    const moved=project(persist(changeValue(program,"root","items",[b,{...c,status:"Live"},a]))).components[0].props;
    assert.deepEqual(moved.totals,[0.7,0]);
    assert.deepEqual(moved.ranges,{b:[0,0.2],c:[0.2,0.6],a:[0.6,0.7]});
    for(const change of ["other:1","a:-1","a:true","a:1,other:2"])assert.throws(()=>compile(source.replace("a:0.1",change)));
  });

  test(name+" static lines accept a numeric reference, not replay-only bindings",()=>{
    const ok='Plot("Temperature","line",["am","pm"],[["probe",[4,8]]],"°C",{rule:6})';
    assert.deepEqual(project(compile(ok)).components[0].props.options,{rule:6});
    for(const source of [ok.replace('"line"','"heatmap"'),ok.replace('rule:6','rule:"6"'),
        ok.replace('rule:6','flows:[["probe","probe",2]]')])assert.throws(()=>compile(source));
    const {frames}=replay('Play("Rate",{v:0,label:"  a  "},[["<","@step",2],{v:["+ ","@v",4]}])');
    assert.deepEqual(frames.map(f=>f.state.v),[0,4,8]);
    assert.ok(frames.every(f=>f.state.label==="  a  "));
    assert.throws(()=>compile('Play("Reject",{v:0},{v:["unsupported ","@v",2]})'));
  });

  test(name+" invalid display structures and out-of-bounds transforms are not silently rendered",()=>{
    for(const source of [
      'Track("Position",4,4,{at:4})','Track("Position",0,4,{at:2,from:1,to:2})',
      'Track("Position",0,4,{at:"@x"})','Plot("Missing","events","@step",[["test",1]])',
      'Plot("Events","events",["A"],[["test",[1]]])','Plot("Bad","line",["A"],[["test",["+",1,2]]])',
      'Play("Error",{x:0},[{x:1}],[Plot("Bad","line","@step",[["wrong","@z"]])])',
      'Play("Error",{x:0},[{x:1}],[Track("Bad",0,3,{at:["^","@x",2]})])',
      '$p=[]\nGrid("M",$p,3,3,[["@r",["-",5,"@c"]]])',
      '$p=[]\nGrid("M",$p,3,3,[["@i","@c"]])',
      '$p=""\nTextArea("Caption",$p,0)',
      board.replace("alpha:\"Next\"","other:\"Next\""),
    ])assert.throws(()=>compile(source),source);
  });
}

test("integer remainder is exact across both formula engines and rejects fractional periods",()=>{
  assert.equal(decimalResult(["mod",-13,5]),2);
  assert.equal(decimalResult(["mod",["/",12,2],4]),2);
  assert.ok(Number.isNaN(decimalResult(["mod",3,1.1])));
  assert.ok(Number.isNaN(decimalResult(["mod",2,0])));
});

test("goal-led authoring keeps direct inputs and synchronized views discoverable without exposing disabled components",()=>{
  const disabled=["Grid","Track","Play","Plot","Diagram","Kanban","TextArea"] as const;
  for(const inline of [true,false]){
    const full=buildHint(inline);
    for(const name of disabled.slice(0,-1))assert.ok(full.includes(name),name);
    assert.match(full,/openui-lang/);
    assert.doesNotMatch(full,/openui-preview/);
    for(const hint of [buildHint(inline,true,disabled),catalogHelp("full",undefined,disabled),catalogHelp(undefined,undefined,disabled)]){
      assert.doesNotMatch(hint,/\b(Grid|Track|Play|Plot|Diagram|Kanban|TextArea)\b|openui-preview/);
    }
  }
  assert.equal(disabledCall(cells,["Grid"]),"Grid");
  assert.equal(disabledCall(linked,["Track"]),"Track");
  assert.match(catalogHelp("charts"),/flows/);
  assert.match(catalogHelp("planning"),/notes/);
});

test("unary operators and predicates share exact decimal boundaries across displays and Play",()=>{
  assert.equal(decimalResult(["floor",["/",0.3,0.1]]),3);
  assert.equal(decimalResult(["floor",["/",3,-2]]),-2);
  assert.equal(decimalResult(["ceil",["/",3,-2]]),-1);
  assert.equal(decimalResult(["ceil",["/",-3,-2]]),2);
  assert.equal(decimalResult(["abs",["/",2,-8]]),0.25);
  assert.ok(Number.isNaN(decimalResult(["not",["/",2,0]])));
  const frame=playFrames({x:5,done:false},[{x:["ceil",["/","@x",2]],done:["not","@done"]}]).at(-1)!;
  assert.deepEqual(frame.state,{x:3,done:1});
  for(const pane of [undefined,"pane"]){
    const source=`$a=0.3
input=NumberInput("Value",$a)
$n=["floor",["/",$a,0.1]]
Column([input,Metric("Count",$n),Metric("Result",["if",["not",["!=",$n,3]],"Equal","Other"]),Text(["abs",["-",2,$n]])])`;
    const {components}=project(applyProgram(undefined,source,pane));
    const map=new Map(components.map(c=>[c.id,c]));
    const read=(n:number)=>components.slice(2).map(c=>linkedDisplay(c,map,new Map([["input",n]]))!.props);
    const [count,initial,delta]=read(0.3);
    assert.deepEqual([count.value,initial.value,delta.text],[3,"Equal","1"]);
    assert.equal(read(0.4)[1].value,"Other");
    for(const x of ['["ceil",1,2]','["min",1]','["and",1]','["abs",0,0]','["+",["if",0,"bad",1],1]'])
      assert.throws(()=>applyProgram(undefined,'Text('+x+')',pane));
  }
});

