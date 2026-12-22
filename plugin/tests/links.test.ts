import {test} from "node:test";
import assert from "node:assert/strict";
import {applyProgram,changeValue,persist,project,readDeclarations} from "../shared/engine.ts";
import {linkedDisplay} from "../shared/links.ts";
import {gallery} from "../shared/gallery.ts";
import {submissionMessage} from "../shared/choices.ts";
import {buildHint} from "../server/session.ts";
import {catalogHelp} from "../shared/catalog.ts";
import {inlineMessages} from "../shared/inline.ts";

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
    assert.match(hint,/explore live thresholds.*compare 2 to 5 trade-offs.*openui-lang.*straightforward factual answers as plain text/i);
    assert.match(hint,/user's language and known figures.*Avoid repeating UI in prose/);
    assert.ok(catalogHelp("layout").includes("**bold** *italic* ~~strike~~ `code` <u>underline</u>"));
    assert.doesNotMatch(hint,/openui-preview|iui\(\{/);
    assert.doesNotMatch(hint,/CardPreview|CacheCost/);
    for (const name of ["Input","Play","Scene","Metric","Reveal"])
      assert.ok(hint.includes(name+"("),name);
  }
});

for(const pane of [undefined,"daily"]) {
  const mode=pane?"A2UI":"OpenUI";
  test(mode+": only compact Checkbox initializers accept 0/1; live edits and state remain boolean",()=>{
    const start=applyProgram(undefined,`$a=0
$b=1
$count=1
q=Checkbox("Extra",$a)
note=Text("Test")
total=Metric("Total",["+",["+",$count,$a],$b])
Column([Card("Flags",[q,Checkbox("Paid",$b)]),NumberInput("Count",$count),note,total])`,pane);
    const total=(saved:typeof start)=>{
      const map=new Map(project(saved).components.map(c=>[c.id,c]));
      return linkedDisplay(map.get("total")!,map)?.props.value;
    };
    assert.deepEqual(start.dataModel,{$a:false,$b:true,$count:1});
    assert.equal(total(start),2);
    const edited=applyProgram(persist(changeValue(start,"q","value",true)),'note=Text("Changed")');
    assert.deepEqual(edited.dataModel,{$a:true,$b:true,$count:1});
    assert.equal(total(edited),3);
    assert.match(readDeclarations(edited,["$a"]).source,/\$a\s*=\s*true/);
    assert.throws(()=>changeValue(start,"q","value",1));
    for(const raw of ["2",'"0"'])assert.throws(()=>applyProgram(undefined,'$a='+raw+'\nCheckbox("Invalid",$a)',pane));
  });
  const sample=`$m="Open"
$x=2
$quiet=false
m=Select("Mode",["Open","Closed"],$m)
n=Slider("Visits",$x,0,6)
q=Checkbox("Quiet",$quiet)
$available=["and",["==",$m,"Open"],["!=",$x,0]]
label=["if",$available,["if",$quiet,"Silent","Ring"],"Off"]
summary=Text(label)
table=Table("Status",["Channel","Events","Signal"],[["Open",["if",$available,["*",$x,1.5],0],label],["Closed",0,["if",["or",$quiet,["==",$m,"Closed"]],"Hold","Standby"]]])
out=Metric("Active",["if",$available,$x,0])
chart=Chart("Visits",["Selected"],[["if",["==",$m,"Open"],$x,0]])
Column([m,n,q,summary,table,out,chart])`;
  test(mode+": categorical tests drive text and calculated table cells, metrics and charts through edits and restore",()=>{
    const start=applyProgram(undefined,sample,pane);
    function check(program:Parameters<typeof project>[0], drafts:Map<string,string|number|boolean>, value:number, title:string, closed:string) {
      const map=new Map(project(program).components.map(c=>[c.id,c]));
      const linked=(id:string)=>linkedDisplay(map.get(id)!,map,drafts)?.props;
      assert.equal(linked("summary")?.text,title);
      assert.deepEqual(linked("table")?.rows,[["Open",1.5*value,title],["Closed",0,closed]]);
      assert.equal(linked("out")?.value,value);
      assert.deepEqual(linked("chart")?.values,[value]);
    }
    check(start,new Map(),2,"Ring","Standby");
    check(start,new Map([["q",true]]),2,"Silent","Hold");
    check(start,new Map([["n",0]]),0,"Off","Standby");
    const quiet=persist(changeValue(start,"q","value",true));
    check(quiet,new Map([["n",3]]),3,"Silent","Hold");
    check(persist(changeValue(quiet,"m","value","Closed")),new Map(),0,"Off","Hold");
  });
  test(mode+": calculated cells filter by resolved value; literals remain literals; invalid math recovers",()=>{
    const program=applyProgram(undefined,`$n=0
$side="left"
n=NumberInput("N",$n)
s=Select("Choose",["left","right"],$side)
shown=["if",["==",$n,0],"left","right"]
rows=Table("Rows",["Side","Value","Name"],[[shown,["if",["==",$n,0],"zero",["/",12,$n]],"n"]],[$side,"Side"])
ratio=Text(["/",12,$n])
Column([n,s,rows,ratio])`,pane);
    const map=new Map(project(program).components.map(c=>[c.id,c]));
    function get(id:string,drafts?:Map<string,string|number>){return linkedDisplay(map.get(id)!,map,drafts)?.props;}
    assert.deepEqual(get("rows")?.rows,[["left","zero","n"]]);
    assert.equal(get("ratio"),undefined);
    assert.equal(get("ratio",new Map([["n",3]]))?.text,"4");
    assert.deepEqual(get("rows",new Map([["n",3]]))?.rows,[]);
    assert.deepEqual(get("rows",new Map<string,number|string>([["n",3],["s","right"]]))?.rows,[["right",4,"n"]]);
  });
  test(mode+": direct cell reads include temporary values and constants, even beside formulas",()=>{
    const program=applyProgram(undefined,`$m="Open"
$x=3
$fixed="unchanged"
m=Select("Mode",["Open","Closed"],$m)
q=Slider("N",$x,0,6)
t=Table("",["a","b"],[[$m,$fixed],[$x,["*",$x,2]]])
Column([q,m,t])`,pane);
    const map=new Map(project(program).components.map(c=>[c.id,c]));
    assert.deepEqual(linkedDisplay(map.get("t")!,map)?.props.rows,[["Open","unchanged"],[3,6]]);
    const drafts=new Map<string,string|number>([["m","Closed"],["q",4]]);
    assert.deepEqual(linkedDisplay(map.get("t")!,map,drafts)?.props.rows,[["Closed","unchanged"],[4,8]]);
  });
  test(mode+": display expressions share one cell budget, validate inactive branches and never run strings",()=>{
    for(const f of ['["if",1,"yes",["call","alert",3]]','["-",1,"word"]','["if","no",1,0]','["or",1]','["==",{"$":"missing"},"ok"]']){
      for(const body of ['Text('+f+')','Table("T",["x"],[['+f+']])'])assert.throws(()=>applyProgram(undefined,body,pane),body);
    }
    const chain=(depth:number)=>'Metric("Level",'+('["if",0,"empty",'.repeat(depth))+'"end"'+']'.repeat(depth)+')';
    const deep=project(applyProgram(undefined,chain(16),pane)).components[0];
    assert.equal(linkedDisplay(deep,new Map())?.props.value,"end");
    assert.throws(()=>applyProgram(undefined,chain(17),pane),/size limit/);
    const many=Array.from({length:175},()=>[["+",1,1]]);
    assert.throws(()=>applyProgram(undefined,'Table("T",["x"],'+JSON.stringify(many)+')',pane),/size limit/);
    assert.equal(project(applyProgram(undefined,'Table("T",["x"],'+JSON.stringify(many.map(()=>["value"]))+')',pane)).components.length,1);
    assert.throws(()=>applyProgram(undefined,'Chart("T",["x"],[["if",1,"xx","yy"]])',pane));
  });
}


