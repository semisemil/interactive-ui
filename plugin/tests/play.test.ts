import test from "node:test";
import assert from "node:assert/strict";
import {applyProgram,changeValue,persist,project,readDeclarations} from "../shared/engine.ts";
import {linkedDisplay} from "../shared/links.ts";
import {submissionMessage} from "../shared/choices.ts";
import {playFrames} from "../shared/play.ts";
import {catalogHelp} from "../shared/catalog.ts";
import {gallery} from "../shared/gallery.ts";
import {disabledCall} from "../shared/component-usage.ts";
import {buildHint} from "../server/session.ts";
import type {Json} from "../shared/surface.ts";

const sort='Play("선택 정렬",{a:[100,71,10,50,34]},[["<","@step",["-",["len","@a"],1]],{a:["swap","@a","@step",["argmin","@a","@step"]]}])';
const boss=`$atk=50
$def=10
$rate=2
hit=["max",1,["-",$atk,$def]]
dps=["*",hit,$rate]
combat=Play("보스 전투",{hp:400},{hp:["max",0,["-","@hp",dps]]},[Progress("남은 체력","@hp",400),Metric("경과 시간","@step","초"),Metric("누적 피해",["-",400,"@hp"])])
Column([Slider("공격력",$atk,0,100),Slider("보스 방어력",$def,0,100),Slider("초당 공격 횟수",$rate,1,5),Metric("DPS",dps),Metric("예상 처치 시간",["round",["/",400,dps],2],"초"),combat])`;
const sample=`$x=16
$y=8
sample=Sample("<button style='background:#2453ac;color:white;padding:8px 16px'>담기</button>",{paddingInline:$x,paddingBlock:$y})
Column([sample,Slider("좌우 여백",$x,0,32),Slider("상하 여백",$y,0,24),Button("선택한 값 보내기",[$x,$y])])`;
const transfer=`$n=3
transfer=Play("옮기기",{left:10,right:0},[[">","@left",0],{left:["-","@left",["min","@left",$n]],right:["+","@right",["min","@left",$n]]}],[Chart("잔량",["왼쪽","오른쪽"],["@left","@right"]),Metric("합계",["+","@left","@right"])])
Column([NumberInput("한 번에",$n),transfer])`;

function replay(source:string,surface?:string,drafts?:Map<string,Json>,edits?:Record<string,string>){
  const {components}=project(applyProgram(undefined,source,surface));
  const byId=new Map(components.map(c=>[c.id,c]));
  const scene=linkedDisplay(components.find(c=>c.type==="Play")!,byId,drafts)!;
  const {initial,next,reads}=scene.props;
  const frames=playFrames(initial as Record<string,Json>,next,reads as Record<string,Json>,edits);
  return {frames,views(index:number){
    const {state,step}=frames.at(index)!;
    return scene.children?.map(id=>linkedDisplay(byId.get(id)!,byId,drafts,{...state,step})?.props);
  }};
}

test("Play recomputes comparisons, moves existing identities, and accepts different lengths and repeated values",()=>{
  const {frames}=replay(sort);
  assert.equal(frames.length,15);
  assert.deepEqual(frames.slice(1,5).map(f=>f.detail),["71","10","10","10"]);
  assert.deepEqual(frames.filter(f=>f.kind==="swap").map(f=>f.orders.a.indexOf(0)),[2,2,3,4]);
  assert.deepEqual(frames.at(-1)!.state.a,[10,34,50,71,100]);
  assert.deepEqual(replay(sort,"test",undefined,{a:"1,4,2,2,-1"}).frames.at(-1)!.state.a,[-1,1,2,2,4]);
  assert.deepEqual(replay(sort.replace("argmin","argmax"),undefined,undefined,{a:"3,5,0"}).frames.at(-1)!.state.a,[5,3,0]);
  assert.throws(()=>replay(sort,undefined,undefined,{a:"2,,4"}));
});

