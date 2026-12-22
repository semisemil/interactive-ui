import assert from "node:assert/strict";
import test,{type TestContext} from "node:test";
import {mkdtemp,rm,writeFile} from "node:fs/promises";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {act,createElement as h} from "react";
import type {PluginServerContext} from "@getpaseo/plugin/server";
import contribute from "../index.server.ts";
import {loadClient,renderer} from "./render-client.ts";
import {projectInline} from "../server/inline.ts";
import {buildHint} from "../server/session.ts";
import {paneCommand} from "../server/declarative.ts";
import {SurfaceRepository} from "../server/repository.ts";
import {sha256} from "../server/identity.ts";
import {catalogKey,checkAuthoring,retiredCall} from "../shared/authoring-source.ts";
import {disabledCall,usageComponents} from "../shared/component-usage.ts";
import {linkedDisplay} from "../shared/links.ts";
import {catalogGroups,catalogHelp,schemas} from "../shared/catalog.ts";
import {gallery} from "../shared/gallery.ts";
import {applyProgram,patchState,persist,project,readDeclarations} from "../shared/engine.ts";
import {BATCH_SUBMIT_ID,rankChoices,submissionMessage,type ChoiceOption,type Criterion} from "../shared/choices.ts";
import type {Component,EditInput,Result,SurfaceView} from "../shared/surface.ts";

const retired=["Calculator","CacheCost","CardPreview","Comparison","RichText","InlineExploration","AnnotatedVisual",
  "Step","Compare","KnowledgeCheck","Timeline","Board","Calendar","Badge","Callout","Progress",
  "WeightedChoice","ChoiceForm","Form","QuickQuestions","Todo","Plan","Schedule"];
const weights={speed:3,cost:1};
const criteria='[["speed","Speed",3],["cost","Cost",1]]';
const options='[["a","Fast","One hour",[5,1]],["b","Cheap","Two hours",[1,5]]]';
const guided='GuidedChoice("Route",'+options+',{criteria:'+criteria+',basis:"Measured"})';
const old=[
  '$pick=""','$other=""','$tasks=[["a","Verify"]]','$dates=[["b","Inspect","2026-12-08","open"]]','$events=[["c","Talk","2026-12-09"]]',
  'route=WeightedChoice("Route",'+criteria+','+options+',"Measured")',
  'seat=ChoiceForm("Seat",["Left","Right"],$pick)','meal=Form("Meal",["Soup","Rice"],$other)',
  'more=QuickQuestions(["When?","Why?"])','tasks=Todo("Checks",$tasks)','dates=Plan("Orders",$dates)',
  'events=Schedule("Visits","2026-12",$events)','Column([route,seat,meal,more,tasks,dates,events])',
].join("\n");
const select='$a={}\nseat=InputForm("Ticket",[["seat","Seat","select",true,["Left","Right"]]],$a)';
const current=[select,'route='+guided,'more=Button(["When?","Why?"])','Column([route,seat,more])'].join("\n");
const records='$list=[["a","Wall","2026-12-08","Wet"],["b","Roof","2026-12-09","Dry",true]]\n'+
  'Table("Samples",{edit:["date","status","done"],statuses:["Wet","Dry"]},$list)';
const agentId="wave-c",surfaceId="orders",key={agentId,surfaceId};
const pane=(body:string)=>"```openui-pane\n"+body+"\n```";
const props=(components:Component[],id:string)=>components.find(c=>c.id===id)!.props;
function ok(result:Result){assert.ok(result.ok,result.error);assert.ok(result.surface);return result.surface;}
async function book(t:TestContext){
  const dir=await mkdtemp(join(tmpdir(),"wave-c-"));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  return {file:join(dir,sha256(agentId)+".json"),repo:()=>new SurfaceRepository(dir)};
}