test("combined catalog requests keep every requested signature without duplicate groups",()=>{
  const combined=catalogHelp("links,preview,explore,links,forms");
  for(const name of ["Live math:","Reveal(","Metric(title","Swatch("])
    assert.equal(combined.split(name).length,2,name);
  assert.match(combined,/Metric\(/);
  assert.doesNotMatch(combined,/Kanban\(/);
  assert.match(catalogHelp("forms"),/InputForm\(/);
});

test("the primary chat example executes in both runtimes, including when individual controls are disabled",()=>{
  for(const inline of [true,false])for(const disabled of [[],["Table"],["Slider"],["Select"],["Column"],["Metric"],["Text"],["Column","Slider","Metric"]]){
    const hint=buildHint(inline,true,disabled);
    const snippet=inlineMessages(hint)[0]?.source;
    if(!snippet){
      assert.ok(disabled.some(id=>["Column","Slider","Text"].includes(id)));
      continue;
    }
    const open=applyProgram(undefined,snippet),compact=applyProgram(undefined,snippet,"work");
    const left=project(open);
    assert.deepEqual(project(compact),left);
    for(const type of disabled)assert.ok(!left.components.some(c=>c.type===type));
    assert.deepEqual(left.components.map(c=>c.type),["Column","Slider","Text"]);
    const map=new Map(left.components.map(c=>[c.id,c]));
    const result=left.components.find(c=>c.type==="Text")!;
    const level=left.components.find(c=>c.type==="Slider")!;
    assert.equal(linkedDisplay(result,map)?.props.text,"4");
    assert.equal(linkedDisplay(result,map,new Map([[level.id,5]]))?.props.text,"10");
    for(const program of [open,compact]){
      const high=project(persist(changeValue(program,level.id,"value",5)));
      const byId=new Map(high.components.map(c=>[c.id,c]));
      assert.equal(linkedDisplay(byId.get(result.id)!,byId)?.props.text,"10");
    }
  }
});

test("the linked catalog example applies its conditional in drafts and persisted edits",()=>{
  const {source}=inlineMessages(catalogHelp("links")).find(item=>item.source.includes("Table("))!;
  for(const surface of [undefined,"work"]){
    const program=applyProgram(undefined,source,surface);
    const {components}=project(program);
    const map=new Map(components.map(c=>[c.id,c]));
    const table=components.find(c=>c.type==="Table")!;
    const level=components.find(c=>c.type==="Slider")!;
    assert.deepEqual(linkedDisplay(table,map)?.props.rows,[[4,"OK"]]);
    assert.deepEqual(linkedDisplay(table,map,new Map([[level.id,5]]))?.props.rows,[[10,"High"]]);
    const high=project(persist(changeValue(program,level.id,"value",5)));
    const byId=new Map(high.components.map(c=>[c.id,c]));
    assert.deepEqual(linkedDisplay(byId.get(table.id)!,byId)?.props.rows,[[10,"High"]]);
  }
});

test("legacy shortcuts are absent even in on-demand preview help",()=>{
  for(const hint of [buildHint(true),buildHint(false),catalogHelp("preview")])
    assert.doesNotMatch(hint,/Calculator|CardPreview|CacheCost|InlineExploration|AnnotatedVisual/);
});
