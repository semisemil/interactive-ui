import assert from "node:assert/strict";
import { mkdtemp, rm, readdir, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { type TestContext } from "node:test";
import type { PluginSessionOpenRequest } from "@getpaseo/plugin/server";
import type { PluginServerContext } from "@getpaseo/plugin/server";

// Exercise the same entry points as existing OpenUI contracts, not a translator's internals.
import contribute from "../index.server.ts";
import { buildHint } from "../server/session.ts";
import { openUiTimeline, inlineMessages } from "../shared/inline.ts";
import { paneCommand } from "../server/declarative.ts";
import { SurfaceRepository } from "../server/repository.ts";
import { applyDisplay, project, changeValue, applyProgram, readDeclarations } from "../shared/engine.ts";
import { linkedDisplay } from "../shared/links.ts";
import { gallery } from "../shared/gallery.ts";
import { catalogId } from "../shared/a2ui.ts";
import { catalogGroups } from "../shared/catalog.ts";
import { disabledKey } from "../shared/component-usage.ts";
import { z } from "zod";

const request={purpose:"interactive",agentId:"session",background:false,labels:{},metadata:{},tools:[]} as unknown as PluginSessionOpenRequest;
const key="interactive-ui.protocol";
const surfaceId="plan";
const create={version:"1.0",createSurface:{surfaceId,catalogId}};
const data=(value:unknown,path="/")=>({version:"1.0",updateDataModel:{surfaceId,path,value}});
const components=(...items:unknown[])=>({version:"1.0",updateComponents:{surfaceId,components:items}});
const todo={id:"root",component:"Todo",title:"Tasks",items:{"@path":"/tasks"}};
const source=JSON.stringify([create,components(todo),data({tasks:[["a","Draft",false]]})]);
const openSource='$tasks=[["a","Draft",false]]\nroot=Table("Tasks",{edit:["done"]},$tasks)';
const changes={
  openui:'$tasks=[["a","Draft",true]]',
  a2ui:JSON.stringify([data([["a","Draft",true]],"/tasks")]),
};

async function repository(t:TestContext){
  const dir=await mkdtemp(join(tmpdir(),"a2ui-lifecycle-"));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  return new SurfaceRepository(dir);
}

test("real create/open hooks freeze the protocol and inject a matching catalog and usable chat example",async()=>{
  const callbacks=new Map<string,(args:unknown)=>Promise<any>>();
  let defaultProtocol="a2ui";
  const cleanup=contribute({
    registerSettings:()=>({read:async()=>({status:"ready",values:{defaultProtocol,defaultMode:"panels"}})}),
    addHook:(name:string,fn:(args:unknown)=>Promise<any>)=>callbacks.set(name,fn),
    handle(){},
  } as unknown as PluginServerContext);
  const createRequest=()=>callbacks.get("agent.create.before")!({request:{config:{},metadata:{}}});
  const open=async(metadata:Record<string,string>)=>callbacks.get("agent.open.before")!({request:{...request,metadata}});
  const created=await createRequest();
  assert.equal(created.metadata[key],"a2ui");
  assert.match((await open({})).appendSystemPrompt[0],/openui-lang/);
  defaultProtocol="openui";
  const json=await open(created.metadata);
  const legacy=await open((await createRequest()).metadata);
  assert.match(legacy.appendSystemPrompt[0],/openui-lang/);
  assert.deepEqual(json.appendSystemPrompt,legacy.appendSystemPrompt);
  const descriptions=json.tools.map((tool:{description:string})=>tool.description).join("\n");
  assert.doesNotMatch(descriptions,/A2UI/);
  assert.match(descriptions,/OpenUI/i);
  const catalog=json.tools.find((tool:{name:string})=>tool.name==="interactive_ui_catalog");
  assert.equal(catalog.description,"OpenUI groups; full=all.");
  assert.equal((await catalog.execute({})).text,catalogGroups);
  const index=(await catalog.execute({group:"unknown"})).text;
  assert.equal(index,catalogGroups);
  assert.ok(index.split(",").includes("explore"));
  assert.doesNotMatch(index,/\(/);
  const scoped=(await catalog.execute({group:"links,explore"})).text;
  assert.match(scoped,/Reveal\(/);
  assert.match(scoped,/Play\(/);
  assert.doesNotMatch(scoped,/Diagram\(/);
  const toolInput=(name:string)=>json.tools.find((tool:{name:string})=>tool.name==="interactive_ui_"+name).input;
  const render=toolInput("render");
  const advertised=render.toJSONSchema({target:"draft-7",io:"input"});
  assert.doesNotMatch(JSON.stringify(advertised),/\$ref/);
  assert.deepEqual(advertised.properties.stateEdits,{type:"array",items:{}});
  const update={operation:"update",surfaceId,operationId:"apply",expectedRevision:1,
    stateEdits:[{state:"tasks",op:"add",item:{id:"new",text:"A",done:false}},
      {state:"tasks",itemId:"new",field:"done",value:true},
      {state:"tasks",op:"remove",itemId:"a"},
      {state:"answers",value:{nested:[false,0,null]}}]};
  assert.deepEqual(z.fromJSONSchema(advertised).parse(update),update);
  assert.deepEqual(render.parse(update),update);
  for(const invalid of [{surfaceId:""},{operationId:""},{expectedRevision:1.5},{expectedRevision:0},
    {source:"a".repeat(61441)},{stateEdits:[]},{stateEdits:[{state:"!"}]},
    {stateEdits:[null]},{stateEdits:[{state:"tasks",op:"delete"}]},
    {stateEdits:[{state:"tasks",field:"invalid"}]},{stateEdits:[{state:"tasks",op:"add",item:[]}]},
    {stateEdits:[{state:"tasks",value:Infinity}]},{stateEdits:Array(33).fill({state:"tasks"})}])
    assert.equal(render.safeParse({...update,...invalid}).success,false);
  const read=toolInput("read");
  assert.deepEqual(read.parse({surfaceId,declarations:["tasks"]}),{surfaceId,declarations:["tasks"]});
  for(const declarations of [[],[""],["x".repeat(129)],Array(17).fill("id")])
    assert.equal(read.safeParse({surfaceId,declarations}).success,false);
  const examples=inlineMessages(json.appendSystemPrompt[0]);
  assert.equal(examples.length,1);
  const [example]=examples;
  const chat=project(applyDisplay(example.source,"inline"));
  assert.deepEqual(chat,project(applyDisplay(example.source)));
  assert.deepEqual(chat.components.map(c=>c.type),["Column","Slider","Text"]);
  const pane=paneCommand(json.appendSystemPrompt[0],"test","a2ui")!;
  assert.equal(pane.surfaceId,surfaceId);
  assert.deepEqual(project(applyDisplay(pane.source!,"inline")),project(applyDisplay(openSource)));
  cleanup();
});

test("reopening the same session reads current host proactive UI settings without freezing it at creation",async t=>{
  const callbacks=new Map<string,(args:unknown)=>Promise<any>>();
  const defaults={defaultMode:"panels",defaultProtocol:"openui"};
  let settings:{status:string;values?:typeof defaults & {proactiveUi?:unknown}}={status:"ready",values:{...defaults,proactiveUi:false}};
  t.after(contribute({
    registerSettings:()=>({read:async()=>settings}),
    addHook:(name:string,fn:(args:unknown)=>Promise<any>)=>callbacks.set(name,fn),
    handle(){},
  } as unknown as PluginServerContext));
  const {metadata}=await callbacks.get("agent.create.before")!({request:{config:{},metadata:{}}});
  assert.equal(Object.hasOwn(metadata,"interactive-ui.proactive"),false);
  const open=async()=> (await callbacks.get("agent.open.before")!({request:{...request,metadata}})).appendSystemPrompt[0];
  assert.equal(await open(),buildHint(false,false));
  settings={status:"ready",values:{...defaults,proactiveUi:true}};
  assert.equal(await open(),buildHint(false,true));
  settings={status:"ready",values:defaults};
  assert.equal(await open(),buildHint(false,true));
  settings={status:"ready",values:{...defaults,proactiveUi:"false"}};
  assert.equal(await open(),buildHint(false,true));
  settings={status:"error"};
  assert.equal(await open(),buildHint(false,true));
});

test("OpenUI rejects native messages; native A2UI accepts compact and native updates",async t=>{
  const repo=await repository(t);
  for(const original of ["openui","a2ui"] as const){
    const opposite=original==="openui"?"a2ui":"openui";
    const result=await repo.mutate(original,{operation:"create",surfaceId,title:"Tasks",operationId:"create",source:original==="openui"?openSource:source});
    assert.ok(result.ok,result.error);
    const edit={operation:"update" as const,surfaceId,expectedRevision:1};
    const switched=await repo.mutate(original,{...edit,operationId:"switched",source:changes[opposite]});
    if(original==="openui"){
      assert.equal(switched.ok,false);
      assert.match(switched.error!,/protocol/);
    }else{
      assert.ok(switched.ok,switched.error);
      assert.deepEqual(switched.surface?.components[0].props.items,[{id:"a",text:"Draft",done:true}]);
      edit.expectedRevision=2;
    }
    const pinned=await repo.mutate(original,{...edit,operationId:"pinned",source:changes[original]});
    assert.ok(pinned.ok,pinned.error);
    assert.equal(pinned.surface?.revision,edit.expectedRevision+1);
    assert.deepEqual(pinned.surface?.components[0].props.items,[{id:"a",text:"Draft",done:true}]);
  }
});

test("legacy code samples stay literal; promoted A2UI IDs and edited state survive read and patch",async t=>{
  const sample="```a2ui\n"+source+"\n```";
  assert.equal(openUiTimeline(sample,"complete","openui"),undefined);
  assert.equal(openUiTimeline(sample,"complete","a2ui"),undefined);
  assert.deepEqual(openUiTimeline('```openui-pane\n["plan","QA"]\n'+openSource+'\n```',"complete","a2ui"),{items:[]});
  const repo=await repository(t);
  const edited=changeValue(applyDisplay(source),"root","items",[{id:"a",text:"Edited",done:true}]);
  const result=await repo.promote({agentId:"agent",operationId:"copy",source,dataModel:edited.dataModel});
  assert.ok(result.ok,result.error);
  const id=result.surface!.surfaceId;
  const read=await repo.read("agent",id);
  assert.equal(JSON.parse(read!.source)[0].createSurface.surfaceId,id);
  assert.deepEqual(project(applyDisplay(read!.source)),project(edited));
  const patch=JSON.stringify([{version:"1.0",updateComponents:{surfaceId:id,components:[{...todo,title:"Changed"}]}}]);
  const updated=await repo.mutate("agent",{operation:"update",operationId:"patch",surfaceId:id,expectedRevision:1,source:patch});
  assert.ok(updated.ok,updated.error);
  assert.equal(updated.surface!.components[0].props.title,"Changed");
  assert.deepEqual(updated.surface!.components[0].props.items,[{id:"a",text:"Edited",done:true}]);
});

test("invalid messages, references and paths never replace a valid surface",()=>{
  const saved=applyDisplay(source);
  for(const patch of [
    [create],[{...data({}),version:"unsupported"}],[{...data({}),updateComponents:{surfaceId,components:[todo]}}],
    [components({...todo,component:"Unknown"})],[components(todo,todo)],
    [components({id:"root",component:"Row",children:["root"]})],
    [components({id:"root",component:"Column",children:["missing"]})],
    [data("unsafe","/__proto__/x")],[data("wrong","/tasks")],
    [{version:"1.0",updateDataModel:{surfaceId:"other",value:{}}}],
  ])assert.throws(()=>applyProgram(saved,JSON.stringify(patch)));
  assert.deepEqual(project(saved),project(applyDisplay(source)));
});

for(const mixed of [false,true])test("completed turn hooks execute only matching fences, retaining "+(mixed?"mixed":"field")+" edits through a session reopen",async t=>{
  const dir=await mkdtemp(join(tmpdir(),"a2ui-turn-"));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const home=process.env.PASEO_HOME;
  const callbacks=new Map<string,(args:unknown,context?:unknown)=>Promise<any>>();
  process.env.PASEO_HOME=dir;
  try{
    const cleanup=contribute({
      registerSettings:()=>({read:async()=>({status:"ready",values:{}})}),
      addHook:(name:string,fn:(args:unknown)=>Promise<any>)=>callbacks.set(name,fn),
      handle(){},
    } as unknown as PluginServerContext);
    t.after(cleanup);
  }finally{
    if(home===undefined)delete process.env.PASEO_HOME;
    else process.env.PASEO_HOME=home;
  }
  const rows:{kind:string}[]=[];
  const agent={id:request.agentId};
  const open=async(metadata:Record<string,unknown>)=>callbacks.get("agent.open.before")!({request:{...request,metadata}});
  async function turn(turnId:string,text:string){
    const timeline={
      refetch:async()=>({entries:[{turnId,item:{type:"assistant_message",text}}]}),
      append:async(item:{kind:string})=>rows.push(item),
    };
    await callbacks.get("agent.turn.after")!({agent,turnId,outcome:{kind:"completed"}},{paseo:{agents:{ref:()=>({timeline})}}});
  }
  const createPane='```a2ui-pane\n["plan","QA"]\n'+source+'\n```';
  const example='```openui-pane\n["plan","Example"]\n'+openSource+'\n```';
  await open({});
  await turn("legacy",createPane);
  assert.equal(rows.length,0);
  await open({[key]:"a2ui",[disabledKey]:["Table"]});
  await turn("blocked-native",createPane);
  assert.equal(rows.length,0);
  await turn("blocked-compact",example);
  assert.deepEqual(rows.splice(0).map(row=>row.kind),["pane-failure"]);
  await open({[key]:"a2ui"});
  await turn("example","ordinary prose");
  assert.equal(rows.length,0);
  await turn("create",example);
  const reopened=await open({[key]:"a2ui"});
  const catalog=reopened.tools.find((tool:{name:string})=>tool.name==="interactive_ui_catalog");
  const work=(await catalog.execute({group:"work"})).text;
  const update=work.split("```openui-pane\n")[2].split("```")[0];
  const [id,revision,field]=JSON.parse(update);
  assert.deepEqual(field,["tasks","a","done",true]);
  const edits=mixed ? update : JSON.stringify([id,revision,field])+"\n";
  await turn("update","```openui-pane\n"+edits+"```");
  const record=await new SurfaceRepository(join(dir,"interactive-ui-data")).get(agent.id,surfaceId);
  assert.equal(record.surface?.revision,2,record.error);
  assert.deepEqual(record.surface?.components[0].props.items,mixed ? [{id:"b",text:"Ship",done:false}] : [{id:"a",text:"Draft",done:true}]);
  assert.deepEqual(rows.map((r:{kind:string})=>r.kind),["surface"]);
});

test("1.0 single create supports catalog defaults, @path and explicit deletion; update paths stay plain",()=>{
  const item={id:"root",component:"Text","@catalogId":catalogId,text:{"@path":"/user/name"}};
  const single=(node:unknown)=>JSON.stringify([{version:"1.0",createSurface:{surfaceId,components:[node],dataModel:{user:{name:"Ada",note:"draft"},list:["a","b"]}}}]);
  const initial=applyDisplay(single(item));
  assert.equal(project(initial).components[0].props.text,"Ada");
  const next=applyProgram(initial,JSON.stringify([data("Grace","/user/name"),data(null,"/user/note"),data(null,"/list/0")]));
  assert.equal(project(next).components[0].props.text,"Grace");
  const [message]=JSON.parse(readDeclarations(next).source);
  assert.equal(message.version,"1.0");
  assert.deepEqual(message.createSurface.dataModel,{user:{name:"Grace"},list:["b"]});
  assert.deepEqual(message.createSurface.components,[item]);
  assert.throws(()=>applyDisplay(single({...item,text:{path:"/user/name"}})));
  assert.throws(()=>applyDisplay(single({...item,"@catalogId":"wrong"})));
  assert.throws(()=>applyProgram(initial,JSON.stringify([{version:"1.0",updateDataModel:{surfaceId,"@path":"/user/name",value:"Wrong"}}])));
  assert.throws(()=>applyProgram(initial,JSON.stringify([{...data("x","/user/name"),version:"v1.0"}])));
});

test("old chat messages and persisted two-envelope history reopen and upgrade without rewriting user data",()=>{
  for(const version of ["v0.9","v0.9.1"]){
    const old=[{version,createSurface:{surfaceId,catalogId}},{version,updateComponents:{surfaceId,components:[{...todo,items:{path:"/tasks"}}]}}];
    const oldState={tasks:[{id:"a",text:"Mine",done:true}],extra:{path:"not a binding"}};
    const stored={source:JSON.stringify(old),dataModel:{$tasks:oldState.tasks,$extra:oldState.extra}};
    const chat=applyDisplay(JSON.stringify([...old,{version,updateDataModel:{surfaceId,value:oldState}}]));
    assert.deepEqual(project(stored),project(chat));
    const read=JSON.parse(readDeclarations(stored).source);
    assert.equal(read[0].version,"1.0");
    assert.deepEqual(read[0].createSurface.components,[todo]);
    assert.deepEqual(read[0].createSurface.dataModel,oldState);
    const changed=applyProgram(stored,JSON.stringify([data("Revised","/tasks/0/text")]));
    assert.equal(JSON.parse(changed.source)[0].version,"1.0");
    assert.deepEqual(project(changed).components[0].props.items,[{id:"a",text:"Revised",done:true}]);
    assert.deepEqual(project(stored).components[0].props.items,oldState.tasks);
  }
});

test("compact compiler emits A2UI 1.0 for every declarative gallery item",()=>{
  for(const sample of gallery){
    const original=applyDisplay(sample.source);
    const compiled=applyProgram(undefined,sample.source,sample.id);
    const [message]=JSON.parse(compiled.runtime!);
    assert.equal(message.version,"1.0");
    assert.equal(message.createSurface.surfaceId,sample.id);
    assert.equal(message.createSurface.catalogId,catalogId);
    assert.deepEqual(project(compiled),project(original),sample.id);
  }
});

test("the compiled runtime keeps display bindings reactive without evaluating source on user edits",()=>{
  const program=applyDisplay('$filter=""\nname=TextInput("Team",$filter)\nview=DataView("Review","output.csv","day",["sales"],"line",$filter)\nroot=Column([name,view,Text($filter)])',"inline");
  const definitions=JSON.parse(program.runtime!)[0].createSurface.components;
  assert.deepEqual(definitions.find((item:{id:string})=>item.id==="view").filter,{"@path":"/filter"});
  const changed=changeValue({...program,source:"not executable"},"name","value","Team B");
  const {components}=project(changed);
  assert.equal(components.find(c=>c.id==="view")?.props.filter,"Team B");
  assert.equal(components.find(c=>c.type==="Text")?.props.text,"Team B");
});

test("compact A2UI launch pane survives restart, ID-based patch, source edit, undo and redo",async t=>{
  const dir=await mkdtemp(join(tmpdir(),"compact-launch-"));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const initial='$tasks=[["load","Load test",false],["billing","Audit",false]]\n$due=[["beta","Beta","2026-12-17","pending"]]\nroot=Column([Todo("Tasks",$tasks),Plan("Milestones",$due)])';
  const agentId="compact";
  const repo=new SurfaceRepository(dir);
  const first=await repo.mutate(agentId,{operation:"create",surfaceId,title:"Launch",operationId:"new",source:initial},"a2ui");
  assert.ok(first.ok,first.error);
  const reopened=new SurfaceRepository(dir);
  const next=await reopened.mutate(agentId,{operation:"update",surfaceId,expectedRevision:1,operationId:"edit",stateEdits:[
    {state:"tasks",itemId:"load",field:"done",value:true},
    {state:"due",itemId:"beta",field:"date",value:"2026-12-18"},
  ]});
  assert.ok(next.ok,next.error);
  const read=await reopened.read(agentId,surfaceId);
  assert.match(read!.source,/2026-12-18/);
  assert.match(read!.source,/root=Column/);
  assert.doesNotMatch(read!.source,/createSurface|@path/);
  const last=await reopened.mutate(agentId,{operation:"update",surfaceId,expectedRevision:2,operationId:"replace",
    source:'$tasks=[["load","Load test",true],["billing","Verify Stripe webhook retries",false],["new","Confirm rollback script",false]]'});
  assert.ok(last.ok,last.error);
  assert.equal(last.surface?.revision,3);
  const steps=last.surface?.components;
  assert.deepEqual(steps?.find(c=>c.type==="Plan")?.props.items,[{id:"beta",text:"Beta",date:"2026-12-18",status:"pending"}]);
  const undo=await repo.history({agentId,surfaceId,direction:"undo",operationId:"undo",expectedRevision:3});
  assert.deepEqual(undo.surface?.components,next.surface?.components);
  const redo=await reopened.history({agentId,surfaceId,direction:"redo",operationId:"redo",expectedRevision:4});
  assert.deepEqual(redo.surface?.components,steps);
  assert.equal((await reopened.read(agentId,surfaceId,["due"]))!.source.includes("2026-12-18"),true);
});

test("copying a compact chat to an A2UI pane retains edited state, live reads and linked controls",async t=>{
  const repo=await repository(t);
  const source='$n=1\nroot=Column([NumberInput("Seats",$n),Metric("Annual",["*",$n,288])])';
  const chat=applyDisplay(source,"inline");
  const edited=changeValue(chat,"root.0","value",7);
  const copied=await repo.promote({agentId:"copy",operationId:"seats",source,dataModel:edited.dataModel},"a2ui");
  assert.ok(copied.ok,copied.error);
  const id=copied.surface!.surfaceId;
  assert.equal(linkedDisplay(copied.surface!.components[2],new Map(copied.surface!.components.map(c=>[c.id,c])))?.props.value,2016);
  const read=await repo.read("copy",id,["n"]);
  assert.equal(read!.source,"$n = 7");
  const updated=await repo.mutate("copy",{operation:"update",surfaceId:id,operationId:"annual",expectedRevision:1,
    source:'root=Column([NumberInput("Seats",$n),Metric("New rate",["*",$n,300])])'});
  assert.ok(updated.ok,updated.error);
  assert.equal(linkedDisplay(updated.surface!.components[2],new Map(updated.surface!.components.map(c=>[c.id,c])))?.props.value,2100);
});

test("compact snapshots pin a compiler; old compiled books reopen and history can cross into native JSON",async t=>{
  const dir=await mkdtemp(join(tmpdir(),"compact-book-"));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const agentId="book";
  const repo=new SurfaceRepository(dir);
  const first=await repo.mutate(agentId,{operation:"create",surfaceId,title:"Tasks",operationId:"create",source:openSource},"a2ui");
  assert.ok(first.ok,first.error);
  const file=join(dir,(await readdir(dir))[0]);
  const book=JSON.parse(await readFile(file,"utf8"));
  assert.deepEqual(book.surfaces[0].runtime,{kind:"a2ui",compiler:1,surfaceId});
  book.surfaces[0].runtime=applyDisplay(openSource,surfaceId).runtime;
  await writeFile(file,JSON.stringify(book));
  const reopened=new SurfaceRepository(dir);
  const update={operation:"update" as const,surfaceId};
  const edited=await reopened.mutate(agentId,{...update,operationId:"edit",expectedRevision:1,source:changes.openui});
  assert.ok(edited.ok,edited.error);
  const native=await reopened.mutate(agentId,{...update,operationId:"native",expectedRevision:2,
    source:JSON.stringify([components({id:"root",component:"Text",text:"Hello"})])});
  assert.ok(native.ok,native.error);
  const stored=JSON.parse(await readFile(file,"utf8")).surfaces[0];
  assert.equal(stored.runtime,undefined);
  assert.equal(stored.past.length,2);
  for(const step of stored.past)assert.deepEqual(step.target.runtime,{kind:"a2ui",compiler:1,surfaceId});
  const undo=await repo.history({agentId,surfaceId,direction:"undo",operationId:"undo",expectedRevision:3});
  assert.deepEqual(undo.surface?.components,edited.surface?.components);
  const redo=await reopened.history({agentId,surfaceId,direction:"redo",operationId:"redo",expectedRevision:4});
  assert.deepEqual(redo.surface?.components,native.surface?.components);
});

test("compact native replacements update generated descendants and preserve unrelated components",()=>{
  const base=applyDisplay(JSON.stringify([create,components(
    {id:"root",component:"Column",children:["group","other"]},
    {id:"group",component:"Column",children:["group.0"]},
    {id:"group.0",component:"Text",text:"old"},
    {id:"other",component:"Text",text:"keep"},
  )]));
  const next=applyProgram(base,'group=Column([Text("new")])');
  assert.deepEqual(project(next).components.filter(c=>c.type==="Text").map(c=>c.props.text),["new","keep"]);
  assert.equal(project(next).components.find(c=>c.id==="group.0")?.props.text,"new");
  const both=applyProgram(next,'group=Column([other])\nother=Text("changed")\nroot=Column([group])');
  assert.equal(project(both).components.find(c=>c.type==="Text")?.props.text,"changed");
});
