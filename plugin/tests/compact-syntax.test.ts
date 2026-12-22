import assert from "node:assert/strict";
import test from "node:test";
import {streamingPreview} from "../client/stream-preview.ts";
import {projectInline} from "../server/inline.ts";
import {checkAuthoring,retiredCall} from "../shared/authoring-source.ts";
import {disabledCall,usageComponents,usageGroups} from "../shared/component-usage.ts";
import {gridTargets} from "../shared/coordinates.ts";
import {applyProgram,changeEvents,changeValue,persist,project,readDeclarations,type SavedProgram} from "../shared/engine.ts";
import {drawing} from "../shared/drawing.ts";
import {countDrawingItems} from "../shared/geometry.ts";
import {linkedDisplay} from "../shared/links.ts";
import {playFrames} from "../shared/play.ts";
import {componentCalls,findRoot} from "../shared/root.ts";
import type {Json} from "../shared/surface.ts";
import {normalizeSyntax} from "../shared/syntax-normalize.ts";

const calc='$x=2; $m="A"; n=($m=="A"?2:3)*$x; Column([Select("Mode",["A","B"],$m),Slider("Level",$x,1,5),Table("Result",["Load","State"],[[n,n>8?"High":"OK"]])])';
const verbose='$x=2\n$m="A"\nn=["*",["if",["==",$m,"A"],2,3],$x]\nColumn([Select("Mode",["A","B"],$m),Slider("Level",$x,1,5),Table("Result",["Load","State"],[[n,["if",[">",n,8],"High","OK"]]])])';
const counter='Scene("Count",$s={x:[1,0,9]},[Metric("N",@x)],[action("up","Up",{x:@x+1},@x<9,"Max")])';
const simple='$s={x:1}\nScene("Count",$s,{x:[0,9]},[Metric("N","@x")],"live",[{on:"action",target:"up",label:"Up",set:{x:["+","@x",1]},when:["<","@x",9],reason:"Max"}])';
const ship='Scene("Move",$s={x:[2,0,10],locked:[0,0,1]},[Drawing(20,20,[target("ship","Ship",x(@x,3,"Move"))])],"apply",[move("ship",null,@locked==0,"Unlock first"),action("lock","Lock",{locked:1})])';
const controls=[
  ['""','', 'TextInput','"text"',"note"],
  ['12','', 'NumberInput','"number"',-3],
  ['false','', 'Checkbox','"checkbox"',true],
  ['""',',"date"', 'DatePicker','"date"',"2028-02-29"],
  ['"draft"',',"textarea"', 'TextArea','"textarea"',"a\nb"],
  ['"A"',',["A","B"]', 'Select','"select"',"B"],
  ['["B"]',',["A","B"]', 'MultiSelect','"multiselect"',["A","B"]],
] as const;

function display(program:SavedProgram,type:string,state?:Record<string,Json>){
  const {components}=project(program);
  const view=components.find(c=>c.type===type)!;
  return linkedDisplay(view,new Map(components.map(c=>[c.id,c])),undefined,state)!.props;
}
function balanced(leaves:number):string {
  if(leaves===1)return "1";
  const half=Math.floor(leaves/2);
  return "("+balanced(half)+"+"+balanced(leaves-half)+")";
}

