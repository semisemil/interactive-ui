import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {createProgram,compileProgram,project} from "../shared/engine.ts";
import {AnswerHistory} from "../shared/answer-history.ts";
import type {AnswerNode} from "../shared/answer.ts";
import {projectInline} from "../server/inline.ts";
import {buildHint} from "../server/session.ts";
import {proactiveLevels} from "../shared/session-mode.ts";

type Fixture={repeat:number;source:string;rowsMode:"filtered"|"all";max:number};
const fixtures:Fixture[]=JSON.parse(await readFile(new URL("./fixtures/generated-logs.json",import.meta.url),"utf8"));
assert.deepEqual(fixtures.map(fixture=>fixture.repeat),[1,2,3,4,5],"Keep every original generated case, including failures");
// Independent facts from benchmark/PROTOCOL.md, not evaluation of the model's
// data or predicate. These are synthetic benchmark endpoints, not user logs.
const endpoints:[string,number][]=[["/checkout",1450],["/webhooks",1200],["/billing",630],["/search",410],["/catalog",220],["/auth",140]];
const breaches=(threshold:number)=>endpoints.filter(([,p95])=>p95>threshold);
function nodes(node:AnswerNode):AnswerNode[]{return [node,...node.children.flatMap(child=>typeof child==="string"?[]:nodes(child))];}
function find(node:AnswerNode,tag:string):AnswerNode {
  const found=nodes(node).find(item=>item.tag===tag);
  assert.ok(found,`Missing rendered ${tag}`);
  return found;
}
function checkRows(rows:unknown,fixture:Fixture,threshold:number){
  assert.ok(Array.isArray(rows));
  const expected=fixture.rowsMode==="filtered"?breaches(threshold):endpoints;
  assert.deepEqual(rows.map(row=>row.slice(0,2)),expected,`Repeat ${fixture.repeat}: table rows at ${threshold} ms`);
  if(fixture.rowsMode==="all")for(const row of rows)assert.equal(row[2]==="Breach",Number(row[1])>threshold,`Status for ${row[0]} at ${threshold} ms`);
}
function checkView(view:AnswerNode,fixture:Fixture,threshold:number){
  const slider=find(view,"slider"),metric=find(view,"metric"),table=find(view,"table");
  assert.equal(slider.props.value,threshold,"Check the displayed input, not the requested pointer target");
  assert.equal(metric.props.value,`${breaches(threshold).length} of 6`);
  assert.equal(table.props.title??"","","An omitted model title is not a request for an engine-invented caption");
  checkRows(table.props.rows,fixture,threshold);
}

for(const fixture of fixtures){
  test(`real generated logs ${fixture.repeat}: titleless table is valid on public projection and local slider editing`,()=>{
    const initial=projectInline({source:fixture.source});
    const slider=initial.components.find(item=>item.type==="Slider");
    const table=initial.components.find(item=>item.type==="Table");
    assert.ok(slider,"The entire answer must not be rejected because table.title was omitted");
    assert.ok(table);
    assert.equal(table.props.title??"","");
    assert.equal(initial.components.some(item=>item.type==="RenderError"),false);
    assert.equal(slider.props.value,500);
    checkRows(table.props.rows,fixture,500);
    const history=new AnswerHistory(compileProgram(createProgram(fixture.source)));
    checkView(history.view,fixture,500);
    // Exact endpoint boundaries and their one-step predecessors distinguish >
    // from >=. Home/End use the authored range, not an assumed shared maximum.
    const positions=[0,fixture.max,140,130,220,210,410,400,630,620,1200,1190,1450,1440,500];
    for(const threshold of positions){
      const control=find(history.view,"slider");
      assert.equal(typeof control.props.onChange,"function");
      const patch=(control.props.onChange as (value:number)=>unknown)(threshold);
      assert.doesNotThrow(()=>history.update(patch));
      checkView(history.view,fixture,threshold);
    }
    // The RPC edit path must also retain a titleless table and its current rows.
    const changed=projectInline({source:fixture.source,dataModel:initial.dataModel,edit:{componentId:slider.id,prop:"value",value:1200}});
    assert.equal(changed.components.find(item=>item.id===slider.id)?.props.value,1200);
    const updated=changed.components.find(item=>item.type==="Table");
    assert.ok(updated);
    assert.equal(updated.props.title??"","");
    checkRows(updated.props.rows,fixture,1200);
    assert.equal(changed.components.find(item=>item.type==="Metric")?.props.value,"1 of 6");
    assert.equal(slider.props.value,500,"An edit cannot mutate a previously returned render");
  });
}