test("Play composes array edits without a named algorithm or a special title",()=>{
  const reverse='Play("A",{a:[4,1,3,2]},[["<","@step",["-",["-",["len","@a"],1],"@step"]],{a:["swap","@a","@step",["-",["-",["len","@a"],1],"@step"]]}])';
  assert.deepEqual(replay(reverse).frames.at(-1)!.state.a,[2,3,1,4]);
  assert.deepEqual(replay(reverse,undefined,undefined,{a:"9,8,7"}).frames.at(-1)!.state.a,[7,8,9]);
  const adjust='Play("B",{a:[2,3,5]},["pairs","@a",{a:["set","@a","@j",["max",0,["-","@y",["at","@a",0]]]]}])';
  assert.deepEqual(replay(adjust).frames.at(-1)!.state.a,[2,1,3]);
  const shift='Play("C",{a:[4,1,3,2]},["each","@a",{a:["set","@a","@i",["if",["<","@i",["-",["len","@a"],1]],["at","@a",["+","@i",1]],0]]}])';
  assert.deepEqual(replay(shift).frames.at(-1)!.state.a,[1,3,2,0]);
  assert.throws(()=>replay('Play("D",{a:[1,2]},["each","@a",{a:["swap","@a","@i",2]}])'));
});

test("Play renders objects and ordered state changes without interpreting content as code",()=>{
  const ordered='Play("X",{job:{done:0},label:"waiting"},[{job:{done:2},label:"working"},{job:{done:3},label:"finished"}],[Text("@label"),Progress("Done","@job.done",3)])';
  const view=replay(ordered);
  assert.equal(view.frames.length,3);
  assert.deepEqual(view.views(1),[{text:"working"},{title:"Done",value:2,max:3,note:"67%"}]);
  assert.equal(view.views(-1)![0]!.text,"finished");
  const rules='Play("X",{n:2,phase:"a"},[[[">","@n",0],{n:["-","@n",1]}],[["==","@phase","a"],{phase:"b"},"finish"]])';
  assert.deepEqual(replay(rules).frames.map(f=>f.state),[{n:2,phase:"a"},{n:1,phase:"a"},{n:0,phase:"a"},{n:0,phase:"b"}]);
});

test("Play can drive a status label and a count from one list, including a repeated step",()=>{
  const run=replay('Play("X",{labels:["start","review","done"],status:"start"},[["<","@step",["len","@labels"]],{status:["at","@labels","@step"]}],[Text("@status"),Metric("Count","@step")])');
  assert.deepEqual(run.frames.map((_,i)=>run.views(i)!.map(p=>p!.text??p!.value)),[
    ["start",0],["start",1],["review",2],["done",3],
  ]);
});

test("Play traverses records and uses the same change object with numeric lists and plain displays",()=>{
  for(const target of [undefined,"stock"]){
    const log=replay('Play("재고 변동",{log:[{label:"입고",qty:4},{label:"출고",qty:-2}],stock:10,event:"시작"},["each","@log",{event:"@x.label",stock:["+","@stock","@x.qty"]}],[Text("@event"),Metric("재고","@stock")])',target);
    assert.deepEqual(log.frames.map((_,i)=>log.views(i)!.map(view=>view!.value??view!.text)),[
      ["시작",10],["입고",14],["출고",12],
    ]);
    const sortRun=replay('Play("선택 정렬",{a:[100,71,10,50,34]},["each","@a",{a:["swap","@a","@i",["argmin","@a","@i"]]}])',target);
    assert.equal(sortRun.frames.length,15);
    assert.deepEqual(sortRun.frames.at(-1)!.state,{a:[10,34,50,71,100]});
    const costs=replay('Play("세 구간",{distance:[2,5,11,14],fare:0},["pairs","@distance",{fare:["+","@fare",["*",2,["-","@y","@x"]]]}],[Metric("요금","@fare")])',target);
    assert.deepEqual(costs.frames.map(f=>f.state.fare),[0,6,18,24]);
  }
  for(const expr of [
    '["each","@bad",{a:1}]','["each","@a",{a:"@j"}]','["pairs","@a",{a:1},"forever"]',
    '["each","@a",{a:[0]}]','["each","@a",{a:1}]',
  ])assert.throws(()=>replay('Play("X",{a:[1,2]},'+expr+')'),expr);
});

test("Play keeps equality checks single-pass and stops nested state growth before rendering",()=>{
  const run=replay('Play("X",{a:[2,1,3],c:0},[{c:["==",["argmin","@a"],1]}])');
  assert.equal(run.frames.filter(f=>f.kind==="min").length,2);
  assert.equal(run.frames.at(-1)!.state.c,1);
  assert.throws(()=>replay('Play("X",{v:0},[["<","@step",20],{v:["@v"]}])'),RangeError);
  assert.throws(()=>replay('Play("X",{v:0},{v:["@v","@v","@v"]})'),RangeError);
});

