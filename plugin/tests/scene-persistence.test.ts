import { savedSurface as success } from "./surface-result.ts";
import assert from "node:assert/strict";
import {mkdtemp,readdir,readFile,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {dirname,join,resolve} from "node:path";
import test,{type TestContext} from "node:test";
import {act,createElement as h} from "react";
import {applyDock,fixture,formats,lighting,liveDock,move,release,type Event,type Example,type Format} from "./scene-fixtures.ts";
import {editingBasis} from "../client/edit-state.ts";
import {projectInline} from "../server/inline.ts";
import {SurfaceRepository} from "../server/repository.ts";
import {copySurface,view} from "../server/surface-record.ts";
import {inlineProjectRpc} from "../shared/inline.ts";
import {editInput,type EditInput,type Result,type SurfaceView} from "../shared/surface.ts";
import {colors,loadClient,renderer} from "./render-client.ts";

const agentId="user",surfaceId="inline";
const envelope={agentId,surfaceId,expectedRevision:1,operationId:"apply"};
const batch=(events:Event[],componentId="dock")=>({componentId,prop:"values" as const,events});
const save=batch([move(70),release]);
const inline=inlineProjectRpc.input;
const project=(request:unknown)=>projectInline(inline.parse(request));
const values=(surface:SurfaceView)=>surface.components.find(c=>c.type==="Scene")!.props.values;

// Use the actual inline controller, Scene and inputs. Only host services and the wire delay are supplied.
async function mountRow(t:TestContext,source:string,delay?:()=>Promise<void>){
  const env=globalThis as typeof globalThis & {IS_REACT_ACT_ENVIRONMENT?:boolean};
  const prior=env.IS_REACT_ACT_ENVIRONMENT;
  env.IS_REACT_ACT_ENVIRONMENT=true;
  let tree:ReturnType<typeof renderer.create>;
  t.after(async()=>{
    try {if(tree)await act(async()=>tree.unmount());}
    finally {if(prior===undefined)delete env.IS_REACT_ACT_ENVIRONMENT;else env.IS_REACT_ACT_ENVIRONMENT=prior;}
  });
  const requests:Parameters<typeof projectInline>[0][]=[];
  const send=async(input:Parameters<typeof projectInline>[0])=>{
    if(input.edit){
      requests.push(input);
      if(requests.length===1)await delay?.();
    }
    return project(input);
  };
  const host={defineTranslations:()=>({}),useTranslation:()=>({locale:"en"}),
    useSettings:()=>({status:"ready",values:{language:"en",theme:"fieldwork"}}),
    useWorkspaceLayout:()=>({}),usePaseo:()=>({}),useRpc:()=>send};
  const native={View:"View",Text:"Text",TextInput:"TextInput",ScrollView:"ScrollView",Pressable:"Pressable",
    Platform:{OS:"web"},useWindowDimensions:()=>({width:1200,height:900})};
  const {TransientProgram}=loadClient(host,native,()=>{})("./client/inline");
  const timestamp=new Date();
  let generation=0;
  const protocol=source.startsWith("[")?"a2ui":"openui";
  const row=()=>h(TransientProgram,{key:generation++,timestamp,cardKey:"row",source,protocol,agentId,workspaceId:"work",colors,delivery:{}});
  await act(async()=>{tree=renderer.create(row());});
  const button=(label:string)=>tree.root.findAllByType("Pressable")
    .find(({props}:any)=>props.accessibilityLabel===label);
  const press=async(label:string)=>{
    const b=button(label);
    assert.ok(b,label);
    assert.ok(!b.props.disabled,label+" disabled");
    await act(async()=>{b.props.onPress();});
  };
  const layout=async()=>act(async()=>{
    for(const node of tree.root.findAllByType("View")){
      if(["iui-marks","iui-drawing"].includes(node.props.testID))node.props.onLayout({nativeEvent:{layout:{width:300}}});
    }
  });
  const handle=()=>tree.root.findAllByType("View").find(({props}:any)=>props.accessibilityRole==="adjustable")?.props;
  const key=async(key:string)=>act(async()=>{
    assert.equal(handle()?.tabIndex,0);
    const event={key,preventDefault(){}};
    handle().onKeyDown(event);
    handle().onKeyUp?.(event);
  });
  await layout();
  return {tree,button,press,requests,handle,key,layout,remount:async()=>{
    await act(async()=>tree.update(row()));
    await layout();
  }};
}

test("transient linked NumberInput drafts keep the Scene usable and block invalid edits",async t=>{
  t.mock.timers.enable({apis:["setTimeout"]});
  const source='$n=70\ninput=NumberInput("Start",$n)\n'+fixture("OpenUI",liveDock).source
    .replace('root=Scene','dock=Scene').replace('"from":70','"from":$n')+'\nroot=Column([input,dock])';
  const {tree,handle,key,layout,requests}=await mountRow(t,source);
  const field=()=>tree.root.findByType("TextInput").props;
  for(const text of ["-","95","75"]){
    await act(async()=>{field().onChangeText(text);});
    assert.equal(field().value,text);
    await act(async()=>{t.mock.timers.tick(350);});
    if(text!=="75"){
      assert.ok(!handle()||handle()["aria-disabled"]);
      assert.equal(requests.length,0);
    }
  }
  await layout();
  await key("Enter");
  await key("ArrowRight");
  await key("Enter");
  assert.deepEqual(requests.at(-1)?.edit,batch([move(25)],"dock"));
  assert.equal(requests.at(-1)?.dataModel?.$n,75);
});

test("pending live pick survives a timeline remount and the next pick sends exactly one event",async t=>{
  let release!:()=>void;
  const delayed=new Promise<void>(resolve=>{release=resolve;});
  const {press,handle,key,requests,remount}=await mountRow(t,fixture("OpenUI",lighting).source,()=>delayed);
  await key(" ");
  assert.equal(requests.length,1);
  await remount();
  const disabled=handle()["aria-disabled"];
  await act(async()=>release());
  await key(" ");
  const pick=batch([{on:"pick",target:"spot"}],"root");
  assert.deepEqual(requests.map(request=>request.edit),[pick,pick]);
  assert.deepEqual(requests[1].dataModel,{$s:{...lighting.values,armed:1}});
  assert.equal(disabled,true);
  await remount();
  await press("Undo");
  assert.equal(handle().tabIndex,0);
});

test("pointer takes over the visible snap, never saving the keyboard gesture or picking after a drag",async t=>{
  const {handle,key,requests,button}=await mountRow(t,fixture("OpenUI",liveDock).source);
  assert.equal(handle().accessibilityLabel,"부품 Position");
  await key("Enter");
  for(let i=0;i<10;i++)await key("ArrowRight");
  assert.match(handle()["aria-valuetext"],/Proposal: x 70\s+Preview: x 80/);
  assert.equal(handle().onStartShouldSetResponder(),true);
  const pointer=(pageX:number)=>({nativeEvent:{pageX,pageY:20}});
  await act(async()=>handle().onResponderGrant(pointer(125)));
  await act(async()=>handle().onResponderMove(pointer(82)));
  assert.equal(requests.length,0);
  await act(async()=>handle().onResponderRelease(pointer(82)));
  assert.deepEqual(requests.map(r=>r.edit),[batch([move(60)],"root")]);
  assert.ok(button("Undo"));
  await key("Enter");
  await key("End");
  await key("Escape");
  assert.equal(handle()["aria-valuenow"],60);
  assert.equal(requests.length,1);
});

test("active XY handle Home and End jump to finite ticks on the current axis",async t=>{
  const {handle,key,requests}=await mountRow(t,fixture("OpenUI",lighting).source);
  await key(" ");
  await key("Enter");
  for(const [name,position] of [["Home","x 10, y 30"],["End","x 90, y 30"],["Home","x 10, y 30"],
    ["ArrowDown","x 10, y 40"],["End","x 10, y 70"],["Home","x 10, y 10"]]){
    await key(name);
    assert.ok(handle()["aria-valuetext"].includes("Proposal: "+position),handle()["aria-valuetext"]);
  }
  await key("Enter");
  assert.deepEqual(requests[1].edit,batch([{on:"move",target:"spot",proposal:{x:10,y:10}}],"root"));
});

for(const [initial,limit] of [[100,50],[50,100]])test("native Apply stages End against the new limit "+initial+" -> "+limit,async t=>{
  const source=JSON.stringify([{version:"1.0",createSurface:{surfaceId,dataModel:{s:{x:20,limit:initial}},components:[
    {id:"root",component:"Scene",title:"Travel",mode:"apply",values:{"@path":"/s"},ranges:{x:[0,100],limit:[50,100]},
      children:["ruler"],rules:[{on:"action",target:"resize",label:"Resize",set:{limit}},{on:"move",target:"part",set:{x:40}}]},
    {id:"ruler",component:"Track",title:"",min:0,max:{"@path":"/s/limit"},
      mark:{marks:[{id:"part",label:"Part",at:"@x",drag:"move"}]}},
  ]}}]);
  const {handle,key,press,button,requests}=await mountRow(t,source);
  await press("Resize");
  await key("Enter");
  await key("End");
  assert.match(handle()["aria-valuetext"],new RegExp("Proposal: x "+limit+" +Preview: x 40"));
  await key("Enter");
  assert.equal(requests.length,0);
  await press("Apply");
  assert.deepEqual(requests.map(r=>r.edit),[batch([{on:"action",target:"resize"},move(limit)],"root")]);
  assert.ok(!button("Retry")&&!button("Apply"));
  assert.deepEqual([handle().accessibilityValue.now,handle().accessibilityValue.max],[40,limit]);
  assert.deepEqual(project(requests[0]).dataModel,{$s:{x:40,limit}});
});

test("pending live failure after remount can be cancelled or retried without merging edits",async t=>{
  for(const action of ["Discard changes","Retry"]){
    let fail!:(reason:Error)=>void;
    const delayed=new Promise<void>((_,reject)=>{fail=reject;});
    const {press,key,button,remount,requests}=await mountRow(t,fixture("OpenUI",lighting).source,()=>delayed);
    await key(" ");
    await remount();
    await act(async()=>fail(Error("Interrupted")));
    await press(action);
    assert.ok(!button("Retry"),action);
    assert.ok(!button("Cancel")&&!button("Apply"));
    if(action==="Discard changes")await key(" ");
    const edit=batch([{on:"pick",target:"spot"}],"root");
    assert.deepEqual(requests.map(r=>r.edit),[edit,edit]);
    assert.deepEqual(requests[1].dataModel,{$s:lighting.values});
  }
});

async function repository(t:TestContext){
  const root=await mkdtemp(join(tmpdir(),"r6-work-"));
  t.after(async()=>{
    assert.equal(dirname(resolve(root)),resolve(tmpdir()));
    await rm(root,{force:true,recursive:true});
  });
  const repo=new SurfaceRepository(root);
  return {repo,root};
}

async function pane(t:TestContext,format:Format,example:Example){
  const {source,protocol,componentId}=fixture(format,example);
  const {repo,root}=await repository(t);
  const created=success(await repo.mutate(agentId,{operation:"create",surfaceId,operationId:"create",title:"Work",presentation:"pane",source},protocol));
  assert.equal(created.revision,1);
  assert.deepEqual(values(created),example.values);
  const revisions:number[]=[];
  t.after(repo.subscribe(agentId,event=>revisions.push(event.surface.revision)));
  const read=async()=>success(await new SurfaceRepository(root).get(agentId,surfaceId));
  const bytes=async()=>Promise.all((await readdir(root)).filter(f=>f.endsWith(".json")).sort().map(f=>readFile(join(root,f))));
  return {root,repo,revisions,read,bytes,source,protocol,componentId};
}

// The same range can constrain a Scene directly or be read by a separate display.
function privateLimit(inside:boolean){
  return {surfaceId,dataModel:{answers:{n:75},s:{x:20}},components:[
    {id:"root",component:"Column",children:inside?["dock","form"]:["dock","form","ruler"]},
    {id:"form",component:"InputForm",title:"Private",fields:[{id:"n",label:"Limit",type:"number"}],answers:{"@path":"/answers"}},
    {id:"dock",component:"Scene",title:"Place",mode:"live",values:{"@path":"/s"},ranges:{x:[0,100]},
      children:inside?["ruler"]:["position"],rules:[{on:"action",target:"place",label:"Place",set:{x:80}}]},
    {id:"position",component:"Metric",title:"Position",value:"@x"},
    {id:"ruler",component:"Track",title:"Bound",min:0,max:{"@path":"/answers/n"},
      mark:{marks:[{label:"Point",at:inside?"@x":{"@input":"/s/x"}}]}},
  ]};
}
const nativeCreate=(createSurface:object)=>({operation:"create" as const,surfaceId,operationId:"create",title:"Work",
  presentation:"pane" as const,source:JSON.stringify([{version:"1.0",createSurface}])});

test("native pane rejects ruled Track bounds from a private InputForm at declaration",async t=>{
  const {repo}=await repository(t);
  const result=await repo.mutate(agentId,nativeCreate(privateLimit(true)),"a2ui");
  assert.equal(result.ok,false);
  assert.match(result.error!,/private form/i);
  assert.deepEqual(await repo.list(agentId),[]);
});

test("a private draft cannot validate a committed Scene event through a sibling Track",async t=>{
  const {repo,root}=await repository(t);
  success(await repo.mutate(agentId,nativeCreate(privateLimit(false)),"a2ui"));
  const place=(expectedRevision:number)=>repo.edit({...envelope,expectedRevision,operationId:"place"+expectedRevision,
    ...batch([{on:"action",target:"place"}])});
  const draft=(n:number,expectedRevision:number)=>repo.edit({...envelope,expectedRevision,operationId:"draft"+n,
    componentId:"form",prop:"answers",value:{n}});
  assert.equal((await place(1)).ok,false);
  assert.equal(success(await draft(90,1)).revision,2);
  const rejected=await place(2);
  assert.equal(rejected.ok,false);
  assert.match(rejected.error!,/out-of-range/);
  const reopened=new SurfaceRepository(root);
  const snapshot=await reopened.read(agentId,surfaceId);
  assert.equal(snapshot?.revision,2);
  assert.deepEqual(JSON.parse(snapshot!.source)[0].createSurface.dataModel,{s:{x:20},answers:{n:75}});
  assert.deepEqual(values(success(await reopened.get(agentId,surfaceId))),{x:20});
  assert.equal(success(await draft(75,2)).revision,3);
});

for(const protocol of ["openui","a2ui"])test(protocol+" compact ruled Scene cannot read a private ChoiceForm selection",()=>{
  const source='$s={x:20}\n$opt="A"\ndock=Scene("Place",$s,{x:[0,100]},[Text($opt)],"apply",'+
    '[{on:"action",target:"place",label:"Place",set:{x:80}}])\nform=ChoiceForm("Private",["A","B"],$opt)\nroot=Column([dock,form])';
  assert.throws(()=>project({source,protocol}),/private form/i);
});

test("native ruled marks cannot read a private form through an input path or named editor",()=>{
  for(const editor of [false,true]){
    const surface=privateLimit(true);
    const track=surface.components.find(c=>c.id==="ruler")!;
    Object.assign(track,{max:100,mark:{marks:[{label:"Zone",from:0,to:editor?"number":{"@input":"/answers/n"}}]}});
    const components:object[]=[...surface.components];
    if(editor){
      surface.components[0].children!.push("number");
      components.push({id:"number",component:"NumberInput",label:"N",value:{"@path":"/answers/n"}});
    }
    assert.throws(()=>project({source:nativeCreate({...surface,components}).source,protocol:"a2ui"}),/private form/i);
  }
});

for(const name of ["inline.project","surface.edit"]){
  test(name+" rejects ambiguous, empty, oversized and malformed event requests at the wire",()=>{
    const valid=name==="inline.project"
      ?(edit:unknown)=>inline.safeParse({source:"example",edit}).success
      :(edit:unknown)=>editInput.safeParse({...envelope,...edit as object}).success;
    assert.equal(valid(save),true);
    assert.equal(valid({componentId:"dock",prop:"values",value:{x:20,locked:0}}),true,"legacy value envelope");
    for(const patch of [{value:{x:80,locked:0}},{itemId:"id"},{field:"x"},{resolve:"user"},{unknown:true},
      {prop:"value"},{events:[]},{events:Array(65).fill(move(70))}])
      assert.equal(valid({...save,...patch}),false,JSON.stringify(patch));
    for(const event of [{on:"pick",target:"lamp",proposal:{}},{...release,proposal:{x:20}},{...move(20),unexpected:true},
      {on:"start",target:"part"},{on:"end",target:"part",proposal:{x:"20"}},{on:"move",target:"part",proposal:{x:Infinity}},
      {on:"move",target:"part",proposal:{x:NaN}},{on:"pick",target:""},{on:"drop",target:"part"}])
      assert.equal(valid({...save,events:[event]}),false,JSON.stringify(event));
  });
}

const toggle:Example={
  title:"Switch",values:{flag:0},ranges:{flag:[0,1]},mode:"apply",views:[["Metric","Power","@flag"]],
  rules:[{on:"action",target:"flip",label:"Flip",set:{flag:["-",1,"@flag"]}},{on:"action",target:"enable",label:"Enable",set:{flag:1}}],
};
const flip:Event={on:"action",target:"flip"};
const interval:Example={
  title:"Slot",values:{a:10,b:20},ranges:{a:[0,30],b:[0,30]},mode:"live",
  views:[["Track","",0,30,{marks:[{id:"slot",label:"Slot",from:"@a",to:"@b",drag:"both"}]}]],
  // Even a guard-free rule replacing every endpoint must not make an impossible input reachable.
  rules:[{on:"move",target:"slot",set:{a:12,b:22}},{on:"start",target:"slot",set:{a:12}},{on:"end",target:"slot",set:{b:22}}],
};

for(const format of formats){
  test(format+" exact decimal move-only length survives snapshot validation and promotion",()=>{
    const {source,protocol}=fixture(format,{...interval,values:{a:0,b:10},ranges:{a:[0,20,1e-16],b:[0,20,1e-16]},
      views:[["Track","",0,20,{marks:[{id:"slot",label:"Slot",from:"@a",to:"@b",drag:"move"}]}]],
      rules:[interval.rules[0]]});
    const restore=(a:number,b:number)=>({source,protocol,dataModel:{$s:{a,b}}});
    assert.deepEqual(project(restore(1,11)).dataModel,{$s:{a:1,b:11}});
    assert.throws(()=>project(restore(1e-16,10)),/length/);
    assert.throws(()=>copySurface({...restore(1e-16,10),agentId,operationId:"copy"},"copy",protocol),/length/);
  });
  test(format+" live dock persists one revision per successful event; locked, raw and batched edits do not write",async t=>{
    const {repo,read,revisions,source,protocol}=await pane(t,format,liveDock);
    for(const [i,edit] of [{componentId:"root",prop:"values",value:{x:80,locked:0}},batch([move(70),release],"root"),
      batch([move(74)],"root"),batch([move(115)],"root"),batch([{on:"pick",target:"part"}],"root"),
      batch([{on:"action",target:"missing"}],"root"),batch([{on:"move",target:"part",proposal:{x:70,locked:1}}],"root")].entries()){
      assert.throws(()=>project({source,protocol,edit}));
      assert.equal((await repo.edit(editInput.parse({...envelope,...edit,operationId:"bad"+i}))).ok,false);
    }
    assert.deepEqual(revisions,[]);
    for(const [event,revision,expected,ok] of [
      [move(65),2,{x:65,locked:0},true],[move(70),3,{x:80,locked:1},true],
      [move(90),3,{x:80,locked:1},false],[release,4,{x:80,locked:0},true],
    ] as const){
      const result=await repo.edit(editInput.parse({...envelope,...batch([event],"root"),operationId:"step"+(await read()).revision+event.on,
        expectedRevision:revision-(ok?1:0)}));
      assert.equal(result.ok,ok,result.error);
      const saved=await read();
      assert.equal(saved.revision,revision);
      assert.deepEqual(values(saved),expected);
    }
    assert.deepEqual(revisions,[2,3,4]);
  });

  test(format+" server rejects an unreachable interval before set, but accepts a whole translation",async t=>{
    const {repo,source,protocol,read,revisions}=await pane(t,format,interval);
    const invalid:Event[]=[
      {on:"move",target:"slot",proposal:{a:12,b:18}},{on:"start",target:"slot",proposal:{a:20}},
      {on:"start",target:"slot",proposal:{a:21}},{on:"end",target:"slot",proposal:{b:10}},
      {on:"start",target:"slot",proposal:{a:12,b:20}},{on:"move",target:"slot",proposal:{a:12}},
      {on:"move",target:"slot",proposal:{a:12.5,b:22.5}},
    ];
    for(const [i,event] of invalid.entries()){
      const edit=batch([event],"root");
      assert.throws(()=>project({source,protocol,edit}));
      assert.equal((await repo.edit(editInput.parse({...envelope,...edit,operationId:"bad"+i}))).ok,false);
    }
    assert.deepEqual(values(await read()),{a:10,b:20});
    assert.deepEqual(revisions,[]);
    const edit=batch([{on:"move",target:"slot",proposal:{a:12,b:22}}],"root");
    assert.deepEqual(project({source,protocol,edit}).dataModel,{$s:{a:12,b:22}});
    assert.deepEqual(values(success(await repo.edit(editInput.parse({...envelope,...edit})))),{a:12,b:22});
    assert.deepEqual(revisions,[2]);
  });

  test(format+" XY requires both axes on the declared grid; a stationary axis is still sent",()=>{
    const {source,protocol}=fixture(format,lighting);
    const start={source,protocol,dataModel:{$s:{x:20,y:30,armed:1,priorX:0,cues:0}}};
    const attempt=(proposal:Record<string,number>)=>project({...start,edit:batch([{on:"move",target:"spot",proposal}],"root")});
    const invalid:Record<string,number>[]=[{x:30},{y:40},{x:30,y:31},{x:30,y:90},{x:30,y:40,armed:0}];
    for(const proposal of invalid)assert.throws(()=>attempt(proposal));
    assert.deepEqual(attempt({x:30,y:30}).dataModel,{$s:{x:30,y:30,armed:0,priorX:20,cues:1}});
  });

  test(format+" apply dock rolls back event 2 with its reason; a lost acknowledgement never creates a second undo unit",async t=>{
    const {repo,root,read,bytes,source,protocol,revisions}=await pane(t,format,applyDock);
    const initial=await bytes();
    assert.ok(initial.length>0);
    const invalid=batch([move(70),move(90)]);
    const rejected=await repo.edit(editInput.parse({...envelope,...invalid,operationId:"locked"}));
    assert.equal(rejected.ok,false);
    assert.match(rejected.error!,/2/);
    assert.match(rejected.error!,/먼저 고정을 푸세요/);
    assert.throws(()=>project({source,protocol,edit:invalid}),/2.*먼저 고정을 푸세요/);
    assert.deepEqual(revisions,[]);
    assert.deepEqual(await bytes(),initial);
    const request=editInput.parse({...envelope,...save});
    assert.deepEqual(project({source,protocol,edit:save}).dataModel,{$s:{x:80,locked:0},$answers:{}});
    await repo.edit(request); // Discard the reply. The next call is the exact same request.
    const saved=success(await new SurfaceRepository(root).edit(request));
    assert.deepEqual(revisions,[2]);
    assert.equal(saved.revision,2);
    assert.equal(saved.history?.entries.length,1);
    assert.deepEqual(values(await read()),{x:80,locked:0});
    const undone=success(await repo.history({...envelope,expectedRevision:2,operationId:"undo",direction:"undo"}));
    assert.equal(undone.revision,3);
    assert.equal(undone.history?.canUndo,false);
    assert.deepEqual(values(await read()),{x:20,locked:0});
    assert.deepEqual(revisions,[2,3]);
  });

  test(format+" apply limits: 0 and 65 rejected, 1 and 64 accepted, two opposite actions write nothing",async t=>{
    const {repo,revisions,read,bytes,source,protocol}=await pane(t,format,toggle);
    const events=(n:number)=>batch(Array.from({length:n},()=>flip),"root");
    for(const n of [0,65]){
      assert.throws(()=>project({source,protocol,edit:events(n)}));
      assert.equal(editInput.safeParse({...envelope,...events(n)}).success,false);
    }
    const initial=await bytes();
    const noChange=success(await repo.edit(editInput.parse({...envelope,...events(2),operationId:"noop"})));
    assert.deepEqual(values(noChange),{flag:0});
    assert.equal(noChange.revision,1);
    assert.equal(noChange.history?.entries.length,0);
    assert.deepEqual(revisions,[]);
    assert.deepEqual(await bytes(),initial);
    const first=success(await repo.edit(editInput.parse({...envelope,...events(1)})));
    assert.deepEqual(values(first),{flag:1});
    const max=events(64);
    max.events[0]={on:"action",target:"enable"};
    const second=success(await repo.edit(editInput.parse({...envelope,...max,expectedRevision:2,operationId:"full"})));
    assert.equal(second.revision,3);
    assert.deepEqual(values(await read()),{flag:0});
    assert.deepEqual(revisions,[2,3]);
    assert.deepEqual(project({source,protocol,edit:events(1)}).dataModel,{$s:{flag:1}});
    assert.deepEqual(project({source,protocol,edit:max}).dataModel,{$s:{flag:0}});
  });

  test(format+" copy and snapshot undo do not replay, share private form drafts or accept invalid current values",async t=>{
    const {repo,source,protocol}=await pane(t,format,applyDock);
    const original=project({source,protocol,edit:{componentId:"form",prop:"answers",value:{note:"Private"}}});
    const committed=project({source,protocol,dataModel:original.dataModel,edit:save});
    const copied=success(await repo.promote({source,agentId,operationId:"clone",dataModel:committed.dataModel},protocol));
    assert.deepEqual(values(copied),{x:80,locked:0});
    assert.equal(copied.history?.entries.length,0);
    const undo=project({source,protocol,dataModel:original.dataModel});
    assert.deepEqual(undo.dataModel,{$s:{x:20,locked:0},$answers:{note:"Private"}});
    const other=project({source,protocol});
    assert.deepEqual(other.dataModel,{$s:{x:20,locked:0},$answers:{}});
    const edited=success(await repo.edit({...envelope,surfaceId:copied.surfaceId,operationId:"form",componentId:"form",prop:"answers",value:{note:"Pane only"}}));
    assert.deepEqual(edited.components.find(c=>c.id==="form")?.props.answers,{note:"Pane only"});
    assert.deepEqual(committed.dataModel,{$s:{x:80,locked:0},$answers:{note:"Private"}});
    assert.deepEqual(values(success(await repo.get(agentId,surfaceId))),{x:20,locked:0});
    const copy=(x:number,locked:number)=>view(copySurface({source,agentId,operationId:"snap",
      dataModel:{$s:{x,locked},$answers:{}}},"new",protocol));
    assert.deepEqual(values(copy(65,1)),{x:65,locked:1},"copy validates state, not a path through when");
    for(const x of [23,115])assert.throws(()=>copy(x,0));
  });
}

const size=(input:unknown)=>Buffer.byteLength(JSON.stringify(input),"utf8");
const keys=Array.from({length:24},(_,i)=>"k"+i);
const initial=Object.fromEntries(keys.map(key=>[key,0]));
const expanded=Object.fromEntries(keys.map(key=>[key,123456789012345]));
const expansion:Example={title:"숫자",mode:"apply",values:initial,ranges:Object.fromEntries(keys.map(key=>[key,[0,999999999999999]])),
  views:[["Metric","수량","@k0"]],rules:[{on:"action",target:"grow",label:"확장",set:expanded}]};
const grow=batch([{on:"action",target:"grow"}],"root");
const pad=(source:string,delta:number)=>source+"　".repeat(Math.floor(delta/3))+" ".repeat(delta%3);

for(const format of formats){
  test(format+" post-edit UTF-8 boundary: 24 numbers grow by 336 bytes and snapshot-only undo remains possible",()=>{
    const {source:base,protocol}=fixture(format,expansion);
    const before={$s:initial},after={$s:expanded};
    assert.equal(size(after)-size(before),336);
    for(const limit of [61440,61441]){
      const source=pad(base,limit-size({source:base,dataModel:after}));
      const incoming={source,dataModel:before,edit:grow};
      assert.ok(size(incoming)<61440);
      assert.equal(size({source,dataModel:after}),limit);
      if(limit===61441){
        assert.throws(()=>project({...incoming,protocol}),/size|byte/i);
        assert.deepEqual(project({source,protocol,dataModel:before}).dataModel,before);
      }else{
        const saved=project({...incoming,protocol});
        assert.deepEqual(saved.dataModel,after);
        assert.throws(()=>project({source,protocol,dataModel:saved.dataModel,edit:grow}),/size|byte/i);
        assert.deepEqual(project({source,protocol,dataModel:before}).dataModel,before);
      }
    }
  });

  test(format+" incoming UTF-8 boundary counts the entire batch, not just the projected data",()=>{
    const {source:base,protocol}=fixture(format,applyDock);
    const dataModel={$s:{x:20,locked:0},$answers:{}};
    const source=pad(base,61440-size({source:base,dataModel,edit:save}));
    const incoming={source,dataModel,edit:save};
    assert.equal(size(incoming),61440);
    assert.deepEqual(project({...incoming,protocol}).dataModel,{$s:{x:80,locked:0},$answers:{}});
    assert.throws(()=>project({...incoming,source:source+" ",protocol}),/size|byte/i);
  });
}

// Only the RPC boundary is controlled. useSurface owns the conflict, comparison and retry decisions.
test("pane rebase: one retry for a title, none for changed rules, children, binding, mode, authority, start state or external input",async t=>{
  const env=globalThis as typeof globalThis & {IS_REACT_ACT_ENVIRONMENT?:boolean};
  const prior=env.IS_REACT_ACT_ENVIRONMENT;
  env.IS_REACT_ACT_ENVIRONMENT=true;
  const base=fixture("OpenUI",applyDock).source;
  const source='$factor=2\nscale=Slider("Factor",$factor,1,4)\n'+base.replace('root=Column([dock,form])','root=Column([scale,dock,form])')
    .replace('Metric("위치","@x")','Metric("위치",["*","@x",$factor])');
  function snapshot(input:string,revision:number){
    const {dataModel}=project({source:input});
    return {...view(copySurface({agentId,source:input,operationId:"copy",dataModel},surfaceId)),revision};
  }
  const start=snapshot(source,1),dock=start.components.find(c=>c.id==="dock")!;
  const basis=editingBasis(dock,start.components);
  assert.ok(basis,"editable Scene requires a stable basis");
  const requests:EditInput[]=[];
  let update!:(e:{surface:SurfaceView})=>void;
  let next:SurfaceView,repeated=false;
  const rpc:Record<string,Function>={
    "surface.get":async()=>({ok:true,surface:start}),
    "surface.edit":async(input:EditInput)=>{
      requests.push(input);
      if(requests.length===1||repeated&&requests.length===2)return {ok:false,error:"revision conflict",surface:{...next,revision:input.expectedRevision+1}};
      const committed=project({source,edit:save});
      return {ok:true,surface:{...next,components:committed.components,revision:input.expectedRevision+1}};
    },
  };
  const host={
    defineTranslations:()=>({}),usePaseo:()=>({}),useSettings:()=>({status:"ready",values:{}}),
    useTranslation:()=>({locale:"en"}),useRpc:({name}:{name:string})=>rpc[name],
    useSubscription:(_:unknown,__:unknown,receive:typeof update)=>{update=receive;return {status:"open"};},
  };
  const {useSurface}=loadClient(host,{Platform:{OS:"web"}},()=>{})("./client/surface-controller");
  let controller!:{surface?:SurfaceView;change(input:typeof save,basis:string):Promise<boolean>};
  function Probe(){controller=useSurface("host",agentId,surfaceId);return null;}
  let tree:ReturnType<typeof renderer.create>;
  t.after(async()=>{
    try{if(tree)await act(async()=>tree.unmount());}
    finally{if(prior===undefined)delete env.IS_REACT_ACT_ENVIRONMENT;else env.IS_REACT_ACT_ENVIRONMENT=prior;}
  });
  await act(async()=>{tree=renderer.create(h(Probe));});
  let revision=1;
  const changes={
    rules:source.replace("먼저 고정을 푸세요.","Locked"),view:source.replace("0,120","0,125"),
    binding:source.replaceAll("$s","$other"),external:source.replace("$factor=2","$factor=3"),
    start:source.replace('"x":20','"x":25'),mode:source.replace('"apply"','"live"'),range:source.replace("[10,110,5]","[10,105,5]"),
    permission:"read-only",title:"title",secondConflict:"twice",
  };
  const observations=[],expected=[];
  for(const [name,change] of Object.entries(changes)){
    requests.length=0;
    const before={...start,revision};
    await act(async()=>update({surface:before}));
    repeated=change==="twice";
    const title=change==="title"||repeated;
    next=title?{...before,title:"Unrelated",revision:revision+1}:change==="read-only"
      ?{...before,components:start.components.map(c=>c.id==="dock"?{...c,editable:[]}:c),revision:revision+1}
      :snapshot(change,revision+1);
    if(!title&&change!=="read-only")assert.notEqual(change,source);
    let accepted=false,stale=false;
    await act(async()=>{accepted=await controller.change(save,basis);});
    if(!title){
      await act(async()=>{stale=await controller.change(save,basis);});
    }
    for(const request of requests)assert.deepEqual("events" in request?request.events:undefined,save.events);
    observations.push({name,accepted,stale,revisions:requests.map(r=>r.expectedRevision),saved:values(controller.surface!)});
    expected.push({name,accepted:change==="title",stale:false,revisions:title?[revision,revision+1]:[revision],
      saved:change==="title"?{x:80,locked:0}:{x:name==="start"?25:20,locked:0}});
    revision+=3;
  }
  assert.deepEqual(observations,expected);
});