test("a titleless table is valid without a surrounding answer title or an inserted fallback label",()=>{
  const source='<table columns={["Value"]} rows={[[1],[2]]}/>';
  const compiled=compileProgram(createProgram(source));
  const rendered=compiled.render(compiled.initial,0);
  const table=find(rendered,"table");
  assert.equal(table.props.title??"","");
  assert.deepEqual(table.props.rows,[[1],[2]]);
  assert.equal(nodes(rendered).some(item=>item.tag==="text"),false,"The engine must not add a label the model did not request");
  const view=project(createProgram(source));
  assert.equal(view.components.find(item=>item.type==="Table")?.props.title??"","");
  assert.equal(view.components.some(item=>item.type==="Text"||item.type==="RenderError"),false);
});

test("structural acceptance does not silently correct an authored aggregation error",()=>{
  // Deliberately synthesized negative control, not an unmodified model output.
  // At 630, >= incorrectly includes billing. The runtime must execute the
  // authored predicate, not know that the benchmark question required >.
  const source='const state={threshold:500}; const data=[["/checkout",1450],["/webhooks",1200],["/billing",630]]; const count=data.filter(e=>e[1]>=state.threshold).length; <box><slider label="Threshold" min={0} max={1600} step={10} value={state.threshold} onChange={threshold=>({threshold})}/><metric title="Authored count" value={count}/><table columns={["Endpoint","p95"]} rows={data}/></box>';
  const history=new AnswerHistory(compileProgram(createProgram(source)));
  const onChange=find(history.view,"slider").props.onChange as (value:number)=>unknown;
  history.update(onChange(630));
  assert.equal(find(history.view,"metric").props.value,3,"A model's wrong predicate is not a parser error");
  assert.equal(breaches(630).length,2,"The independent question oracle identifies the model error separately");
  assert.notEqual(find(history.view,"metric").props.value,breaches(630).length,"The engine cannot infer and repair a model's intended arithmetic");
});

function assertSelectableAlternatives(body:string,label:string){
  const prose=body.replace(/```[^]*?```/g,"");
  const paragraphs=prose.split(/\n\s*\n/);
  const relevant=paragraphs.find(paragraph=>/\b(?:when|if)\b/i.test(paragraph)&&/\b(?:user|request|intent)\b/i.test(paragraph)&&/\b(?:choose|choosing|decide|deciding|pick|picking|select|selecting)\b/i.test(paragraph)&&/\b(?:alternatives|options|trade-offs)\b/i.test(paragraph));
  assert.ok(relevant,`${label}: document selection when the user's intent is choosing between alternatives, not merely displaying a comparison`);
  assert.match(relevant,/\b(?:selectable|select|choose|pick|selection)\b/i,`${label}: alternatives must support the user's choice`);
  assert.doesNotMatch(relevant,/\b(?:must|always|use)\s+(?:the\s+)?(?:<guidedchoice|GuidedChoice\b)/i,`${label}: describe the selectable outcome without prescribing one fixed component`);
}

test("table hints distinguish display rows from editable rows",()=>{
  for(const inline of [true,false])for(const level of proactiveLevels){
    const hint=buildHint(inline,level).match(/table\(title,columns,rows[^)]*/)?.[0]??"";
    assert.match(hint,/read-only: one cell per column, no ID/i);
    assert.match(hint,/editable fields=.*\[hiddenId,label,\.\.\.cells,\.\.\.fields\]/);
    assert.doesNotMatch(hint,/with columns use \[hiddenId/);
  }
});

test("new authoring guidance preserves selectable-choice intent without requiring a fixed widget",async()=>{
  const guide=await readFile(new URL("../../docs/ui-authoring.md",import.meta.url),"utf8");
  assertSelectableAlternatives(guide,"Authoring guide");
  for(const inline of [true,false])for(const level of proactiveLevels){
    assertSelectableAlternatives(buildHint(inline,level),`${inline?"Chat":"Pane"} hint (${level})`);
  }
});