test("catalog v3 excludes retired names from prompts, gallery, usage list and registered tools",async t=>{
  const hooks=new Map<string,(args:unknown)=>Promise<any>>();
  t.after(contribute({
    registerSettings:()=>({read:async()=>({status:"ready",values:{defaultMode:"panels",defaultProtocol:"openui",disabledComponents:retired}})}),
    addHook:(name:string,hook:(args:unknown)=>Promise<any>)=>hooks.set(name,hook),handle:()=>{},
  } as unknown as PluginServerContext));
  const {metadata}=await hooks.get("agent.create.before")!({request:{config:{},metadata:{}}});
  assert.equal(metadata[catalogKey],3);
  const {tools,appendSystemPrompt}=await hooks.get("agent.open.before")!({request:{agentId,purpose:"interactive",background:false,labels:{},metadata,tools:[]}});
  const tool=(name:string)=>tools.find((t:{name:string})=>t.name==="interactive_ui_"+name);
  const names=new RegExp("\\b("+retired.join("|")+")\\b");
  for(const value of [buildHint(true),buildHint(false),buildHint(false,true,[],[]),...appendSystemPrompt,catalogHelp(),...usageComponents,
    ...Object.keys(schemas),...gallery.map(item=>item.source)])assert.doesNotMatch(value,names);
  for(const group of ["full",...catalogGroups.split(",")]){
    const result=await tool("catalog").execute({group});
    assert.ok(!result.isError);assert.doesNotMatch(result.text,names);
  }
  for(const name of retired){
    const source='Column([Text("safe"),'+name+'()])';
    assert.equal(retiredCall(source,3),name);
    assert.throws(()=>checkAuthoring(source),/disabled for new authoring/);
    assert.throws(()=>paneCommand(pane('["id","new"]\n'+source),"turn"),/disabled for new authoring/);
    const result=await tool("render").execute({operation:"create",surfaceId,title:"New",operationId:"new",source},{agent:{id:agentId}});
    assert.equal(result.isError,true);assert.match(result.text,/disabled for new authoring/);
    const nested='row=Column(['+name+' // hi (\n("Tasks",$x)])';
    assert.equal(retiredCall(nested),name);
    assert.equal(retiredCall(name+' // hi\n("Tasks",$x)'),name);
    assert.equal(retiredCall('row='+name+' # hi\n("Tasks",$x)\nColumn([row])'),name);
    for(const operation of ["create","update"]){
      const patch=operation==="create"?nested+"\nColumn([row])":nested;
      assert.throws(()=>paneCommand(pane('["id",'+(operation==="create"?'"new"':1)+']\n'+patch),"turn"),/disabled for new authoring/);
      const blocked=await tool("render").execute({operation,surfaceId,title:"New",operationId:"new",source:patch},{agent:{id:agentId}});
      assert.equal(blocked.isError,true);assert.match(blocked.text,/disabled for new authoring/);
    }
  }
  for(const version of [1,2])assert.equal(retiredCall(old,version),undefined);
  assert.equal(retiredCall('Text("Form()") // Plan()'),undefined);
  assert.equal(retiredCall('Step()',2),"Step");
  assert.equal(retiredCall('Calculator()',1),"Calculator");
});

test("component filters use submitted nodes, not labels, comments, or references to stored declarations",()=>{
  for(const name of usageComponents)
    assert.equal(disabledCall('a=Column(['+name+' // comment\n ()])\nColumn([a])',[name]),name);
  assert.equal(disabledCall('Text("Table()") // Table()',['Table']),undefined);
  assert.equal(disabledCall('a=Table // hi\n("Tasks",$x)\nColumn([a])',["Table"]),"Table");
  assert.throws(()=>checkAuthoring('$x=[]\nColumn([Todo // hi\n("T",$x),Table("X","A"],[["X"]]),Text("ok")])'),/Todo/);
  assert.doesNotThrow(()=>checkAuthoring("Column([saved,Text(\"Todo()\")]) // Todo()"));
  assert.throws(()=>checkAuthoring('Column([RenderError // internal\n("Table")])'),/RenderError/);
});