for(const protocol of ["openui","a2ui"] as const){
  const make=(source:string)=>applyProgram(undefined,source,protocol==="a2ui"?"example":undefined);
  function same(compact:string,original:string){
    checkAuthoring(compact);
    const short=make(compact),full=make(original);
    assert.equal(normalizeSyntax(original),original);
    assert.equal(normalizeSyntax(short.source),short.source);
    assert.deepEqual(project(short),project(full));
    assert.deepEqual(project(persist(short)),project(short));
    return short;
  }
  test(protocol+": Input resolves all seven controls before compilation and persists the canonical binding",()=>{
    for(const [initial,suffix,name,type,edit] of controls){
      const select=name==="Select"||name==="MultiSelect";
      const options=select?',["A","B"]':'';
      const call=name+'("V"'+options+',$v)';
      const original='$v='+initial+'\n'+call;
      const compact='Input("V",$v='+initial+suffix+')';
      const program=same(compact,original);
      assert.equal(program.source,original);
      same(call.replace('$v','$v='+initial),original);
      same('$v='+initial+'\nInput("V",$v,'+type+options+')',original);
      same('Input("V",$v='+initial+',{type:'+type+(select?',options:["A","B"]':'')+'})',original);
      const value=Array.isArray(edit)?[...edit]:edit as Json;
      const changed=persist(changeValue(program,"root","value",value));
      assert.deepEqual(changed.dataModel,{$v:value});
      assert.equal(project(changed).components[0].type,name);
      assert.deepEqual(project(make(readDeclarations(changed).source)),project(changed));
      assert.deepEqual(projectInline({source:compact,protocol,edit:{componentId:"root",prop:"value",value}}),project(changed));
    }
    same('Input("Date",$v="2028-02-29")','$v="2028-02-29"\nTextInput("Date",$v)');
    for(const config of ['"textarea",3','{type:"textarea",lineLimit:3}','{lineLimit:3}','"textarea",{lineLimit:3}'])
      same('Input("Note",$n="",'+config+')','$n=""\nTextArea("Note",$n,3)');
    same('Input("Pick",$v=[],{options:["A","B"]})','$v=[]\nMultiSelect("Pick",["A","B"],$v)');
    same('Input("Pick",$v="A",options);options=["A","B"]','$v="A"\nSelect("Pick",options,$v)\noptions=["A","B"]');
    same('root=Column([v]);v=Input("V",a);a=b;b=$x;$x=false',
      'root=Column([v])\nv=Checkbox("V",a)\na=b\nb=$x\n$x=false');
    const prev=make('n=Input("Seats",$s=7);Column([n,Metric("Cost",$s*3)])');
    const next=applyProgram(persist(changeValue(prev,"n","value",5)),'n=Input("Count",$s,"number")');
    assert.equal(display(next,"Metric").value,15);
    assert.throws(()=>applyProgram(persist(prev),'$s="text"'));
    assert.throws(()=>changeValue(prev,"n","value","text"));
  });

  test(protocol+": inline state is hoisted once in editable positions, never inferred from answers or expressions",()=>{
    same('InputForm("F",[["id","Name"]],$a={})','$a={}\nInputForm("F",[["id","Name"]],$a)');
    same('Column([Input("Also",$n),Slider("N",$n=2,1,5),Metric("N",$n)])',
      '$n=2\nColumn([NumberInput("Also",$n),Slider("N",$n,1,5),Metric("N",$n)])');
    for(const bad of [
      'Input("A",2)','n=2;Input("A",n,"number")','Input("A","$v","text")','Input("A",$v)',
      'Input("A",$v=null)','Input("A",$v={})','Input("A",$v=[])','Input("A",$v=[2],["A"])',
      'Input("A",$v=1,"text")','Input("A",$v=2,["A"])','Input("A",$v=false,"date")',
      'Input("A",$v="2026-02-29","date")','Input("A",$v="","unknown")','Input("A",$v="","select")',
      'Input("A",$v="","multiselect",["a"])','Input("A",$v=["b"],["a"])','Input("A",$v="a",["a","a"])',
      'Input("A",$v="",{type:"text",lineLimit:5})','Input("A",$v="",{type:"textarea",lineLimit:0})',
      'Input("A",$v="",{type:"date",type:"text"})','Input("A",$v="",{type:"date",extra:1})',
      'Input("A",$v="",["a"],["b"])','Input("A",$v="","date",["a"])','Input("A",$v=1+1)',
      'Input("A",$v=other);other=2','Input("A",$v=Text("A"))','Input("A",$v=$secret);$secret="x"',
      'Input("A",$v=1);$v=2','$v=2;Input("A",$v=1)','Column([Input("A",$v=2),Slider("N",$v=3,1,5)])',
      'Metric("A",$v=1)','Table("A",["V"],$v=[[1]])','Track("A",0,10,[["A",1,2]],$v=[1,2])',
      'InputForm("A",[["a","A"]],$v={a:"x",a:"y"})','InputForm("A",[["a","A"]],$v={__proto__:{}})',
      'Column([InputForm("A",[["a","A"]],$v={a:"private"}),Input("B",$v)])',
    ])assert.throws(()=>make(bad),bad);
    const form=persist(changeValue(make('InputForm("F",[["id","Name"]],$a={})'),"root","answers",{id:"private"}));
    assert.throws(()=>applyProgram(form,'Input("B",$a)'),/literal state declaration/);
  });

  test(protocol+": Input isolates a malformed sibling just like its canonical control",()=>{
    for(const [initial,suffix,name] of controls){
      const source='Column([Input("V",$v='+initial+suffix+'),Slider("Bad",$m=0,1,5)])';
      assert.deepEqual(projectInline({source,protocol}).components.map(c=>c.type),["Column",name,"RenderError"]);
    }
  });
  test(protocol+": aliased Input stays editable when a bad Slider is isolated",()=>{
    for(const [declarations,binding] of [["$n=2\nalias=$n","alias"],["$n=2; a=$n; b=a","b"],["a=@b;b=$n;$n=2","@a"]]){
      const source=declarations+'\nColumn([Input("N",'+binding+'),Slider("Bad",$m=0,1,5)])';
      const {components}=projectInline({source,protocol});
      assert.deepEqual(components.map(c=>c.type),["Column","NumberInput","RenderError"]);
      assert.equal(components[1].props.value,2);
      const edited=projectInline({source,protocol,edit:{componentId:components[1].id,prop:"value",value:7}});
      assert.equal(edited.components[1].props.value,7);
    }
  });
  test(protocol+": Plot cell bindings stay in their series with declared labels",()=>{
    for(const labels of ["$xs","xs"])for(const kind of ["bar","line","stacked","scatter","heatmap"]){
      const source=labels+'=[1,2];Column([Input("N",$n=2),Plot("T","'+kind+'",'+labels+',[["A",[$n,4]],["B",[5,$n]]])])';
      const program=make(source);
      const expected=(n:number)=>[{name:"A",values:[n,4]},{name:"B",values:[5,n]}];
      assert.deepEqual(display(program,"Plot").series,expected(2),source);
      const {components}=project(program);
      const preview=linkedDisplay(components[2],new Map(components.map(c=>[c.id,c])),new Map([["root.0",7]]));
      assert.deepEqual(preview?.props.series,expected(7),source);
      const saved=persist(changeValue(program,"root.0","value",7));
      assert.deepEqual(display(saved,"Plot").series,expected(7),source);
    }
  });
  test(protocol+": flat array state remains bound to a Plot after restoration",()=>{
    const program=make('$v=[1,2];Plot("T","line",["A","B"],$v)');
    assert.deepEqual(display(program,"Plot").series,[{name:"T",values:[1,2]}]);
    assert.deepEqual(display({...persist(program),dataModel:{$v:[7,4]}},"Plot").series,[{name:"T",values:[7,4]}]);
  });
  for(const [kind,series,name] of [["line","[$n,4]","T"],["bar",'[["S",[$n,4]]]',"S"]]){
    test(protocol+": live scalar in "+kind+" series survives edits and persistence",()=>{
      const source='Column([Input("N",$n=2),Plot("T","'+kind+'",["A","B"],'+series+')])';
      const program=make(source);
      assert.deepEqual(display(program,"Plot").series,[{name,values:[2,4]}]);
      const {components}=project(program);
      const preview=linkedDisplay(components[2],new Map(components.map(c=>[c.id,c])),new Map([["root.0",6]]));
      assert.deepEqual(preview?.props.series,[{name,values:[6,4]}]);
      const changed=persist(changeValue(program,"root.0","value",7));
      assert.deepEqual(display(changed,"Plot").series,[{name,values:[7,4]}]);
    });
  }
  test(protocol+": static Plot focus tracks a Select; flows, events and units stay Play-only",()=>{
    const source='Column([Input("S",$s="a",["a","b"]),Plot("T","bar",["Q"],[["a",[1]],["b",[2]]],"",{focus:$s})])';
    const program=make(source);
    assert.deepEqual(display(program,"Plot").options,{focus:"a"});
    assert.deepEqual(display(persist(changeValue(program,"root.0","value","b")),"Plot").options,{focus:"b"});
    for(const invalid of [source.replace('focus:$s','flows:[["a","b",1]]'),source.replace('"bar"','"events"'),source.replace('"bar"','"units"')])
      assert.throws(()=>make(invalid),/Play axis/);
  });
  test(protocol+": numeric label aliases lower to display strings",()=>{
    const chart=make('xs=[1,2];Plot("T","bar",xs,[3,4])');
    assert.deepEqual(display(chart,"Chart").labels,["1","2"]);
  });
  test(protocol+": untitled flat series has a nonempty name without changing the title",()=>{
    const plot=display(make('Plot("","line",[1,2],[3,4])'),"Plot");
    assert.equal(plot.title,"");
    assert.deepEqual(plot.series,[{name:"Value",values:[3,4]}]);
  });
  test(protocol+": flat bar uses Chart links, direct cells and Scene frames; grouped bars never stack",()=>{
    same('Plot("Sales","bar",["A","B"],[2,-3],"USD")','Chart("Sales",["A","B"],[2,-3],"USD")');
    same('Plot("Sales","bar",[2025,2026],[2,-3],"USD")','Chart("Sales",["2025","2026"],[2,-3],"USD")');
    same('Plot("T",k,["A"],[2]);k=mode;mode="bar"','Chart("T",["A"],[2])');
    same('k="bar";Column([Text(@k),Plot("T",k,["A"],[2])])','k="bar"\nColumn([Text(@k),Chart("T",["A"],[2])])');
    const bars=same('Column([Input("N",$n=2),Plot("Sales","bar",["A","B","C"],[$n,$n*-2,abs($n-3)])])',
      '$n=2\nColumn([NumberInput("N",$n),Chart("Sales",["A","B","C"],[$n,["*",$n,-2],["abs",["-",$n,3]]])])');
    assert.deepEqual(display(bars,"Chart").values,[2,-4,1]);
    assert.deepEqual(display(persist(changeValue(bars,"root.0","value",7)),"Chart").values,[7,-14,4]);
    same('$v=[1,2]\nPlot("T","bar",["X","Y"],$v)','$v=[1,2]\nChart("T",["X","Y"],$v)');
    const scene=same(counter.replace('Metric("N",@x)','Plot("N","bar",["X","Y"],[@x,@x+1])'),
      simple.replace('Metric("N","@x")','Chart("N",["X","Y"],["@x",["+","@x",1]])'));
    const moved=changeEvents(scene,"root",[{on:"action",target:"up"}]);
    assert.deepEqual(display(moved,"Chart",{x:2}).values,[2,3]);
    same('x=[1,2];Column([Chart("Static",["A","B"],x),'+counter.replace('Metric("N",@x)','Plot("Live","bar",["X"],[@x])')+'])',
      'x=[1,2]\n$s={x:1}\nColumn([Chart("Static",["A","B"],x),'+simple.split("\n")[1].replace('Metric("N","@x")','Chart("Live",["X"],["@x"])')+'])');
    const grouped=same('Plot("Sales","bar",["Q1","Q2"],[["A",[2,-3]],["abs",[4,1]]],"USD")',
      'Plot("Sales","bar",["Q1","Q2"],[{name:"A",values:[2,-3]},{name:"abs",values:[4,1]}],"USD")');
    assert.equal(display(grouped,"Plot").kind,"bar");
    assert.deepEqual(display(grouped,"Plot").series,[{name:"A",values:[2,-3]},{name:"abs",values:[4,1]}]);
    for(const kind of ["line","stacked","scatter","heatmap"]){
      const start='Plot("Sales","'+kind+'",[1,2],';
      const end=kind==="line"?',"USD",{rule:1})':',"USD")';
      same(start+'[2,-3]'+end,start+'[["Sales",[2,-3]]]'+end);
    }
    for(const bad of [
      'DataView("Sales","file.csv","Date",["Total"],"bar")',
      'Plot("T","bar",["X"],[["A",[1]],["A",[2]]])','Plot("T","bar",["X"],[["A",[1,2]]])',
      'Plot("T","bar",["X"],[1,2])','Plot("T","bar",["X"],[1],"x",{rule:1})',
      'Plot("T","line",["A","B"],[1])','Plot("T","units",["A"],[1])',
      'Play("A",{x:1},{x:0},[Plot("T","bar",@step,[["A",@x]])])',
    ])assert.throws(()=>make(bad),bad);
  });
  test(protocol+": direct and chained aliases of derived state stay live after edits and replay",()=>{
    for(const aliases of ["a=$t","b=$t;a=b","a=b;b=$t","a=b;b=c;c=$t"]){
      const source='$v=1;$t=$v+2;'+aliases+';Column([Slider("S",$v,0,10),Metric("V",a)])';
      const prog=make(source);
      assert.equal(display(prog,"Metric").value,3);
      const edited=changeValue(prog,project(prog).components[1].id,"value",3);
      assert.equal(display(edited,"Metric").value,5,aliases);
      assert.equal(display(persist(edited),"Metric").value,5);
      assert.equal(display(make(readDeclarations(edited).source),"Metric").value,5);
      assert.deepEqual(edited.dataModel,{$v:3});
    }
    for(const declarations of ['a=b;b=a','a=b;b=a+1','a=b;b='+balanced(129)+';c=a+a',
      'a=b;b=1'+'+1'.repeat(16)+';c=a+1']){
      const name=declarations.includes(";c=")?"c":"a";
      assert.throws(()=>make(declarations+';Metric("V",'+name+')'),/limit|[Cc]ircular|[Cc]ycle|[Uu]nresolved/);
    }
  });

  test(protocol+": top-level @ references preserve historical declaration semantics",()=>{
    const source='x=2\nColumn([Metric("X",x),Metric("Y",@x)])';
    const prog=make(source);
    assert.deepEqual(project(prog).components.slice(1).map(c=>c.props.value),[2,2]);
    assert.deepEqual(project(persist(prog)),project(prog));
    assert.equal(display(make('x=2;n=@x+1;Metric("V",n)'),"Metric").value,3);
    assert.equal(display(applyProgram(persist(prog),'Metric("V",@x+2)'),"Metric").value,4);
  });

  test(protocol+": unresolved bare @ references never become string comparisons",()=>{
    for(const snippet of ['Metric("N",@missing==@missing?1:0)','Metric("N",@missing)',
      'n=@missing==@missing;Metric("N",n)','Drawing(10,10,[text(2,2,@missing)])',
      'n=@x==@x?1:0;Column([Metric("A",n),Play("Walk",{x:1},{x:0},[Metric("B",n)])])',
      'Column([Play("Walk",{x:1},{x:0}),Metric("N",@x==@x?1:0)])'])
      assert.throws(()=>make(snippet),/Unresolved|Unknown/,snippet);
    assert.equal(display(make('Metric("N","@missing"=="@missing"?1:0)'),"Metric").value,1);
  });

  test(protocol+": frame references propagate through local aliases, views and Grid transforms",()=>{
    const play=make('delta=@x+1;v=delta;m=Metric("N",v);Play("Walk",{x:2},{x:@x-1},[m])');
    assert.equal(display(play,"Metric",{x:4}).value,5);
    const scene=make('view=Metric("N",v);v=delta;delta=@x+1;Scene("Count",$s={x:[1,0,9]},[view],[action("reset","Reset",{x:0})])');
    assert.equal(display(scene,"Metric",{x:5}).value,6);
    const grid=make('r=@r;c=6-@c;mirror=[[r,c]];$t=[];Grid("G",$t,5,5,mirror)');
    assert.deepEqual(gridTargets(2,1,project(grid).components[0].props),[[2,1],[2,5]]);
    const mixed=make('x=2;Column([Metric("A",@x),Play("Walk",{x:5},{x:0},[Metric("B",@x)])])');
    assert.deepEqual(project(mixed).components.filter(c=>c.type==="Metric").map(c=>c.props.value),[2,"@x"]);
    const history='Play("Walk",{x:1,node:"a"},{x:0,node:"b"},[Plot("","line",@step,[["X",@x]]),Diagram("",[["a","A"],["b","B"]],[["a","b"]],@node)])';
    same(history,history.replace(/@\w+/g,ref=>JSON.stringify(ref)));
  });

  for(const [expr,ir,value] of [
    ["- 2",-2,-2],["-(2)",-2,-2],["-(-2)",["-",0,-2],2],["-(1+2)",["-",0,["+",1,2]],-3],
    ["!true",["not",true],0],["+(2)",2,2],["+(1+2)",["+",0,["+",1,2]],3],
  ] as const)test(protocol+": canonical unary expression "+expr,()=>{
    const source='Metric("N",'+expr+')',literal='Metric("N",'+JSON.stringify(ir)+')';
    const prog=make(source);
    assert.equal(prog.source,literal);
    assert.equal(display(prog,"Metric").value,value);
    assert.deepEqual(project(persist(prog)),project(make(literal)));
  });

  test(protocol+": grouping does not consume formula depth, but parse nesting is bounded",()=>{
    const metric=(expr:string)=>'Metric("N",'+expr+')';
    const grouped=metric('1+(2+(3+(4+(5+(6+(7+(8+(9+10))))))))');
    const verbose=Array.from({length:9},(_,i)=>9-i).reduce<Json>((right,n)=>["+",n,right],10);
    assert.equal(display(same(grouped,metric(JSON.stringify(verbose))),"Metric").value,55);
    assert.equal(display(make(metric("1+(".repeat(16)+"1"+")".repeat(16))),"Metric").value,17);
    for(const expr of ["1+(".repeat(17)+"1"+")".repeat(17),"(".repeat(1000)+"1"+")".repeat(1000),
      "@x"+"+1".repeat(4000)])
      assert.throws(()=>make(metric(expr)),/limit/);
  });

  for(const gap of ["\n"," // note\n"," # note\r\n\r\n"])test(protocol+": expression continuation across "+JSON.stringify(gap),()=>{
    for(const expr of ["1?"+gap+"2:3","1?2:"+gap+"3","1+"+gap+"1","1?"+gap+"(1+"+gap+"1):3"]){
      const prog=make("n="+expr+'\nMetric("V",n)');
      assert.equal(display(prog,"Metric").value,2);
      assert.deepEqual(project(persist(prog)),project(prog));
    }
  });

  test(protocol+": ternaries, arithmetic aliases, live selection, edits and stored pane patches",()=>{
    assert.equal(normalizeSyntax(calc),verbose);
    same(calc.replace('?2:3','\n?2\n:3').replace('n>8?', 'n>8 // split\n?'),verbose);
    const prog=same(calc,verbose);
    const [,mode,level]=project(prog).components;
    assert.deepEqual(display(prog,"Table").rows,[[4,"OK"]]);
    const high=changeValue(prog,level.id,"value",5);
    assert.deepEqual(display(persist(high),"Table").rows,[[10,"High"]]);
    const other=changeValue(high,mode.id,"value","B");
    assert.deepEqual(display(other,"Table").rows,[[15,"High"]]);
    const patched=applyProgram(persist(other),"n=$x+1");
    assert.deepEqual(display(patched,"Table").rows,[[6,"OK"]]);
    assert.deepEqual(project(make(readDeclarations(persist(patched)).source)),project(patched));
    const inline=projectInline({source:calc,protocol,edit:{componentId:level.id,prop:"value",value:5}});
    assert.deepEqual(inline.dataModel,high.dataModel);
    assert.deepEqual(inline.components,project(high).components);
  });

  test(protocol+": exact precedence, associativity, unary and decimal semantics, all scalar functions",()=>{
    same('n=1 # true\n?2\n:3\nMetric("N",n)','n=["if",1,2,3]\nMetric("N",n)');
    const cases:[string,Json,number][]=[
      ["1+2*3%5",["+",1,["mod",["*",2,3],5]],2],
      ["9-4-3",["-",["-",9,4],3],2],["12/2/3",["/",["/",12,2],3],2],
      ["1||0&&0",["or",1,["and",0,0]],1],
      ["!0&&1!=2||1==0",["or",["and",["not",0],["!=",1,2]],["==",1,0]],1],
      ["3>=2==1<2",["==",[">=",3,2],["<",1,2]],1],
      ["3>2&&2<=3",["and",[">",3,2],["<=",2,3]],1],
      ["false?1:true?2:3",["if",false,1,["if",true,2,3]],2],
      ["1?0?1:2:3",["if",1,["if",0,1,2],3],2],
      ["-(2+3)*-2",["*",["-",0,["+",2,3]],-2],10],
      ["min(4,max(1,2,3),5)",["min",4,["max",1,2,3],5],3],
      ["abs(-3)+floor(1.9)+ceil(2.1)",["+",["+",["abs",-3],["floor",1.9]],["ceil",2.1]],7],
      ["round(1.005,2)+round(2.7)",["+",["round",1.005,2],["round",2.7]],4.01],
      ["mod(11,4)+1e-2",["+",["mod",11,4],0.01],3.01],
    ];
    for(const [expr,ir,value] of cases){
      const prog=same('Metric("N",'+expr+')','Metric("N",'+JSON.stringify(ir)+')');
      assert.deepEqual(project(prog).components[0].props.value,ir);
      assert.equal(display(prog,"Metric").value,value,expr);
    }
    const derived=same('$x=2\n$total=$x*3\nColumn([Slider("X",$x,1,5),Metric("Y",$total)])',
      '$x=2\n$total=["*",$x,3]\nColumn([Slider("X",$x,1,5),Metric("Y",$total)])');
    assert.equal(display(changeValue(derived,project(derived).components[1].id,"value",4),"Metric").value,12);
  });

  test(protocol+": quoted content, comments and the original tuple grammar remain opaque",()=>{
    const labels=['1+2','a?b:c','@x','@next.x','High','text(1,2,"x")','//;)#','a"b\\c','Todo()'];
    const text=labels.map(v=>"Text("+JSON.stringify(v)+")").join(",");
    const prog=same("Column(["+text+",Metric('x+y',max // )\n(1,2)+1)])","Column(["+text+",Metric('x+y',[\"+\",[\"max\",1,2],1])])");
    assert.deepEqual(project(prog).components.slice(1,-1).map(c=>c.props.text),labels);
    const old='$a = "x+y"\nroot = Column([Text($a), Metric("N", ["+", 1, 2])])';
    assert.equal(make(old).source,old);
    const historical=make('n=Progress("N",1,3)\nz=Text("Old")\nColumn([n,z])');
    assert.equal(project(applyProgram(persist(historical),'z=Text(1<2?"New":"Old")')).components[1].type,"Metric");
  });

  test(protocol+": Scene hoists only its own ranges, persists events and enforces a live guard",()=>{
    assert.equal(normalizeSyntax(counter),simple);
    const up={on:"action",target:"up"} as const;
    let prog=same(counter,simple);
    for(const binding of ["$s={x:[1,0,9]}\nSCENE","SCENE\n$s={x:[1,0,9]}"]){
      const call=counter.replace("$s={x:[1,0,9]}","$s").replace(",[action",',"live",[action');
      same(binding.replace("SCENE",call),simple);
    }
    for(let x=2;x<=9;x++){
      prog=changeEvents(persist(prog),"root",[up]);
      assert.deepEqual(prog.dataModel.$s,{x});
      assert.equal(display(prog,"Metric",{x}).value,x);
    }
    assert.throws(()=>changeEvents(prog,"root",[up]),/Max/);
    assert.throws(()=>changeValue(prog,"root","values",{x:1}),/events/);
    assert.deepEqual(project(make(readDeclarations(prog).source)),project(prog));
    const edit={componentId:"root",prop:"values" as const,events:[up]};
    const after=projectInline({source:counter,protocol,edit});
    assert.deepEqual(after.dataModel.$s,{x:2});
    assert.deepEqual(projectInline({source:counter,protocol,dataModel:after.dataModel}),after);
    const raw='$other={x:[9,8,7]}\n'+counter;
    assert.deepEqual(make(raw).dataModel.$other,{x:[9,8,7]});
  });

  test(protocol+": move with an omitted patch, proposals, apply batch guards and atomic rollback",()=>{
    const old='$s={x:2,locked:0}\nScene("Move",$s,{x:[0,10],locked:[0,1]},[Drawing(20,20,[["target","ship","Ship",["handle","@x",3,"x","Move"]]])],"apply",[{on:"move",target:"ship",when:["==","@locked",0],reason:"Unlock first"},{on:"action",target:"lock",label:"Lock",set:{locked:1}}])';
    const prog=same(ship,old);
    same(ship.replace("null,",""),old);
    same(old.replace('when:["==","@locked",0]','when:@locked==0'),old);
    const move={on:"move",target:"ship",proposal:{x:6}} as const,lock={on:"action",target:"lock"} as const;
    assert.throws(()=>changeEvents(prog,"root",[lock,move]),/Unlock first/);
    assert.deepEqual(prog.dataModel.$s,{x:2,locked:0});
    assert.deepEqual(changeEvents(prog,"root",[move,lock]).dataModel.$s,{x:6,locked:1});
    const clipped=make(ship.replace("null","{x:min(@next.x,5)}"));
    assert.deepEqual(changeEvents(clipped,"root",[move]).dataModel.$s,{x:5,locked:0});
    const guardless=make(ship.replace(',null,@locked==0,"Unlock first"',''));
    assert.deepEqual(changeEvents(guardless,"root",[lock,move]).dataModel.$s,{x:6,locked:1});
  });

  test(protocol+": only compact guarded helpers default the reason, including omitted movement patches",()=>{
    const guarded=same(counter.replace(',"Max"',''),simple.replace('"Max"','"Condition not met"'));
    const up={on:"action",target:"up"} as const;
    let atLimit=guarded;
    for(let i=1;i<9;i++)atLimit=changeEvents(atLimit,"root",[up]);
    assert.throws(()=>changeEvents(atLimit,"root",[up]),/Condition not met/);
    assert.deepEqual(guarded.dataModel.$s,{x:1});
    for(const event of ['move("ship",null,@locked==0)','move("ship",@locked==0)']){
      const source=ship.replace('move("ship",null,@locked==0,"Unlock first")',event);
      const scene=make(source);
      assert.throws(()=>changeEvents(scene,"root",[{on:"action",target:"lock"},{on:"move",target:"ship",proposal:{x:4}}]),/Condition not met/);
    }
    const handles='Scene("T",$s={a:[1,0,3],b:[5,4,7]},[Track("",0,8,[["M",@a,@b,"both","m"]])],'+
      '[pick("m",{a:0},@a>0),start("m",null,@next.a>0),end("m",{b:@next.b},@next.b<7)])';
    const rules=project(make(handles)).components[0].props.rules as Record<string,Json>[];
    assert.deepEqual(rules.map(r=>[r.on,r.reason]),["pick","start","end"].map(k=>[k,"Condition not met"]));
    for(const invalid of [
      simple.replace(',reason:"Max"',''),simple.replace('when:["<","@x",9],',''),
      simple.replace('reason:"Max"','reason:""'),counter.replace('"Max"','"  "'),
      counter.replace('"Max"','null'),counter.replace('@x<9','null'),
      ship.replace('"Unlock first"','""'),ship.replace('null,@locked==0','null,null'),
    ])assert.throws(()=>make(invalid),invalid);
  });

  test(protocol+": each compact color defaults to ink without relaxing Drawing tuples or expansion limits",()=>{
    const short='Drawing(20,20,[circle(1,1,1),ring(2,2,1),box(2,2,3,4),line(1,2,3,4),arrow(1,2,3,4),'+
      'group([2,3],25,1,[polygon([[1,2],[4,2],[3,4]]),curve([1,1],[2,3],[3,2])])])';
    const full='Drawing(20,20,[["circle",1,1,1,"ink"],["ring",2,2,1,"ink"],["box",2,2,3,4,"ink"],'+
      '["line",1,2,3,4,"ink"],["arrow",1,2,3,4,"ink"],["group",[2,3],25,1,[["polygon",[[1,2],[4,2],[3,4]],"ink"],'+
      '["curve",[1,1],[2,3],[3,2],"ink"]]]])';
    same(short,full);
    const repeated=(n:number)=>'Drawing(5,5,['+Array(n).fill('ring(2,2,1)').join(",")+'])';
    assert.doesNotThrow(()=>make(repeated(96)));
    assert.throws(()=>make(repeated(97)),/96/);
    for(const invalid of [
      full.replace(',"ink"',''),short.replace("ring(2,2,1)",'ring(2,2,1,"")'),
      short.replace("ring(2,2,1)",'ring(2,2,1,"url(x)")'),short.replace("circle(1,1,1)","circle(1,1)"),
      'Scene("A",$s={x:[1,0,4]},[Drawing(5,5,[target("a","A",circle(1,1,1)),target("a","B",box(1,1,2,2))])],[pick("a",{x:1})])',
    ])assert.throws(()=>make(invalid),invalid);
  });

  test(protocol+": Drawing primitives, old and new wrappers, isolated names and current-frame geometry",()=>{
    const compact='x=12;y=8;xy=4;Drawing(64,64,[circle(x,y,xy,"ink"),ring(10,11,3,"muted"),box(1,2,20,10,"paper"),line(4,5,6,7,"accent"),arrow(1,3,7,9,"ink"),text(8,8,"x+y"),text(4,14,"B","#123456"),group([20,20],90,2,[polygon([[1,1],[10,1],[1,9]],"ink"),curve([1,1],[3,4],[8,3],"accent")])])';
    const old='x=12\ny=8\nxy=4\nDrawing(64,64,[["circle",x,y,xy,"ink"],["ring",10,11,3,"muted"],["box",1,2,20,10,"paper"],["line",4,5,6,7,"accent"],["arrow",1,3,7,9,"ink"],["text",8,8,"x+y"],["text",4,14,"B","#123456"],["group",[20,20],90,2,[["polygon",[[1,1],[10,1],[1,9]],"ink"],["curve",[1,1],[3,4],[8,3],"accent"]]]])';
    const prog=same(compact,old);
    assert.deepEqual(display(prog,"Drawing").layers,display(make(old),"Drawing").layers);
    const short='Scene("Pick",$s={n:[1,0,10]},[Drawing(64,64,[["group",[30,30],@n*15,1,[target("pad","Pad",circle(10,10,4,"ink"))]]])],[pick("pad",{n:@n+1},@n<10,"Full")])';
    const verbose='$s={n:1}\nScene("Pick",$s,{n:[0,10]},[Drawing(64,64,[["group",[30,30],["*","@n",15],1,[["target","pad","Pad",["circle",10,10,4,"ink"]]]]])],"live",[{on:"pick",target:"pad",set:{n:["+","@n",1]},when:["<","@n",10],reason:"Full"}])';
    const scene=same(short,verbose);
    assert.deepEqual(changeEvents(scene,"root",[{on:"pick",target:"pad"}]).dataModel.$s,{n:2});
    assert.notDeepEqual(display(scene,"Drawing",{n:1}).layers,display(scene,"Drawing",{n:2}).layers);
  });

  test(protocol+": Drawing x/y/xy/handle, step ranges, one group and exactly 96 items after expansion",()=>{
    same('Scene("XY",$s={a:[1,0,8,0.5],b:[1,0,8],c:[1,0,8],d:[1,0,8]},[Drawing(10,10,[x(@a,1,"A"),y(1,@b,"B"),xy(@c,@d,"CD"),handle(@a,5,"x","A2")])])',
      '$s={a:1,b:1,c:1,d:1}\nScene("XY",$s,{a:[0,8,0.5],b:[0,8],c:[0,8],d:[0,8]},[Drawing(10,10,[["handle","@a",1,"x","A"],["handle",1,"@b","y","B"],["handle","@c","@d","xy","CD"],["handle","@a",5,"x","A2"]])],"live")');
    const wrap=(points:number,old:boolean)=>{
      const vertices=Array.from({length:points},(_,i)=>[i,i*i%99]);
      const part=old?JSON.stringify(["target","p","Poly",["group",[1,1],0,1,[["polygon",vertices,"ink"]]]]):
        'target("p","Poly",group([1,1],0,1,[polygon('+JSON.stringify(vertices)+',"ink")]))';
      return '$s={x:0}\nScene("Boundary",$s,{x:[0,1]},[Drawing(100,100,['+part+'])],"live",[{on:"pick",target:"p",set:{x:1}}])';
    };
    const boundary=same(wrap(93,false),wrap(93,true));
    assert.equal(countDrawingItems(drawing.parse(project(boundary).components[1].props).parts),96);
    assert.throws(()=>make(wrap(94,false)),/96/);
    const grouped=(child:string)=>'Scene("Group",$s={x:[1,0,9],y:[1,0,9]},[Drawing(10,10,[xy(@x,@y,"Outside"),group([1,1],0,1,['+child+'])])])';
    assert.doesNotThrow(()=>make(grouped('circle(@x,@y,1,"ink")')));
    for(const invalid of ['x(@x,1,"A")','y(1,@x,"A")','xy(@x,@y,"A")','handle(@x,1,"x","A")','group([1,1],0,1,[circle(1,1,1,"ink")])'])
      assert.throws(()=>make(grouped(invalid)));
  });

  test(protocol+": Play iteration bodies, repeat, array functions and playback frames",()=>{
    const cases:[string,string,Json][]=[
      ['each(@a,swap(@a,@i,argmin(@a,@i)))','["each","@a",{a:["swap","@a","@i",["argmin","@a","@i"]]}]',[1,2,3]],
      ['each(@a,{a:swap(@a,@i,argmax(@a,@i,len(@a)-1))},"repeat")','["each","@a",{a:["swap","@a","@i",["argmax","@a","@i",["-",["len","@a"],1]]]},"repeat"]',[3,2,1]],
      ['pairs(@a,@x>@y?swap(@a,@i,@j):@a,"repeat")','["pairs","@a",{a:["if",[">","@x","@y"],["swap","@a","@i","@j"],"@a"]},"repeat"]',[1,2,3]],
      ['pairs(@a,{a:set(@a,@i,at(@a,@j)),b:@b+1})','["pairs","@a",{a:["set","@a","@i",["at","@a","@j"]],b:["+","@b",1]}]',[1,2,2]],
    ];
    const frames=(prog:SavedProgram)=>{
      const {initial,next}=display(prog,"Play");
      return playFrames(initial as Record<string,Json>,next);
    };
    for(const [short,old,expected] of cases){
      const wrap=(step:string)=>'Play("Walk",{a:[3,1,2],b:0},'+step+')';
      const prog=same(wrap(short),wrap(old));
      assert.deepEqual(frames(prog),frames(make(wrap(old))));
      assert.deepEqual(frames(prog).at(-1)!.state.a,expected);
    }
    const hp=same('Play("HP",{hp:5},{hp:max(0,@hp-2)},[Metric("HP",@hp),Metric("Turn",@step)])',
      'Play("HP",{hp:5},{hp:["max",0,["-","@hp",2]]},[Metric("HP","@hp"),Metric("Turn","@step")])');
    assert.deepEqual(frames(hp).map(frame=>frame.state.hp),[5,3,1,0]);
  });

  test(protocol+": Track tuple ranges, radius and ID, both grips, compare/inside and editable spans",()=>{
    const circle='Scene("Radius",$s={r:[1,1,3]},[Track("",0,12,[[["A",1,4],["B",8,"±",@r,"resize",{id:"b"}]],[1,2],[0,12]])],[start("b",{r:@next.r}),end("b",null,@next.r<3,"Too long")])';
    const full='$s={r:1}\nScene("Radius",$s,{r:[1,3]},[Track("",0,12,{marks:[{label:"A",from:1,to:4},{label:"B",center:8,radius:"@r",drag:"resize",id:"b"}],compare:[1,2],inside:[0,12]})],"live",[{on:"start",target:"b",set:{r:"@next.r"}},{on:"end",target:"b",when:["<","@next.r",3],reason:"Too long"}])';
    const prog=same(circle,full);
    same(circle.replace('{id:"b"}','"b"'),full);
    const moved=changeEvents(prog,"root",[{on:"start",target:"b",proposal:{r:2}}]);
    assert.deepEqual(moved.dataModel.$s,{r:2});
    assert.throws(()=>changeEvents(moved,"root",[{on:"end",target:"b",proposal:{r:3}}]),/Too long/);
    same('Scene("Cut",$s={a:[1,0,4]},[Track("",0,10,[[["A",@a,6,"start","cut"]],null,[1,9]])],[start("cut")])',
      '$s={a:1}\nScene("Cut",$s,{a:[0,4]},[Track("",0,10,{marks:[{label:"A",from:"@a",to:6,drag:"start",id:"cut"}],inside:[1,9]})],"live",[{on:"start",target:"cut"}])');
    const spans='$spans=[["a","Run",1,4]]\nTrack("Time",0,10,';
    const track=same(spans+'[1,"h"],$spans)',spans+'{step:1,unit:"h"},$spans)');
    assert.deepEqual(changeValue(track,"root","spans",[["a","Run",2,5]]).dataModel.$spans,[["a","Run",2,5]]);
    same('Track("T",0,10,{at:2+3,via:null})','Track("T",0,10,{at:["+",2,3],via:null})');
    same('Track("T",0,10,{from:1,to:6})','Track("T",0,10,{from:1,to:6})');
  });

  test(protocol+": direct Track rows distinguish comparison, containment, wrapped tuples and editable spans",()=>{
    const rows='[["A",1,4],["B",7,"±",2]]';
    const marks='marks:[{label:"A",from:1,to:4},{label:"B",center:7,radius:2}]';
    for(const [tail,opts] of [['',''],[',[1,2]',',compare:[1,2]'],[',null,[2,8]',',inside:[2,8]'],
        [',[1,2],[2,8]',',compare:[1,2],inside:[2,8]']]){
      const original='Track("T",0,10,{'+marks+opts+'})';
      same('Track("T",0,10,'+rows+tail+')',original);
      same('Track("T",0,10,['+rows+tail+'])',original);
    }
    const track=same('Track("T",0,10,[1,"h"],$s=[["a","A",1,4]])',
      '$s=[["a","A",1,4]]\nTrack("T",0,10,{step:1,unit:"h"},$s)');
    assert.deepEqual(changeValue(track,"root","spans",[["a","A",2,5]]).dataModel.$s,[["a","A",2,5]]);
    for(const drag of ["start","end","resize","move","both"]){
      const prefix='Scene("T",$s={x:[1,0,3],y:[5,4,8]},[Track("",0,9,';
      const rules='],[action("r","Reset",{x:1,y:5})])';
      same(prefix+'[["M",@x,@y,"'+drag+'","m"]])'+rules,
        '$s={x:1,y:5}\nScene("T",$s,{x:[0,3],y:[4,8]},[Track("",0,9,{marks:[{label:"M",from:"@x",to:"@y",drag:"'+drag+'",id:"m"}]})],"live",[{on:"action",target:"r",label:"Reset",set:{x:1,y:5}}])');
    }
    same('Scene("T",$s={x:[1,0,4]},[Track("",0,8,[{label:"A",at:@x,drag:"move"}])])',
      '$s={x:1}\nScene("T",$s,{x:[0,4]},[Track("",0,8,{marks:[{label:"A",at:"@x",drag:"move"}]})],"live")');
    for(const bad of ['[1,"h"]','[1,"h"],[1,2]',rows+',[2,2]',rows+',null,[9,2]','['+rows+'],[1,2]',
      '[["A",2,1]]','[["A",1,4,"both"]]','[["A",1,4,"bad"]]'])
      assert.throws(()=>make('Track("T",0,10,'+bad+')'),bad);
  });

  test(protocol+": Table edit strings, existing object schemas and filtered display tables stay separate",()=>{
    const tasks='Table("Tasks","done",$rows=[["a","Read"]])';
    same(tasks,'$rows=[["a","Read"]]\nTable("Tasks",{edit:["done"]},$rows)');
    const edited=projectInline({source:tasks,protocol,edit:{componentId:"root",prop:"items",itemId:"a",field:"done",value:true}});
    assert.deepEqual(edited.dataModel.$rows,[{id:"a",text:"Read",done:true}]);
    same('Table("Plan"," date   status ",$p=[["a","Test","2026-01-01","New"]])',
      '$p=[["a","Test","2026-01-01","New"]]\nTable("Plan",{edit:["date","status"]},$p)');
    for(const schema of ['{edit:["date"],month:"2026-12"}','{edit:["status"],statuses:["Ready","Waiting"]}'])
      same('Table("T",'+schema+',$p=[])','$p=[]\nTable("T",'+schema+',$p)');
    same('Column([Input("F",$f="",["foo"]),Table("T",["C"],[["foo"]],[$f,"C"])])',
      '$f=""\nColumn([Select("F",["foo"],$f),Table("T",["C"],[["foo"]],[$f,"C"])])');
    for(const source of ['Table("T","done unknown",$p=[])','Table("T","done done",$p=[])',
      'Table("T","done",[])','Table("T","date",$p=[["a","A","2026-02-29"]])'])
      assert.throws(()=>make(source),source);
  });

  test(protocol+": flat Kanban flags and both Grid tuple forms keep their canonical state",()=>{
    const original='$i=[["a","Check","A"]]\nKanban("W",["A","B"],$i,';
    const board='Kanban("W",["A","B"],$i=[["a","Check","A"]],';
    for(const [quick,obj] of [
      ['"order filter axis",{a:2},6,"m",{a:"note"}','{order:true,filter:true,axis:true,sizes:{a:2},limit:6,unit:"m",notes:{a:"note"}}'],
      ['"filter",null,null,null,{a:"note"}','{filter:true,notes:{a:"note"}}'],
    ]){
      same(board+quick+')',original+obj+')');
      same(board+'['+quick+'])',original+obj+')');
    }
    assert.throws(()=>make(board+'"unknown")'),/Unknown Kanban flag/);
    assert.throws(()=>make(board+'"axis",{a:0},1)'),/positive/);
    for(const counts of ['"empty"','"selected"']){
      const cells=same('Grid("G",$c=[],4,4,[[@c,@r]],'+counts+')',
        '$c=[]\nGrid("G",$c,4,4,[["@c","@r"]],'+counts+')');
      assert.deepEqual(gridTargets(2,1,project(cells).components[0].props),[[2,1],[1,2]]);
    }
    same('Grid("G",$o=[1,1],4,4,[2,2,[[3,3]]])','$o=[1,1]\nGrid("G",$o,4,4,{window:[2,2],marks:[[3,3]]})');
    assert.throws(()=>make('Grid("G",$o=[1,1],4,4,[2,2,[[3,3]]],"empty")'));
  });

  test(protocol+": GuidedChoice defaults only weights, never scores, evidence or a recommendation",()=>{
    const start='GuidedChoice("T",[["a","A","First",[1,2]],["b","B","Second",[4,5]]],';
    const full=start+'{criteria:[["x","Cost",1],["y","Time",0]],basis:"Estimates"})';
    same(full.replace('"Cost",1','"Cost"'),full);
    for(const missing of [full.replace(',basis:"Estimates"',''),full.replace('[4,5]','[4]'),full.replace(',[1,2]','')]){
      const {props}=project(make(missing)).components[0];
      assert.equal(props.fallback,true);
      assert.equal(props.criteria,undefined);
      assert.equal(props.recommendedId,undefined);
      assert.deepEqual(props.options,[{id:"a",title:"A",detail:"First"},{id:"b",title:"B",detail:"Second"}]);
    }
  });

  test(protocol+": Kanban flags, nullable options, Grid window and transforms remain distinct",()=>{
    const board='$i=[["a","Check","A"]]\nKanban("Work",["A","B"],$i,';
    for(const [opts,obj] of [
      ['["order filter axis",{a:2},6,"m",{a:"red"}]','{order:true,filter:true,axis:true,sizes:{a:2},limit:6,unit:"m",notes:{a:"red"}}'],
      ['["filter order",null,null,null,{a:"note"}]','{order:true,filter:true,notes:{a:"note"}}'],
      ['[""]','{}'],
    ])same(board+opts+')',board+obj+')');
    assert.throws(()=>make(board+'["order nope"])'),/Unknown Kanban flag: nope/);
    const grid='$o=[1,1]\nGrid("Print",$o,8,12,';
    const win=same(grid+'[3,4,[[3,5],[5,8]]])',grid+'{window:[3,4],marks:[[3,5],[5,8]]})');
    assert.deepEqual(changeValue(win,"root","value",[2,3]).dataModel.$o,[2,3]);
    const mirror='$cells=[]\nGrid("Mirror",$cells,5,5,';
    const cells=same(mirror+'[[@r,6-@c]],"selected")',mirror+'[["@r",["-",6,"@c"]]],"selected")');
    assert.deepEqual(gridTargets(2,1,project(cells).components[0].props),[[2,1],[2,5]]);
    same(mirror+'[[@r,@c],[@c,@r],[6-@r,6-@c]])',mirror+'[["@r","@c"],["@c","@r"],[["-",6,"@r"],["-",6,"@c"]]])');
  });

  test(protocol+": reject non-declarative syntax, out-of-scope helpers and invalid Scene/Play rules",()=>{
    for(const expr of ['evil(1)','constructor(2)','eval("1")','Math.max(1,2)','@hp.value','@next.hp','@x[0]','$q[1]','1 .value',
      '(1)(2)','(1)("bad")','@foo(1)','(globalThis.a=1)','@next.x.y','1&2','1|2','2**3','1==2?3','min(1)','round(1,2,3)','8+','(1+2)0'])
      assert.throws(()=>make('Metric("Unsafe",'+expr+')'),expr);
    for(const source of [
      'Metric("N",x(1,2,"x"))','Column([text(1,2,"Hi")])','Play("X",{x:1},{x:circle(1,2,3,"ink")})',
      'Drawing(10,10,[group([0,0],1,1,[move("a")])])','Play("X",{a:[1]},each(@a,{},1))',
      'Play("X",{a:[1]},pairs(@a,swap(@a,@i,@j),"forever"))',counter.replace('"Max"','""'),counter.replace('{x:@x+1}','{}'),
      counter.replace('@x+1','@next.x'),counter.replace("x:@x+1","x:1,x:2"),counter.replace("x:@x+1","x:$q"),
      counter.replace("1,0,9","1,0"),counter.replace("1,0,9","1,0,9,0"),
      ship.replace("null","{}"),ship.replace("null","{x:@next.locked}"),ship.replace("null","{x:@next.x.more}"),
    ])assert.throws(()=>make(source),source);
  });

  test(protocol+": bound depth, term count, expanded aliases, nesting and per-display formula cost",()=>{
    const metric=(v:string)=>'Metric("N",'+v+')';
    const chain=(n:number)=>"1"+"+1".repeat(n);
    assert.equal(display(make(metric(chain(16))),"Metric").value,17);
    assert.equal(display(make(metric(balanced(256))),"Metric").value,256);
    assert.equal(display(make(metric("abs("+balanced(256)+")")),"Metric").value,256);
    for(const expr of [chain(17),balanced(257),"!".repeat(17)+"1","abs(".repeat(17)+"1"+")".repeat(17),
      "(".repeat(1500)+"1"+")".repeat(1500),"1+".repeat(4000)+"2"])
      assert.throws(()=>make(metric(expr)),/limit/);
    assert.throws(()=>make("a="+balanced(129)+"\n"+metric("a+a")),/limit/);
    const aliases=Array.from({length:40},(_,i)=>"n"+i+"=n"+(i+1)+"+n"+(i+1)).join("\n");
    const expansion=aliases+"\nn40=1\n"+metric("n0");
    assert.throws(()=>normalizeSyntax(expansion),/limit/);
    assert.throws(()=>make(expansion),/limit/);
    assert.throws(()=>make('Table("Test",["A","B"],[['+balanced(129)+','+balanced(129)+']])'),/limit/);
  });
}

