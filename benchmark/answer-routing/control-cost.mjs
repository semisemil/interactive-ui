import assert from "node:assert/strict";
import {applyProgram,changeValue,persist,project,readDeclarations} from "../../plugin/shared/engine.ts";
import {linkedDisplay} from "../../plugin/shared/links.ts";
import {livePreview} from "../../plugin/shared/live-preview.ts";
import {submissionMessage} from "../../plugin/shared/choices.ts";
import {createSurface,checkSize,readSnapshot} from "../../plugin/server/surface-record.ts";
import {applyAgentChange} from "../../plugin/server/surface-changes.ts";

// Same visible labels, values, layout, bounds and delivery. Short IDs and no
// whitespace padding in the explicit control. No model calls in either case.
const cases=[
  ["Calculator", 'root=Calculator("Total",3,12,"USD")', [4,13], `$q=3
$p=12
q=NumberInput("Quantity",$q)
p=NumberInput("Unit price",$p)
root=Column([Metric("Total",["*","q","p"],"USD"),Row([q,p])])`],
  ["CacheCost",'root=CacheCost("Cost",1000,40,5,1,"KRW")',[1000,50], `$n=1000
$h=40
n=Slider("Requests",$n,0,2000)
h=Slider("Hit rate (%)",$h,0,100)
root=Column([CacheCost("Cost","n","h",5,1,"KRW"),Row([n,h])])`],
  ["CardPreview",'root=CardPreview("Preview","Sample copy","Send styles")',[17,13,9,15,350,"Strong"], `$p=16
$r=12
$g=8
$f=14
$w=320
$s="Soft"
p=Slider("Padding (px)",$p,0,64)
r=Slider("Corner radius (px)",$r,0,64)
g=Slider("Gap (px)",$g,0,64)
f=Slider("Font size (px)",$f,8,48)
w=Slider("Width (px)",$w,160,1200)
s=Select("Shadow",["None","Soft","Medium","Strong"],$s)
root=Column([CardPreview("Preview","Sample copy",["p","r","g","f","w","s"]),Row([p,r]),Row([g,f]),Row([w,s]),Button("Send styles",["p","r","g","f","w","s"])])`],
];

function visible(program){
  const {components}=project(program);
  const byId=new Map(components.map(c=>[c.id,c]));
  return components.map(c=>{
    if(c.type==="Button")return submissionMessage(components,c.id);
    if(c.type==="Metric")return linkedDisplay(c,byId).props;
    if(c.type==="CardPreview"||c.type==="CacheCost")
      return [c.props.title,c.props.body,c.props.unit,livePreview(c,byId)];
    return [c.type,c.props,c.children?.length];
  });
}
const report={};
for(const [name,compact,edits,explicit] of cases){
  for(const backend of [undefined,"pane"]){
    const result=[explicit,compact].map(source=>{
      let program=applyProgram(undefined,source,backend);
      const before=visible(program);
      const controls=project(program).components.filter(c=>c.editable?.includes("value"));
      assert.equal(controls.length,edits.length);
      for(const [i,value] of edits.entries())program=changeValue(program,controls[i].id,"value",value);
      const read=readDeclarations(persist(program)).source;
      const after=visible(program);
      assert.deepEqual(visible(applyProgram(undefined,read,backend)),after);
      assert.notDeepEqual(before,after);
      return {before,after,read};
    });
    assert.deepEqual(result[0].before,result[1].before);
    assert.deepEqual(result[0].after,result[1].after);
    const row={source:[explicit,compact],read:result.map(r=>r.read)};
    if(report[name])assert.deepEqual(report[name],row);
    report[name]=row;
  }
}
// Sample the exact text returned by interactive_ui_read, not storage metadata.
const surfaceId="work";
const components=[{id:"root",component:"Text",text:"Start"}];
const source=JSON.stringify([{version:"1.0",createSurface:{surfaceId,components}}]);
const pane=createSurface("owner",{operation:"create",operationId:"start",title:"QA",presentation:"pane",surfaceId,source},"a2ui");
const nativeReads={};
for(let i=1;i<=125;i++){
  applyAgentChange(pane,{operation:"update",operationId:String(i),surfaceId,expectedRevision:pane.revision,
    source:'root=CardPreview("Layout","Example","Send")'});
  checkSize(pane);
  if([1,10,50,100,117,125].includes(i))nativeReads[i]=JSON.stringify(readSnapshot(pane));
}
console.log(JSON.stringify({...report,nativeReads}));
