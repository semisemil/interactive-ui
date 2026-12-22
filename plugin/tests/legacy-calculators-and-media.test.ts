import assert from "node:assert/strict";
import test,{type TestContext} from "node:test";
import {mkdtemp,rm,writeFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import type {PluginServerContext} from "@getpaseo/plugin/server";
import contribute from "../index.server.ts";
import {buildHint} from "../server/session.ts";
import {projectInline} from "../server/inline.ts";
import {paneCommand} from "../server/declarative.ts";
import {SurfaceRepository} from "../server/repository.ts";
import {sha256} from "../server/identity.ts";
import {catalogHelp,catalogGroups,schemas} from "../shared/catalog.ts";
import {usageComponents} from "../shared/component-usage.ts";
import {gallery} from "../shared/gallery.ts";
import {linkedDisplay} from "../shared/links.ts";
import {inlineMessages,openUiTimeline} from "../shared/inline.ts";
import {applyProgram,project,type SavedProgram} from "../shared/engine.ts";
import type {Component} from "../shared/surface.ts";

const retired=["Calculator","CacheCost","CardPreview","Comparison","RichText","InlineExploration","AnnotatedVisual"];
const noLegacy=new RegExp("\\b("+retired.join("|")+")\\b");
const fence=(language:string,body:string)=>"```"+language+"\n"+body+"\n```";
const agentId="history",surfaceId="work";
const source=[
  '$q=3',
  'qty=Calculator("Order",$q,10)',
  'double=Metric("Double",["*",$q,2])',
  'estimate=Calculator("Quote",2,7,"USD")',
  'cache=CacheCost("Bill",100,50,4,2,"USD")',
  'sample=CardPreview("News","<b>Not markup</b>","Send")',
  'distance=Comparison("Miles",[["A",4],{name:"B",value:7}])',
  'long=RichText("**'+"x".repeat(11996)+'**")',
  'details=InlineExploration("Learn",[["Hint","Summary","Answer"]])',
  'gone=AnnotatedVisual("Photo","photo.png",[["a","A",0.1,0.2,"Old point"]])',
  'root=Column([qty,double,estimate,cache,sample,distance,long,details,gone,Text("Tail")])',
].join("\n");
function inspect(components:Component[]){
  const byId=new Map(components.map(c=>[c.id,c]));
  assert.equal(byId.size,components.length);
  for(const c of components)assert.ok(!retired.includes(c.type),c.type);
  const title=(name:string)=>components.find(c=>c.props.title===name)!;
  const value=(name:string)=>linkedDisplay(title(name),byId)?.props.value;
  const input=(name:string)=>components.find(c=>c.props.label===name)!;
  const reveal=components.find(c=>c.type==="Reveal")!;
  const sample=components.find(c=>c.type==="Sample")!;
  assert.equal(byId.get("qty")!.type,"NumberInput");
  assert.equal(byId.get("qty")!.binding,"$q");
  assert.equal(byId.get("distance")!.type,"Chart");
  assert.deepEqual(byId.get("distance")!.props.values,[4,7]);
  assert.equal(byId.get("long")!.type,"Text");
  assert.equal(byId.get("long")!.props.text,"**"+"x".repeat(11996)+"**");
  assert.deepEqual(byId.get("gone"),{id:"gone",type:"Unsupported",props:{title:"Unsupported view"},editable:[]});
  assert.ok(components.some(c=>c.props.text==="Tail"));
  assert.ok(JSON.stringify(sample.props.tree).includes("<b>Not markup</b>"));
  const styles=linkedDisplay(sample,byId)!.props.styles as Record<string,unknown>;
  return {input,value,styles,open:!!linkedDisplay(reveal,byId)};
}

test("Calculator and media retirements remain in effect in both modes and every catalog group",()=>{
  for(const output of [buildHint(true),buildHint(false),catalogHelp(),catalogHelp("full"),...catalogGroups.split(",").map(g=>catalogHelp(g)),
    ...Object.keys(schemas),...usageComponents])assert.doesNotMatch(output,noLegacy);
  for(const item of gallery)assert.doesNotMatch(item.source,noLegacy);
  assert.equal(schemas.Text.safeParse({text:"x".repeat(12000)}).success,true);
  assert.equal(schemas.Text.safeParse({text:"x".repeat(12001)}).success,false);
});

async function historicalPane(t:TestContext,program:SavedProgram){
  const dir=await mkdtemp(join(tmpdir(),"wave-a-"));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const record={agentId,surfaceId,title:"Stored",revision:7,presentation:"pane",drafts:[],updatedAt:"2026-01-01",deleted:false,...program};
  await writeFile(join(dir,sha256(agentId)+".json"),JSON.stringify({agentId,schemaVersion:1,surfaces:[record],operations:[]}));
  return ()=>new SurfaceRepository(dir);
}
for(const protocol of ["openui","a2ui"] as const){
  test(protocol+" historical chat expands controls and honors linked values, decimal edits and toggles",()=>{
    const [chat]=inlineMessages(fence("openui-lang",source));
    let view=projectInline({source:chat.source,protocol});
    const before=inspect(view.components);
    assert.deepEqual(["Order","Double","Quote","Bill","Estimated savings"].map(before.value),[30,6,14,300,100]);
    assert.equal(before.open,false);
    const change=(componentId:string,value:number|boolean)=>view=projectInline({source,protocol,dataModel:view.dataModel,edit:{componentId,prop:"value",value}});
    change("qty",5);
    change(before.input("Unit price").id,7.25);
    change(before.input("Hit rate (%)").id,51);
    change(before.input("Padding (px)").id,24);
    change(before.input("Hint").id,true);
    const after=inspect(view.components);
    assert.deepEqual(["Order","Double","Quote","Bill","Estimated savings"].map(after.value),[50,10,14.5,298,102]);
    assert.equal(after.styles.padding,24);
    assert.equal(after.open,true);
    assert.throws(()=>change("gone",true),/not writable/);
  });
  test(protocol+" stored panes open without rewriting source or revision; sibling history and private values survive",async t=>{
    const reopen=await historicalPane(t,{source,dataModel:{
      $q:4,$iui0_estimate_qty:8,$iui0_estimate_price:7,$iui0_cache_requests:100,$iui0_cache_hit:75,
      $iui0_sample_padding:20,$iui0_sample_radius:12,$iui0_sample_gap:8,$iui0_sample_font:14,$iui0_sample_width:320,$iui0_sample_shadow:"Soft",
    },
      runtime:protocol==="a2ui"?{kind:"a2ui",compiler:1,surfaceId}:undefined});
    const result=await reopen().get(agentId,surfaceId);
    assert.equal(result.surface?.revision,7,result.error);
    const view=inspect(result.surface!.components);
    assert.deepEqual(["Order","Double","Quote","Bill"].map(view.value),[40,8,56,250]);
    assert.equal(view.styles.padding,20);
    assert.equal((await reopen().read(agentId,surfaceId,["estimate"]))?.source,'estimate=Calculator("Quote",8,7,"USD")');
    assert.equal((await reopen().read(agentId,surfaceId,["gone"]))?.source,source.split("\n")[9]);
    const edit=await reopen().edit({agentId,surfaceId,operationId:"edit",expectedRevision:7,componentId:"qty",prop:"value",value:6});
    assert.equal(edit.surface?.revision,8,edit.error);
    assert.equal(inspect((await reopen().get(agentId,surfaceId)).surface!.components).value("Double"),12);
    const toggle=await reopen().edit({agentId,surfaceId,operationId:"expand",expectedRevision:8,componentId:view.input("Hint").id,prop:"value",value:true});
    assert.equal(toggle.surface?.revision,9,toggle.error);
    assert.equal(inspect((await reopen().get(agentId,surfaceId)).surface!.components).open,true);
  });
  test(protocol+" fixed-price inputs remain Scene dependencies and support event reads",()=>{
    const source='$q=3\n$s={x:1}\nqty=Calculator("Cost",$q,2)\nroot=Column([qty,Scene("Read",$s,{x:[0,9]},[Metric("Value",["+","@x",$q])],"live",[{on:"action",target:"add",label:"Add",set:{x:["+","@x",1]}}])])';
    const {components}=projectInline({source,protocol,edit:{componentId:"qty",prop:"value",value:5}});
    const scene=components.find(c=>c.type==="Scene")!;
    assert.deepEqual(scene.sceneInputs,["qty"]);
    const metric=components.find(c=>c.props.title==="Value")!;
    assert.equal(linkedDisplay(metric,new Map(components.map(c=>[c.id,c])),undefined,{x:1})?.props.value,6);
  });
}

const native=JSON.stringify([{version:"1.0",createSurface:{surfaceId,components:[
  {id:"root",component:"Column",children:["editor","gone","sibling"]},
  {id:"editor",component:"Calculator",title:"Bill",quantity:{"@path":"/units"},unitPrice:7},
  {id:"gone",component:"AnnotatedVisual",title:"Photo",path:"private.png",points:[]},
  {id:"sibling",component:"Text",text:"Still here"},
]}}]);
test("saved native JSON remains editable and readable; new native fences are inert in either mode",async t=>{
  const reopen=await historicalPane(t,{source:native,dataModel:{$units:2}});
  const result=await reopen().get(agentId,surfaceId);
  assert.equal(result.surface?.revision,7,result.error);
  assert.equal(result.surface!.components.find(c=>c.id==="gone")?.type,"Unsupported");
  const edit=await reopen().edit({agentId,surfaceId,operationId:"edit",expectedRevision:7,componentId:"editor",prop:"value",value:4});
  assert.equal(edit.surface?.revision,8,edit.error);
  const read=JSON.parse((await reopen().read(agentId,surfaceId))!.source);
  assert.equal(read[0].createSurface.dataModel.units,4);
  assert.equal(read[0].createSurface.components[1].component,"Calculator");
  for(const protocol of ["openui","a2ui"] as const){
    const chat=fence("a2ui",native);
    assert.deepEqual(inlineMessages(chat),[]);
    assert.equal(openUiTimeline(chat,"complete",protocol),undefined);
    assert.equal(paneCommand(fence("a2ui-pane",'["work","New"]\n'+native),"turn",protocol),undefined);
    assert.throws(()=>paneCommand(fence("openui-pane",'["work","New"]\n'+native),"turn",protocol));
    for(const name of retired)assert.throws(()=>paneCommand(fence("openui-pane",'["work","New"]\n'+name+'("X")'),"turn",protocol));
  }
  const compact=applyProgram(undefined,'Text("still compact")',surfaceId);
  assert.equal(JSON.parse(compact.runtime!)[0].version,"1.0");
  assert.equal(project(compact).components[0].props.text,"still compact");
});

test("registered tools reject native sources before publishing; no image RPC remains",async t=>{
  const hooks=new Map<string,(args:unknown)=>Promise<any>>();
  const handlers=new Set<string>();
  t.after(contribute({
    registerSettings:()=>({read:async()=>({status:"ready",values:{defaultMode:"panels",defaultProtocol:"a2ui"}})}),
    addHook:(name:string,hook:(args:unknown)=>Promise<any>)=>hooks.set(name,hook),
    handle:({name}:{name:string})=>handlers.add(name),
  } as unknown as PluginServerContext));
  assert.equal(handlers.has("annotated.read"),false);
  const {metadata}=await hooks.get("agent.create.before")!({request:{config:{},metadata:{}}});
  const {tools,appendSystemPrompt}=await hooks.get("agent.open.before")!({request:{agentId,purpose:"interactive",background:false,labels:{},metadata,tools:[]}});
  const tool=(name:string)=>tools.find((t:{name:string})=>t.name==="interactive_ui_"+name);
  assert.doesNotMatch(appendSystemPrompt.join("\n"),noLegacy);
  for(const group of ["full","preview","explore","forms","charts","layout"])
    assert.doesNotMatch((await tool("catalog").execute({group})).text,noLegacy);
  for(const source of [native,"  "+native,fence("openui-lang",native),fence("a2ui",native),'Calculator("Test",2,7)']){
    const result=await tool("render").execute({operation:"create",operationId:"bad",surfaceId,title:"New",source},{agent:{id:agentId}});
    assert.equal(result.isError,true);
    assert.match(result.text,/compact OpenUI|disabled for new authoring/);
  }
});