test("authoring scans comments, semicolons and malformed siblings without accepting retired or unknown calls",()=>{
  for(const name of ["Calculator","CacheCost","CardPreview","Comparison","RichText","InlineExploration","AnnotatedVisual",
    "Step","Compare","KnowledgeCheck","Timeline","Board","Calendar","Badge","Callout","Progress",
    "WeightedChoice","ChoiceForm","Form","QuickQuestions","Todo","Plan","Schedule","RenderError"]){
    const text='n=1+2; Column([Metric("N",n),'+name+' // (\n # )\n ()])';
    assert.equal(retiredCall(text),name);
    assert.throws(()=>checkAuthoring(text),/disabled for new authoring/);
    assert.throws(()=>checkAuthoring(name+' # hi\n()'),/disabled for new authoring/);
  }
  for(const bad of ['Unknown("Title")','root=Missing // hi\n()','x=Other()','max(1,2)','foo // hidden\n()','circle(2,3,4,"ink")',
    'Text(each(@a,@x))','Drawing(1,1,[xx(1,2,"X")])','Play("T",{a:[1]},{a:each(@a,@x)})',
    'Column([pick("a",{x:1})])','Metric("N",floor(@x).value)'])
    assert.throws(()=>checkAuthoring(bad),bad);
  checkAuthoring('Column([saved,Text("Todo()")]) // Unknown()');
  checkAuthoring('```openui-lang\n'+calc+'\n```');
  for(const source of [counter,simple,ship,calc,verbose]){
    const expected=source===calc||source===verbose?"Table":"Scene";
    assert.equal(disabledCall(source,[expected]),expected);
    assert.equal(disabledCall(source,["Text"]),undefined);
  }
  assert.equal(disabledCall(ship.replace("Drawing(","Drawing // hi\n("),["Drawing"]),"Drawing");
  assert.equal(disabledCall('Drawing(10,10,[text(1,2,"Text()")])',["Text"]),undefined);
  assert.equal(disabledCall('[{"createSurface":{"components":[{"component":"Scene"}]}}]',["Scene"]),"Scene");
});

