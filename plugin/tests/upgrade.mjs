import test from "node:test";
import assert from "node:assert/strict";
import {mkdtemp,readFile,writeFile,rm,readdir,stat} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {createHash} from "node:crypto";
import {SurfaceRepository} from "../server/repository.ts";

const agentId="upgrade-owner";
const stamp="2026-09-15T03:04:05.000Z";
function record(source,dataModel,extra={}){
  return {agentId,surfaceId:"saved",title:"Saved plan",presentation:"pane",revision:12,deleted:false,updatedAt:stamp,
    source,dataModel,drafts:[],past:[],future:[],undone:false,...extra};
}
async function fixture(t,records){
  const root=await mkdtemp(join(tmpdir(),"answer-upgrade-"));
  t.after(()=>rm(root,{recursive:true,force:true}));
  const file=join(root,createHash("sha256").update(agentId).digest("hex")+".json");
  const bytes=JSON.stringify({schemaVersion:1,agentId,surfaces:records,operations:[]},null,2);
  await writeFile(file,bytes);
  return {root,file,bytes,repo:new SurfaceRepository(root)};
}
test("editing a pane leaves its sibling file intact, even when another pane is unreadable",async t=>{
  const source="const state={n:1};<text>{state.n}</text>";
  const {root,repo,file,bytes}=await fixture(t,[record(source,{n:1}),record(source,{n:2},{surfaceId:"other"})]);
  assert.equal((await repo.list(agentId)).length,2);
  assert.equal(await readFile(file,"utf8"),bytes);
  const edit={agentId,surfaceId:"saved",operationId:"migrate",expectedRevision:12,patch:{n:3}};
  ok(await repo.edit(edit));
  const index=async()=>JSON.parse(await readFile(file,"utf8"));
  const first=await index();
  assert.equal(first.schemaVersion,3);
  assert.ok(!JSON.stringify(first).includes("const state"));
  const folder=file.replace(/\.json$/,".panes");
  const sibling=join(folder,first.surfaces[1].file+".json");
  const original=await readFile(sibling,"utf8");
  const before=await stat(sibling,{bigint:true});
  const reopened=new SurfaceRepository(root);
  ok(await reopened.edit({...edit,expectedRevision:13,operationId:"again",patch:{n:4}}));
  const next=await index();
  assert.notEqual(first.surfaces[0].file,next.surfaces[0].file);
  assert.deepEqual(next.surfaces[1],first.surfaces[1]);
  assert.equal((await stat(sibling,{bigint:true})).mtimeNs,before.mtimeNs);
  assert.equal(await readFile(sibling,"utf8"),original);
  assert.equal((await readdir(folder)).length,2);
  await writeFile(sibling,"corrupt");
  assert.equal((await reopened.get(agentId,"other")).ok,false);
  assert.equal(component(ok(await reopened.get(agentId,"saved")),"Text").props.text,"4");
  ok(await reopened.edit({...edit,expectedRevision:14,operationId:"last",patch:{n:5}}));
  assert.equal(await readFile(sibling,"utf8"),"corrupt");
  await writeFile(sibling,original);
  assert.equal(component(ok(await repo.get(agentId,"other")),"Text").props.text,"2");
  assert.equal(component(ok(await repo.get(agentId,"saved")),"Text").props.text,"5");
});

