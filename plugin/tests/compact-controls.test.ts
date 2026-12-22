import assert from "node:assert/strict";
import test from "node:test";
import { applyProgram, changeValue, persist, project, readDeclarations } from "../shared/engine.ts";
import { linkedDisplay } from "../shared/links.ts";
import { submissionMessage } from "../shared/choices.ts";
import { projectInline } from "../server/inline.ts";

const linked = `$qty=3
$price=12
$kind="A"
$show=true
p=NumberInput("단가",$price)
root=Column([NumberInput("수량",$qty),p,Select("분류",["A","B"],$kind),Checkbox("상세",$show),
  Metric("합계",["*",$qty,$price]),Chart("금액",["기본","추가"],[["*",$qty,"p"],["*",["+",1,$qty],$price]]),
  Reveal($show,true,[Text("$qty")]),Table("분류",["종류"],[["A"],["B"]],[$kind,"종류"]),
  Button("전달",[$qty,$price,$kind])])`;

const card='root=CardPreview("웹 카드","설명",[16,12,8,14,320,"Soft"],"적용")';
const cost='root=CacheCost("비용",1000,40,5,1,"원")';
const product='root=Calculator("합계",3,12,"원")';

for(const id of [undefined,"work"]){
  const backend=id?"A2UI":"OpenUI";
  const make=(source:string)=>applyProgram(undefined,source,id);
  test(backend+": state references link both anonymous and named controls without reading data as IDs",()=>{
    const program=make(linked);
    const {components}=project(program);
    const byId=new Map(components.map(c=>[c.id,c]));
    const find=(type:string)=>components.find(c=>c.type===type)!;
    const q=find("NumberInput");
    assert.equal(q.binding,"$qty");
    assert.deepEqual(find("Button").props.fields,[q.id,"p",find("Select").id]);
    const drafts=new Map<string,number|boolean|string>([[q.id,4],["p",13],[find("Checkbox").id,false],[find("Select").id,"B"]]);
    const display=(type:string)=>linkedDisplay(find(type),byId,drafts);
    assert.equal(display("Metric")?.props.value,52);
    assert.deepEqual(display("Chart")?.props.values,[52,65]);
    assert.deepEqual(display("Table")?.props.rows,[["B"]]);
    assert.equal(display("Reveal"),null);
    assert.equal(find("Text").props.text,"$qty");
    assert.equal(submissionMessage(components,find("Button").id),"전달\n수량: 3\n단가: 12\n분류: A");
    const edited=changeValue(program,"p","value",20);
    assert.equal(submissionMessage(project(edited).components,find("Button").id),"전달\n수량: 3\n단가: 20\n분류: A");
    assert.deepEqual(project(make(readDeclarations(persist(edited)).source)),project(edited));
  });
  test(backend+": explicit IDs still select a specific editor of a shared binding",()=>{
    const base='$v=1\na=NumberInput("A",$v)\nb=NumberInput("B",$v)\nroot=Column([a,b,Button("Use",["b"])])';
    const {components}=project(make(base));
    assert.equal(submissionMessage(components,components.at(-1)!.id),"Use\nB: 1");
    assert.throws(()=>make(base.replace('["b"]','[$v]')),/ambiguous/i);
    assert.throws(()=>make(linked.replace('[$qty,$price,$kind]', '[$qty,$qty]')));
    assert.throws(()=>make(linked.replace('[$qty,$price,$kind]', '[$missing]')));
    assert.throws(()=>make(linked.replace('["*",$qty,$price]', '["*",$qty,$kind]')));
  });
  test(backend+": field references cannot be supplied by the contents of unrelated state",()=>{
    const source='$name="a"\n$x=1\na=NumberInput("A",$x)\nroot=Column([a,Button("Use",[$name])])';
    assert.throws(()=>make(source),/named input|control reference/i);
    assert.throws(()=>make(source.replace('Button("Use",[$name])','Metric("M",["*",$name,5])')),/named input|control reference/i);
  });
  test(backend+": changing a selection cannot redirect submission to another input",()=>{
    const base=`$features=["plan"]
$notes="private draft"
$plan="basic"
$include=["plan"]
plan=TextInput("Plan",$plan)
notes=TextInput("Notes",$notes)
pick=MultiSelect("Selected",["plan","notes"],$features)
root=Column([pick,plan,notes,send])
`;
    for(const component of [
      'Button("Send",$features)',
      'GuidedChoice("Choice",[["x","X","First"],["y","Y","Second"]],"x",$features)',
      'WeightedChoice("Choice",[["c","Cost",1]],[["x","X","First",[2]],["y","Y","Second",[3]]],"Example",$features)',
    ])assert.throws(()=>make(base+"send="+component),/field|control reference/i);
    const send=(fields:string)=>{
      const program=make(base+'send=Button("Send",'+fields+')');
      return submissionMessage(project(changeValue(program,"pick","value",["notes"])).components,"send");
    };
    assert.equal(send("$include"),"Send\nPlan: basic");
    assert.equal(send("[$features]"),"Send\nSelected: notes");
  });
  test(backend+": a computed ID or set of IDs cannot route the contents of another control",()=>{
    const source=`$pick=["secret"]
$value="private draft"
pick=MultiSelect("Selection",["secret"],$pick)
secret=TextInput("Notes",$value)
root=Column([pick,secret,Button("Send",TARGET)])`;
    for(const target of ["[$pick[0]]",'$pick == null ? [] : $pick']){
      assert.throws(()=>make(source.replace("TARGET",target)),target);
    }
  });
  test(backend+": compact reads retain edits and replacing a preset retires only its private state",()=>{
    const source='$iui0_qty=99\nitem=Calculator("Amount",3,12,"USD")\nfooter=CardPreview("Hello","Details","Send")\nroot=Column([item,footer])';
    const first=make(source);
    const components=project(first).components;
    const price=components.find(c=>c.props.label==="Unit price")!;
    const padding=components.find(c=>c.props.label==="Padding (px)")!;
    const edited=changeValue(changeValue(first,price.id,"value",13),padding.id,"value",23);
    const saved=persist(edited);
    assert.equal(readDeclarations(saved,["item"]).source,'item=Calculator("Amount",3,13,"USD")');
    assert.equal(readDeclarations(saved,["footer"]).source,'footer=CardPreview("Hello","Details",[23,12,8,14,320,"Soft"],"Send")');
    assert.deepEqual(project(make(readDeclarations(saved).source)),project(edited));
    let next=saved;
    for(let n=0;n<8;n++)next=persist(applyProgram(next,'item=Calculator("New",'+n+',4,"USD")'));
    assert.equal(Object.keys(next.dataModel).length,9);
    assert.equal(next.dataModel.$iui0_qty,99);
    assert.equal(project(next).components.find(c=>c.id===padding.id)?.props.value,23);
    const removed=applyProgram(next,'root=Text("Done")');
    assert.deepEqual(project(removed).dataModel,{$iui0_qty:99});
  });
  test(backend+": literal calculator exposes two editable factors, not a fixed unit price",()=>{
    const program=make(product);
    const inputs=project(program).components.filter(c=>c.type==="NumberInput");
    assert.deepEqual(inputs.map(c=>c.props.value),[3,12]);
    const edited=changeValue(changeValue(program,inputs[0].id,"value",4),inputs[1].id,"value",13);
    const {components}=project(edited);
    const metric=components.find(c=>c.type==="Metric")!;
    assert.equal(linkedDisplay(metric,new Map(components.map(c=>[c.id,c])))?.props.value,52);
    assert.ok(JSON.stringify(metric.props).includes("원"));
    assert.deepEqual(project(make(readDeclarations(persist(edited)).source)),project(edited));
    const legacy=project(make('$n=4\nroot=Calculator("Estimate",$n,7)')).components;
    assert.deepEqual(legacy.map(c=>c.type),["Column","NumberInput","Metric"]);
    assert.equal(linkedDisplay(legacy[2],new Map(legacy.map(c=>[c.id,c])))?.props.value,28);
  });
  test(backend+": formulas never freeze the quantity of an existing fixed-price calculator",()=>{
    const start=make('$qty=3\nqty=Calculator("Total",$qty,5)\nroot=Column([qty,Metric("Other",["*",$qty,7])])');
    const {components}=project(changeValue(start,"qty","quantity",4));
    const metric=components.find(c=>c.props.title==="Other")!;
    assert.equal(linkedDisplay(metric,new Map(components.map(c=>[c.id,c])))?.props.value,28);
  });
  test(backend+": a short card submits its own six settings after edits and reload",()=>{
    const program=make(card);
    const {components}=project(program);
    const sample=components.find(c=>c.type==="Sample")!;
    const inputIds=components.filter(c=>c.editable?.includes("value")).map(c=>c.id);
    const send=components.find(c=>c.type==="Button")!;
    assert.deepEqual(send.props.fields,inputIds);
    const edited=changeValue(changeValue(program,inputIds[0],"value",21),inputIds[5],"value","Strong");
    const restored=project(JSON.parse(JSON.stringify(persist(edited))));
    const map=new Map(restored.components.map(c=>[c.id,c]));
    assert.deepEqual(linkedDisplay(map.get(sample.id)!,map)?.props.styles,{padding:21,borderRadius:12,gap:8,fontSize:14,width:320,boxShadow:"0 6px 18px rgba(0,0,0,0.32)"});
    const message=submissionMessage(restored.components,send.id);
    assert.equal(message.split("\n").length,7);
    assert.match(message,/^적용\n.*21[\s\S]*Strong$/);
    const reset=project(make('root=CardPreview("Card","Body")'));
    assert.equal(reset.components.some(c=>c.type==="Button"),false);
    assert.equal(reset.components.filter(c=>c.type==="Slider").length,5);
  });
  test(backend+": numeric cache values create live sliders and an optional scoped submission",()=>{
    const program=make(cost);
    const {components}=project(program);
    const map=new Map(components.map(c=>[c.id,c]));
    const view=components.find(c=>c.type==="Metric")!;
    assert.equal(components.some(c=>c.type==="Button"),false);
    assert.deepEqual(components.filter(c=>c.type==="Metric").map(c=>linkedDisplay(c,map)?.props.value),[3400,5000,1600]);
    const [requestsId,hitPctId]=components.filter(c=>c.type==="Slider").map(c=>c.id);
    assert.equal(map.get(String(requestsId))?.type,"Slider");
    assert.equal(map.get(String(hitPctId))?.type,"Slider");
    const edited=changeValue(program,String(hitPctId),"value",100);
    const next=project(edited).components;
    assert.equal(linkedDisplay(view,new Map(next.map(c=>[c.id,c])))?.props.value,1000);
    const ref=project(make('$q=1000\n$h=40\nroot=Column([Slider("N",$q,0,2000),Slider("H",$h,0,100),CacheCost("C",$q,$h,5,1,"원","보내기")])')).components;
    assert.equal(submissionMessage(ref,ref.find(c=>c.type==="Button")!.id),"보내기\nN: 1000\nH: 40");
  });
  test(backend+": preset reads preserve fractional values without inventing unit conversions",()=>{
    const source='root=CacheCost("Estimate",200,40.125,0.02,0.005,"USD","Send")';
    const program=make(source);
    const hit=project(program).components.find(c=>c.props.label==="Hit rate (%)")!;
    const edited=changeValue(program,hit.id,"value",40.126);
    const updated=readDeclarations(persist(edited)).source;
    assert.equal(updated,source.replace("40.125","40.126"));
    const {components}=project(make(updated));
    const byId=new Map(components.map(c=>[c.id,c]));
    assert.equal(linkedDisplay(components.find(c=>c.type==="Metric")!,byId)?.props.value,2.79622);
    assert.equal(submissionMessage(components,components.find(c=>c.type==="Button")!.id),"Send\nRequests: 200\nHit rate (%): 40.126");
  });
  test(backend+": an explicit state name cannot borrow an existing preset's live value",()=>{
    const program=make(product);
    const price=project(program).components.find(c=>c.props.label==="단가")!;
    const key=price.binding!;
    const edited=changeValue(program,price.id,"value",14);
    const next=applyProgram(persist(edited),key+"=99");
    const view=project(next);
    assert.equal(view.dataModel[key],99);
    assert.equal(view.components.find(c=>c.id===price.id)!.props.value,14);
  });
  test(backend+": nested shortcuts keep independent state, literals and neighbor edits",()=>{
    const literal='text: CacheCost("x",1,2,3,4,"X")\n"\\)\n$state';
    const source='$n=42\nother=NumberInput("Other",$n)\nroot=Tabs("Demo",["A","B"],[Card("Here",[other,CardPreview("T",'+JSON.stringify(literal)+'),CacheCost("A",0,0,1,0,"USD")]),CacheCost("B",10,100,2,1,"USD")])';
    const program=make(source);
    const {components}=project(program);
    assert.ok(JSON.stringify(components.find(c=>c.type==="Sample")!.props.tree).includes(JSON.stringify(literal)));
    const costs=components.filter(c=>c.type==="Slider"&&c.props.label==="Hit rate (%)");
    assert.equal(costs.length,2);
    assert.notEqual(costs[0].binding,costs[1].binding);
    const edited=changeValue(program,costs[1].id,"value",23);
    const patched=applyProgram(persist(edited),'other=NumberInput("New",$n)');
    assert.equal(project(patched).components.find(c=>c.id===costs[1].id)!.props.value,23);
  });
  test(backend+": sketches never bypass range, shape or graph validation",()=>{
    for(const invalid of [
      cost.replace("1000","-1"),cost.replace("40","101"),cost.replace("1000","1.5"),cost.replace("5,1","1,5"),
      card.replace("16,12","65,12"),card.replace("320","100"),card.replace("Soft","Other"),card.replace("16,12","16"),
      'root=CacheCost("Cost","1000","40",5,1,"원")','root=Diagram("Flow",[["a","A"]],[["a","b"]])',
      'root=Diagram("Flow",[["a","A"]],[["a","a"]])','root=Diagram("Flow",[["a","A"],["a","B"]],[])',
      'root=CardPreview("Bad","Body",[0,0,0,12,300,"Soft"],"Go",42)',
    ])assert.throws(()=>make(invalid),invalid);
  });
  test(backend+": diagram tuples retain details, direction and explicit IDs",()=>{
    const props=project(make('root=Diagram("Flow",[["a","A","First"],["b","B","Last"]],[["a","b"]])')).components[0].props;
    assert.deepEqual(props.nodes,[{id:"a",text:"A",detail:"First"},{id:"b",text:"B",detail:"Last"}]);
    assert.deepEqual(props.edges,[{from:"a",to:"b"}]);
  });
}
test("moving the same compact inline source between protocols preserves the controls",()=>{
  for(const source of [card,cost,product,linked]){
    assert.deepEqual(projectInline({source}),projectInline({source,protocol:"a2ui"}));
  }
});