test("semantic authoring preferences resolve submitted Input and bar overloads, not labels, prior declarations or presets",()=>{
  assert.equal(new Set<string>(usageComponents).has("Input"),false);
  for(const [initial,suffix,name] of controls){
    const source='root=Column([editor]);editor=Input // call\n("V",alias'+suffix+');alias=$v;$v='+initial;
    const inline='Input("V",$v='+initial+suffix+')';
    for(const body of [source,inline,'```openui-lang\n'+source+'\n```']){
      checkAuthoring(body);
      assert.ok(componentCalls(body).has("Input"));
      assert.equal(disabledCall(body,[name]),name);
      assert.equal(disabledCall(body,usageGroups.input.filter(other=>other!==name)),undefined);
    }
  }
  for(const source of [
    'Chart("Sales",["A"],[1])','Plot("Sales","bar",["A"],[1])',
    'k="bar";Column([Plot("Sales",k,["A"],[["s",[1]],["t",[2]]])])',
    'Plot // kind\n("line","bar",["A"],[["s",[1]],["t",[2]]])',
    '[{"updateComponents":{"components":[{"component":"Plot","kind":"bar"}]}}]',
  ]){
    assert.equal(disabledCall(source,["Chart"]),"Chart");
    assert.equal(disabledCall(source,["Plot"]),undefined);
  }
  const line='Plot("bar","line",["A"],[1])';
  assert.equal(disabledCall(line,["Chart"]),undefined);
  assert.equal(disabledCall(line,["Plot"]),"Plot");
  const mixed='Column([Plot("B","bar",["A"],[2]),'+line+'])';
  for(const name of ["Chart","Plot"] as const)assert.equal(disabledCall(mixed,[name]),name);
  assert.equal(disabledCall('Column([saved,Text("Input()")]) # Plot("T","bar")',["Chart","Plot","TextInput"]),undefined);
  assert.equal(disabledCall('InputForm("F",[["n","Count","number"]],$a={})',["NumberInput"]),undefined);
});

