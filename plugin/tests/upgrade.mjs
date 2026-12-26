import test from "node:test";
import assert from "node:assert/strict";
import {mkdtemp,readFile,writeFile,rm,readdir} from "node:fs/promises";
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

test("corrupt persisted JSON is reported and left byte-for-byte intact",async t=>{
  const {repo,file,root}=await fixture(t,[]);
  const broken='{"schemaVersion":1,"surfaces":[{"source":"unfinished';
  await writeFile(file,broken);
  assert.equal((await repo.get(agentId,"saved")).ok,false);
  assert.equal((await repo.mutate(agentId,{operation:"create",surfaceId:"new",operationId:"no-reset",title:"New",source:'Slider("Units",$n=2,0,10)'})).ok,false);
  assert.equal(await readFile(file,"utf8"),broken);
  assert.equal((await readdir(root)).length,1);
});
