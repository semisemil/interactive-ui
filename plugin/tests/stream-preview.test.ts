import assert from "node:assert/strict";
import test from "node:test";
import { act, createElement as h } from "react";
import { streamingPreview } from "../client/stream-preview.ts";
import { projectInline } from "../server/inline.ts";
import { colors, loadClient, renderer } from "./render-client.ts";

const source = '$name="Draft"\nroot=Card("Release",[TextInput("Name",$name),Text("Review")])';
const fence = "```openui-lang\n";

for(const alias of ["MyView","@MyView"]){
  test("a declared uppercase alias previews as root="+alias,()=>{
    const declaration='MyView=Metric("N",1)',root="root="+alias;
    for(const body of [declaration+"\n"+root,root+"\n"+declaration]){
      assert.equal(streamingPreview(fence+body+"\n","streaming","openui"),body);
      for(const protocol of ["openui","a2ui"] as const){
        const [metric]=projectInline({source:body,protocol}).components;
        assert.equal(metric.type,"Metric");
        assert.equal(metric.props.title,"N");
        assert.equal(metric.props.value,1);
      }
    }
  });
}

test("preview waits for a complete call or root right-hand side",()=>{
  for(const body of ["Metric","root=","root= // note","root=\n# note","root=Metric","root=Metric(","root=Metric(\"N\",1+",
    'MyView=Metric("N",1)\nroot=Metric','// MyView=Metric("N",1)\nroot=@MyView',
    'root=Metric("N",1)+'])
    assert.equal(streamingPreview(fence+body+"\n","streaming","openui"),undefined,body);
  for(const body of ['root=Metric("N",1+2)','root=\nMetric("N",1+2)']){
    assert.equal(streamingPreview(fence+body+"\n","streaming","openui"),body);
    for(const protocol of ["openui","a2ui"] as const)assert.doesNotThrow(()=>projectInline({source:body,protocol}));
  }
});

test("a comment-separated call head previews the original complete source",()=>{
  const chained='n=2; Metric // note\n("N",n)';
  assert.equal(streamingPreview(fence+chained+"\n","streaming","openui"),chained);
  for(const gap of [" // note\n"," # note\n\n","\n"]){
    const body="Metric"+gap+'("N",1+2)';
    assert.equal(streamingPreview(fence+body+"\n","streaming","openui"),body);
    assert.equal(streamingPreview(fence+body,"streaming","openui"),undefined);
    assert.equal(streamingPreview(fence+body+"\n","streaming","a2ui"),undefined);
    for(const protocol of ["openui","a2ui"] as const)
      assert.deepEqual(projectInline({source:body,protocol}),projectInline({source:'Metric("N",1+2)',protocol}));
  }
});

test("stream preview requires a terminated balanced root and an open inline fence", () => {
  assert.equal(streamingPreview(fence+source+"\n","streaming","openui"),source);
  const compact=source.replace("root=","");
  assert.equal(streamingPreview(fence+compact+"\n","streaming","openui"),compact);
  assert.deepEqual(projectInline({source:compact}),projectInline({source}));
  for (const text of [fence+source, fence+'root=Text("unfinished\n', fence+'root=Column([Text("x")\n',
    fence+compact, fence+'Column([Text("x")\n', fence+'// Text("x")\n', fence+'part=Card("Box",[\nText("x")])\n',
    fence+'root=Text("x")]\n', fence+'text=Text("root=Text()")\n',
    "```openui-pane\n"+source+"\n", "```a2ui\n"+source+"\n", "````markdown\n"+fence+source+"\n",
    fence+source+"\n```", fence+'// root=Text("x")\n']) {
    assert.equal(streamingPreview(text,"streaming","openui"),undefined,text);
  }
  assert.equal(streamingPreview(fence+source+"\n","complete","openui"),undefined);
  assert.equal(streamingPreview(fence+source+"\n","streaming","a2ui"),undefined);
  const quoted='root=Text("[quoted] \\\" ) root=")';
  assert.equal(streamingPreview(fence+quoted+"\n","streaming","openui"),quoted);
});