for(const [initial,suffix,name] of controls){
  test("duplicate inline declaration cannot hide a disabled Chart or "+name,()=>{
    const source='Column([Plot("T","bar",["A"],[1]),Input("N",$n='+initial+suffix+'),Slider("Bad",$n=0,1,5)])';
    assert.equal(disabledCall(source,[name]),name);
    assert.equal(disabledCall(source,["Chart"]),"Chart");
    assert.equal(disabledCall(source,["Plot"]),undefined);
    const alias='k="bar";'+source.replace('"bar"','k');
    assert.equal(disabledCall(alias,["Chart"]),"Chart");
    assert.equal(disabledCall(alias,["Plot"]),undefined);
    for(const protocol of ["openui","a2ui"] as const)
      assert.deepEqual(projectInline({source,protocol}).components.map(c=>c.type),["Column","Chart",name,"RenderError"]);
  });
}

test("recoverable malformed display siblings cannot bypass a disabled Input or bar choice",()=>{
  for(const [call,name] of [['Input("N",$n=2)',"NumberInput"],['Plot("T","bar",["A"],[1])',"Chart"]] as const){
    const source='Column(['+call+',Table("Broken",["Item"],[["First"]),Text("OK")])';
    assert.equal(disabledCall(source,[name]),name);
    assert.equal(disabledCall(source,["Checkbox","Plot"]),undefined);
    for(const protocol of ["openui","a2ui"] as const){
      const {components}=projectInline({source,protocol});
      assert.deepEqual(components.map(c=>c.type),["Column",name,"RenderError","Text"]);
    }
  }
});

