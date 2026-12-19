import {test} from "node:test";
import assert from "node:assert/strict";
import {applyProgram,changeValue,persist,project} from "../shared/engine.ts";
import {linkedDisplay} from "../shared/links.ts";
import {gallery} from "../shared/gallery.ts";
import {submissionMessage} from "../shared/choices.ts";
import {buildHint} from "../server/session.ts";
import {catalogHelp} from "../shared/catalog.ts";

const source = gallery.find(example=>example.id==="links")!.source;
for (const pane of [undefined,"test"]) {
  const mode = pane ? "A2UI" : "OpenUI";
  test(mode+": Chart reads numeric state directly alongside formulas and constants",()=>{
    const chart = 'bars=Chart("Orders",["Qty","Double","Target"],[$qty,["*",$qty,2],$target])';
    const start = applyProgram(undefined,[
      "$qty=3","$target=10",'qty=NumberInput("Qty",$qty)',chart,"root=Column([qty,bars])",
    ].join("\n"),pane);
    const values = (program: typeof start) => {
      const map = new Map(project(program).components.map(c=>[c.id,c]));
      return linkedDisplay(map.get("bars")!,map)?.props.values;
    };
    assert.deepEqual(values(start),[3,6,10]);
    const controls = new Map(project(start).components.map(c=>[c.id,c]));
    const preview = linkedDisplay(controls.get("bars")!,controls,new Map([["qty",8]]));
    assert.deepEqual(preview?.props.values,[8,16,10]);
    const saved = persist(changeValue(start,"qty","value",4));
    assert.deepEqual(values(applyProgram(saved,"$target=15")),[4,8,15]);
    assert.throws(()=>applyProgram(saved,'$target="15"'));
  });
  test(mode+": bare Chart state stays a numeric read when multiple editors share it",()=>{
    const program = applyProgram(undefined,'$v=2\na=NumberInput("A",$v)\nb=NumberInput("B",$v)\nroot=Column([a,b,Chart("Orders",["Count"],[$v])])',pane);
    const {components} = project(changeValue(program,"b","value",7));
    assert.deepEqual(components.find(c=>c.type==="Chart")?.props.values,[7]);
  });
  test(mode+": direct chart values do not consume the formula budget",()=>{
    const labels = Array.from({length:513},(_,i)=>String(i));
    const chart = 'c=Chart("All",'+JSON.stringify(labels)+',['+labels.map(()=>"$v").join(",")+'])';
    const program = applyProgram(undefined,'$v=4\nx=NumberInput("Count",$v)\n'+chart+'\nroot=Column([x,c])',pane);
    const map = new Map(project(program).components.map(c=>[c.id,c]));
    assert.deepEqual(linkedDisplay(map.get("c")!,map,new Map([["x",2]]))?.props.values,labels.map(()=>2));
  });
  test(mode+": a table filter matches displayed headers and cells, leaving their formatting intact",()=>{
    const program = applyProgram(undefined,[
      '$city="서울"','city=Select("지역",["서울","*부산*"],$city)',
      'rows=Table("목록",["**지역**"],[["**서울**"],["부산"]],[$city,"지역"])',
      'root=Column([city,rows])',
    ].join("\n"),pane);
    const rows = (p: typeof program) => {
      const map = new Map(project(p).components.map(c=>[c.id,c]));
      return linkedDisplay(map.get("rows")!,map)?.props.rows;
    };
    assert.deepEqual(rows(program),[["**서울**"]]);
    assert.deepEqual(rows(changeValue(program,"city","value","*부산*")),[["부산"]]);
  });
  test(mode+": an exact filter header still selects its own column",()=>{
    const program = applyProgram(undefined,[
      '$v="A"','choice=Select("Pick",["A","B"],$v)',
      'table=Table("Table",["**Name**","Name"],[["A","B"],["B","A"]],[$v,"Name"])',
      'root=Column([choice,table])',
    ].join("\n"),pane);
    const map = new Map(project(program).components.map(c=>[c.id,c]));
    assert.deepEqual(linkedDisplay(map.get("table")!,map)?.props.rows,[["B","A"]]);
  });
  test(mode+": calculated decimals retain meaningful digits without changing delivered inputs",()=>{
    const program = applyProgram(undefined,'root=Calculator("Total",3,0.1,"USD","Send")',pane);
    const {components} = project(program);
    const map = new Map(components.map(c=>[c.id,c]));
    const metric = components.find(c=>c.type==="Metric")!;
    assert.equal(linkedDisplay(metric,map)?.props.value,0.3);
    assert.equal(submissionMessage(components,components.find(c=>c.type==="Button")!.id),"Send\nQuantity: 3\nUnit price: 0.1");
    const chart = applyProgram(undefined,'root=Chart("Values",["a","b","c","d","e"],[["+",0.1,0.2],["/",0.3,0.1],["-",150000.02,150000.01],["*",3,0.0000000001],["*",1,0.1234567890123456]])',pane);
    assert.deepEqual(linkedDisplay(project(chart).components[0],new Map())?.props.values,[0.3,3,0.01,3e-10,0.1234567890123456]);
  });
  test(mode+": a large decimal difference is not rounded to a whole number",()=>{
    const metric = applyProgram(undefined,'root=Metric("Delta",["-",1000000000000000.1,0.17])',pane);
    assert.equal(linkedDisplay(project(metric).components[0],new Map())?.props.value,999999999999999.9);
  });
  test(mode+": controls drive chart, metric, table and reveal without changing submission",()=>{
    let program = applyProgram(undefined,source,pane);
    for (const [id,value] of [["n",8],["p",12.5],["channel","Store"],["more",true]] as const)
      program = changeValue(program,id,"value",value);
    const {components} = project(JSON.parse(JSON.stringify(program)));
    const map = new Map(components.map(c=>[c.id,c]));
    const visible = (id:string)=>linkedDisplay(map.get(id)!,map);
    assert.equal(visible("total")?.props.value,100);
    assert.deepEqual(visible("bars")?.props.values,[100,162.5]);
    assert.deepEqual(visible("items")?.props.rows,[["Store","Downtown"]]);
    assert.equal(visible("detail")?.type,"Reveal");
    assert.equal(linkedDisplay(map.get("detail")!,map,new Map([["more",false]])),null);
    assert.deepEqual(linkedDisplay(map.get("bars")!,map,new Map([["n",0]]))?.props.values,[0,62.5]);
    assert.equal(submissionMessage(components,"send"),"Send scenario\nOrders: 8\nPrice (USD): 12.5\nChannel: Store");
  });
  test(mode+": undefined arithmetic is recoverable; programs cannot call code, loop or hide submissions",()=>{
    const program = applyProgram(undefined,'$n=0\nn=NumberInput("N",$n)\nresult=Metric("Average",["/",["-",30,6],"n"])\nroot=Column([n,result])',pane);
    const map = new Map(project(program).components.map(c=>[c.id,c]));
    const metric = map.get("result")!;
    assert.equal(linkedDisplay(metric,map),undefined);
    assert.equal(linkedDisplay(metric,map,new Map([["n",4]]))?.props.value,6);
    for (const value of ['["eval",1,2]','["eval",["/",1,0],2]','["+","total",1]','["+","channel",1]','["*",1]'])
      assert.throws(()=>applyProgram(undefined,source.replace('["*","n","p"]',value),pane));
    assert.throws(()=>applyProgram(undefined,source.replace('Text("**Revenue** = orders × price")','Button("hidden",["p"])'),pane));
    assert.throws(()=>applyProgram(undefined,source.replace('["channel","Channel"]','["channel","missing"]'),pane));
  });
}

