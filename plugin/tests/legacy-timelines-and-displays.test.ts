import assert from "node:assert/strict";
import test from "node:test";
import {mkdtemp,rm,writeFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {buildHint} from "../server/session.ts";
import {projectInline} from "../server/inline.ts";
import {paneCommand} from "../server/declarative.ts";
import {SurfaceRepository} from "../server/repository.ts";
import {sha256} from "../server/identity.ts";
import {catalogHelp,catalogGroups,schemas} from "../shared/catalog.ts";
import {retiredCall} from "../shared/authoring-source.ts";
import {usageComponents} from "../shared/component-usage.ts";
import {gallery} from "../shared/gallery.ts";
import {linkedDisplay} from "../shared/links.ts";
import {inlineMessages} from "../shared/inline.ts";
import {playFrames} from "../shared/play.ts";
import {applyProgram,project,changeEvents,persist} from "../shared/engine.ts";
import type {Component,Json} from "../shared/surface.ts";

const retired=["Step","Compare","KnowledgeCheck","Timeline","Board","Calendar","Badge","Callout","Progress"];
const source=[
  '$n=2',
  'n=NumberInput("N",$n)',
  'flow=Step("Example",[["First","Read",[["X",1,true]]],["Then","Double",[["X",2]]]])',
  'diff=Compare("Offers",["A","B"],[["Fee",[0.1,0.4]],["Mix",[false,0]],["Same",[true,true]]])',
  'quiz=KnowledgeCheck("Which?",[["hit","Hit","Right"],["miss","Miss","Wrong"]],"hit","Try","Long")',
  'events=Timeline("Journey",[["09","Board train","First"]])',
  'board=Board("Tasks",[["Open",["A","B"]],["Done",[]]])',
  'days=Calendar("Month","2026-12",[["2026-12-02","Talk"],["2026-12-03","Review"]])',
  'status=Badge("Ready","good")',
  'note=Callout("Notice","Careful","warn")',
  'count=Progress("Done",["+",1,$n],4)',
  'root=Column([n,flow,diff,quiz,events,board,days,status,note,count])',
].join("\n");
const fence=(kind:string,body:string)=>"```"+kind+"\n"+body+"\n```";
const agentId="saved",surfaceId="work";

test("Timeline and display retirements apply in both modes and every catalog group but preserve historical signatures",()=>{
  const retiredName=new RegExp("\\b("+retired.join("|")+")\\b");
  for(const output of [buildHint(true),buildHint(false),buildHint(false,true,[],[]),catalogHelp(),catalogHelp("full"),
    ...catalogGroups.split(",").map(group=>catalogHelp(group)),...usageComponents,...Object.keys(schemas),
    ...gallery.map(example=>example.source)])assert.doesNotMatch(output,retiredName);
  assert.equal(retiredCall(source,1),undefined,"a version 1 chat could legitimately contain all nine calls");
  assert.equal(retiredCall('Calculator("Bill",2,3)',1),"Calculator");
  assert.equal(retiredCall('Text("Step(1)")'),undefined);
  for(const name of retired){
    const call=source.split("\n").find(line=>line.includes("="+name+"("))!;
    assert.equal(retiredCall(call),name);
    for(const protocol of ["openui","a2ui"] as const)
      assert.throws(()=>paneCommand(fence("openui-pane",'["work","Create"]\n'+call),"turn",protocol),/disabled for new authoring/);
  }
});

function inspect(components:Component[],binding="$n"){
  const map=new Map(components.map(c=>[c.id,c]));
  assert.equal(map.size,components.length);
  assert.ok(components.every(c=>!retired.includes(c.type)));
  const get=(id:string)=>map.get(id)!;
  const children=(id:string)=>get(id).children!.map(get);
  const display=(id:string,state?:Record<string,Json>)=>linkedDisplay(get(id),map,undefined,state)?.props;
  const values=(id:string,state:Record<string,Json>)=>children(id).map(c=>display(c.id,state)!.text).filter(Boolean);
  const [base,diff,table,common]=children("diff");
  const [day,dates]=children("days");
  const feedback=values("quiz",get("quiz").props.values as Record<string,Json>);
  assert.equal(get("n").binding,binding);
  assert.deepEqual(["flow","diff","quiz","events","board","days","status","note","count"].map(id=>get(id).type),
    ["Play","Card","Scene","Table","Row","Card","Metric","Metric","Metric"]);
  assert.deepEqual(get("events").props.rows,[["09","Board train","First"]]);
  assert.deepEqual(children("board").map(c=>[c.props.title,children(c.id).map(x=>x.props.text)]),
    [["Open",["2","A","B"]],["Done",["0 (Empty)"]]]);
  assert.equal(display("status")!.tone,"good");
  assert.equal(display("status")!.value,"Ready");
  assert.equal(display("note")!.title,"Notice");
  assert.equal(display("note")!.tone,"warn");
  assert.equal(display("note")!.value,"Careful");
  assert.deepEqual([base.type,diff.type,day.type],["Select","Checkbox","Select"]);
  assert.equal(common.type,"Reveal");
  assert.deepEqual(children(common.id)[0].props.rows,[["Same",true,true]]);
  return {get,base,diff,day,values,feedback,shared:!!display(common.id),rows:display(table.id)!.rows,
    dates:display(dates.id)!.rows,progress:display("count")};
}

const action=(target:string)=>({componentId:"quiz",prop:"values" as const,events:[{on:"action" as const,target}]});
test("stored native graphs retain nested model paths and named rows but cannot be authored as JSON",()=>{
  const components=[
    {id:"root",component:"Column",children:["n","flow","diff","quiz","events","board","days","status","note","count"]},
    {id:"n",component:"NumberInput",label:"N",value:{"@path":"/order/n"}},
    {id:"flow",component:"Step",title:"Example",steps:[["First","Read",[["X",1,true]]],["Then","Double",[["X",2]]]]},
    {id:"diff",component:"Compare",title:"Offers",options:["A","B"],rows:[["Fee",[0.1,0.4]],["Mix",[false,0]],["Same",[true,true]]]},
    {id:"quiz",component:"KnowledgeCheck",question:"Which?",options:[["hit","Hit","Right"],["miss","Miss","Wrong"]],correctId:"hit",hint:"Try",explanation:"Long"},
    {id:"events",component:"Timeline",title:"Journey",items:[{time:"09",title:"Board train",text:"First"}]},
    {id:"board",component:"Board",title:"Tasks",columns:[{title:"Open",items:["A","B"]},{title:"Done",items:[]}]},
    {id:"days",component:"Calendar",title:"Month",month:"2026-12",events:[{date:"2026-12-02",title:"Talk"},{date:"2026-12-03",title:"Review"}]},
    {id:"status",component:"Badge",text:"Ready",tone:"good"},
    {id:"note",component:"Callout",title:"Notice",text:"Careful",tone:"warn"},
    {id:"count",component:"Progress",title:"Done",value:{"@path":"/order/n"},max:4},
  ];
  const source=JSON.stringify([{version:"1.0",createSurface:{surfaceId,components}}]);
  const saved={source,dataModel:{$order:{n:3}}};
  const before=inspect(project(saved).components,"$order/n");
  assert.equal(before.progress!.note,"75%");
  const changed=changeEvents(saved,"quiz",action("choice2").events);
  const after=inspect(project(persist(changeEvents(changed,"quiz",action("check").events))).components,"$order/n");
  assert.deepEqual(after.feedback,["Miss","Not quite. Try again.","Wrong"]);
  assert.deepEqual(after.dates,[["2026-12-02","Talk"],["2026-12-03","Review"]]);
  assert.deepEqual(inlineMessages(fence("openui-lang",source)),[]);
  assert.throws(()=>paneCommand(fence("openui-pane",'["work","New"]\n'+source),"turn","a2ui"),/not native JSON/);
});

for(const protocol of ["openui","a2ui"] as const){
  test(protocol+" old chat: replay, mixed comparisons, date filtering, accessible counts and event-locked answers",()=>{
    const [chat]=inlineMessages(fence("openui-lang",source));
    let view=projectInline({source:chat.source,protocol});
    const before=inspect(view.components);
    const old=projectInline({source,protocol,dataModel:{$n:3}});
    assert.equal(inspect(old.components).progress!.note,"100%");
    assert.throws(()=>projectInline({source,protocol,dataModel:{}}),/State does not match/);
    const now=()=>inspect(view.components);
    function edit(componentId:string,value:Json,prop="value"){
      view=projectInline({source,protocol,dataModel:view.dataModel,edit:{componentId,prop,value}});
    }
    function press(target:string){
      view=projectInline({source,protocol,dataModel:view.dataModel,edit:action(target)});
    }
    const flow=before.get("flow").props;
    const frames=playFrames(flow.initial as Record<string,Json>,flow.next);
    assert.equal(frames.length,2);
    assert.deepEqual(before.values("flow",frames[0].state),["**First**","Read","→ **X: 1**"]);
    assert.deepEqual(before.values("flow",frames[1].state),["**Then**","Double","X: 2"]);
    for(const position of [1,0]){
      edit("flow",{position},"playback");
      assert.deepEqual(now().get("flow").props.playback,{position});
    }
    assert.deepEqual(before.rows,[["Fee",0.1,0.4],["Δ","",0.3],["Mix",false,0]]);
    assert.equal(before.shared,true);
    edit(before.base.id,"B");
    edit(before.diff.id,true);
    assert.deepEqual(now().rows,[["Fee",0.1,0.4],["Δ",-0.3,""],["Mix",false,0]]);
    assert.equal(now().shared,false);
    edit(before.diff.id,false);
    assert.equal(now().shared,true);
    assert.deepEqual(before.dates,[["2026-12-02","Talk"],["2026-12-03","Review"]]);
    edit(before.day.id,"2026-12-03");
    assert.deepEqual(now().dates,[["2026-12-03","Review"]]);
    edit(before.day.id,"All dates");
    assert.deepEqual(now().dates,before.dates);
    assert.deepEqual(before.progress,{title:"Done",value:3,max:4,note:"75%"});
    edit("n",3);
    assert.equal(now().progress!.note,"100%");
    assert.throws(()=>edit("quiz",{answer:1,checked:1,hint:0},"values"),/only events/);
    assert.throws(()=>press("check"),/Select/);
    press("hint");assert.deepEqual(now().feedback,["Try"]);
    press("choice2");press("check");
    assert.deepEqual(now().feedback,["Miss","Try","Not quite. Try again.","Wrong"]);
    assert.throws(()=>press("choice1"),/Retry/);
    press("retry");assert.deepEqual(now().feedback,[]);
    press("choice1");press("check");assert.deepEqual(now().feedback,["Hit","Correct","Right","Long"]);
  });

  test(protocol+" old pane loads at the saved revision and preserves all generated bindings through restart and sibling patches",async t=>{
    const dir=await mkdtemp(join(tmpdir(),"wave-b-"));
    t.after(()=>rm(dir,{recursive:true,force:true}));
    const record={agentId,surfaceId,title:"Stored",revision:7,presentation:"pane",drafts:[],updatedAt:"2026-01-01",deleted:false,
      source,dataModel:{$n:1},runtime:protocol==="a2ui"?{kind:"a2ui",compiler:1,surfaceId}:undefined};
    await writeFile(join(dir,sha256(agentId)+".json"),JSON.stringify({agentId,schemaVersion:1,surfaces:[record],operations:[]}));
    const repo=()=>new SurfaceRepository(dir);
    const original=await repo().get(agentId,surfaceId);
    assert.equal(original.surface?.revision,7,original.error);
    const before=inspect(original.surface!.components);
    assert.equal(before.progress!.note,"50%");
    const edits=[action("choice1"),action("check"),{componentId:"flow",prop:"playback",value:{position:1}},
      {componentId:before.base.id,prop:"value",value:"B"},{componentId:before.diff.id,prop:"value",value:true},
      {componentId:before.day.id,prop:"value",value:"2026-12-02"}];
    for(const [i,edit] of edits.entries()){
      const result=await repo().edit({agentId,surfaceId,expectedRevision:7+i,operationId:"edit"+i,...edit});
      assert.equal(result.surface?.revision,8+i,result.error);
    }
    const updated=await repo().mutate(agentId,{operation:"update",surfaceId,expectedRevision:13,operationId:"patch",source:'n=NumberInput("Count",$n)'});
    assert.equal(updated.surface?.revision,14,updated.error);
    const reopened=await repo().get(agentId,surfaceId);
    assert.equal(reopened.surface?.revision,14,reopened.error);
    const after=inspect(reopened.surface!.components);
    const ids=(view:Component[])=>view.map(c=>[c.id,c.binding]);
    assert.deepEqual(ids(reopened.surface!.components),ids(original.surface!.components));
    assert.deepEqual(after.feedback,["Hit","Correct","Right","Long"]);
    assert.deepEqual(after.get("flow").props.playback,{position:1});
    assert.equal(after.base.props.value,"B");
    assert.equal(after.shared,false);
    assert.deepEqual(after.dates,[["2026-12-02","Talk"]]);
    assert.equal((await repo().read(agentId,surfaceId,["quiz"]))?.source,source.split("\n")[4]);
  });

  test(protocol+" limits: one step, full comparison, optional rows and nested live metrics",()=>{
    const options=["a","b","c","d","e","f"];
    const rows=Array.from({length:100},(_,i)=>[String(i),[0,1,2,3,4,5]]);
    const single=projectInline({protocol,source:'Step("One",[["Read","@name",[]]])'}).components[0].props;
    assert.equal(playFrames(single.initial as Record<string,Json>,single.next).length,1);
    const comparison=projectInline({protocol,source:'Compare("Long",'+JSON.stringify(options)+','+JSON.stringify(rows)+',5)'});
    const map=new Map(comparison.components.map(c=>[c.id,c]));
    const data=comparison.components.filter(c=>c.type==="Table").flatMap(c=>linkedDisplay(c,map)!.props.rows as Json[][]);
    assert.equal(data.length,200);
    assert.deepEqual(data.at(-1),["Δ",-5,-4,-3,-2,-1,""]);
    const empty=projectInline({protocol,source:'Calendar("Empty","2026-12",[])'});
    assert.match(String(empty.components[1].props.text),/No events/);
    const nested='$s={n:1}\nScene("Count",$s,{n:[0,3]},[Badge("Open","info"),Callout("Read","Ready","good"),Progress("Count","@n",3)],"live",[{on:"action",label:"Add",target:"add",set:{n:["+","@n",1]}}])';
    const p=applyProgram(undefined,nested,protocol==="a2ui"?surfaceId:undefined);
    const {components}=project(persist(changeEvents(p,"root",[{on:"action",target:"add"}])));
    assert.deepEqual(components.slice(1).map(c=>c.type),["Metric","Metric","Metric"]);
    assert.equal(linkedDisplay(components[3],new Map(),undefined,{n:2})?.props.note,"67%");
  });
}
