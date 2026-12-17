import assert from "node:assert/strict";
import test, {type TestContext} from "node:test";
import {act,createElement as h} from "react";
import {inlineRuns as richTextRuns} from "../shared/markdown.ts";
import {experiences} from "../shared/experiences.ts";
import {experienceGallery} from "../shared/experience-gallery.ts";
import {applyProgram,project} from "../shared/engine.ts";
import {colors,loadClient,renderer} from "./render-client.ts";

async function mount(t:TestContext,type:string,props:Record<string,unknown>) {
  const env=globalThis as typeof globalThis & {IS_REACT_ACT_ENVIRONMENT?:boolean};
  const prior=env.IS_REACT_ACT_ENVIRONMENT;
  env.IS_REACT_ACT_ENVIRONMENT=true;
  const native={View:"View",Text:"Text",Pressable:"Pressable",Platform:{OS:"android"},useWindowDimensions:()=>({width:390,height:844})};
  const {Experience}=loadClient({},native,()=>{})("./client/experiences");
  let tree:ReturnType<typeof renderer.create>;
  const ui=(next:Record<string,unknown>)=>h(Experience,{component:{id:"lesson",type,props:next},colors});
  await act(async()=>{tree=renderer.create(ui(props));});
  t.after(async()=>{await act(async()=>tree.unmount());if(prior===undefined)delete env.IS_REACT_ACT_ENVIRONMENT;else env.IS_REACT_ACT_ENVIRONMENT=prior;});
  const button=(label:string)=>tree.root.findAllByType("Pressable").find((node:{props:{accessibilityLabel?:string}})=>node.props.accessibilityLabel===label);
  const has=(text:string)=>tree.root.findAllByType("Text").some((node:{props:{children:unknown}})=>String(Array.isArray(node.props.children)?node.props.children.join(""):node.props.children)===text);
  return {tree,button,has,press:async(label:string)=>{const found=button(label);assert.ok(found,label);assert.ok(!found.props.disabled,label+" enabled");await act(async()=>found.props.onPress());},update:async(next:Record<string,unknown>)=>{await act(async()=>tree.update(ui(next)));}};
}

test("experience gallery works in both projection backends",()=>{
  for(const example of experienceGallery) for(const id of [undefined,"sample"]){
    const surface=project(applyProgram(undefined,example.source,id));
    if(example.id==="rich-text"){
      assert.ok(surface.components.some(component=>component.type==="Table" && JSON.stringify(component.props).includes("~~legacy~~")));
      assert.ok(surface.components.some(component=>component.type==="Text" && JSON.stringify(component.props).includes("*updated*")));
    }else assert.ok(surface.components.some(component=>component.type in experiences),example.id);
  }
});

test("experience data rejects invalid baselines, ragged rows and ambiguous answers",()=>{
  assert.equal(experiences.Compare.safeParse({title:"Compare",options:["A","B"],rows:[["Cost",[1,2]]],baseline:2}).success,false);
  assert.equal(experiences.Compare.safeParse({title:"Compare",options:["A","B"],rows:[["Cost",[1,2,3]]]}).success,false);
  for(const options of [[["a","A","Feedback"],["a","B","Feedback"]],[["a","A","Feedback"],["b","B","Feedback"]]])
    assert.equal(experiences.KnowledgeCheck.safeParse({question:"Which?",options,correctId:"missing",hint:"Hint"}).success,false);
  assert.equal(experiences.Step.safeParse({title:"Step",steps:[]}).success,false);
  assert.equal(experiences.RichText.safeParse({markdown:"a".repeat(12001)}).success,false);
});

test("step navigation changes explanation, state and highlight and honors endpoints",async t=>{
  const ui=await mount(t,"Step",{title:"Lookup",steps:[["Find","Look up key",[["Value",0,true]]],["Fetch","Call origin",[["Value",1,false]]]]});
  assert.equal(ui.button("Previous").props.disabled,true);
  assert.ok(ui.has("Look up key"));assert.ok(ui.has("→ Value"));assert.ok(ui.has("0"));
  await ui.press("Next");
  assert.ok(ui.has("Call origin"));assert.ok(ui.has("Value"));assert.ok(ui.has("1"));assert.ok(!ui.has("Look up key"));
  assert.equal(ui.button("Next").props.disabled,true);
  await ui.press("Previous");assert.ok(ui.has("Look up key"));
});

test("comparison changes baseline, calculates signed deltas and filters matching rows",async t=>{
  const ui=await mount(t,"Compare",{title:"Plans",options:["A","B","C"],rows:[["Price",[10,7,10]],["Same",[true,true,true]],["Mixed",[false,0,false]]],baseline:0});
  assert.ok(ui.has("Δ -3"));
  await ui.press("Differences only");assert.ok(!ui.has("Same"));assert.ok(ui.has("Mixed"));
  await ui.press("Baseline: B");assert.ok(ui.has("Δ +3"));assert.ok(ui.has("B (baseline)"));
  await ui.press("Differences only");assert.ok(ui.has("Same"));
});

