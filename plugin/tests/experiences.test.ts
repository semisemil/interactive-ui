import assert from "node:assert/strict";
import test, {type TestContext} from "node:test";
import {act,createElement as h} from "react";
import {inlineRuns as richTextRuns} from "../shared/markdown.ts";
import {historical} from "../shared/legacy.ts";
import {experienceGallery} from "../shared/experience-gallery.ts";
import {linkedDisplay} from "../shared/links.ts";
import {applyProgram,changeValue,project} from "../shared/engine.ts";
import {loadClient,renderer} from "./render-client.ts";

async function mount(t:TestContext,text:string) {
  const env=globalThis as typeof globalThis & {IS_REACT_ACT_ENVIRONMENT?:boolean};
  const prior=env.IS_REACT_ACT_ENVIRONMENT;
  env.IS_REACT_ACT_ENVIRONMENT=true;
  const native={View:"View",Text:"Text",Pressable:"Pressable",Platform:{OS:"android"},useWindowDimensions:()=>({width:390,height:844})};
  let tree:ReturnType<typeof renderer.create>;
  const {DisplayText}=loadClient({},native,()=>{})("./client/display-text");
  await act(async()=>{tree=renderer.create(h(DisplayText,{},text));});
  t.after(async()=>{await act(async()=>tree.unmount());if(prior===undefined)delete env.IS_REACT_ACT_ENVIRONMENT;else env.IS_REACT_ACT_ENVIRONMENT=prior;});
  return {tree};
}

test("experience gallery works in both projection backends",()=>{
  for(const example of experienceGallery) for(const id of [undefined,"sample"]){
    const surface=project(applyProgram(undefined,example.source,id));
    if(example.id==="rich-text"){
      assert.ok(surface.components.some(component=>component.type==="Table" && JSON.stringify(component.props).includes("~~legacy~~")));
      assert.ok(surface.components.some(component=>component.type==="Text" && JSON.stringify(component.props).includes("*updated*")));
    }else if(example.id==="exploration")assert.equal(surface.components.filter(c=>c.type==="Reveal").length,2);
    else assert.ok(surface.components.some(component=>component.type===({step:"Play",compare:"Select","knowledge-check":"Scene"})[example.id]),example.id);
  }
});

test("experience data rejects invalid baselines, ragged rows and ambiguous answers",()=>{
  assert.equal(historical.Compare.safeParse({title:"Compare",options:["A","B"],rows:[["Cost",[1,2]]],baseline:2}).success,false);
  assert.equal(historical.Compare.safeParse({title:"Compare",options:["A","B"],rows:[["Cost",[1,2,3]]]}).success,false);
  for(const options of [[["a","A","Feedback"],["a","B","Feedback"]],[["a","A","Feedback"],["b","B","Feedback"]]])
    assert.equal(historical.KnowledgeCheck.safeParse({question:"Which?",options,correctId:"missing",hint:"Hint"}).success,false);
  assert.equal(historical.Step.safeParse({title:"Step",steps:[]}).success,false);
  assert.throws(()=>applyProgram(undefined,'Text("'+"a".repeat(12001)+'")'));
});

test("inline details expand independently and collapse without a new response",async t=>{
  const source=experienceGallery.find(item=>item.id==="exploration")!.source;
  let state=applyProgram(undefined,source);
  for(const [name,value,expected] of [["Hit",true,[true,false]],["Miss",true,[true,true]],["Hit",false,[false,true]]] as const){
    const input=project(state).components.find(c=>c.props.label===name)!;
    state=changeValue(state,input.id,"value",value);
    const {components}=project(state);
    const byId=new Map(components.map(c=>[c.id,c]));
    assert.deepEqual(components.filter(c=>c.type==="Reveal").map(c=>!!linkedDisplay(c,byId)),expected);
  }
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
  const ui=await mount(t,'Start <u>***Ready***</u> `cache` <img src="x">');
  const span=ui.tree.root.findAllByType("Text").find((node:{props:{children:unknown}})=>node.props.children==="Ready");
  assert.ok(span);
  assert.equal(span.props.style.color,undefined);
  assert.equal(span.props.style.fontWeight,"700");
  assert.equal(span.props.style.fontStyle,"italic");
  assert.equal(span.props.style.textDecorationLine,"underline");
  assert.ok(ui.tree.root.findAllByType("Text").some((node:{children:unknown[]})=>node.children.some(child=>typeof child==="string" && child.includes('<img src="x">'))));
  assert.equal(ui.tree.root.findAllByType("img").length,0);
});
