import assert from "node:assert/strict";
import test from "node:test";
import { act, createElement } from "react";
import { colors, loadClient, renderer } from "./render-client.ts";

for (const type of ["Table","DataView"]) test(type+" explores the text shown in its cells",async t=>{
  const env=globalThis as typeof globalThis & {IS_REACT_ACT_ENVIRONMENT?:boolean};
  const previous=env.IS_REACT_ACT_ENVIRONMENT;
  env.IS_REACT_ACT_ENVIRONMENT=true;
  let tree:ReturnType<typeof renderer.create>;
  t.after(async()=>{
    if(tree)await act(async()=>tree.unmount());
    if(previous===undefined)delete env.IS_REACT_ACT_ENVIRONMENT;
    else env.IS_REACT_ACT_ENVIRONMENT=previous;
  });
  const data={columns:["**Name**","Score"],rows:[["Red *pear*", "~~10~~"],["Plum","2"]]};
  const native={Text:"Text",View:"View",Pressable:"Pressable",ScrollView:"ScrollView",TextInput:"TextInput",
    Platform:{OS:"web"},useWindowDimensions:()=>({width:900,height:600})};
  const {Analytics}=loadClient({defineTranslations:()=>({}),useTranslation:()=>({locale:"en"}),useRpc:()=>async()=>data},native,()=>{})("./client/analytics");
  const context={colors:{...colors,styleId:"fieldwork"},agentId:"a",ask:async()=>{}};
  const file=type==="DataView";
  const component={type,props:{title:"**Fruit**",...(file?{path:"data.csv"}:data)}};
  await act(async()=>{tree=renderer.create(createElement(Analytics,{component,context}));});
  const named=(label:string)=>tree.root.findAllByProps({accessibilityLabel:label})[0];
  const press=async(label:string)=>act(async()=>{named(label).props.onPress();});
  if(file)await press("Load data");
  const name=file?"**Name**":"Name";
  const fruit=file?"Red *pear*":"Red pear";
  assert.ok(named("Sort by "+name));
  assert.ok(named("Select row: "+fruit));
  const text=tree.root.findAllByType("Text");
  assert.ok(text.some((node:any)=>node.children[0]==="Fruit"&&node.props.style.fontWeight==="700"));
  assert.ok(text.some((node:any)=>file?node.children[0]===fruit:
    node.children[0]==="pear"&&node.props.style.fontStyle==="italic"));
  assert.equal(named("Sort by Score").findByType("Text").children.join(""),"Score");
  await press("Sort by Score");
  assert.equal(named("Sort by Score, ascending").findByType("Text").children.join(""),"Score ↑");
  if(!file){
    const rows=tree.root.findAllByType("Pressable").map((node:any)=>node.props.accessibilityLabel)
      .filter((label:string)=>label?.startsWith("Select row:"));
    assert.deepEqual(rows,["Select row: Plum","Select row: Red pear"]);
  }
  await press("Explore ▾");
  await act(async()=>{named("Search all columns").props.onChangeText("red pear");});
  assert.equal(!!named("Select row: "+fruit),!file);
  await act(async()=>{
    named("Search all columns").props.onChangeText("");
    tree.root.findByProps({title:"Filter column"}).props.onValueChange({value:"0"});
  });
  await act(async()=>{named("Filter "+name).props.onChangeText("*");});
  assert.equal(!!named("Select row: "+fruit),file);
});