test("comparison shows the decimal difference in both directions without rounding the original prices",async t=>{
  const ui=await mount(t,"Compare",{title:"Plans",options:["A","B"],rows:[["USD",[0.1,0.4]],["KRW",[150000,150000.01]]]});
  assert.ok(ui.has("Δ +0.3"));assert.ok(ui.has("Δ +0.01"));
  await ui.press("Baseline: B");
  assert.ok(ui.has("Δ -0.3"));assert.ok(ui.has("150000.01"));
});

test("inline details expand independently and collapse without a new response",async t=>{
  const ui=await mount(t,"InlineExploration",{title:"Concepts",items:[["Hit","Hit summary","Hit details"],["Miss","Miss summary","Miss details"]]});
  assert.ok(!ui.has("Hit details"));assert.ok(ui.has("Hit summary"));
  await ui.press("Hit");await ui.press("Miss");assert.ok(ui.has("Hit details"));assert.ok(ui.has("Miss details"));
  await ui.press("Hit");assert.ok(!ui.has("Hit details"));assert.ok(ui.has("Miss details"));
});

test("knowledge check reveals selected feedback only, supports hint and retries cleanly",async t=>{
  const props={question:"Which?",options:[["hit","Hit","Hit feedback"],["miss","Miss","Miss feedback"]],correctId:"hit",hint:"Stored value",explanation:"A cache hit avoids origin"};
  const ui=await mount(t,"KnowledgeCheck",props);
  assert.equal(ui.button("Check answer").props.disabled,true);assert.ok(!ui.has("Miss feedback"));
  await ui.press("Hint");assert.ok(ui.has("Stored value"));
  await ui.press("Miss");await ui.press("Check answer");assert.ok(ui.has("Miss feedback"));assert.ok(!ui.has("Hit feedback"));assert.ok(!ui.has(props.explanation));
  assert.equal(ui.button("Miss").props.disabled,true);
  await ui.press("Retry");assert.ok(!ui.has("Miss feedback"));assert.ok(!ui.has("Stored value"));
  await ui.press("Hit");await ui.press("Check answer");assert.ok(ui.has("Correct"));assert.ok(ui.has(props.explanation));
  await ui.update({...props,question:"Changed?"});assert.ok(!ui.has("Correct"));assert.equal(ui.button("Check answer").props.disabled,true);
});

test("rich text combines safe styles, preserves literal code and never interprets unknown HTML",()=>{
  const runs=richTextRuns('Plain <u>***ready***</u> `**literal**` <script>alert(1)</script>');
  assert.deepEqual(runs.find(run=>run.text==="ready"),{text:"ready",underline:true,bold:true,italic:true});
  assert.deepEqual(runs.find(run=>run.text==="**literal**"),{text:"**literal**",code:true});
  assert.ok(runs.some(run=>run.text.includes("<script>alert(1)</script>")));
  for(const markdown of ["**bold *both***","*italic **both***"]){
    const both=richTextRuns(markdown).find(run=>run.text==="both");
    assert.equal(both?.bold,true);assert.equal(both?.italic,true);
  }
  assert.equal(richTextRuns("unclosed **value").map(run=>run.text).join(""),"unclosed **value");
  assert.deepEqual(richTextRuns("<#abc>no color</#>"),[{text:"<#abc>no color</#>"}]);
  assert.deepEqual(richTextRuns("<u>~~removed~~</>"),[{text:"removed",strike:true,underline:true}]);
  assert.equal(richTextRuns("\\*literal\\* 2 * 3").map(run=>run.text).join(""),"*literal* 2 * 3");
});

test("rich text renders combined styles in native text spans rather than HTML",async t=>{
  const ui=await mount(t,"RichText",{markdown:'Start <u>***Ready***</u> `cache` <img src="x">'});
  const span=ui.tree.root.findAllByType("Text").find((node:{props:{children:unknown}})=>node.props.children==="Ready");
  assert.ok(span);
  assert.equal(span.props.style.color,undefined);
  assert.equal(span.props.style.fontWeight,"700");
  assert.equal(span.props.style.fontStyle,"italic");
  assert.equal(span.props.style.textDecorationLine,"underline");
  assert.ok(ui.tree.root.findAllByType("Text").some((node:{children:unknown[]})=>node.children.some(child=>typeof child==="string" && child.includes('<img src="x">'))));
  assert.equal(ui.tree.root.findAllByType("img").length,0);
});