for(const legacy of [false,true])test("native cell edits never publish an overlapping "+(legacy?"ChoiceForm":"InputForm")+" draft",async t=>{
  const {repo}=await book(t);
  const list=["a","b"].map(id=>({id,text:id,status:"open",...(legacy?{date:"2026-12-01"}:{})}));
  const path={"@path":"/list"};
  const form=legacy?{component:"ChoiceForm",options:["open","private"],selected:{"@path":"/list/0/status"}}:
    {component:"InputForm",fields:[["id","ID"],["text","Text"],["status","Status"]],answers:{"@path":"/list/0"}};
  const table=legacy?{component:"Plan",items:path}:{component:"Table",columns:{edit:["status"]},rows:path};
  const source=JSON.stringify([{version:"1.0",createSurface:{surfaceId,dataModel:{list},components:[
    {id:"root",component:"Column",children:["f","t"]},{id:"f",title:"Question",...form},{id:"t",title:"Rows",...table},
  ]}}]);
  ok(await repo().mutate(agentId,{operation:"create",operationId:"new",surfaceId,title:"Overlap",source},"a2ui"));
  const prop=legacy?"selected":"answers",value=legacy?"private":{...list[0],status:"private"};
  ok(await repo().edit({...key,componentId:"f",prop,value,operationId:"draft",expectedRevision:1}));
  const edit={...key,componentId:"t",prop:"items",itemId:"b",field:"status",value:"done"};
  const after=ok(await repo().edit({...edit,operationId:"second",expectedRevision:2}));
  assert.deepEqual(props(after.components,"f")[prop],value);
  assert.deepEqual(after.conflicts,[]);
  const read=async()=>JSON.parse((await repo().read(agentId,surfaceId,["list"]))!.source)[0].createSurface.dataModel.list;
  assert.deepEqual(await read(),[list[0],{...list[1],status:"done"}]);
  assert.equal((await repo().edit({...edit,itemId:"a",value:"private",operationId:"overlap",expectedRevision:3})).ok,false);
  ok(await repo().history({...key,direction:"undo",operationId:"undo",expectedRevision:3}));
  assert.deepEqual(await read(),list);
  ok(await repo().history({...key,direction:"redo",operationId:"redo",expectedRevision:4}));
  assert.deepEqual(await read(),[list[0],{...list[1],status:"done"}]);
});