test("compact replacements in native panes preserve unrelated state and link visible peer editors",()=>{
  const native=JSON.stringify([{version:"1.0",createSurface:{
    surfaceId:"work",components:[
      {id:"root",component:"Column",children:["group","peer","send"]},
      {id:"group",component:"Text",text:"old"},
      {id:"peer",component:"NumberInput",label:"Other",value:{"@path":"/iui0_group_qty"}},
      {id:"send",component:"Text",text:"review"},
    ],dataModel:{iui0_group_qty:87}
  }}]);
  const start=applyProgram(undefined,native);
  const withProduct=applyProgram(start,'group=Calculator("Fee",4,5,"USD")');
  const before=project(withProduct).components;
  assert.equal(before.find(c=>c.id==="peer")!.props.value,87);
  const linked=applyProgram(withProduct,'send=Button("Use",[$iui0_group_qty])');
  const next=changeValue(linked,"peer","value",81);
  const {components}=project(next);
  assert.equal(submissionMessage(components,"send"),"Use\nOther: 81");
  assert.equal(components.find(c=>c.props.label==="Quantity")!.props.value,4);
});

test("A2UI: a native mutable list cannot become a set of delivery targets",()=>{
  const components=[
    {id:"root",component:"Column",children:["notes","pick","send"]},
    {id:"notes",component:"TextInput",label:"Notes",value:{"@path":"/notes"}},
    {id:"pick",component:"MultiSelect",label:"Selected",options:["notes"],value:{"@path":"/features"}},
    {id:"send",component:"Button",label:"Send",fields:{"@path":"/features"}},
  ];
  const source=JSON.stringify([{version:"1.0",createSurface:{surfaceId:"work",components,dataModel:{features:["notes"],notes:"private draft"}}}]);
  assert.throws(()=>applyProgram(undefined,source),/field|control reference/i);
});