test("an interrupted split does not commit the edit or its retry receipt",async t=>{
  const source="const state={n:1};<text>{state.n}</text>";
  const {root,file,bytes,repo}=await fixture(t,[record(source,{n:1}),record(source,{n:7},{surfaceId:"other"})]);
  const folder=file.replace(/\.json$/,".panes");
  await writeFile(folder,"existing file");
  const edit={agentId,surfaceId:"saved",operationId:"split",expectedRevision:12,patch:{n:3}};
  assert.equal((await repo.edit(edit)).ok,false);
  assert.equal(await readFile(file,"utf8"),bytes);
  assert.equal(await readFile(folder,"utf8"),"existing file");
  await rm(folder);
  const second=new SurfaceRepository(root);
  const [first,other]=await Promise.all([
    repo.edit(edit),second.edit({...edit,surfaceId:"other",operationId:"edit-other",patch:{n:9}}),
  ]);
  assert.equal(ok(first).revision,13);
  assert.equal(ok(other).revision,13);
  assert.equal(component(ok(await second.get(agentId,"saved")),"Text").props.text,"3");
  assert.equal(component(ok(await repo.get(agentId,"other")),"Text").props.text,"9");
  assert.equal(ok(await second.edit(edit)).revision,13);
});
function ok(result){assert.equal(result.ok,true,result.error);assert.ok(result.surface);return result.surface;}
function component(view,type){const item=view.components.find(item=>item.type===type);assert.ok(item,`Missing ${type}`);return item;}
const nativeSource=JSON.stringify([{version:"1.0",createSurface:{surfaceId:"saved",catalogId:"https://paseo.sh/interactive-ui/catalog.json",components:[
  {id:"root",component:"Column",children:["units","notes","delivery"]},
  {id:"units",component:"Slider",label:"Units",min:0,max:10,step:1,value:{"@path":"/n"}},
  {id:"notes",component:"InputForm",title:"Notes",fields:[["note","Note","text"]],answers:{"@path":"/a"}},
  {id:"delivery",component:"GuidedChoice",topic:"Delivery",options:[["fast","Fast","One day"],["careful","Careful","Two days"]]},
],dataModel:{n:2,a:{}}}}]);
// Compiler markers were saved for compact-authored A2UI panes. Native-authored
// JSON books kept the JSON source and did not have this compiler marker.
const compactSource='$n=2\n$a={}\nunits=Slider("Units",$n,0,10)\nnotes=InputForm("Notes",[["note","Note","text"]],$a)\ndelivery=GuidedChoice("Delivery",[["fast","Fast","One day"],["careful","Careful","Two days"]])\nColumn([units,notes,delivery])';

test("upgrade reads authored old OpenUI and current state without rewriting the file or resetting to defaults",async t=>{
  const source='$n=2\nSlider("Units",$n,0,10)';
  const {repo,file,bytes,root}=await fixture(t,[record(source,{"$n":7})]);
  const restored=ok(await repo.get(agentId,"saved"));
  assert.equal(restored.revision,12);
  assert.equal(component(restored,"Slider").props.value,7);
  await repo.list(agentId);
  await repo.read(agentId,"saved");
  assert.equal(await readFile(file,"utf8"),bytes,"Conversion is non-destructive and must not migrate by overwriting original data on read");
  const edited=ok(await repo.edit({agentId,surfaceId:"saved",operationId:"after-upgrade",expectedRevision:12,componentId:component(restored,"Slider").id,prop:"value",value:9}));
  assert.equal(component(edited,"Slider").props.value,9);
  assert.equal(component(ok(await new SurfaceRepository(root).get(agentId,"saved")),"Slider").props.value,9);
});

test("saved A2UI compiler marker, selections, and private drafts survive removal of pane history",async t=>{
  const prior={title:"Saved plan",presentation:"pane",source:compactSource,dataModel:{"$n":3,"$a":{}},runtime:{kind:"a2ui",compiler:1,surfaceId:"saved"}};
  const saved=record(compactSource,{"$n":7,"$a":{}},{
    runtime:{kind:"a2ui",compiler:1,surfaceId:"saved"},
    selections:{delivery:{optionId:"careful"}},
    drafts:[{componentId:"notes",prop:"answers",target:"$a",baseValue:{},value:{note:"UPGRADE-PRIVATE-829"},version:2,conflict:false}],
    past:[{change:{by:"user",time:stamp,count:1,diffs:[{componentId:"units",label:"Units",before:"3",after:"7"}]},target:prior}],
  });
  const {root,file,bytes,repo}=await fixture(t,[saved]);
  let restored=ok(await repo.get(agentId,"saved"));
  assert.equal(component(restored,"Slider").props.value,7);
  assert.deepEqual(component(restored,"InputForm").props.answers,{note:"UPGRADE-PRIVATE-829"});
  assert.deepEqual(restored.selections,{delivery:{optionId:"careful"}});
  assert.ok(!("history" in restored));
  assert.ok(!JSON.stringify(await repo.read(agentId,"saved")).includes("UPGRADE-PRIVATE-829"));
  assert.equal(await readFile(file,"utf8"),bytes);
  ok(await repo.edit({agentId,surfaceId:"saved",operationId:"edit-upgraded",expectedRevision:12,componentId:"units",prop:"value",value:8}));
  const [stored]=JSON.parse(await readFile(file,"utf8")).surfaces;
  for(const key of ["past","future","undone"]) assert.ok(!(key in stored));
  const reopened=new SurfaceRepository(root);
  restored=ok(await reopened.get(agentId,"saved"));
  assert.equal(component(restored,"Slider").props.value,8);
  assert.deepEqual(component(restored,"InputForm").props.answers,{note:"UPGRADE-PRIVATE-829"});
  assert.deepEqual(restored.selections,{delivery:{optionId:"careful"}});
  assert.ok(!JSON.stringify(await reopened.read(agentId,"saved")).includes("UPGRADE-PRIVATE-829"));
});