for(const protocol of ["openui","a2ui"] as const){
  const create=(source:string)=>applyProgram(undefined,source,protocol==="a2ui"?surfaceId:undefined);
  test(protocol+" historical scalar to structured form history is reversible at the same ID",async t=>{
    const {repo}=await book(t);
    const old='$s="A"\nf=ChoiceForm("Plan",["A","B"],$s)\nColumn([f])';
    const before=ok(await repo().mutate(agentId,{operation:"create",surfaceId,operationId:"new",title:"Plan",source:old},protocol));
    const patch=paneCommand(pane('["orders",1]\n$a={}\nf=InputForm("Plan",[["p","Plan","select",["A","B"]]],$a)'),"replace",protocol)!;
    const after=ok(await repo().mutate(agentId,patch));
    assert.deepEqual(props(after.components,"f").answers,{});
    assert.ok(after.history?.highlight.includes("f"));
    assert.deepEqual(ok(await repo().history({...key,direction:"undo",operationId:"undo",expectedRevision:2})).components,before.components);
    assert.deepEqual(ok(await repo().history({...key,direction:"redo",operationId:"redo",expectedRevision:3})).components,after.components);
  });

  test(protocol+" pre-expansion inline snapshots restore details on display and promotion, never missing authored keys",async t=>{
    const {repo}=await book(t);
    const source='InlineExploration("Talk",[["Why","S","D"]])';
    const initial=projectInline({source,protocol});
    assert.ok(Object.keys(initial.dataModel).some(k=>k.startsWith("$iui_details-")));
    assert.deepEqual(projectInline({source,protocol,dataModel:{}}),initial);
    const promoted=ok(await repo().promote({agentId,operationId:"old",source,dataModel:{}},protocol));
    assert.deepEqual(promoted.components,initial.components);
    const authored='$x=1\nColumn([NumberInput("N",$x),'+source+'])';
    assert.throws(()=>projectInline({source:authored,protocol,dataModel:{}}),/State does not match/);
    assert.equal((await repo().promote({agentId,operationId:"missing",source:authored,dataModel:{}},protocol)).ok,false);
  });

  test(protocol+" editable Table RPCs require stable cell IDs even when given valid replacement rows",async t=>{
    const {repo}=await book(t);
    const initial=ok(await repo().mutate(agentId,{operation:"create",surfaceId,title:"Rows",source:records,operationId:"new"},protocol));
    for(const [i,value] of [[],[{id:"c",text:"Other",date:"2026-12-01",status:"Wet",done:false}]].entries()){
      const edit={componentId:"root",prop:"items",value};
      assert.throws(()=>projectInline({source:records,protocol,edit}),/item/i);
      assert.equal((await repo().edit({...key,...edit,expectedRevision:1,operationId:"replace"+i})).ok,false);
    }
    assert.deepEqual(ok(await repo().get(agentId,surfaceId)),initial);
  });

  test(protocol+" internal leaf recovery preserves siblings and names the failed component without accepting authored placeholders",async t=>{
    const {repo}=await book(t);
    const source='Column([Text("ok"),Table("Bad",["A"],[[1,2]])])';
    const {components}=projectInline({source,protocol});
    assert.deepEqual(components.map(c=>c.type),["Column","Text","RenderError"]);
    assert.equal(components[1].props.text,"ok");
    assert.equal(components[2].props.failedComponent,"Table");
    ok(await repo().mutate(agentId,{operation:"create",surfaceId,title:"Partial",operationId:"new",source},protocol));
    assert.deepEqual(ok(await repo().get(agentId,surfaceId)).components,components);
    assert.throws(()=>projectInline({source:'Column([Text("ok"),RenderError("Table")])',protocol}),/RenderError/);
    assert.throws(()=>projectInline({source:'Column([RenderError("Table"),Table("X","A"],[["X"]]),Text("ok")])',protocol}),/RenderError/);
    assert.throws(()=>create('RenderError("Table")'),/RenderError/);
  });

  test(protocol+" split calls compile live formulas and Play bindings despite parentheses in comments",()=>{
    const source='$x=3\n$y=["*",$x,2]\nn=NumberInput("N",$x)\nColumn([n,Metric // hi\n("Double",$y)])';
    const view=projectInline({source,protocol,edit:{componentId:"n",prop:"value",value:4}});
    assert.equal(linkedDisplay(view.components[2],new Map(view.components.map(c=>[c.id,c])))?.props.value,8);
    const play='Column([Play // hi (\n("Count",{x:0},{x:1},[Metric("X","@x")])])';
    assert.deepEqual(project(create(play)),project(create(play.replace(" // hi (\n",""))));
    const root='Play // hi\n("Count",{x:0},{x:1})';
    assert.deepEqual(project(create(root)),project(create('Play("Count",{x:0},{x:1})')));
  });

  test(protocol+" literal and resolved Text enforce the same length limit",()=>{
    for(const formula of [false,true]){
      const source=(n:number)=>'Text('+(formula?'["if",1,"'+"a".repeat(n)+'","no"]':'"'+"a".repeat(n)+'"')+')';
      assert.doesNotThrow(()=>create(source(12000)));
      assert.throws(()=>create(source(12001)),/12000/);
    }
  });

  test(protocol+" aliased editable columns preserve short rows and default done before a later batch edit",()=>{
    const source='$rows=[["a","A"]]\nopts={edit:["done"]}\ncolumns=opts\nTable("Tasks",columns,$rows)';
    const program=create(source);
    assert.equal(readDeclarations(program,["rows"]).source,'$rows=[["a","A"]]');
    const updated=patchState(program,[{state:"rows",op:"add",item:{id:"b",text:"B"}},{state:"rows",itemId:"b",field:"done",value:true}]);
    assert.equal(readDeclarations(updated,["rows"]).source,'$rows=[["a","A"],["b","B",true]]');
    assert.deepEqual(project(create(readDeclarations(updated).source)),project(updated));
  });
  test(protocol+" historical chat and stored pane: IDs, scalar drafts, edits, field patch, history and restart",async t=>{
    const {file,repo}=await book(t);
    const chat=projectInline({source:old,protocol});
    assert.deepEqual(chat.components.map(c=>c.type),["Column","GuidedChoice","InputForm","InputForm","Button","Todo","Plan","Schedule"]);
    const edit={componentId:"tasks",prop:"items",itemId:"a",field:"done",value:true};
    const live=projectInline({source:old,protocol,dataModel:chat.dataModel,edit});
    assert.deepEqual(live.dataModel.$tasks,[{id:"a",text:"Verify",done:true}]);
    const selections={route:{optionId:"b",weights},more:{promptIndices:[1]}};
    const stored={...key,title:"Orders",source:old,dataModel:chat.dataModel,presentation:"pane",deleted:false,
      revision:7,updatedAt:"2026-12-20",selections,drafts:[{componentId:"seat",target:"$pick",prop:"selected",value:"Left",baseValue:"",version:6,conflict:false}],
      runtime:protocol==="a2ui"?{kind:"a2ui",compiler:1,surfaceId}:undefined};
    await writeFile(file,JSON.stringify({schemaVersion:1,agentId,surfaces:[stored],operations:[]}));
    const saved=ok(await repo().get(agentId,surfaceId));
    assert.deepEqual(saved.selections,selections);
    assert.equal(props(saved.components,"seat").selected,"Left");
    ok(await repo().edit({...key,expectedRevision:7,operationId:"meal",componentId:"meal",prop:"selected",value:"Rice"}));
    ok(await repo().edit({...key,expectedRevision:8,operationId:"tick",...edit}));
    const patch=paneCommand(pane('["orders",9,["dates","b","status","done"],["events","c","date","2026-12-12"]]'),"dates",protocol)!;
    const after=ok(await repo().mutate(agentId,patch));
    assert.deepEqual(after.history!.entries.flatMap(e=>e.diffs).filter(d=>["dates","events"].includes(d.componentId)).map(d=>d.label),["Inspect / status","Talk / date"]);
    const undo=ok(await repo().history({...key,operationId:"undo",expectedRevision:10,direction:"undo"}));
    assert.deepEqual(props(undo.components,"events").items,chat.dataModel.$events);
    assert.deepEqual(props(undo.components,"tasks").items,live.dataModel.$tasks);
    const redo=ok(await repo().history({...key,operationId:"redo",expectedRevision:11,direction:"redo"}));
    assert.deepEqual(redo.components,after.components);
    const read=async()=> (await repo().read(agentId,surfaceId,["pick","other"]))!.source;
    assert.equal(await read(),'$pick=""\n$other=""');
    const input={...key,componentId:BATCH_SUBMIT_ID,expectedRevision:12,answers:{route:{optionId:"b",weights}},promptIndices:[1]};
    const preview=await repo().submit({...input,operationId:"preview",destination:"composer"},async()=>assert.fail());
    assert.equal(preview.message,"Route: Cheap.\n\nSeat: Left\n\nMeal: Rice\n\nWhy?");
    assert.equal(await read(),'$pick=""\n$other=""');
    ok(await repo().submit({...input,operationId:"send"},async text=>assert.equal(text,preview.message)));
    assert.equal(await read(),'$pick="Left"\n$other="Rice"');
    assert.deepEqual(ok(await repo().get(agentId,surfaceId)).components,redo.components);
  });

  test(protocol+" scoring, incomplete evidence, ties, zero, manual choice, single and combined follow-ups",()=>{
    const view=project(create(current));
    const ranked=props(view.components,"route");
    const rank=(w:typeof weights)=>rankChoices(ranked.options as ChoiceOption[],ranked.criteria as Criterion[],w);
    assert.deepEqual(rank(weights),{scores:[4,2],leaders:["a"]});
    assert.deepEqual(rank({speed:1,cost:1}).leaders,["a","b"]);
    assert.deepEqual(rank({speed:0,cost:0}),{scores:[],leaders:[]});
    assert.throws(()=>submissionMessage(view.components,BATCH_SUBMIT_ID,{answers:{route:{weights}}}),/Choose/);
    for(const variant of [guided.replace("Measured","  "),guided.replace("[5,1]","[5]"),guided.replace(",[1,5]","")]){
      const plain=project(create(variant)).components;
      assert.equal(plain[0].props.fallback,true);
      assert.equal(plain[0].props.criteria,undefined);
      assert.equal(submissionMessage(plain,"root",{optionId:"a"}),"Route: Fast.");
      assert.throws(()=>submissionMessage(plain,"root",{optionId:"a",weights}),/Unexpected/);
    }
    for(const source of ['Button(["Why?"])','Button(["Why?","When?"])','QuickQuestions(["Why?"])']){
      const buttons=project(create(source)).components;
      assert.equal(submissionMessage(buttons,"root",{promptIndex:0}),"Why?");
      assert.throws(()=>submissionMessage(buttons,"root",{promptIndex:2}),/visible/);
    }
    const source=current.replace("Column([route,seat,more])",'submit=Button("Send",["route","seat","more"])\nColumn([route,seat,more,submit])');
    const ready=projectInline({protocol,source,edit:{componentId:"seat",prop:"answers",value:{seat:"Right"}}});
    assert.equal(submissionMessage(ready.components,"submit",{answers:{route:{optionId:"b",weights:{speed:0,cost:0}}},promptIndices:[1,0]}),
      "Route: Cheap.\nSpeed: 0\nCost: 0\n\nTicket\nSeat: Right\n\nWhen?\nWhy?");
    assert.throws(()=>submissionMessage(ready.components,"more",{promptIndex:0}),/shared/);
  });

  test(protocol+" private single-select conflict, resolve and delayed acknowledgement only publishes the matching version",async t=>{
    const {repo}=await book(t);
    const db=repo();
    const source=select+'\nColumn([seat])';
    ok(await db.mutate(agentId,{operation:"create",surfaceId,title:"Ticket",operationId:"new",source},protocol));
    const pick=(expectedRevision:number,seat:string,resolve?:"user"|"server")=>db.edit({...key,componentId:"seat",prop:"answers",
      value:{seat},expectedRevision,operationId:"pick"+expectedRevision,resolve});
    ok(await pick(1,"Left"));
    const change=ok(await db.mutate(agentId,{operation:"update",surfaceId,operationId:"change",expectedRevision:2,source:'$a={seat:"Right"}'},protocol));
    assert.deepEqual(change.conflicts[0].value,{seat:"Left"});
    for(const resolve of ["server","user"] as const){
      const wrong=await db.edit({...key,componentId:"seat",prop:"WRONG",expectedRevision:3,operationId:"wrong-"+resolve,resolve,value:{}});
      assert.equal(wrong.ok,false);
      assert.deepEqual(ok(await db.get(agentId,surfaceId)).conflicts,change.conflicts);
    }
    const submit={...key,componentId:"seat"};
    assert.equal((await db.submit({...submit,operationId:"blocked",expectedRevision:3},async()=>assert.fail())).ok,false);
    ok(await pick(3,"Left","user"));
    const published=async()=> (await repo().read(agentId,surfaceId,["a"]))!.source;
    assert.equal(await published(),'$a={"seat":"Right"}');
    const delivered=ok(await db.submit({...submit,operationId:"send",expectedRevision:4},async message=>{
      assert.equal(message,"Ticket\nSeat: Left");
      ok(await pick(4,"Right"));
      ok(await pick(5,"Left"));
    }));
    assert.equal(delivered.revision,6);
    assert.equal(await published(),'$a={"seat":"Right"}');
    ok(await db.submit({...submit,operationId:"again",expectedRevision:6},async()=>{}));
    assert.equal(await published(),'$a={"seat":"Left"}');
  });

  test(protocol+" editable records preserve compact order, validate columns and cannot grant Scene access",()=>{
    const program=create(records);
    const updated=persist(patchState(program,[{state:"list",itemId:"a",field:"done",value:true}]));
    assert.match(readDeclarations(updated).source,/\["a","Wall","2026-12-08","Wet",true\]/);
    assert.deepEqual(project(create(readDeclarations(updated).source)),project(updated));
    for(const invalid of [records.replace('"Wet"','"Bad"'),records.replace("2026-12-08","2026-02-30"),records.replace('"b"','"a"'),
      records.replace('"status","done"','"date","done"'),records.replace('"Wet"]','"Wet",1]')])assert.throws(()=>create(invalid));
    const scene='s=Scene("Local",$s,{x:[0,2]},[Text("Safe")],"live",[{on:"action",target:"reset",label:"Reset",set:{x:0}}])';
    const source='$s={x:1}\n'+scene+'\n'+records.replace('Table(','rows=Table(')+'\nColumn([s,rows])';
    assert.throws(()=>projectInline({source,protocol,edit:{componentId:"s",prop:"values",value:{x:2}}}),/only events/);
    assert.throws(()=>projectInline({source,protocol,edit:{componentId:"s",prop:"values",itemId:"a",field:"done",value:true}}),/item/);
    assert.throws(()=>patchState(create(source),[{state:"s",itemId:"x",field:"text",value:"bad"}]),/item state/);
    const privateRead='$s={x:1}\n'+scene.replace('Text("Safe")','Text($a)')+'\n'+current.replace('Column([route','Column([s,route');
    assert.throws(()=>create(privateRead),/private form/i);
  });
}