test("streaming waits for the balanced, newline-terminated compact root and never runs helpers",()=>{
  const fence="```openui-lang\n";
  for(const source of [calc,counter,ship,'Input("Seats",$s=7)','root=Input("Pick",$p=[],["A","B"])',
    'InputForm("F",[["a","Field"]],$answers={})','Table("Tasks","done",$rows=[["a","A"]])']){
    for(let i=1;i<source.length;i++){
      assert.equal(streamingPreview(fence+source.slice(0,i)+"\n","streaming","openui"),undefined);
    }
    assert.equal(streamingPreview(fence+source+"\n","streaming","openui"),source);
    assert.equal(streamingPreview(fence+source+"\n","streaming","a2ui"),undefined);
    assert.notEqual(findRoot(source),undefined);
  }
});

test("compact helper defaults cannot relax native A2UI or reinterpret model data",()=>{
  const source=(item:object,children:object[]=[])=>JSON.stringify([{version:"1.0",createSurface:{
    surfaceId:"native",dataModel:{s:{x:1},n:1},components:[{id:"root",...item},...children],
  }}]);
  const scene={component:"Scene",title:"Test",values:{"@path":"/s"},ranges:{x:[0,2]},mode:"live",children:["v"]};
  const view={component:"Metric",id:"v",title:"X",value:"@x"};
  const rule={on:"action",target:"up",label:"Up",set:{x:2},when:["<","@x",2]};
  const native=applyProgram(undefined,source({...scene,rules:[{...rule,reason:"Limit"}]},[view]));
  assert.deepEqual(changeEvents(native,"root",[{on:"action",target:"up"}]).dataModel.$s,{x:2});
  for(const invalid of [
    source({...scene,rules:[rule]},[view]),source({...scene,rules:[{...rule,reason:""}]},[view]),
    source({component:"Input",label:"N",value:{"@path":"/n"}}),
    source({component:"Drawing",width:5,height:5,parts:[["circle",1,1,1]]}),
    source({component:"Plot",title:"T",kind:"bar",labels:["A"],series:[1]}),
  ])assert.throws(()=>applyProgram(undefined,invalid),invalid);
  const original=applyProgram(undefined,source({component:"Text",text:'Input("N",$n=7)'}));
  const changed=applyProgram(persist(original),'Input("N",$n=7)');
  assert.equal(project(changed).components[0].type,"NumberInput");
  assert.equal(changeValue(changed,"root","value",9).dataModel.$n,9);
});

test("native A2UI data is opaque and compact source patches normalize before native compilation",()=>{
  const source=JSON.stringify([{version:"1.0",createSurface:{surfaceId:"native",components:[
    {id:"root",component:"Text",text:'@x+1; Circle() # not code'}]}}]);
  const native=applyProgram(undefined,source);
  assert.equal(project(native).components[0].props.text,'@x+1; Circle() # not code');
  const patched=applyProgram(persist(native),counter);
  assert.deepEqual(project(patched),project(applyProgram(undefined,simple,"native")));
  assert.deepEqual(changeEvents(patched,"root",[{on:"action",target:"up"}]).dataModel.$s,{x:2});
});