for(const [format,source,runtime] of [["native JSON",nativeSource,undefined],["serialized old A2UI runtime",compactSource,nativeSource]]){
  test(`${format}: an independently authored saved record restores live state instead of createSurface defaults`,async t=>{
    const saved=record(source,{"$n":7,"$a":{}},{...(runtime?{runtime}:{}),selections:{delivery:{optionId:"careful"}}});
    const {root,repo,file,bytes}=await fixture(t,[saved]);
    let restored=ok(await repo.get(agentId,"saved"));
    assert.equal(component(restored,"Slider").props.value,7);
    assert.deepEqual(restored.selections,{delivery:{optionId:"careful"}});
    assert.equal(await readFile(file,"utf8"),bytes);
    restored=ok(await repo.edit({agentId,surfaceId:"saved",operationId:"edit-native",expectedRevision:12,componentId:"units",prop:"value",value:8}));
    assert.equal(component(restored,"Slider").props.value,8);
    assert.equal(component(ok(await new SurfaceRepository(root).get(agentId,"saved")),"Slider").props.value,8);
  });
}

test("unsupported historical document is not revived or erased and does not disable supported sibling panes",async t=>{
  const retired=record('<html><script>process.env.SECRET</script><p>PRIVATE-OLD-DOC-831</p></html>',{answer:"PRIVATE-OLD-DOC-831"});
  const supported=record('Slider("Units",$n=2,0,10)',{"$n":5},{surfaceId:"supported"});
  const {repo,file,bytes}=await fixture(t,[retired,supported]);
  const view=ok(await repo.get(agentId,"saved"));
  assert.equal(view.components.length,1);
  assert.equal(view.components[0].type,"Unsupported");
  assert.ok(!JSON.stringify(view).includes("PRIVATE-OLD-DOC-831"));
  const result=await repo.edit({agentId,surfaceId:"saved",operationId:"retired-edit",expectedRevision:12,componentId:"root",prop:"value",value:"changed"});
  assert.equal(result.ok,false);
  assert.equal(component(ok(await repo.get(agentId,"supported")),"Slider").props.value,5);
  assert.equal(await readFile(file,"utf8"),bytes);
});

test("unknown compiler versions fail closed without converting, repairing or truncating original storage",async t=>{
  const bad=record(nativeSource,{"$n":7,"$a":{}},{runtime:{kind:"a2ui",compiler:999,surfaceId:"saved"}});
  const {repo,file,bytes,root}=await fixture(t,[bad]);
  const result=await repo.get(agentId,"saved");
  assert.equal(result.ok,false,"A newer unknown saved runtime is not an empty new pane");
  const edit=await repo.mutate(agentId,{operation:"update",surfaceId:"saved",operationId:"bad-upgrade",expectedRevision:12,stateEdits:[{state:"n",value:8}]});
  assert.equal(edit.ok,false);
  assert.equal(await readFile(file,"utf8"),bytes);
  assert.deepEqual(await readdir(root),[file.split(/[\\/]/).at(-1)],"A failed upgrade leaves no temporary replacement");
});