test("an ancestor list patch cannot replace a detached native rule binding",()=>{
  const source=JSON.stringify([{version:"1.0",createSurface:{surfaceId,dataModel:{list:[{id:"a",status:{x:1}},{id:"b",status:{x:2}}]},
    components:[{id:"root",component:"Text",text:"Hidden"},{id:"s",component:"Scene",values:{"@path":"/list/0/status"},mode:"live",
      title:"Counter",ranges:{x:[0,2]},children:["v"],rules:[{on:"action",target:"reset",label:"Reset",set:{x:0}}]},
      {id:"v",component:"Metric",title:"X",value:"@x"}]}}]);
  const saved=persist(applyProgram(undefined,source));
  assert.throws(()=>patchState(saved,[{state:"list",itemId:"a",field:"status",value:{x:2}}]),/only events/);
  assert.throws(()=>patchState(saved,[{state:"list",op:"remove",itemId:"a"}]),/only events/);
  assert.deepEqual(patchState(saved,[{state:"list",itemId:"b",field:"status",value:"other"}]).dataModel.$list,
    [{id:"a",status:{x:1}},{id:"b",status:"other"}]);
});

// Exercise the client's actual retry logic against revision conflicts from disk.
// Only the host transport is substituted; the two writes use independent books.
for(const protocol of ["openui","a2ui"] as const){
  test(protocol+" stale form retry requires the original binding, question and field definition",async t=>{
    const {repo}=await book(t);
    const env=globalThis as typeof globalThis & {IS_REACT_ACT_ENVIRONMENT?:boolean};
    const prior=env.IS_REACT_ACT_ENVIRONMENT;
    env.IS_REACT_ACT_ENVIRONMENT=true;
    let update!:(event:{surface:SurfaceView})=>void;
    let replacement:string;
    const attempts:number[]=[];
    const edit=async(input:EditInput)=>{
      attempts.push(input.expectedRevision);
      if(attempts.length===1)ok(await repo().mutate(agentId,{operation:"update",surfaceId:input.surfaceId,source:replacement,
        expectedRevision:1,operationId:"replace-"+input.surfaceId},protocol));
      return repo().edit(input);
    };
    const host={
      defineTranslations:()=>({}),usePaseo:()=>({}),useSettings:()=>({status:"ready",values:{}}),
      useTranslation:()=>({locale:"en"}),useRpc:()=>edit,
      useSubscription:(_:unknown,__:unknown,receive:typeof update)=>{update=receive;return {status:"open"};},
    };
    const {useSurface}=loadClient(host,{Platform:{OS:"web"}},()=>{})("./client/surface-controller");
    let controller!:{change(input:{componentId:string;prop:string;value:{p:string}}):Promise<boolean>};
    function Probe({id}:{id:string}){controller=useSurface(protocol,agentId,id);return null;}
    let tree:ReturnType<typeof renderer.create>;
    t.after(async()=>{
      try{if(tree)await act(async()=>tree.unmount());}
      finally{if(prior===undefined)delete env.IS_REACT_ACT_ENVIRONMENT;else env.IS_REACT_ACT_ENVIRONMENT=prior;}
    });
    const form='f=InputForm("Food",[["p","Meal","select",["A","B"]]],$a)';
    const source='$a={}\n'+form+'\nnote=Text("Before")\nColumn([f,note])';
    for(const [i,patch] of [form.replace("Food","Seat"),form.replace("Meal","Place"),'$b={}\n'+form.replace("$a","$b"),
      '$b={}\n'+form.replace("$a","$b").replace("Food","Seat"),'note=Text("After")'].entries()){
      const id="question"+i;
      const initial=ok(await repo().mutate(agentId,{operation:"create",operationId:"new"+i,title:"Pick",surfaceId:id,source},protocol));
      await act(async()=>{tree?.unmount();tree=renderer.create(h(Probe,{id}));});
      await act(async()=>update({surface:initial}));
      replacement=patch;
      attempts.length=0;
      const allowed=patch.startsWith("note=");
      await act(async()=>assert.equal(await controller.change({componentId:"f",prop:"answers",value:{p:"A"}}),allowed));
      assert.deepEqual(attempts,allowed?[1,2]:[1]);
      assert.deepEqual(props(ok(await repo().get(agentId,id)).components,"f").answers,allowed?{p:"A"}:{});
    }
  });
}