test("Play preserves identity for moves, not when a later step replaces the list",()=>{
  const {frames}=replay('Play("Items",{a:[2,1]},[{a:["swap","@a",0,1]},{a:[7,8,9]},{a:["swap","@a",0,2]}])');
  assert.deepEqual(frames[1].orders.a,[1,0]);
  assert.deepEqual(frames[3].state.a,[9,8,7]);
  assert.deepEqual(frames[3].orders.a,[2,1,0]);
  const nested=replay('Play("Items",{a:[2,1,3]},[{a:["swap",["swap","@a",0,1],1,2]}])');
  assert.deepEqual(nested.frames[1].orders.a,[1,2,0]);
});

test("A2UI preserves a detached editor used only inside a Play rule or a Sample style",()=>{
  const surfaceId="jobs";
  const pane=applyProgram(undefined,'item=Calculator("Price",2,4)\nroot=Column([item])',surfaceId);
  const input=project(pane).components.find(c=>c.props.label==="Quantity")!;
  const edited=changeValue(pane,input.id,"value",18);
  const binding={"@input":"/"+input.binding!.slice(1)};
  const update=(components:object[])=>({version:"1.0",updateComponents:{surfaceId,components}});
  for(const child of [
    {id:"display",component:"Sample",markup:"<b>Example</b>",styles:{width:binding}},
    {id:"display",component:"Play",title:"Work",playback:{"@path":"/player"},initial:{left:30},next:{left:["max",0,["-","@left",binding]]}},
  ]){
    const native=applyProgram(persist(edited),JSON.stringify([
      {version:"1.0",updateDataModel:{surfaceId,path:"/player",value:{}}},update([child]),
    ]));
    const removed=applyProgram(persist(native),'item=Text("Done")');
    const restored=applyProgram(persist(removed),JSON.stringify([update([{id:"root",component:"Column",children:[input.id,"display"]}])]));
    const {components}=project(restored);
    const controls=new Map(components.map(c=>[c.id,c]));
    const display=linkedDisplay(controls.get("display")!,controls)!.props;
    if(child.component==="Play")assert.deepEqual(playFrames({left:30},display.next,display.reads as Record<string,Json>).map(f=>f.state.left),[30,12,0]);
    else assert.deepEqual(display.styles,{width:18});
  }
});

test("Play binds a user component and a metric to the same state without a script",()=>{
  const source='Play("Resize",{w:80},[["<","@w",128],{w:["+","@w",16]}],[Sample("<button>Save</button>",{width:"@w"}),Metric("Width","@w","px")])';
  const run=replay(source);
  assert.deepEqual(run.views(1)![0]!.styles,{width:96});
  assert.equal(run.views(1)![1]!.value,96);
  assert.deepEqual(run.views(-1)![0]!.styles,{width:128});
});

test("Play rejects invalid references, executable fields and over-budget transitions",()=>{
  for(const source of [
    'Play("X",{n:0},{m:1})','Play("X",{n:0},{n:"@missing"})','Play("X",{n:0},{n:["script","n++"]})',
    'Play("X",{n:0},{n:2},[Button("send",[])])','Play("X",{n:0},{n:2},[Progress("N","@bad",3)])',
    'Play("X",{n:0},{n:2},[Metric("N","@n.__proto__")])',
    'Play("X",{a:[1,2]},{a:["set","@a",2,0]})',
  ])assert.throws(()=>replay(source),source);
  assert.throws(()=>replay('Play("X",{x:0},{x:["+","@x",1]})'),RangeError);
  for(const markup of ['<script>bad()</script>','<div onclick="bad()">x</div>','<iframe></iframe>',
    '<div><img src="x"></div>','<b style="background:url(test)">x</b>']){
    assert.throws(()=>applyProgram(undefined,'Sample('+JSON.stringify(markup)+',{width:10})'));
  }
  assert.throws(()=>applyProgram(undefined,'Sample("<button>x</button>",{background:"url(test)"})'));
});

