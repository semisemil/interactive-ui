import test from "node:test";
import assert from "node:assert/strict";
import {compileProgram,createProgram,persist} from "../shared/engine.ts";
import {hydrateAnswer,type AnswerNode} from "../shared/answer.ts";
import {AnswerHistory} from "../shared/answer-history.ts";

function nodes(node:AnswerNode):AnswerNode[] {
  return [node,...node.children.flatMap(child=>typeof child==="string"?[]:nodes(child))];
}
function text(node:AnswerNode):string {
  const leaves=nodes(node).filter(item=>item.tag==="text");
  return leaves.map(item=>item.props.text!==undefined?String(item.props.text):item.children.filter(child=>typeof child==="string").join("")).join("\n");
}
function metric(node:AnswerNode,title:string):unknown {
  const item=nodes(node).find(item=>item.props.title===title);
  assert.ok(item,`Missing public Metric ${title}`);
  return item.props.value;
}
function hydrated(source:string,backend:"openui"|"a2ui") {
  const saved=persist(createProgram(source,backend));
  let entered=false;
  const boundary=new Proxy(saved,{get(target,key,receiver){
    if(entered&&(key==="source"||key==="runtime"))throw Error("Runtime returned to the origin adapter");
    return Reflect.get(target,key,receiver);
  }});
  const compiled=compileProgram(boundary);
  entered=true;
  const plan=JSON.parse(JSON.stringify(compiled.plan));
  return {plan,program:hydrateAnswer(plan)};
}
const operators=new Set(["+","-","*","/","%","pow","sqrt","if","==","!=","<","<=",">",">=","and","or","min","max","round"]);
function noOldExecution(value:unknown,path="plan"):void {
  if(typeof value==="string")assert.ok(!/^@(?:x|n)(?:\.|$)/.test(value),`Uncompiled local reference at ${path}: ${value}`);
  if(!value||typeof value!=="object")return;
  if(Array.isArray(value)){
    assert.ok(!(typeof value[0]==="string"&&operators.has(value[0])&&value.length>1),`Old operator-array language remains executable at ${path}`);
    value.forEach((item,index)=>noOldExecution(item,`${path}[${index}]`));
    return;
  }
  const object=value as Record<string,any>;
  assert.equal(Object.hasOwn(object,"rules"),false,`Scene rules must be lowered at the entry boundary: ${path}`);
  if(object.type==="Property")assert.notEqual(object.key?.name??object.key?.value,"rules",`Scene rules hidden inside AST data at ${path}`);
  if(object.type==="ArrayExpression"){
    const head=object.elements?.[0];
    assert.ok(!(head?.type==="Literal"&&operators.has(head.value)&&object.elements.length>1),`Old operator-array language hidden inside AST data at ${path}`);
  }
  for(const [key,item] of Object.entries(object))noOldExecution(item,path+"."+key);
}
function expressions(value:unknown,operator:string):Record<string,any>[] {
  if(!value||typeof value!=="object")return [];
  const node=value as Record<string,any>;
  const own=node.type==="BinaryExpression"&&node.operator===operator?[node]:[];
  return [...own,...Object.values(node).flatMap(child=>expressions(child,operator))];
}

const counter='Play("Counter",{n:0},[{n:1},{n:2}],[Text("@n")])';
const nativeCounter=JSON.stringify([{version:"1.0",createSurface:{surfaceId:"counter",dataModel:{playback:{}},components:[
  {id:"root",component:"Play",title:"Counter",playback:{"@path":"/playback"},initial:{n:0},next:[{n:1},{n:2}],children:["count"]},
  {id:"count",component:"Text",text:"@n"},
]}}]);