test("old operation receipts survive rollover, retries, restart and a missing archive",async t=>{
  const {root,file,repo}=await fixture(t,[record('const state={n:1}; <text>{state.n}</text>',{n:1})]);
  const edit={agentId,surfaceId:"saved",operationId:"first",expectedRevision:12,patch:{n:2}};
  assert.equal(ok(await repo.edit(edit)).revision,13);
  const book=JSON.parse(await readFile(file,"utf8"));
  for(let i=0;i<1000;i++)book.operations.push({...book.operations[0],operationId:"old-"+i});
  await writeFile(file,JSON.stringify(book));
  assert.equal(ok(await repo.edit({...edit,operationId:"next",expectedRevision:13,patch:{n:3}})).revision,14);
  const resumed=new SurfaceRepository(root);
  const current=ok(await resumed.edit(edit));
  assert.equal(current.revision,14);
  assert.equal(component(current,"Text").props.text,"3");
  assert.match((await resumed.edit({...edit,patch:{n:4}})).error,/already been used/);
  const head=await readFile(file,"utf8");
  assert.ok(!head.includes("old-999"));
  const archive=(await readdir(root)).find(name=>name.endsWith(".operations.json"));
  assert.ok(archive);
  await rm(join(root,archive));
  // A previously loaded operation map must not authorize a new write if
  // its backing archive has since disappeared.
  assert.equal((await repo.edit({...edit,operationId:"warm",expectedRevision:14})).ok,false);
  const reader=new SurfaceRepository(root);
  assert.equal((await reader.list(agentId)).length,1);
  assert.equal(component(ok(await reader.get(agentId,"saved")),"Text").props.text,"3");
  assert.match((await reader.read(agentId,"saved")).source,/"n":3/);
  assert.equal((await reader.edit({...edit,operationId:"unsafe",expectedRevision:14})).ok,false);
  const failed=await new SurfaceRepository(root).edit(edit);
  assert.equal(failed.ok,false);
  assert.match(failed.error,/archive/);
  assert.equal(await readFile(file,"utf8"),head);
});

test("a pending delivery can be acknowledged after another edit rolls over completed receipts",async t=>{
  const source='const state={a:{},n:0};<box><text>{state.n}</text><inputform id="notes" fields={[["memo","Memo","text",false]]} answers={state.a} onChange={a=>({a})}/></box>';
  const {root,file,repo}=await fixture(t,[record(source,{a:{},n:0})]);
  const draft={agentId,surfaceId:"saved",operationId:"draft",expectedRevision:12,componentId:"notes",prop:"answers",value:{memo:"pending"}};
  ok(await repo.edit(draft));
  const book=JSON.parse(await readFile(file,"utf8"));
  for(let i=0;i<510;i++)book.operations.push({...book.operations[0],operationId:"older-"+i});
  await writeFile(file,JSON.stringify(book));
  const request={agentId,surfaceId:"saved",componentId:"notes",operationId:"submit",expectedRevision:13};
  let sends=0;
  const result=await repo.submit(request,async()=>{
    sends++;
    const other=new SurfaceRepository(root);
    ok(await other.edit({agentId,surfaceId:"saved",operationId:"during",expectedRevision:13,patch:{n:2}}));
    const retry=await other.submit(request,async()=>{sends++;});
    assert.match(retry.error,/uncertain/);
  });
  assert.equal(ok(result).revision,15);
  const reopened=new SurfaceRepository(root);
  assert.match((await reopened.read(agentId,"saved")).source,/pending/);
  assert.equal(ok(await reopened.submit(request,async()=>{sends++;})).revision,15);
  assert.equal(sends,1);
});

test("corrupt persisted JSON is reported and left byte-for-byte intact",async t=>{
  const {repo,file,root}=await fixture(t,[]);
  const broken='{"schemaVersion":1,"surfaces":[{"source":"unfinished';
  await writeFile(file,broken);
  assert.equal((await repo.get(agentId,"saved")).ok,false);
  assert.equal((await repo.mutate(agentId,{operation:"create",surfaceId:"new",operationId:"no-reset",title:"New",source:'Slider("Units",$n=2,0,10)'})).ok,false);
  assert.equal(await readFile(file,"utf8"),broken);
  assert.equal((await readdir(root)).length,1);
});
