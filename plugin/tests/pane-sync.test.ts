import assert from "node:assert/strict";
import {mkdtemp,rm,writeFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import test,{type TestContext} from "node:test";
import {act,createElement} from "react";
import {testClient} from "./test-client.ts";
import {projectInline} from "../server/inline.ts";
import type {PluginWorkspaceLayout,PluginWorkspaceLayoutState} from "@getpaseo/plugin/client";
import {canAutoOpen,closeDeleted,existingSurface,openCopy,qualifiedSurfacePanelId} from "../client/auto-open.ts";
import {sha256} from "../server/identity.ts";
import {SurfaceRepository} from "../server/repository.ts";
import {registerClientRpc} from "../server/rpc.ts";
import {paneWatchRpc,type PaneEvent} from "../shared/surface.ts";

async function workspace(t:TestContext){
  const root=await mkdtemp(join(tmpdir(),"pane-sync-"));
  t.after(()=>rm(root,{recursive:true,force:true}));
  return {root,repo:new SurfaceRepository(root)};
}

test("subscribing between writes orders recovery before new panes; retries and edits are quiet",async t=>{
  const {repo,root}=await workspace(t);
  const events:PaneEvent[]=[];
  const create={operation:"create",presentation:"pane",operationId:"new",surfaceId:"one",
    title:"First",source:"<text>Body</text>"} as const;
  const first=repo.mutate("a",create);
  const watching=repo.watchPanes("a",event=>events.push(event));
  const copy={agentId:"a",operationId:"copy",source:"<text>Copy</text>",dataModel:{}};
  const second=repo.promote(copy);
  assert.ok((await first).ok);
  const stop=await watching;
  const copied=await second;
  assert.ok(copied.surface,copied.error);
  const id=copied.surface.surfaceId;
  assert.ok((await repo.promote(copy)).ok);
  assert.ok((await repo.mutate("a",create)).ok);
  assert.ok((await repo.mutate("b",create)).ok);
  assert.ok((await repo.mutate("a",{...create,operationId:"inline",surfaceId:"inline",presentation:"inline"})).ok);
  assert.ok((await repo.mutate("a",{operation:"update",operationId:"edit",surfaceId:"one",
    expectedRevision:1,title:"Edited",source:"<text>Updated</text>"})).ok);
  assert.deepEqual(events,[{open:{surfaceId:"one",position:1},deleted:[]},{open:{surfaceId:id,position:2},deleted:[]}]);
  stop();
  assert.ok((await repo.mutate("a",{...create,operationId:"third",surfaceId:"third"})).ok);
  assert.ok((await repo.mutate("a",{operation:"delete",operationId:"delete-third",surfaceId:"third",expectedRevision:1})).ok);
  assert.equal(events.length,2,"released subscribers must not get new panes");
  const recovered:PaneEvent[]=[];
  const restart=new SurfaceRepository(root);
  const release=await restart.watchPanes("a",event=>recovered.push(event));
  assert.deepEqual([...recovered],[{open:events[1].open,deleted:["third"]}]);
  assert.ok((await restart.mutate("a",{operation:"delete",operationId:"remove",surfaceId:id,expectedRevision:1})).ok);
  release();
  assert.deepEqual(recovered[1],{deleted:[id]});
  const again=await restart.watchPanes("a",event=>recovered.push(event));
  again();
  assert.deepEqual(recovered[2],{open:{surfaceId:"one",position:1},deleted:[id,"third"]});
});

test("pane discovery checks agent access and releases subscriptions on disconnect and shutdown",async t=>{
  const {repo}=await workspace(t);
  const handlers=new Map<string,Function>();
  const shutdown=registerClientRpc({
    registerSettings(){},handle(contract:{name:string},handler:Function){handlers.set(contract.name,handler);},
  } as never,repo,{} as never);
  const watch=handlers.get(paneWatchRpc.name)!;
  const agentId="owner";
  const events:PaneEvent[]=[];
  const controller=new AbortController();
  let archivedAt:string|null="archived";
  const context={signal:controller.signal,push:async(event:PaneEvent)=>{events.push(event);controller.abort();},
    paseo:{agents:{ref:()=>({refresh:async()=>({agent:{archivedAt}})})}}};
  const create={agentId,operationId:"copy",source:"<text>Private content</text>",dataModel:{}};
  assert.ok((await repo.promote(create)).ok);
  await assert.rejects(watch({agentId},context),/archived/);
  assert.equal(events.length,0);
  archivedAt=null;
  await watch({agentId},context);
  assert.equal(events.length,1);
  await watch({agentId},{...context,signal:new AbortController().signal,
    push:async(event:PaneEvent)=>{events.push(event);shutdown();}});
  assert.equal(events.length,2);
  assert.ok((await repo.promote({...create,operationId:"another"})).ok);
  assert.equal(events.length,2);
});

test("500 stored panes: restoring a conversation needs no pane files and sends one small identity",async t=>{
  const {repo,root}=await workspace(t);
  const agentId="many";
  const surfaces=Array.from({length:500},(_,i)=>({agentId,surfaceId:"pane-"+i,title:"No payload",
    revision:1,presentation:"pane",deleted:false,updatedAt:"2026-12-30",file:"a".repeat(64)}));
  await writeFile(join(root,sha256(agentId)+".json"),JSON.stringify({schemaVersion:3,agentId,surfaces,operations:[]}));
  const events:PaneEvent[]=[];
  for(let i=0;i<20;i++){
    const stop=await repo.watchPanes(agentId,event=>events.push(event));
    stop();
  }
  assert.equal(events.length,20);
  for(const event of events){
    assert.deepEqual(event,{open:{surfaceId:"pane-499",position:500},deleted:[]});
    paneWatchRpc.event.parse(event);
  }
});

test("layout decisions isolate agents and respect hidden Explorer tabs",()=>{
  const tab=(id:string,agentId:string,panelId:string)=>({id,panelId,params:{agentId,surfaceId:"same"},
    paneId:"main",title:"Shared",locations:[],modified:false});
  const state:PluginWorkspaceLayoutState={
    focusedPaneId:"main",focusedTabId:"chat",explorer:{visible:false},
    panes:[{id:"main",kind:"main",tabIds:["chat"],activeTabId:"chat"}],
    tabs:[tab("chat","b","paseo/agent"),tab("hidden","a",qualifiedSurfacePanelId),tab("other","b",qualifiedSurfacePanelId)],
  };
  const closed:string[]=[];
  const layout={get:()=>state,close:(id:string)=>{closed.push(id);}} as PluginWorkspaceLayout;
  assert.equal(canAutoOpen(state,"a"),false);
  assert.equal(canAutoOpen(state,"b"),true);
  assert.equal(existingSurface(layout,"a","same")?.id,"hidden");
  closeDeleted(layout,"a",["same"]);
  assert.deepEqual(closed,["hidden"]);
});

test("a late copy reply respects a close or a focus change, but a new click can reopen",async()=>{
  let focus="a";
  const pane={id:"tab",panelId:qualifiedSurfacePanelId,params:{agentId:"a",surfaceId:"copied"}};
  let visible=false;
  let notify:(()=>void)|undefined;
  const opens:string[]=[];
  const layout={
    get:()=>({focusedTabId:focus,tabs:[{id:focus,panelId:"paseo/agent",params:{agentId:focus}},...(visible?[pane]:[])]}),
    subscribe(listener:()=>void){notify=listener;return ()=>{notify=undefined;};},
    open(){opens.push(focus);return {tabId:pane.id,paneId:"main"};},
  } as unknown as PluginWorkspaceLayout;
  await openCopy(layout,"a","workspace",async open=>{
    visible=true;notify!();
    visible=false;notify!();
    open("copied",true);
    return true;
  });
  assert.equal(notify,undefined);
  await openCopy(layout,"a","workspace",async open=>{
    focus="b";open("next",true);return true;
  });
  assert.equal(opens.length,0);
  focus="a";
  await openCopy(layout,"a","workspace",async open=>{open("copied",false);return true;});
  await openCopy(layout,"a","workspace",async open=>{open("new",true);return true;});
  assert.deepEqual(opens,["a","a"]);
  assert.equal(notify,undefined);
});

test("device pane delivery across React batches, local closes and reconnects",async t=>{
  const env=globalThis as {IS_REACT_ACT_ENVIRONMENT?:boolean};
  const previous=env.IS_REACT_ACT_ENVIRONMENT;
  env.IS_REACT_ACT_ENVIRONMENT=true;
  let receive:(event:PaneEvent)=>void;
  let loading=false,saving=false,failures=0,reloads=0,position=0;
  let disconnected=false;
  let loseReply=false;
  const promotions:string[]=[];
  const attempts:number[]=[];
  const opened:string[]=[];
  const layout={
    workspaceId:"w",
    get:()=>({focusedTabId:"chat",tabs:[{id:"chat",panelId:"paseo/agent",params:{agentId:"a"}}],panes:[]}),
    subscribe:()=>()=>{},
    open:({params}:{params:{surfaceId:string}})=>{
      opened.push(params.surfaceId);
      return {tabId:params.surfaceId,paneId:null};
    },
    close:()=>{},
  };
  const {repo}=await workspace(t);
  const {renderer,load,colors}=testClient({
    useWorkspaceLayout:(_:string,selector?:Function)=>selector?selector(layout.get()):layout,
    useSubscription:(_:unknown,_input:unknown,callback:typeof receive)=>{receive=callback;},
    useSettings:(def:{id:string;schema:{parse:(v:unknown)=>unknown}})=>({
      status:loading?"loading":"ready",saving,revision:String(reloads),
      values:def.id==="appearance"?def.schema.parse({}):{position},
      save:async(value:{position:number},revision:string)=>{
        attempts.push(value.position);
        if(failures>0){failures--;return false;}
        if(revision!==String(reloads))return false;
        position=value.position;return true;
      },
      reload:async()=>{reloads++;},
    }),
    useRpc:({name}:{name:string})=>(input:any)=>{
      if(name==="inline.project")return Promise.resolve(projectInline(input));
      if(name==="inline.promote"){
        promotions.push(input.operationId);
        return repo.promote(input).then(result=>{
          if(loseReply){loseReply=false;throw Error("Copy reply lost");}
          return result;
        });
      }
      if(name==="surface.get"){
        if(disconnected)return Promise.reject(Error("Disconnected"));
        return repo.get(input.agentId,input.surfaceId);
      }
      throw Error(name);
    },
  });
  const {PaneAutoOpen}=load("../client/surfaces");
  const {openCopy:copy}=load("../client/auto-open");
  const app=()=>createElement(PaneAutoOpen,{host:{id:"host"},workspaceId:"w",agentId:"a"});
  const send=(n:number)=>receive({open:{surfaceId:"p"+n,position:n},deleted:[]});
  let tree:any;
  const mount=async()=>act(async()=>{tree=renderer.create(app());});
  const unmount=async()=>act(async()=>tree.unmount());
  await mount();
  t.after(async()=>{await unmount();env.IS_REACT_ACT_ENVIRONMENT=previous;});
  await t.test("queue live opens while loading, batching or saving; delete cancels only its target",async()=>{
    loading=true;
    await act(async()=>{send(1);send(2);});
    await act(async()=>{send(3);receive({deleted:["p2"]});});
    loading=false;
    await act(async()=>tree.update(app()));
    saving=true;
    await act(async()=>{send(4);send(5);});
    saving=false;
    await act(async()=>tree.update(app()));
    assert.deepEqual(opened.slice(),["p1","p3","p4","p5"]);
    assert.equal(position,5);
  });
  await t.test("copy reply opens first, tab closes before watch, replay must not reveal it",async()=>{
    const start=opened.length;
    await copy(layout,"a","workspace",async (open:Function)=>{open("p6",true);return true;});
    // The fake layout exposes no tab after the call, as after a local close.
    await act(async()=>send(6));
    await unmount();await mount();
    await act(async()=>send(6));
    assert.deepEqual(opened.slice(start),["p6"]);
    assert.equal(position,6);
  });
  await t.test("revision conflict reloads and retries without reopening",async()=>{
    failures=1;
    await act(async()=>send(7));
    assert.equal(position,7);
    assert.equal(reloads,1);
    assert.deepEqual(attempts.slice(-2),[7,7]);
  });
  await t.test("persistent save failure does not spin or reopen on remount; save when available",async()=>{
    const start=opened.length;
    failures=10;
    await act(async()=>send(8));
    assert.ok(failures>0);
    await unmount();
    failures=0;
    await mount();
    await act(async()=>send(8));
    assert.deepEqual(opened.slice(start),["p8"]);
    assert.equal(position,8);
  });
  async function mountAnswer(agentId:string){
    const {useInlineSurface}=load("../client/inline-controller");
    let card:any,view:any;
    function Answer(){
      card=useInlineSurface({source:"<text>Copy me</text>",agentId,hostId:"host",workspaceId:"w",colors,delivery:{}},false);
      return null;
    }
    await act(async()=>{view=renderer.create(createElement(Answer));});
    const ids:string[]=[];
    const press=()=>act(async()=>{await card.copyToPane((id:string)=>ids.push(id));});
    return {ids,press,dispose:()=>act(async()=>view.unmount())};
  }
  await t.test("same input reuses a closed copy but gets a fresh identity after deletion",async()=>{
    const {ids,press,dispose}=await mountAnswer("a");
    try {
      await press();
      assert.ok(ids[0]);
      disconnected=true;
      await press();
      assert.equal(ids.length,1);
      assert.deepEqual((await repo.list("a")).map(item=>item.surfaceId),[ids[0]]);
      disconnected=false;
      await press();
      assert.equal(ids[1],ids[0]);
      assert.ok((await repo.mutate("a",{operation:"delete",operationId:"remove",surfaceId:ids[0],expectedRevision:1})).ok);
      await press();
      assert.ok(ids[2]);
      assert.notEqual(ids[2],ids[0]);
      assert.deepEqual((await repo.list("a")).map(item=>item.surfaceId),[ids[2]]);
    } finally {await dispose();}
  });
  await t.test("a lost copy reply replays the operation and replaces only a confirmed deletion",async()=>{
    const {ids,press,dispose}=await mountAnswer("b");
    try {
      const start=promotions.length;
      loseReply=true;
      await press();
      assert.equal(ids.length,0);
      const [first]=await repo.list("b");
      assert.ok((await repo.mutate("b",{operation:"delete",surfaceId:first.surfaceId,operationId:"remove",expectedRevision:1})).ok);
      await press();
      assert.equal(ids.length,1);
      assert.notEqual(ids[0],first.surfaceId);
      assert.deepEqual((await repo.list("b")).map(item=>item.surfaceId),ids);
      assert.equal(promotions.length,start+3);
      assert.equal(promotions[start],promotions[start+1]);
      assert.notEqual(promotions[start],promotions[start+2]);
    }finally{await dispose();}
  });
  await t.test("a lost reply without deletion does not create a duplicate",async()=>{
    const {ids,press,dispose}=await mountAnswer("c");
    try {
      const start=promotions.length;
      loseReply=true;
      await press();await press();
      assert.equal(ids.length,1);
      assert.deepEqual((await repo.list("c")).map(item=>item.surfaceId),ids);
      assert.deepEqual(promotions.slice(start),[promotions[start],promotions[start]]);
    }finally{await dispose();}
  });
});
