import assert from "node:assert/strict";
import { copyFile, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import test, { type TestContext } from "node:test";
import React from "react";
import type { PluginServerContext } from "@getpaseo/plugin/server";
import { annotatedSchema, annotatedRpc } from "../shared/annotated.ts";
import { readAnnotatedImage } from "../server/annotated.ts";
import { applyProgram, project } from "../shared/engine.ts";
import contribute from "../index.server.ts";
import { colors, loadNative, renderer } from "./render-client.ts";

const points = [["nav","Navigation",0,0,"Choose a view."],["work","Work area",1,1,"Review the item."]];
const props = {title:"Workspace",path:"screen.png",points,alt:"A workspace screenshot"};
async function workspace(t:TestContext) {
  const base = await mkdtemp(join(tmpdir(),"annotated-"));
  t.after(async()=>{assert.ok(resolve(base).startsWith(resolve(tmpdir())));await rm(base,{recursive:true,force:true});});
  const cwd = join(base,"workspace");
  await mkdir(cwd);
  await copyFile(new URL("../assets/work-pane.png",import.meta.url),join(cwd,"screen.png"));
  return {base,cwd};
}

test("annotation contract keeps locations inside the image and rejects duplicate IDs and nonlocal sources",()=>{
  assert.deepEqual(annotatedSchema.parse(props),props);
  for(const path of ["https://example.com/a.png","data:image/png;base64,abc","../screen.png","/screen.png","C:\\screen.png",".secrets/screen.png","a//screen.png","a/../screen.png","a.svg","a.png:stream","CON.png"])
    assert.equal(annotatedSchema.safeParse({...props,path}).success,false,path);
  for(const invalid of [[...points,points[0]],[["a","Label",-0.01,0,"Text"]],[["a","Label",0,1.01,"Text"]]])
    assert.equal(annotatedSchema.safeParse({...props,points:invalid}).success,false);
  assert.equal(annotatedRpc.input.safeParse({agentId:"agent",path:"screen.png",cwd:"elsewhere"}).success,false);
});

test("OpenUI and A2UI project the same image path and positional annotations",()=>{
  const source='root=AnnotatedVisual("Workspace","screen.png",'+JSON.stringify(points)+',"A workspace screenshot")';
  for(const id of [undefined,"annotated"]) {
    const {components} = project(applyProgram(undefined,source,id));
    assert.equal(components[0].type,"AnnotatedVisual");
    assert.deepEqual(components[0].props,props);
  }
});

test("image loading is bounded, checks raster content, and resolves only within the workspace",async t=>{
  const {base,cwd} = await workspace(t);
  const image = await readAnnotatedImage(cwd,"./screen.png");
  assert.match(image.uri,/^data:image\/png;base64,/);
  assert.ok(image.width>0&&image.height>0);
  await writeFile(join(cwd,"fake.png"),'<svg onload="fetch(\'https://example.com\')"/>');
  await assert.rejects(readAnnotatedImage(cwd,"fake.png"),/valid PNG/);
  const oversized = await readFile(join(cwd,"screen.png"));
  oversized.writeUInt32BE(20001,16);
  await writeFile(join(cwd,"oversized.png"),oversized);
  await assert.rejects(readAnnotatedImage(cwd,"oversized.png"),/20,000 pixels/);
  oversized.writeUInt32BE(5000,16);oversized.writeUInt32BE(5000,20);
  await writeFile(join(cwd,"oversized.png"),oversized);
  await assert.rejects(readAnnotatedImage(cwd,"oversized.png"),/20 megapixels/);
  await writeFile(join(cwd,"truncated.png"),oversized.subarray(0,32));
  await assert.rejects(readAnnotatedImage(cwd,"truncated.png"),/valid PNG/);
  // The encoded JPEG is 20 by 10; EXIF orientation 6 displays it as 10 by 20.
  const jpeg=Buffer.from("ffd8ffe1002245786966000049492a0008000000010012010300010000000600000000000000ffc0000b08000a001401011100ffd9","hex");
  await writeFile(join(cwd,"portrait.jpg"),jpeg);
  const portrait=await readAnnotatedImage(cwd,"portrait.jpg");
  assert.deepEqual([portrait.width,portrait.height],[10,20]);
  await writeFile(join(cwd,"large.png"),Buffer.alloc(8*1024*1024+1));
  await assert.rejects(readAnnotatedImage(cwd,"large.png"),/8 MiB/);
  for(const path of ["../screen.png","https://example.com/a.png",".hidden.png"])
    await assert.rejects(readAnnotatedImage(cwd,path));
  await assert.rejects(readAnnotatedImage("relative", "screen.png"),/local workspace/);
  const outside=join(base,"outside");
  await mkdir(outside);
  await copyFile(join(cwd,"screen.png"),join(outside,"secret.png"));
  await symlink(outside,join(cwd,"linked"),process.platform==="win32"?"junction":"dir");
  await assert.rejects(readAnnotatedImage(cwd,"linked/secret.png"),/outside the workspace/);
});

test("annotated RPC resolves the selected active agent workspace and refuses archived agents",async t=>{
  const {base,cwd} = await workspace(t);
  let handler!:(input:unknown,context:unknown)=>Promise<unknown>;
  const home=process.env.PASEO_HOME;
  try {
    process.env.PASEO_HOME=base;
    const dispose=contribute({registerSettings:()=>({read:async()=>({status:"ready",values:{}})}),addHook(){},handle(rpc:{name:string},callback:typeof handler){if(rpc.name===annotatedRpc.name)handler=callback;}} as unknown as PluginServerContext);
    t.after(dispose);
  } finally {if(home===undefined)delete process.env.PASEO_HOME;else process.env.PASEO_HOME=home;}
  let archivedAt:string|null=null;
  const context={paseo:{agents:{ref:(id:string)=>{assert.equal(id,"owner");return {refresh:async()=>({agent:{cwd,archivedAt}})};}}}};
  assert.deepEqual(await handler({agentId:"owner",path:"screen.png"},context),await readAnnotatedImage(cwd,"screen.png"));
  archivedAt="yesterday";
  await assert.rejects(handler({agentId:"owner",path:"screen.png"},context),/archived/);
});

test("selection reveals the matching explanation, keeps bytes out of questions, and clears stale workspace images",async()=>{
  const calls:unknown[]=[];
  const load=async(input:unknown)=>{calls.push(input);return {uri:"data:image/png;base64,PRIVATE_BYTES",width:200,height:100};};
  const {AnnotatedVisual}=loadNative(React.createElement,"annotated",{
    react:React,"react-native":{Image:"Image",Pressable:"Pressable",Text:"Text",View:"View"},
    "@getpaseo/plugin/client":{useRpc:()=>load},
    "./design":{body:()=>({}),border:()=>({}),caption:()=>({}),heading:()=>({}),inset:()=>({}),row:{},stack:{}},
    "./presentation":{Action:(p:object)=>React.createElement("Action",p),HeaderRow:(p:{children:React.ReactNode})=>React.createElement("Header",null,p.children)},
    "./data-question":{DataQuestion:(p:object)=>React.createElement("Question",p)},"./requests":{errorText:String},
  });
  const context={colors,agentId:"owner"};
  const component={id:"root",type:"AnnotatedVisual",props};
  let mounted:any;
  await renderer.act(async()=>{mounted=renderer.create(React.createElement(AnnotatedVisual,{component,context}));});
  assert.equal(calls.length,0);
  assert.equal(mounted.root.findAllByType("Image").length,0);
  await renderer.act(async()=>mounted.root.findAllByType("Action").find((node:any)=>node.props.label==="Load image").props.onPress());
  assert.deepEqual(JSON.parse(JSON.stringify(calls)),[{agentId:"owner",path:"screen.png"}]);
  assert.equal(mounted.root.findByType("Image").props.source.uri,"data:image/png;base64,PRIVATE_BYTES");
  const markers=mounted.root.findAllByType("Pressable");
  assert.equal(markers[1].props.style.left,"100%");
  await renderer.act(async()=>markers[1].props.onPress());
  assert.ok(mounted.root.findAllByType("Text").some((node:any)=>node.props.children==="Review the item."));
  const question=mounted.root.findByType("Question").props;
  assert.equal(question.target,"Work area");
  assert.ok(!JSON.stringify(question).includes("PRIVATE_BYTES"));
  await renderer.act(async()=>mounted.update(React.createElement(AnnotatedVisual,{component,context:{...context,agentId:undefined}})));
  assert.equal(mounted.root.findAllByType("Image").length,0);
  assert.equal(mounted.root.findAllByType("Question").length,0);
  await renderer.act(async()=>mounted.update(React.createElement(AnnotatedVisual,{component,context:{...context,preview:true}})));
  assert.equal(calls.length,1);
  await renderer.act(async()=>mounted.unmount());
});
