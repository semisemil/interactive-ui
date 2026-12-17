import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
import {applyProgram,changeValue,project} from "../../plugin/shared/engine.ts";
import {inlineMessages} from "../../plugin/shared/inline.ts";
import {linkedDisplay} from "../../plugin/shared/links.ts";
import {livePreview} from "../../plugin/shared/live-preview.ts";
import {submissionMessage} from "../../plugin/shared/choices.ts";

const read=name=>JSON.parse(readFileSync(new URL(name,import.meta.url)));
const report=read(process.argv[2]??"live-results.json");
const {runs}=report;
const verify=process.argv.includes("--verify");
if(verify){
 const {data,baseline,sessionHash,stop}=await import("./session.mjs");
 try{
   assert.equal(report.hint,data.panels.hint,"Different recorded instructions");
   assert.equal(report.session,sessionHash(data.panels),"Different injected instructions or tool schemas");
   if(report.experiment==="paired")assert.equal(report.baselineSession,sessionHash(baseline),"Different baseline instructions or tool schemas");
   assert.deepEqual(report.questions,read("live-results.json").questions);
   assert.deepEqual(runs.filter(r=>r.variant==="compact").map(r=>r.id).sort((a,b)=>a-b),Array.from({length:12},(_,i)=>i+1));
 }finally{stop?.();}
}
function check(id,components,programs){
 const byId=new Map(components.map(c=>[c.id,c]));
 const find=type=>components.find(c=>c.type===type);
 const get=type=>{const c=find(type);assert.ok(c,"missing "+type);return c};
 switch(id){
 case 3:{
   const {rows,options}=get("Compare").props;
   assert.equal(rows.length,2,"missing or invented rows");
   assert.ok(rows.some(([,v])=>v[0]===v[1]),"missing shared value");
   assert.ok(rows.some(([,v])=>v[0]===5&&v[1]===8),"no numeric delta");
   if(verify){
     assert.deepEqual(options,["기본형","확장형"]);
     assert.match(rows.find(([,v])=>v[0]===5)[0],/달러|USD|\$/i);
     assert.ok(rows.some(([label,v])=>v[0]===v[1]&&/무료/.test(label+v[0])),"missing free shipping");
   }
   break;
 }
 case 4:{
   const controls=components.filter(c=>["Slider","NumberInput"].includes(c.type));
   assert.equal(controls.length,2,"need two controls");
   const metric=get("Metric");
   assert.equal(linkedDisplay(metric,byId).props.value,36);
   const edits=new Map(controls.map(c=>[c.id,c.props.value===3?4:13]));
   assert.equal(linkedDisplay(metric,byId,edits).props.value,52);
   if(verify)assert.match(JSON.stringify(metric.props),/원|KRW|₩/);
   break;
 }
 case 5:assert.ok(get("Step").props.steps.length>=3);break;
 case 6:{
   const quiz=get("KnowledgeCheck");
   assert.ok(quiz.props.options.every(o=>o[2].trim()));
   if(verify)for(const c of components.filter(c=>c.type==="KnowledgeCheck")){
     assert.ok(c.props.hint.trim());
     assert.ok(c.props.options.every(o=>o[2].trim()));
   }
   break;
 }
 case 7:{
   const {path,points}=get("AnnotatedVisual").props;
   assert.equal(path,"screen.png");
   assert.deepEqual(points.map(p=>p.slice(2,4)).sort(),[[.2,.3],[.7,.5]]);
   break;
 }
 case 8:
   assert.deepEqual(get("Todo").props.items.map(i=>i.text),["테스트","빌드","출시"]);
   if(verify)assert.ok(get("Todo").props.items.every(i=>!i.done),"invented completion");
   break;
 case 9:{
   const card=get("CardPreview");
   livePreview(card,byId);
   const button=get("Button");
   assert.ok(card.props.inputs.every(id=>button.props.fields.includes(id)),"incomplete submission");
   assert.ok(submissionMessage(components,button.id));
   if(verify){
     assert.equal(programs.length,1);
     assert.deepEqual(button.props.fields,card.props.inputs);
     let edited=programs[0];
     for(const [index,value] of [21,17,13,15,350,"Strong"].entries())
       edited=changeValue(edited,card.props.inputs[index],"value",value);
     const after=project(edited).components;
     assert.deepEqual(livePreview(card,new Map(after.map(c=>[c.id,c]))),
       {kind:"CardPreview",padding:21,borderRadius:17,gap:13,fontSize:15,width:350,level:3});
     const values=submissionMessage(after,button.id).split("\n").slice(1).map(line=>line.split(": ").at(-1));
     assert.deepEqual(values,["21","17","13","15","350","Strong"]);
   }
   break;
 }
 case 10:{
   const cost=get("CacheCost");
   const {total,savings}=livePreview(cost,byId);
   assert.equal(total,3400);assert.equal(savings,1600);
   assert.equal(livePreview(cost,byId,new Map([[cost.props.hitPctId,100]])).total,1000);
   if(verify){
     assert.match(cost.props.unit,/원|KRW|₩/);
     assert.equal(livePreview(cost,byId,new Map([[cost.props.requestsId,500]])).total,1700);
   }
   break;
 }
 case 11:{
   const rows=get("Table").props.rows.flat();
   assert.ok(rows.includes("**완료**")&&rows.includes("*대기*"));break;
 }
 case 12:{
   const {nodes,edges}=get("Diagram").props;
   assert.equal(nodes.length,2);assert.equal(edges.length,1);
   assert.ok(nodes.every(n=>n.detail));
   if(verify){
     const from=nodes.find(n=>n.id===edges[0].from);
     const to=nodes.find(n=>n.id===edges[0].to);
     assert.match(from.text,/검토/);
     assert.match(to.text,/승인/);
   }
   break;
 }
 }
}
const totals=new Map();
for(const r of runs){
 const result=totals.get(r.variant)??{answered:0,parsed:0,passed:0,calls:0};
 totals.set(r.variant,result);
 result.answered++;
 result.calls+=r.turns.reduce((n,t)=>n+t.calls.length,0);
 let stage="parse";
 try{
   const text=r.turns.at(-1).text;
   assert.ok(text.trim()&&!r.unsupported,"no answer");
   const blocks=inlineMessages(text);
   if(r.id<=2)assert.ok(!blocks.length&&!text.includes("```"));
   else {
     assert.ok(blocks.length,"no fenced UI");
     const programs=mode=>blocks.map(b=>applyProgram(undefined,b.source,mode));
     const open=programs(undefined), alternate=programs("probe");
     const view=programs=>programs.flatMap(p=>project(p).components);
     const components=view(open);
     assert.deepEqual(components,view(alternate));
     result.parsed++;
     stage="behavior";
     check(r.id,components,open);
     if(verify)check(r.id,view(alternate),alternate);
   }
   result.passed++;
   console.log(r.id,r.variant,"pass");
 }catch(e){
   console.log(r.id,r.variant,stage,e.message.slice(0,105));
   if(verify&&r.variant==="compact")process.exitCode=1;
 }
}
for(const [variant,result] of totals)console.log(variant,JSON.stringify(result));