test("routing separates explanations from control, comparison and learning tasks in both modes",()=>{
  for(const inline of [true,false]){
    const hint=buildHint(inline);
    assert.match(hint,/prose for explanation alone/);
    assert.ok(hint.includes("**bold** *italic* ~~strike~~ `code` <u>underline</u>"));
    for (const name of ["Compare","InlineExploration","Step","KnowledgeCheck","AnnotatedVisual","CardPreview","CacheCost","Metric","Reveal"])
      assert.ok(hint.includes(name+"("),name);
  }
});

test("combined catalog requests keep every requested signature without duplicate groups",()=>{
  const combined=catalogHelp("links,preview,explore,links,forms");
  for(const name of ["Metric","Reveal","CardPreview","CacheCost","Step","Compare","KnowledgeCheck","InlineExploration","AnnotatedVisual"])
    assert.equal(combined.split(name+"(").length,2,name);
  assert.doesNotMatch(combined,/Kanban\(/);
  assert.match(catalogHelp("forms"),/Calculator\("Total",2,7,"USD"\)/);
});

test("the model receives executable standalone examples without a catalog request in either mode",()=>{
  for(const hint of [buildHint(true),buildHint(false)]) {
    const examples=hint.match(/^(?:Calculator|CardPreview|CacheCost)\(.*\)/gm)??[];
    assert.equal(examples.length,3);
    for(const source of examples){
      const open=project(applyProgram(undefined,source));
      assert.deepEqual(project(applyProgram(undefined,source,"pane")),open);
      assert.deepEqual(project(applyProgram(undefined,"root="+source)),open);
      const controls=open.components.filter(c=>c.editable?.includes("value"));
      assert.equal(controls.length,source.includes("CardPreview")?6:2);
    }
  }
});