for(const [format,source,backend] of [["OpenUI",counter,"openui"],["compact-authored A2UI",counter,"a2ui"],["native A2UI",nativeCounter,"a2ui"]] as const){
  test(`${format} Play transitions belong to the hydrated shared history, including rewind and replay`,()=>{
    const {plan,program}=hydrated(source,backend);
    assert.equal(program.timed,true,"A Play adapter must lower its time transition, not require the old Player timer");
    noOldExecution(plan);
    const history=new AnswerHistory(program);
    assert.equal(text(history.view),"0");
    assert.equal(history.position,0);
    assert.equal(history.last,0);
    assert.equal(history.current.tick,0);
    assert.equal(history.advance(),true);
    assert.equal(text(history.view),"1");
    assert.equal(history.position,1);
    assert.equal(history.last,1);
    assert.equal(history.current.tick,1);
    assert.equal(history.advance(),true);
    assert.equal(text(history.view),"2");
    assert.equal(history.position,2);
    assert.equal(history.last,2);
    assert.equal(history.current.tick,2);
    const end=structuredClone(history.current.state);
    history.seek(0);
    assert.equal(history.running,false);
    assert.equal(history.position,0);
    assert.equal(history.last,2,"Rewind retains history until a new validated intervention replaces its future");
    assert.equal(text(history.view),"0");
    history.seek(1);
    assert.equal(text(history.view),"1");
    history.seek(0,true);
    assert.equal(history.advance(),true);
    assert.equal(text(history.view),"1");
    assert.equal(history.position,1);
    assert.equal(history.advance(),true);
    assert.equal(text(history.view),"2");
    assert.equal(history.position,2);
    assert.equal(history.last,2);
    assert.deepEqual(history.current.state,end);
  });
}

const scene=JSON.stringify([{version:"1.0",createSurface:{surfaceId:"scene",dataModel:{s:{x:2}},components:[
  {id:"root",component:"Scene",title:"Counter",values:{"@path":"/s"},ranges:{x:[0,10]},mode:"apply",
    rules:[{on:"action",target:"inc",label:"Increment",set:{x:["+","@x",1]}}],children:["count"]},
  {id:"count",component:"Metric",title:"Count",value:["*","@x",2]},
]}}]);

test("native Scene action and dependent Metric are lowered to the shared evaluator and state history",()=>{
  const {plan,program}=hydrated(scene,"a2ui");
  noOldExecution(plan);
  const history=new AnswerHistory(program);
  assert.equal(metric(history.view,"Count"),4);
  assert.deepEqual(history.current.state.$s,{x:2});
  const onEvent=history.view.props.onEvent;
  assert.equal(typeof onEvent,"function");
  const patch=(onEvent as (event:unknown)=>unknown)({on:"action",target:"inc"});
  history.update(patch);
  assert.equal(history.position,1);
  assert.equal(history.last,1);
  assert.deepEqual(history.current.state.$s,{x:3});
  assert.equal(metric(history.view,"Count"),6);
  history.seek(0);
  assert.deepEqual(history.current.state.$s,{x:2});
  assert.equal(metric(history.view,"Count"),4);
  history.seek(1);
  assert.deepEqual(history.current.state.$s,{x:3});
  assert.equal(metric(history.view,"Count"),6);
});

for(const backend of ["openui","a2ui"] as const){
  test(`${backend}: one shared r calculation is compiled once, and both Metrics consume its value after an edit`,()=>{
    const source='$n=2\nr=["*",$n,3]\nColumn([Slider("N",$n,0,10),Metric("First",r),Metric("Second",r)])';
    const {plan,program}=hydrated(source,backend);
    noOldExecution(plan);
    // The accepted common plan contains expression AST bindings. A multiply
    // copied into both outputs is not a shared calculation, even if numerically
    // correct. The fixture has exactly one authored multiplication.
    assert.equal(expressions(plan.bindings,"*").length,1,"Compile r as one shared expression binding");
    assert.equal(expressions(plan,"*").length,1,"Outputs must reference r, not duplicate its expression");
    const history=new AnswerHistory(program);
    assert.equal(metric(history.view,"First"),6);
    assert.equal(metric(history.view,"Second"),6);
    const slider=nodes(history.view).find(node=>node.tag==="slider");
    assert.ok(slider);
    assert.equal(typeof slider.props.onChange,"function");
    history.update((slider.props.onChange as (value:number)=>unknown)(4));
    assert.equal(metric(history.view,"First"),12);
    assert.equal(metric(history.view,"Second"),12);
    assert.equal(history.position,1);
    history.seek(0);
    assert.equal(metric(history.view,"First"),6);
    assert.equal(metric(history.view,"Second"),6);
  });
}

const ratioChart='Column([Slider("X",$x=2,0,10),Chart("Ratio",["1/x"],[["/",1,$x]]),Text("Independent")])';
const ratioAnswer='const state={x:2}; <box><slider label="X" min={0} max={10} step={1} value={state.x} onChange={x=>({x})}/><chart title="Ratio" labels={["1/x"]} values={[1/state.x]}/><text>Independent</text></box>';

