import assert from "node:assert/strict";
import test from "node:test";
import { applyProgram, changeValue, patchState, persist, project, readDeclarations } from "../shared/engine.ts";
import { submissionMessage } from "../shared/choices.ts";
import type { InlineProjectInput } from "../shared/inline.ts";
import { projectInline } from "../server/inline.ts";
import { copySurface, readSnapshot } from "../server/surface-record.ts";

for (const id of [undefined, "work"]) {
  const backend = id ? "A2UI" : "OpenUI";
  const create = (source:string) => applyProgram(undefined, source, id);

  test(backend + ": one bare call is the root, not a child, a string or a named patch", () => {
    const prefix = 'part=Card("root=Text()",[\r\n  Text("Two words")\r\n])\r\n$n=3\r\n';
    const call = 'Column([part,NumberInput("Qty",$n)])';
    const initial = create(prefix+call);
    assert.deepEqual(project(initial), project(create(prefix+"root="+call)));
    const input = project(initial).components.find(c=>c.binding==="$n")!;
    const edited = persist(changeValue(initial,input.id,"value",8));
    const renamed = applyProgram(edited,'part=Text("Updated")');
    assert.equal(project(renamed).components[0].type,"Column");
    const replaced = applyProgram(persist(renamed),'NumberInput("New",$n)');
    assert.deepEqual(project(replaced).components.map(c=>[c.id,c.props.value]),[["root",8]]);
    for (const source of ['Text("A")\nText("B")','Text("A")\nroot=Text("B")',
      'Text("A") Text("B")','Text("A"),Text("B")','Text("A") ignored',
      'root=Text("A")\nText("B")','prefix\nText("A")','Column([Text("A")','fake=Text("Text()")'])
      assert.throws(()=>create(source),source);
  });

  test(backend + ": compact display rows retain scalar values and leave raw table cells alone", () => {
    const program = create(`Column([
      Comparison("Speed",[["Before",0],{name:"After",value:2.5}]),
      Timeline("Changes",[["09:30","Review","Keep (1), [2]"]]),
      Board("Board",[["Ready",["A","B"]],["Done",[]]]),
      Calendar("Month","2028-02",[["2028-02-29","Leap day"]]),
      Table("Raw",["A","B","C"],[["t","Text",false]])])`);
    const [,comparison,timeline,...rest] = project(persist(program)).components;
    assert.deepEqual(comparison.props,{title:"Speed",labels:["Before","After"],values:[0,2.5],unit:""});
    assert.deepEqual(timeline.props.rows,[["09:30","Review","Keep (1), [2]"]]);
    assert.deepEqual(rest.filter(c=>c.type==="Card").map(c=>c.props.title),["Ready","Done","Month"]);
    assert.deepEqual(rest.filter(c=>c.type==="Text").map(c=>c.props.text),["Board","2","A","B","0 (Empty)"]);
    const [calendar,table]=rest.filter(c=>c.type==="Table");
    assert.deepEqual(calendar.props.rows,[["2028-02-29","Leap day"]]);
    assert.deepEqual(table.props.rows,[["t","Text",false]]);
  });

  test(backend + ": short and named form fields share defaults, validation and delivery", () => {
    const program = create(`$a={}
InputForm("신청",[["name","이름"],["plan","요금제","select",true,["A","B"],"하나 선택"],{id:"count",label:"수량",type:"number"}],$a)`);
    const {components} = project(program);
    assert.deepEqual(components[0].props.fields,[
      {id:"name",label:"이름",type:"text",required:false,hint:"",options:[]},
      {id:"plan",label:"요금제",type:"select",required:true,hint:"하나 선택",options:["A","B"]},
      {id:"count",label:"수량",type:"number",required:false,hint:"",options:[]},
    ]);
    assert.throws(()=>submissionMessage(components,"root"));
    assert.throws(()=>changeValue(program,"root","answers",{plan:"C"}));
    const saved = persist(changeValue(program,"root","answers",{name:"민지",plan:"B",count:0}));
    assert.equal(submissionMessage(project(saved).components,"root"),"신청\n이름: 민지\n요금제: B\n수량: 0");
    assert.deepEqual(project(create(readDeclarations(saved).source)),project(saved));
  });

  test(backend + ": optional text type and choice flags can be skipped without shifting other fields", () => {
    const program = create('$a={}\nInputForm("Form",[["n","Name",true],["p","Plan","select",["A","B"]]],$a)');
    assert.deepEqual(project(program).components[0].props.fields,[
      {id:"n",label:"Name",type:"text",required:true,hint:"",options:[]},
      {id:"p",label:"Plan",type:"select",required:false,hint:"",options:["A","B"]},
    ]);
    assert.throws(()=>submissionMessage(project(program).components,"root"),/Name/);
    assert.throws(()=>changeValue(program,"root","answers",{p:"C"}));
  });

  test(backend + ": a named patch keeps a bare preset's edited value when reading back the pane", () => {
    const initial = create('part=Text("First")\nColumn([part,Calculator("Total",2,7,"USD")])');
    const quantity = project(initial).components.find(c=>c.type==="NumberInput")!;
    const edited = changeValue(initial,quantity.id,"value",8);
    const saved = persist(applyProgram(persist(edited),'part=Text("Second")'));
    const read = readDeclarations(saved).source;
    assert.equal(read,'part=Text("Second")\nColumn([part,Calculator("Total",8,7,"USD")])');
    assert.deepEqual(project(create(read)),project(saved));
  });

  test(backend + ": reading edited lists keeps positional rows only for positional work declarations", () => {
    const program = create(`$t=[["a","Review"],["b","Ship",true]]
$p=[["m","Release","2027-02-01","pending"]]
$k=[["card","Test","New"]]
$s=[["event","Launch","2027-02-02"]]
$object=[{id:"old",text:"Existing",done:false}]
Column([Todo("Tasks",$t),Plan("Plan",$p),Kanban("Board",["New","Done"],$k),Schedule("Month","2027-02",$s),Todo("Old",$object)])`);
    const saved = persist(patchState(persist(program),[
      {state:"t",itemId:"b",field:"done",value:false},{state:"t",itemId:"a",field:"done",value:true},
      {state:"p",itemId:"m",field:"status",value:"ready"},{state:"k",itemId:"card",field:"status",value:"Done"},
      {state:"s",itemId:"event",field:"date",value:"2027-02-03"},
    ]));
    assert.deepEqual(saved.dataModel.$k,[{id:"card",text:"Test",status:"Done"}]);
    const read = readDeclarations(saved,["t","p","k","s"]).source;
    assert.equal(read,`$t=[["a","Review",true],["b","Ship"]]
$p=[["m","Release","2027-02-01","ready"]]
$k=[["card","Test","Done"]]
$s=[["event","Launch","2027-02-03"]]`);
    assert.match(readDeclarations(saved,["object"]).source,/"done":false/);
    assert.deepEqual(project(create(readDeclarations(saved).source)),project(saved));
    const patched = persist(applyProgram(saved,'$t=[["b","Renamed"]]'));
    assert.equal(readDeclarations(patched,["t"]).source,'$t=[["b","Renamed"]]');
    assert.match(readDeclarations(patched,["root"]).source,/^Column\(/);
    assert.deepEqual(project(create(readDeclarations(patched).source)),project(patched));
    const legacy = create('$t=[["b","Renamed"]]\nroot=Todo("Tasks",$t)');
    assert.equal(readDeclarations(legacy,["t"]).source,'$t = [{"id":"b","text":"Renamed","done":false}]');
    const empty = create('$t=[]\nTodo("Tasks",$t)');
    const added = patchState(empty,[{state:"t",op:"add",item:{id:"a",text:"Write",done:false}}]);
    assert.equal(readDeclarations(persist(added),["t"]).source,'$t=[["a","Write"]]');
    const removed = applyProgram(saved,'Text("Done")');
    assert.match(readDeclarations(removed,["k"]).source,/"status":"Done"/);
  });

  test(backend + ": abbreviated rows cannot bypass field or item checks", () => {
    for (const fields of ['[["a","A"],{id:"a",label:"B",type:"text"}]','[["a","A","select"]]',
      '[["a","A","select",false,["X","X"]]]','[["a","A","other"]]','[["a","A","text",1]]'])
      assert.throws(()=>create('$a={}\nInputForm("Bad",'+fields+',$a)'),fields);
    for (const source of ['Comparison("Bad",[["X","2"]])','Board("Bad",[["Title","Item"]])',
      'Timeline("Bad",[["09","Event"]])','Calendar("Bad","2027-01",[["12","Day"]])',
      '$k=[["a","Work","Missing"]]\nKanban("Board",["New"],$k)',
      '$k=[["a","Work","New"],["a","More","New"]]\nKanban("Board",["New"],$k)',
      '$s=[["a","Date","2027-02-29"]]\nSchedule("Month","2027-02",$s)'])
      assert.throws(()=>create(source),source);
  });
}

test("a bare patch replaces the root of a native A2UI pane without changing its format", () => {
  const source = JSON.stringify([{version:"1.0",createSurface:{
    surfaceId:"work",components:[{id:"root",component:"Text",text:"Old"}],
  }}]);
  const program = applyProgram(persist(applyProgram(undefined,source)),'Text("New")');
  assert.equal(project(program).components[0].props.text,"New");
  assert.equal(JSON.parse(readDeclarations(program).source)[0].createSurface.surfaceId,"work");
});

test("copied A2UI panes keep hidden drafts private when tuple options changed and changed back", () => {
  const visible = ["layout","pick"];
  for (const optionsIndex of [3,4]) {
    const field = ["visible","Sections","multiselect",...(optionsIndex===4?[false]:[]),[...visible,"intro"]];
    const initial = {layout:{visible},fields:[field],answer:{}};
    const components = [
      {id:"root",component:"Column",children:{"@path":"/layout/visible"}},
      {id:"layout",component:"InputForm",title:"Layout",fields:{"@path":"/fields"},answers:{"@path":"/layout"}},
      {id:"pick",component:"Select",label:"Page",options:["intro","private"],value:{"@path":"/fields/0/"+optionsIndex+"/2"}},
      {id:"private",component:"InputForm",title:"Draft",fields:[["note","Note"]],answers:{"@path":"/answer"}},
      {id:"intro",component:"Text",text:"Intro"},
    ];
    const source = JSON.stringify([{version:"1.0",createSurface:{surfaceId:"work",components,dataModel:initial}}]);
    let {dataModel} = projectInline({source});
    const edits: InlineProjectInput["edit"][] = [
      {componentId:"pick",prop:"value",value:"private"},
      {componentId:"layout",prop:"answers",value:{visible:[...visible,"private"]}},
      {componentId:"private",prop:"answers",value:{note:"Unsent"}},
      {componentId:"layout",prop:"answers",value:initial.layout},
      {componentId:"pick",prop:"value",value:"intro"},
    ];
    for (const edit of edits) dataModel=projectInline({source,dataModel,edit}).dataModel;
    assert.deepEqual(dataModel.$answer,{note:"Unsent"});
    const copied=copySurface({agentId:"owner",operationId:"copy",source,dataModel},"copy","a2ui");
    assert.deepEqual(JSON.parse(readSnapshot(copied).source)[0].createSurface.dataModel,initial);
  }
});