test("A2UI: a native delivery list cannot overlap a writable parent or child path",()=>{
  const form={id:"pick",component:"InputForm",title:"Pick",answers:{"@path":"/choice"},
    fields:[{id:"selected",label:"Selected",type:"multiselect",options:["notes"]}]};
  const editor={id:"pick",component:"TextInput",label:"Pick",value:{"@path":"/choice/selected/0"}};
  for(const pick of [editor,form]){
    const components=[
      {id:"root",component:"Column",children:["notes","pick","send"]},
      {id:"notes",component:"TextInput",label:"Notes",value:{"@path":"/notes"}},
      pick,
      {id:"send",component:"Button",label:"Send",fields:{"@path":"/choice/selected"}},
    ];
    const dataModel={choice:{selected:["notes"]},notes:"private draft"};
    const source=JSON.stringify([{version:"1.0",createSurface:{surfaceId:"work",components,dataModel}}]);
    assert.throws(()=>applyProgram(undefined,source),/field|control reference/i);
  }
});

test("A2UI: a mixed native and compact pane keeps links when the reachable editor changes after a read",()=>{
  const source=`$qty=3
qty=NumberInput("Quantity",$qty)
total=Metric("Total",["*",$qty,5])
send=Button("Send",[$qty])
root=Column([qty,total,send])`;
  const original=changeValue(applyProgram(undefined,source,"work"),"qty","value",4);
  const components=[
    {id:"root",component:"Column",children:["new","total","send"]},
    {id:"new",component:"TextField",variant:"number",label:"Units",value:{"@path":"/qty"}},
  ];
  const edited=applyProgram(original,JSON.stringify([{version:"1.0",updateComponents:{surfaceId:"work",components}}]));
  const copy=applyProgram(undefined,readDeclarations(persist(edited)).source);
  assert.equal(submissionMessage(project(copy).components,"send"),"Send\nUnits: 4");
  const view=project(changeValue(copy,"new","value",6)).components;
  const byId=new Map(view.map(c=>[c.id,c]));
  assert.equal(linkedDisplay(byId.get("total")!,byId)?.props.value,30);
  assert.equal(submissionMessage(view,"send"),"Send\nUnits: 6");
});