test("Play and Sample switches govern new instructions separately",()=>{
  assert.equal(disabledCall(boss,["Play"]),"Play");
  assert.equal(disabledCall(sample,["Sample"]),"Sample");
  assert.equal(disabledCall(boss,["Metric"]),"Metric");
  for(const inline of [true,false]){
    const hint=buildHint(inline);
    assert.doesNotMatch(hint,/Trace\(|openui-preview|<script/);
    assert.match(hint,/Play\(.*each\/pairs\(.*"repeat".*@i @x @j @y/);
    const reference=catalogHelp("play");
    const source=reference.match(/^Play\("HP".+$/m)![0];
    const array=reference.match(/^Play\("Sort".+$/m)![0];
    for(const surface of [undefined,"simulation"]){
      assert.deepEqual(replay(source,surface).frames.map(f=>f.state.hp),[10,8,6,4,2,0]);
      assert.deepEqual(replay(array,surface,undefined,{a:"3,6,2,-4"}).frames.at(-1)!.state.a,[-4,2,3,6]);
    }
    assert.doesNotMatch(buildHint(inline,true,["Play","Sample"]),/Play\(|Sample\(/);
  }
  for(const group of ["full","links","play","explore","preview"]){
    assert.doesNotMatch(catalogHelp(group),/\bTrace\(|iui\.trace/);
    assert.match(catalogHelp(group),/Play\(/);
    assert.match(catalogHelp(group),/Sample\(/);
    assert.doesNotMatch(catalogHelp(group,undefined,["Play","Sample"]),/Play\(|Sample\(|playback:/);
  }
});

for(const surface of [undefined,"simulation"]){
  const name=surface?"A2UI":"OpenUI";
  test(name+" Play keeps sibling players independent when one declaration changes",()=>{
    const sum=gallery.find(item=>item.id==="prefix-sums")!.source;
    const initial=applyProgram(undefined,"s="+sort+"\nt="+sum+'\nTabs("배열",["정렬","합계"],[s,t])',surface);
    const [,first,second]=project(initial).components;
    assert.notEqual(first.binding,second.binding);
    const edit={edits:{a:"4,1,3,2"},position:3,speed:2};
    const saved=persist(changeValue(changeValue(initial,"s","playback",edit),"t","playback",{position:2}));
    const program=applyProgram(saved,"t="+sum.replace("Prefix sums","합"));
    const [,kept,replaced]=project(program).components;
    assert.deepEqual(kept.props.playback,edit);
    assert.deepEqual(replaced.props.playback,{});
    assert.equal(readDeclarations(program,["s"]).source,"s="+sort);
    for(const speed of [0.5,1,2,3,4,5]){
      const updated=persist(changeValue(program,"s","playback",{speed}));
      assert.deepEqual(project(updated).components[1].props.playback,{speed});
    }
    for(const speed of [-1,2.5,6])assert.throws(()=>changeValue(program,"s","playback",{speed}));
  });
  test(name+" Play reads choice, toggle and text values as data, not new expressions",()=>{
    const jobs=`$mode="빠르게"
$ready=true
$name="정산"
flow=Play("처리",{left:6,label:$name},[["if",$ready,[">","@left",0],0],{left:["-", "@left",["if",["==",$mode,"빠르게"],2,1]]}],[Text("@label"),Progress("진행",["-",6,"@left"],6)])
Column([Select("처리 속도",["빠르게","천천히"],$mode),Checkbox("시작",$ready),TextInput("제목",$name),flow])`;
    assert.equal(replay(jobs,surface).frames.length,4);
    assert.equal(replay(jobs,surface,new Map([["root.0","천천히"]])).frames.length,7);
    const paused=replay(jobs,surface,new Map<string,Json>([["root.1",false],["root.2","@left"]]));
    assert.equal(paused.frames.length,1);
    assert.deepEqual(paused.views(0),[{text:"@left"},{title:"진행",value:0,max:6,note:"0%"}]);
  });
  test(name+" Play gallery examples run on new inputs without an algorithm preset",()=>{
    function run(id:string,a:string) {
      const source=gallery.find(item=>item.id===id)!.source;
      return replay(source,surface,undefined,{a}).frames.at(-1)!;
    }
    assert.deepEqual(run("selection-sort","3,2,1").state.a,[1,2,3]);
    assert.deepEqual(run("bubble-sort","4,1,3,2").state.a,[1,2,3,4]);
    const equal=run("bubble-sort","2,-1,2,0");
    assert.deepEqual(equal.state.a,[-1,0,2,2]);
    assert.deepEqual(equal.orders.a,[1,3,0,2]);
    assert.equal(run("running-maximum","-7,-1,-3").state.best,-1);
    assert.deepEqual(run("prefix-sums","0.1,0.2,-0.1").state.a,[0.1,0.3,0.2]);
    const combat=gallery.find(item=>item.id==="boss")!.source.replace("$attack=50","$attack=71");
    assert.deepEqual(replay(combat,surface).views(-1)!.map(p=>p!.value),[0,3.28,400]);
  });
  test(name+" Play synchronizes multiple displays, recomputes on input and never depends on the title",()=>{
    const run=replay(boss,surface);
    assert.deepEqual(run.frames.map(f=>f.state.hp),[400,320,240,160,80,0]);
    assert.deepEqual(run.views(2)!.map(p=>p!.value),[240,2,160]);
    const edit=replay(boss.replace("보스 전투","X"),surface,new Map([["root.0",71]]));
    assert.deepEqual(edit.frames.map(f=>f.state.hp),[400,278,156,34,0]);
    assert.deepEqual(edit.views(1)!.map(p=>p!.value),[278,1,122]);
    assert.equal(replay(boss,surface,new Map([["root.0",0],["root.2",1]])).frames.length,401);
    const run2=replay(transfer,surface);
    assert.deepEqual(run2.frames.map(f=>[f.state.left,f.state.right]),[[10,0],[7,3],[4,6],[1,9],[0,10]]);
    assert.deepEqual(run2.views(2)![0]!.values,[4,6]);
    assert.deepEqual(run2.frames.map((_,i)=>run2.views(i)![1]!.value),[10,10,10,10,10]);
  });
  test(name+" Play projects native views, reads live controls and keeps only the private playhead when a sibling changes",()=>{
    let program=applyProgram(undefined,boss,surface);
    const {components}=project(program);
    const scene=components.find(c=>c.id==="combat")!;
    assert.equal(scene.type,"Play");
    assert.deepEqual(scene.children?.map(id=>components.find(c=>c.id===id)!.type),["Metric","Metric","Metric"]);
    assert.equal(components.some(c=>c.type==="Preview"||c.type==="Trace"),false);
    const edit={position:2,speed:2};
    program=changeValue(program,scene.id,"playback",edit);
    program=applyProgram(persist(program),'hit=["max",2,["-",$atk,$def]]');
    assert.deepEqual(project(program).components.find(c=>c.id==="combat")!.props.playback,edit);
    assert.doesNotMatch(readDeclarations(program).source,/playback|\$iui|<script>/);
    const replacement=boss.split("\n").find(line=>line.startsWith("combat="))!.replace("보스 전투","재시작");
    program=applyProgram(program,replacement);
    assert.deepEqual(project(program).components.find(c=>c.id==="combat")!.props.playback,{});
  });
  test(name+" one playhead accepts user numbers and no generated HTML or script",()=>{
    const program=applyProgram(undefined,sort,surface);
    assert.equal(project(program).components[0].type,"Play");
    assert.equal(readDeclarations(program).source,sort);
    const edit={position:3,speed:0.5,edits:{a:"7,2,1"}};
    assert.deepEqual(project(persist(changeValue(program,"root","playback",edit))).components[0].props.playback,edit);
  });
  test(name+" a user component accepts live style bindings and only its existing Button sends the chosen inputs",()=>{
    const program=applyProgram(undefined,sample,surface);
    const {components}=project(program);
    const byId=new Map(components.map(c=>[c.id,c]));
    const preview=byId.get("sample")!;
    const x=components.find(c=>c.props.label==="좌우 여백")!;
    assert.equal(preview.type,"Sample");
    assert.deepEqual(linkedDisplay(preview,byId,new Map([[x.id,12]]))?.props.styles,{paddingInline:12,paddingBlock:8});
    const changed=project(changeValue(program,x.id,"value",12)).components;
    assert.equal(submissionMessage(changed,changed.find(c=>c.type==="Button")!.id),"선택한 값 보내기\n좌우 여백: 12\n상하 여백: 8");
  });
}