for(const protocol of ["openui","a2ui"] as const)for(const legacy of [false,true]){
  test(protocol+(legacy?" stored":" current")+" record retries an independent cell once but never overwrites the same cell",async t=>{
    const {repo}=await book(t);
    const source=legacy?old:records;
    const itemId=legacy?"b":"a",state=legacy?"dates":"list",componentId=legacy?"dates":"root";
    const initial=ok(await repo().mutate(agentId,{operation:"create",operationId:"create",title:"Samples",surfaceId,source},protocol));
    const env=globalThis as typeof globalThis & {IS_REACT_ACT_ENVIRONMENT?:boolean};
    const prior=env.IS_REACT_ACT_ENVIRONMENT;
    env.IS_REACT_ACT_ENVIRONMENT=true;
    const attempts:number[]=[];
    let update!:(event:{surface:SurfaceView})=>void;
    const rpc={ "surface.edit":async(input:EditInput)=>{
      attempts.push(input.expectedRevision);
      if(attempts.length===1 || attempts.length===3){
        const independent=attempts.length===1;
        const field=independent?"date":"status",value=independent?"2026-12-24":legacy?"closed":"Wet";
        const row=JSON.stringify([state,itemId,field,value]);
        const patch=paneCommand(pane('["orders",'+input.expectedRevision+','+row+']'),"turn"+attempts.length,protocol)!;
        ok(await repo().mutate(agentId,patch));
      }
      return repo().edit(input);
    }};
    const host={
      defineTranslations:()=>({}),usePaseo:()=>({}),useSettings:()=>({status:"ready",values:{}}),
      useTranslation:()=>({locale:"en"}),useRpc:({name}:{name:keyof typeof rpc})=>rpc[name],
      useSubscription:(_:unknown,__:unknown,receive:typeof update)=>{update=receive;return {status:"open"};},
    };
    const {useSurface}=loadClient(host,{Platform:{OS:"web"}},()=>{})("./client/surface-controller");
    const edit={componentId,itemId,prop:"items",field:"status",value:legacy?"ready":"Dry"};
    let controller!:{change(input:typeof edit):Promise<boolean>};
    function Probe(){controller=useSurface(protocol+state,agentId,surfaceId);return null;}
    let tree:ReturnType<typeof renderer.create>;
    t.after(async()=>{
      try{if(tree)await act(async()=>tree.unmount());}
      finally{if(prior===undefined)delete env.IS_REACT_ACT_ENVIRONMENT;else env.IS_REACT_ACT_ENVIRONMENT=prior;}
    });
    await act(async()=>{tree=renderer.create(h(Probe));});
    await act(async()=>update({surface:initial}));
    await act(async()=>assert.equal(await controller.change(edit),true));
    const saved=ok(await repo().get(agentId,surfaceId));
    assert.deepEqual(attempts,[1,2]);
    const items=props(saved.components,componentId).items as {date:string;status:string}[];
    assert.equal(items[0].date,"2026-12-24");assert.equal(items[0].status,edit.value);
    await act(async()=>assert.equal(await controller.change(edit),false));
    assert.deepEqual(attempts,[1,2,3]);
    const undone=ok(await repo().history({...key,operationId:"undo",direction:"undo",expectedRevision:4}));
    assert.deepEqual(undone.components,saved.components);
  });
}