test("A2UI: a read-only nested price remains numeric in a linked formula after a native update",()=>{
  const dataModel={order:{price:7}};
  const components=[{id:"root",component:"Metric",title:"Total",value:["*",2,{"@input":"/order/price"}]}];
  const original=applyProgram(undefined,JSON.stringify([{version:"1.0",createSurface:{surfaceId:"work",components,dataModel}}]));
  const edited=applyProgram(original,JSON.stringify([{version:"1.0",updateDataModel:{surfaceId:"work",path:"/order/price",value:11}}]));
  const view=project(persist(edited)).components;
  assert.equal(linkedDisplay(view[0],new Map())?.props.value,22);
});

test("A2UI: replacing a child in a bound layout preserves the existing button target",()=>{
  const dataModel={n:4,layout:["group.0"]};
  const components=[
    {id:"root",component:"Column",children:["group","send"]},
    {id:"group",component:"Column",children:{"@path":"/layout"}},
    {id:"group.0",component:"NumberInput",value:{"@path":"/n"},label:"Quantity"},
    {id:"send",component:"Button",label:"Send",fields:["group.0"]},
  ];
  const initial=applyProgram(undefined,JSON.stringify([{version:"1.0",createSurface:{surfaceId:"work",components,dataModel}}]));
  const replaced=applyProgram(initial,'group=Column([NumberInput("Units",$n)])');
  assert.equal(submissionMessage(project(persist(replaced)).components,"send"),"Send\nUnits: 4");
});