test("timeline shows early visual content without accepting edits and enables only the closed program", async t => {
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  let tree: any, text = fence+source+"\n", requests = 0;
  const calls: unknown[] = [];
  const attributes: string[][] = [];
  const project = async(input:Parameters<typeof projectInline>[0])=>{requests++;return projectInline(input);};
  const host = {
    defineTranslations:()=>({}),useTranslation:()=>({locale:"en"}),
    useSettings:()=>({status:"ready",values:{language:"en",theme:"fieldwork",formDestination:"send"}}),
    useAgent:()=>({protocol:"openui",workspaceId:"w"}),useWorkspaceLayout:()=>({}),
    usePaseo:()=>({agents:{ref:()=>({send:(message:unknown)=>calls.push(message)})}}),
    useRpc:({name}:{name:string})=>name==="inline.project"?project:()=>{throw Error("Unexpected mutation: "+name);},
  };
  const native={View:"View",Text:"Text",TextInput:"TextInput",ScrollView:"ScrollView",Pressable:"Pressable",
    Platform:{OS:"web"},useWindowDimensions:()=>({width:1200,height:900})};
  const {ProtocolTimeline}=loadClient(host,native,()=>{})("./client/protocol-timeline");
  const timestamp=new Date();
  const render=()=>h(ProtocolTimeline,{agentId:"a",host:{id:"h"},timestamp,theme:{colors},item:{data:{text,phase:"streaming"}}});
  t.after(async()=>{await act(async()=>tree?.unmount());delete (globalThis as any).IS_REACT_ACT_ENVIRONMENT;});
  await act(async()=>{tree=renderer.create(render(),{createNodeMock:()=>({setAttribute:(...args:string[])=>attributes.push(args)})});});
  assert.ok(attributes.some(([name])=>name==="inert"),"web preview descendants cannot receive keyboard focus");
  assert.equal(tree.root.findByType("TextInput").props.value,"Draft");
  assert.ok(tree.root.findAllByType("View").some((node:any)=>node.props.pointerEvents==="none"&&node.props.importantForAccessibility==="no-hide-descendants"));
  assert.equal(tree.root.findAllByType("Pressable").some((node:any)=>node.props.accessibilityLabel==="Copy to work pane"),false);
  // Invoke the handler directly too: native pointer suppression is not the only guard.
  await act(async()=>tree.root.findByType("TextInput").props.onChangeText("must not carry over"));
  assert.equal(requests,1);
  text+="```";
  await act(async()=>tree.update(render()));
  assert.equal(tree.root.findByType("TextInput").props.value,"Draft");
  assert.equal(requests,1,"a validated preview can seed the identical final projection");
  const input=tree.root.findByType("TextInput");
  await act(async()=>input.props.onChangeText("Live draft"));
  text+="\nMore prose";
  await act(async()=>tree.update(render()));
  assert.equal(tree.root.findByType("TextInput"),input);
  assert.equal(input.props.value,"Live draft");
  const errorVisible=()=>tree.root.findAllByType("Text").some((node:any)=>node.props.accessibilityRole==="alert");
  text+="\n"+fence+'root=MissingWidget("Not finished")\n';
  await act(async()=>tree.update(render()));
  assert.equal(tree.root.findByType("TextInput"),input,"a later streamed block cannot remount an edited closed card");
  assert.equal(input.props.value,"Live draft");
  assert.equal(errorVisible(),false,"a speculative projection failure is not a final error");
  text+="```";
  await act(async()=>tree.update(render()));
  assert.equal(errorVisible(),true,"closing invalid source restores the normal diagnostic");
  assert.equal(tree.root.findByType("TextInput"),input);
  assert.equal(input.props.value,"Live draft");
  assert.deepEqual(calls,[]);
});