function ratio(node:AnswerNode):AnswerNode|undefined {
  return nodes(node).find(item=>item.props.title==="Ratio");
}
function ratioValue(node:AnswerNode):unknown {
  const chart=ratio(node);
  assert.ok(chart,"The chart must remain present for a defined result");
  assert.ok(Array.isArray(chart.props.values),"The public chart exposes computed values, not legacy operator arrays");
  return chart.props.values[0];
}
function ratioSlider(node:AnswerNode):AnswerNode {
  const slider=nodes(node).find(item=>item.tag==="slider"&&item.props.label==="X");
  assert.ok(slider,"The independent input remains usable while another result is undefined");
  return slider;
}
function localUnavailable(node:AnswerNode):boolean {
  const chart=ratio(node);
  if(chart){
    const values=chart.props.values;
    // Null cells, an explicit diagnostic or a visible placeholder are valid
    // public representations. No particular error wording is required.
    if(Array.isArray(values)&&values.length===1&&(values[0]===null||values[0]===undefined||typeof values[0]==="string"&&values[0].trim()!==""&&!Number.isFinite(Number(values[0]))))return true;
    if(chart.props.unavailable===true||chart.props.failed===true||typeof chart.props.error==="string"&&chart.props.error.trim()!=="")return true;
  }
  return nodes(node).some(item=>/^(?:RenderError|error|unavailable)$/i.test(item.tag)||
    item.props.failedComponent==="Chart"||item.props.failedComponent==="chart");
}

for(const [format,source,backend] of [["OpenUI",ratioChart,"openui"],["A2UI",ratioChart,"a2ui"],["new JSX",ratioAnswer,"openui"]] as const){
  test(`${format}: undefined chart result does not reject a valid input, preserves siblings and recovers`,()=>{
    const {program}=hydrated(source,backend);
    const history=new AnswerHistory(program);
    assert.equal(ratioSlider(history.view).props.value,2);
    assert.equal(ratioValue(history.view),0.5);
    assert.ok(text(history.view).split("\n").includes("Independent"));
    const change=ratioSlider(history.view).props.onChange;
    assert.equal(typeof change,"function");
    assert.doesNotThrow(()=>history.update((change as (value:number)=>unknown)(0)),"Zero is a valid input. Only the dependent 1/x result is undefined");
    assert.equal(history.position,1,"The valid input change must commit to shared history");
    assert.equal(history.last,1);
    assert.equal(ratioSlider(history.view).props.value,0,"Do not revert the user's input because another output cannot be calculated");
    assert.ok(text(history.view).split("\n").includes("Independent"),"An undefined chart cannot replace the whole answer with an error");
    assert.ok(localUnavailable(history.view),"Keep a local unavailable result; do not silently drop the chart or substitute zero");
    const unavailable=ratio(history.view);
    if(unavailable&&Array.isArray(unavailable.props.values)){
      assert.ok(unavailable.props.values.every(value=>typeof value!=="number"),"Do not display stale 0.5, fabricated 0, Infinity or NaN as the new result");
    }
    const recover=ratioSlider(history.view).props.onChange as (value:number)=>unknown;
    assert.doesNotThrow(()=>history.update(recover(4)));
    assert.equal(history.position,2);
    assert.equal(ratioSlider(history.view).props.value,4);
    assert.equal(ratioValue(history.view),0.25);
    assert.ok(text(history.view).split("\n").includes("Independent"));
    // Output-domain failures are local, but invalid input values must still
    // leave the last valid state, output and history unchanged.
    for(const invalid of [-1,11,"bad"]){
      const before=structuredClone(history.current.state);
      const position:number=history.position,last:number=history.last;
      const onChange=ratioSlider(history.view).props.onChange as (value:unknown)=>unknown;
      try { history.update(onChange(invalid)); } catch { /* Rejection may be signaled by throwing or by an unchanged result. */ }
      assert.deepEqual(history.current.state,before,`Invalid slider input ${JSON.stringify(invalid)} was committed`);
      assert.equal(history.position,position);
      assert.equal(history.last,last);
      assert.equal(ratioSlider(history.view).props.value,4);
      assert.equal(ratioValue(history.view),0.25);
    }
    history.seek(1);
    assert.equal(ratioSlider(history.view).props.value,0);
    assert.ok(localUnavailable(history.view),"Rewinding restores the undefined result, not a later valid conclusion");
    history.seek(2);
    assert.equal(ratioValue(history.view),0.25);
  });
}
