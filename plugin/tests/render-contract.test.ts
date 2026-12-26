import assert from "node:assert/strict";
import {readFileSync,existsSync} from "node:fs";
import {dirname,resolve} from "node:path";
import {fileURLToPath} from "node:url";
import test from "node:test";
import ts from "typescript";
import {compileProgram,createProgram,persist,editorTarget,restoreEdits,changeValue,changeEvents} from "../shared/engine.ts";
import {AnswerHistory} from "../shared/answer-history.ts";
import type {AnswerNode} from "../shared/answer.ts";
import {answerNodes} from "../shared/answer-tree.ts";
import {disabledProjection} from "../shared/component-usage.ts";
import * as theme from "../client/theme.ts";

const root=dirname(fileURLToPath(new URL("../index.client.ts",import.meta.url)));
const demo=readFileSync(new URL("./fixtures/first-interference.answer",import.meta.url),"utf8");
function nodes(node:AnswerNode):AnswerNode[]{
  return [node,...node.children.flatMap(child=>typeof child==="string"?[]:nodes(child))];
}
function savedPlan(program:ReturnType<typeof createProgram>){
  const snapshot=JSON.parse(JSON.stringify(persist(program))) as ReturnType<typeof persist>;
  return new Proxy(snapshot,{get(target,key,receiver){
    if(key==="source"||key==="runtime")throw Error("Editing read original syntax");
    return Reflect.get(target,key,receiver);
  }});
}

test("first interference answer: unchanged source, full map, inversion, listener drag and wavelength",()=>{
  const history=new AnswerHistory(compileProgram(createProgram(demo)));
  const current=()=>nodes(history.view);
  function intensity(expected:string){
    const map=current().find(n=>n.tag==="drawing")!;
    assert.equal(nodes(map).filter(n=>n.tag==="circle").length,41*25+6);
    assert.equal(current().find(n=>n.tag==="metric")?.props.value,expected);
  }
  function perform(tag:string,event:string,...args:number[]){
    const control=current().find(n=>n.tag===tag && (tag!=="circle" || n.props.label==="청취점"));
    const handle=control?.props[event];
    if(typeof handle!=="function")assert.fail("Missing "+event);
    history.update(handle(...args));
  }
  intensity("100%");
  perform("button","onClick");
  intensity("0%");
  perform("circle","onDrag",360,80);
  // The path difference is sqrt(240²+136²) - sqrt(240²+8²).
  // With B inverted the relative intensity is sin²(pi * difference / wavelength).
  intensity("85%");
  perform("slider","onChange",140);
  intensity("52%");
});

test("a newline separates declarations and the JSX root without a semicolon",()=>{
  const answer=compileProgram(createProgram("const state={n:1}\nconst twice=x=>2*x\n<text>{twice(state.n)}</text>"));
  assert.deepEqual(answer.render(answer.initial,0).children,["2"]);
});

test("both legacy protocols resolve stored control targets through the serialized answer plan",()=>{
  for(const source of ['Column([Slider("Units",$n=2,0,10)])',JSON.stringify([{version:"1.0",createSurface:{surfaceId:"old",components:[
    {id:"root",component:"Column",children:["units"]},
    {id:"units",component:"Slider",label:"Units",value:{"@path":"/n"},min:0,max:10,step:1}
  ],dataModel:{n:2}}}])]){
    const program=createProgram(source,source.startsWith("[")?"a2ui":"openui");
    const {editors}=JSON.parse(JSON.stringify(compileProgram(program).plan));
    const slider=editors.find((e:{prop:string})=>e.prop==="value");
    assert.ok(slider?.binding);
    const snapshot=savedPlan(program);
    assert.equal(editorTarget(snapshot,slider.id,"value"),slider.binding);
    const changed=changeValue(snapshot,slider.id,"value",8);
    const restored=restoreEdits(snapshot,changed.dataModel);
    assert.equal(restored.edits[0]?.binding,slider.binding);
    assert.equal(restored.view.nodes.get(slider.id)?.props.value,8);
  }
  for(const edit of [editorTarget,restoreEdits,changeValue,changeEvents]){
    assert.doesNotMatch(edit.toString(),/nativeEditors|isA2ui|isAnswerSource|\.source\b|\.runtime\b/,edit.name);
  }
});

const playback=createProgram('Play("Counter",{n:0},[{n:1},{n:2}],[Text("@n")])');
const placement=createProgram(JSON.stringify([{version:"1.0",createSurface:{surfaceId:"scene",dataModel:{s:{x:2}},components:[
    {id:"root",component:"Scene",title:"Counter",values:{"@path":"/s"},ranges:{x:[0,10]},mode:"apply",
      rules:[{on:"action",target:"inc",label:"Increment",set:{x:["+","@x",1]}}],children:["count"]},
    {id:"count",component:"Metric",title:"Count",value:["*","@x",2]},
  ]}}]),"a2ui");
function rendered(program:typeof playback){
  const history=new AnswerHistory(compileProgram(savedPlan(program)));
  return [...answerNodes(history.view).values()];
}

test("disabling an authored slider leaves the implicit position control in a saved playback usable",()=>{
  const authored=createProgram("const state={n:1};<box><slider min={0} max={2} label=\"Level\" value={state.n} onChange={n=>({n})}/></box>");
  assert.equal(disabledProjection(rendered(authored),["Slider"]),"Slider");
  const player=rendered(playback);
  assert.equal(disabledProjection(player,["Play"]),"Play");
  assert.equal(disabledProjection(player,["Slider"]),undefined);
  assert.equal(disabledProjection(player,["Button","Select","Row"]),undefined);
  const scene=rendered(placement);
  assert.equal(disabledProjection(scene,["Scene"]),"Scene");
  assert.equal(disabledProjection(scene,["Button","Row"]),undefined);
  assert.equal(disabledProjection(scene,["Metric"]),"Metric");
});

