import test from "node:test";
import assert from "node:assert/strict";
import {mkdtemp,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {TimelineProjection} from "../server/projection.ts";
import type {SurfaceView} from "../shared/surface.ts";
import type {PluginHandlerContext} from "@getpaseo/plugin/server";

test("timeline live/settled projection is idempotent and recovers a pending publication",async()=>{
 const dir=await mkdtemp(join(tmpdir(),"iui-projection-"));
 try {
  const rows=new Map<string,any>();
  let fail=true;
  const paseo={agents:{ref(){return {timeline:{async append(row:any){if(fail)throw Error("transport failure");rows.set(row.id,row);return {seq:rows.size,epoch:"test"};}}};}}} as unknown as PluginHandlerContext["paseo"];
  const surface:SurfaceView={agentId:"a",surfaceId:"todo",title:"Todo",revision:1,presentation:"inline",deleted:false,components:[],conflicts:[],updatedAt:new Date().toISOString()};
  const first=new TimelineProjection(dir);
  await assert.rejects(first.publish(paseo,surface,"turn1","create"),/transport failure/);
  fail=false;
  const restored=new TimelineProjection(dir);
  await restored.publish(paseo,surface,"turn1","create");
  assert.equal(rows.size,1);
  await restored.settle(paseo,"a","turn1");
  assert.equal(rows.size,2);
  assert.equal([...rows.values()].filter(r=>!r.data.retired).length,1);
  await restored.publish(paseo,surface,"turn2","create");
  assert.equal(rows.size,2);
  await restored.publish(paseo,{...surface,revision:2},"turn2","patch");
  assert.equal(rows.size,3);
  await restored.settle(paseo,"a","turn2");
  assert.equal([...rows.values()].filter(r=>!r.data.retired).length,1);
  assert.equal([...rows.values()].find(r=>!r.data.retired).data.revision,2);
 }finally{await rm(dir,{recursive:true,force:true});}
});

test("pane creation posts one durable chat reference and updates do not add rows",async()=>{
 const dir=await mkdtemp(join(tmpdir(),"iui-pane-projection-"));
 try{
  const rows=new Map<string,any>();
  const paseo={agents:{ref(){return {timeline:{async append(row:any){rows.set(row.id,row);}}};}}} as unknown as PluginHandlerContext["paseo"];
  const pane:SurfaceView={agentId:"a",surfaceId:"analysis",title:"Analysis",revision:1,presentation:"pane",deleted:false,components:[],conflicts:[],updatedAt:new Date().toISOString()};
  const projection=new TimelineProjection(dir);
  await projection.publish(paseo,pane,"turn1","create");
  await projection.settle(paseo,"a","turn1");
  await new TimelineProjection(dir).publish(paseo,{...pane,revision:2},"turn2","edit");
  await projection.settle(paseo,"a","turn2");
  assert.equal(rows.size,1);
  assert.equal([...rows.values()][0].data.presentation,"pane");
 }finally{await rm(dir,{recursive:true,force:true});}
});