for(const [name,program] of [["Play",playback],["Scene",placement]] as const)
  test(name+" retains the user's stored Chart theme and size after lowering to a box",()=>{
    const node=rendered(program)[0];
    const key=theme.nodeStyleKey(node);
    assert.equal(theme.resolveComponentTheme(key,"fieldwork",{byType:{Chart:"winxp",Card:"win95"}}),"winxp");
    assert.equal(theme.resolveComponentSize(key,{Chart:"large",Card:"compact"}),"large");
  });

test("the restored playback controls work directly as answer callbacks without a second client interpreter",()=>{
  const history=new AnswerHistory(compileProgram(savedPlan(playback)));
  const current=()=>nodes(history.view);
  const count=()=>current().find(node=>node.tag==="text")?.children.join("");
  assert.equal(count(),"0");
  const slider=current().find(node=>node.tag==="slider")!;
  const change=slider.props.onChange;
  if(typeof change!=="function")assert.fail("Missing position onChange");
  history.update(change(3));
  assert.equal(count(),"2");
  const previous=current().find(node=>node.tag==="button"&&
    (node.props.command==="previous"||/previous|이전/i.test(String(node.props.label??node.children.join("")))))!;
  const press=previous?.props.onClick;
  if(typeof press!=="function")assert.fail("Missing previous onClick");
  history.update(press());
  assert.equal(count(),"1");
});

test("saved playback and placement carry their controls in the answer tree, not opaque wrappers",()=>{
  const controls=(program:typeof playback)=>{
    const snapshot=savedPlan(program);
    const answer=compileProgram(snapshot);
    const tree=nodes(answer.render(answer.initial,0));
    assert.equal(tree[0].tag,"box");
    assert.ok(tree.every(node=>!["scene","play","actions"].includes(node.tag)));
    return {tree,snapshot};
  };
  const player=controls(playback).tree;
  assert.ok(player.some(node=>node.tag==="slider"),"missing position");
  assert.ok(player.filter(node=>node.tag==="button").length>=4,"missing playback actions");
  const scene=controls(placement);
  const increment=scene.tree.find(node=>node.tag==="button"&&(node.props.label==="Increment"||node.children.includes("Increment")))?.props.onClick;
  if(typeof increment!=="function")assert.fail("Missing Increment onClick");
  const local=new AnswerHistory(compileProgram(scene.snapshot));
  local.update(increment());
  assert.equal(nodes(local.view).find(n=>n.tag==="metric")?.props.value,6);
  const edited=changeEvents(scene.snapshot,"root",[{on:"action",target:"inc"}]);
  const next=compileProgram(edited);
  assert.equal(nodes(next.render(next.initial,1)).find(n=>n.tag==="metric")?.props.value,6);
});

// Structural requirement: matching screenshots alone cannot distinguish the old
// graph renderer from a renderer driven by the live answer tree.
for(const entry of ["inline.tsx","surfaces.tsx"])test(entry+" renders the answer tree without a Component projection",()=>{
  const visited=new Set<string>();
  const renderers:string[]=[];
  function visit(file:string){
    if(visited.has(file))return;
    visited.add(file);
    const source=readFileSync(file,"utf8");
    const parsed=ts.createSourceFile(file,source,ts.ScriptTarget.Latest,true);
    assert.doesNotMatch(source,/\b(?:projectAnswer|wireComponents)\b|["'].*\/answer-projection(?:\.ts)?["']/,file);
    if(file.endsWith(".tsx")){
      assert.doesNotMatch(source,/\bcase\s+["'](?:Slider|Scene|Play|Column|Row)["']\s*:/,file);
      // A renamed box must not select a dedicated renderer from hidden
      // Scene/Play flags. Behaviors attach to primitives, not a second tree.
      function checkDispatch(node:ts.Node){
        if(ts.isSwitchStatement(node)&&node.expression.getText(parsed)!=="command"){
          for(const clause of node.caseBlock.clauses){
            if(ts.isCaseClause(clause)&&ts.isStringLiteral(clause.expression))
              assert.ok(!["scene","play","actions"].includes(clause.expression.text),file);
          }
        }
        ts.forEachChild(node,checkDispatch);
      }
      checkDispatch(parsed);
      assert.doesNotMatch(source,/<(?:Scene|Player|PlaybackControls|TransportActions|PlacementActions)\b/,file);
    }
    if(file.endsWith(".tsx") && /\.tag\b/.test(source) && /\.children\b/.test(source))renderers.push(file);
    for(const stmt of parsed.statements){
      if(!ts.isImportDeclaration(stmt)||stmt.importClause?.isTypeOnly||!ts.isStringLiteral(stmt.moduleSpecifier))continue;
      const spec=stmt.moduleSpecifier.text;
      if(!spec.startsWith("./"))continue;
      const base=resolve(dirname(file),spec);
      const dependency=[base+".tsx",base+".ts",base].find(f=>/\.tsx?$/.test(f)&&existsSync(f));
      if(dependency)visit(dependency);
    }
  }
  visit(resolve(root,"client",entry));
  assert.ok(renderers.length,"Missing renderer consuming answer tags and nested children");
});
