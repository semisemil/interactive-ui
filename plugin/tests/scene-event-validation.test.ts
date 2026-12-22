import assert from "node:assert/strict";
import test from "node:test";
import {fixture,formats,liveDock,move,release,type Event,type Example,type Format,type Values} from "./scene-fixtures.ts";
import {projectInline} from "../server/inline.ts";
import {disabledCall} from "../shared/component-usage.ts";
import {applyProgram,project} from "../shared/engine.ts";
import {inlineProjectRpc} from "../shared/inline.ts";
import {editingBasis} from "../client/edit-state.ts";
import {linkedDisplay} from "../shared/links.ts";
import {previewSceneEvent} from "../shared/scene-events.ts";

const swap:Example={
  title:"Exchange",values:{x:2,y:7},ranges:{x:[0,10],y:[0,10]},views:[["Metric","X","@x"]],mode:"live",
  rules:[{on:"action",label:"Exchange",target:"swap",set:{x:"@y",y:"@x"}}],
};
const exchange:Event={on:"action",target:"swap"};
for(const protocol of ["openui","a2ui"] as const){
  test(protocol+" nested Scene syntax is checked before comment-separated calls are evaluated",()=>{
    const source='$s={x:0}\nColumn([Scene // not a boundary\n("Test",$s,{x:[0,3]},[Metric("X","@x")],"live",'+
      '[{on:"action",target:"go",label:"Go",set:{x:1}}])])';
    const compile=(text:string)=>applyProgram(undefined,text,protocol==="a2ui"?"inline":undefined);
    assert.equal(project(compile(source)).components[1].type,"Scene");
    for(const check of [(text:string)=>compile(text),(source:string)=>projectInline({source,protocol})]){
      assert.throws(()=>check(source.replace("x:1","x:1,x:2")),/Duplicate/);
      assert.throws(()=>check('$n=1\n'+source.replace("x:1","x:$n")),/literals/);
    }
  });
}
const switchOnly:Example={
  title:"Power",values:{on:0},ranges:{on:[0,1]},mode:"live",
  views:[["Drawing",80,40,[["target","lamp","Lamp",["circle",40,20,8,"accent"]]]]],
  rules:[{on:"pick",target:"lamp",set:{on:["-",1,"@on"]}}],
};

// Each row is a completed gesture, not a frame. Never infer a later expected state from a projection.
function check(format:Format,example:Example,rows:[Event,Values,boolean?][]){
  const {source,protocol,componentId}=fixture(format,example);
  const compiled=project(applyProgram(undefined,source,protocol==="a2ui"?"inline":undefined));
  assert.deepEqual(compiled.components[0].props.rules,example.rules);
  let {dataModel}=projectInline({source,protocol});
  assert.deepEqual(dataModel,{$s:example.values});
  for(const [event,expected,reject] of rows){
    const request={source,protocol,dataModel,edit:{componentId,prop:"values",events:[event]}};
    const run=()=>projectInline(inlineProjectRpc.input.parse(request));
    if(reject)assert.throws(run,JSON.stringify(event));
    else dataModel=run().dataModel;
    assert.deepEqual(dataModel,{$s:expected});
    assert.deepEqual(projectInline({source,protocol,dataModel}).components[0].props.values,expected);
  }
}

function sum(leaves:number):unknown{
  if(leaves===1)return 0;
  const left=Math.floor(leaves/2);
  return ["+",sum(left),sum(leaves-left)];
}

for(const format of formats){
  const fine:Example={title:"Fine cut",mode:"live",values:{x:0,y:10},ranges:{x:[0,20,1e-16],y:[0,20,1e-16]},
    views:[["Track","",0,20,{marks:[{id:"cut",label:"Cut",from:"@x",to:"@y",drag:"move"}]}]],
    rules:[{on:"action",target:"trim",label:"Trim",set:{x:1e-16}}]};
  test(format+" exact decimal move-only span rejects a one-tick length change before set",()=>{
    const event:Event={on:"move",target:"cut",proposal:{x:1e-16,y:10}};
    check(format,{...fine,rules:[{on:"move",target:"cut",set:{x:0,y:10}}]},[[event,fine.values,true]]);
    check(format,fine,[[{on:"move",target:"cut",proposal:{x:1,y:11}},{x:1,y:11}]]);
  });
  test(format+" exact decimal move-only length also constrains action assignments",()=>{
    check(format,fine,[[{on:"action",target:"trim"},fine.values,true]]);
  });
  test(format+" exact decimal resize rejects a zero-width proposal before repair",()=>{
    check(format,{...fine,views:[["Track","",0,20,{marks:[{id:"cut",label:"Cut",from:"@x",to:"@y",drag:"both"}]}]],
      rules:[{on:"start",target:"cut",set:{x:1}}]},[[{on:"start",target:"cut",proposal:{x:10}},fine.values,true]]);
  });
  test(format+" exact decimal symmetric resize rejects a collapsed radius before repair",()=>{
    const clip:Example={...fine,values:{r:1.5e-15},ranges:{r:[0,10,1e-16]},
      views:[["Track","",0,20,{marks:[{id:"cut",label:"Cut",center:10,radius:"@r",drag:"resize"}]}]],
      rules:[{on:"start",target:"cut",set:{r:1}}]};
    check(format,clip,[[{on:"start",target:"cut",proposal:{r:0}},clip.values,true]]);
  });
  test(format+" exact decimal move-only radius reads compare before rounding a derived length",()=>{
    const clip:Example={...fine,values:{x:15,e:0},ranges:{x:[10,20],e:[0,1,1e-16]},
      views:[["Track","",0,30,{marks:[{id:"cut",label:"Cut",center:"@x",radius:["+","@e",10],drag:"move"}]}]],
      rules:[{on:"action",target:"trim",label:"Trim",set:{e:1e-16}}]};
    check(format,clip,[[{on:"action",target:"trim"},clip.values,true]]);
  });
  test(format+" exact decimal step rejects 10 on a 3e-16 grid before repair on both axes and marks",()=>{
    for(const view of [["Track","",0,20,{marks:[{id:"cut",label:"Cut",at:"@x",drag:"move"}]}],
      ["Drawing",20,20,[["target","cut","Cut",["handle","@x",5,"x","Cut"]]]]] as Example["views"])
      check(format,{...fine,values:{x:0},ranges:{x:[0,20,3e-16]},views:[view],
        rules:[{on:"move",target:"cut",set:{x:3}}]},[[{on:"move",target:"cut",proposal:{x:10}},{x:0},true]]);
  });
  const compile=(source:string)=>project(applyProgram(undefined,source,format==="OpenUI"?undefined:"inline"));
  const declare=(example:Example)=>compile(fixture(format,example).source);
  const invalid=(example:Example)=>{
    const {source,protocol}=fixture(format,example);
    assert.throws(()=>compile(source),source);
    assert.throws(()=>projectInline({source,protocol}),source);
  };

  test(format+" live root: lock is computed only at drop, then blocks moving until release",()=>{
    check(format,liveDock,[[move(65),{x:65,locked:0}],[move(70),{x:80,locked:1}],
      [move(90),{x:80,locked:1},true],[release,{x:80,locked:0}]]);
    check(format,liveDock,[[move(95),{x:95,locked:0}]]);
    check(format,liveDock,[[move(90),{x:80,locked:1}]]);
  });

  test(format+" action and pick without handles: read S simultaneously and filter only components actually used",()=>{
    check(format,swap,[[exchange,{x:7,y:2}]]);
    check(format,switchOnly,[[{on:"pick",target:"lamp"},{on:1}],[{on:"pick",target:"lamp"},{on:0}]]);
    for(const [example,actual,absent] of [[swap,"Metric",["Track","Drawing"]],[switchOnly,"Drawing",["Track"]],[liveDock,"Track",["Drawing"]]] as const){
      const {source}=fixture(format,example);
      assert.equal(disabledCall(source,["Scene"]),"Scene");
      assert.equal(disabledCall(source,[actual]),actual);
      assert.equal(disabledCall(source,[...absent]),undefined);
    }
  });

  test(format+" no partial swap on range, grid, nonfinite or dependent display failure",()=>{
    for(const bad of [
      {...swap,ranges:{x:[0,10],y:[5,10]}},
      {...swap,ranges:{x:[0,10],y:[1,9,2]}},
      {...swap,rules:[{...swap.rules[0],set:{x:7,y:["/",1,["-","@x",2]]}}]},
      {...swap,views:[...swap.views,["Metric","Ratio",["/",1,["-","@y",2]]] as Example["views"][number]]},
    ])check(format,bad,[[exchange,{x:2,y:7},true]]);
  });

  test(format+" selection and relative displacement share a boundary: all selected objects move or none do",()=>{
    const group:Example={
      title:"Line",values:{a:1,b:3,p:0,q:0},ranges:{a:[0,4],b:[0,4],p:[0,1],q:[0,1]},mode:"live",
      views:[["Track","",0,4,{marks:[{id:"one",label:"One",at:"@a"},{id:"two",label:"Two",at:"@b"}]}]],
      rules:[{on:"pick",target:"one",set:{p:["-",1,"@p"]}},{on:"pick",target:"two",set:{q:["-",1,"@q"]}},
        {on:"action",target:"shift",label:"Shift",set:{a:["+","@a","@p"],b:["+","@b","@q"]}}],
    };
    const shift:Event={on:"action",target:"shift"};
    check(format,group,[[{on:"pick",target:"one"},{a:1,b:3,p:1,q:0}],[shift,{a:2,b:3,p:1,q:0}],
      [{on:"pick",target:"two"},{a:2,b:3,p:1,q:1}],[shift,{a:3,b:4,p:1,q:1}],[shift,{a:3,b:4,p:1,q:1},true]]);
  });

  test(format+" movement cannot change move-only length or reuse an axis through a second writer",()=>{
    const mark={id:"cue",label:"Cue",from:"@x",to:"@y",drag:"move"};
    const clip:Example={...swap,views:[["Track","",0,10,{marks:[mark]}]],rules:[{...swap.rules[0],set:{x:3}}]};
    check(format,clip,[[exchange,{x:2,y:7},true],[{on:"move",target:"cue",proposal:{x:3,y:8}},{x:3,y:8}]]);
    invalid({...clip,views:[...clip.views,["Drawing",10,10,[["target","alt","Alt",["handle","@x",5,"x","Alt"]]]]]});
    declare({...clip,views:[...clip.views,["Track","",0,10,{marks:[{label:"Mirror",at:"@x"}]}]]});
  });

  test(format+" unique targets, required IDs, allowed gestures and assigned keys",()=>{
    declare(liveDock);
    const point={label:"Part",at:"@x",drag:"move"};
    for(const marks of [[point],[{...point,id:"part"},{id:"part",label:"Clone",at:10}],[{...point,id:"part",drag:undefined}]])
      invalid({...liveDock,views:[["Track","",0,120,{marks}]]});
    for(const rules of [[],[...liveDock.rules,liveDock.rules[0]],[{...liveDock.rules[0],on:"start"}],
      [{...liveDock.rules[0],target:"unknown"}],[...liveDock.rules,{on:"action",target:"part",label:"Duplicate",set:{x:20}}]])
      invalid({...liveDock,rules});
    const circle=["circle",40,20,8,"accent"];
    for(const part of [["target","lamp","",circle],["target","lamp","Lamp",["target","inside","Inside",circle]],
      ["target","lamp","Lamp",circle],["handle","@on",20,"x","Lamp"]]){
      const parts=part[2]==="Lamp"&&part[3]===circle?[part,part]:[part];
      invalid({...switchOnly,views:[["Drawing",80,40,parts]]});
    }
    invalid({...switchOnly,rules:[{...switchOnly.rules[0],on:"move"}]});
    invalid({...swap,values:{x:2,y:7,unowned:1},ranges:{...swap.ranges,unowned:[0,1]}});
    const many=Array.from({length:33},(_,i)=>({...swap.rules[0],target:"rule"+i}));
    declare({...swap,rules:many.slice(0,32)});
    invalid({...swap,rules:many});
  });

  test(format+" no rule side effects, external operands, missing guards, labels or invalid proposal references",()=>{
    declare(swap);
    for(const patch of [{onclick:"send"},{label:" "},{label:undefined},{reason:"No"},{when:["==","@x",2]},
      {when:["==","@y",7],reason:" "},{set:{}},{set:undefined},{set:{x:2,y:7,z:0}},
      {set:{x:"@next.x",y:7}},{set:{x:"@missing",y:7}},{set:{x:"$external",y:7}},
      {set:{x:["random"],y:7}},{on:"other"}])invalid({...swap,rules:[{...swap.rules[0],...patch}]});
    invalid({...liveDock,rules:[{...liveDock.rules[0],set:{locked:"@next.locked"}},liveDock.rules[1]]});
    invalid({...liveDock,rules:[{...liveDock.rules[0],label:"Not an action"},liveDock.rules[1]]});
    invalid({...switchOnly,rules:[{...switchOnly.rules[0],set:{on:"@next.on"}}]});
    if(format!=="native"){
      const source=fixture(format,swap).source;
      assert.throws(()=>compile(source.replace(',"live",',",")));
      const external='$n=2\ninput=NumberInput("Input",$n)\n'+source.replace("root=","work=")+'\nroot=Column([input,work])';
      compile(external);
      assert.throws(()=>compile(external.replace('"@y"','$n')));
    }
  });

  test(format+" duplicate set keys are rejected before AST or JSON conversion erases them",()=>{
    const {source,protocol}=fixture(format,swap);
    compile(source);
    const duplicate=source.replace('"set":{"x":','"set":{"x":1,"x":');
    assert.notEqual(source,duplicate);
    assert.throws(()=>compile(duplicate));
    assert.throws(()=>projectInline({source:duplicate,protocol}));
    if(format!=="native")assert.throws(()=>compile(duplicate.replace('"set":{"x":1,"x":','set:{x:1,x:')));
  });

  test(format+" total rule budget includes untaken branches but excludes a separate 512-node view",()=>{
    // A binary tree with n leaves has 2n-1 nodes. if + comparison + taken value + 253-leaf tree = 510.
    const branch=["if",["==","@x",2],7,sum(253)];
    const second={on:"action",label:"Reset",target:"reset",set:{x:2}};
    const full:Example={...swap,views:[["Metric","Total",["abs",sum(256)]]],
      rules:[{...swap.rules[0],set:{x:branch,y:2}},second]};
    check(format,full,[[exchange,{x:7,y:2}]]);
    invalid({...full,rules:[{...swap.rules[0],set:{x:[...branch.slice(0,3),["abs",sum(253)]],y:2}},second]});
  });

  test(format+" formula depth is capped at 16 operations on one path",()=>{
    const nested=(count:number)=>Array.from({length:count}).reduce<unknown>(v=>["abs",v],"@y");
    const deep=(count:number)=>({...swap,rules:[{...swap.rules[0],set:{x:nested(count),y:2}}]});
    check(format,deep(16),[[exchange,{x:7,y:2}]]);
    invalid(deep(17));
  });

  test(format+" a second Scene writer on the same path is forbidden even when detached",()=>{
    const {source,protocol}=fixture(format,swap);
    projectInline({source,protocol});
    if(format==="native"){
      const doc=JSON.parse(source);
      const components=doc[0].createSurface.components;
      components.push({...components[0],id:"other",children:["mirror"]},{...components[1],id:"mirror"});
      assert.throws(()=>projectInline({source:JSON.stringify(doc),protocol}));
    }else{
      const detached=source+"\n"+source.split("\n")[1].replace("root=","other=");
      assert.throws(()=>compile(detached));
      const tabs=detached.replace("root=","one=")+'\nroot=Tabs("Choice",["A","B"],[one,other])';
      compile(tabs.replace("$s=","$t={x:2,y:7}\n$s=").replace('other=Scene("Exchange",$s','other=Scene("Exchange",$t'));
      assert.throws(()=>compile(tabs));
    }
  });
}

test("native A2UI permits dependent readers but not hidden, nested or parent writes",()=>{
  const {source}=fixture("native",swap);
  function add(extra:object,detached=false){
    const doc=JSON.parse(source),surface=doc[0].createSurface;
    surface.dataModel={edit:surface.dataModel};
    Object.assign(surface.components[0],{id:"exchange",values:{"@path":"/edit/s"}});
    surface.components.unshift({id:"root",component:"Column",children:detached?["exchange"]:["exchange","extra"]});
    surface.components.push({id:"extra",...extra});
    return projectInline({source:JSON.stringify(doc),protocol:"a2ui"});
  }
  assert.equal(add({component:"Metric",title:"Read",value:{"@path":"/edit/s/x"}}).components.find(c=>c.id==="extra")!.props.value,2);
  for(const detached of [false,true]){
    assert.throws(()=>add({component:"NumberInput",label:"Write",value:{"@path":"/edit/s/x"}},detached));
    for(const path of ["/edit","/edit/s"])assert.throws(()=>add({component:"InputForm",title:"Private",
      fields:[{id:"x",label:"X",type:"number"}],answers:{"@path":path}},detached));
  }
});

test("native A2UI read path distinguishes equal inputs and follows the snapped Scene preview",()=>{
  function read(path:string){
    const doc=JSON.parse(fixture("native",liveDock).source),surface=doc[0].createSurface;
    surface.dataModel.a=20;
    surface.components.find((c:{component:string})=>c.component==="Metric").value={"@path":path};
    const {components}=projectInline({source:JSON.stringify(doc),protocol:"a2ui"});
    const controls=new Map(components.map(c=>[c.id,c]));
    const scene=components[0],metric=components.find(c=>c.type==="Metric")!;
    const preview=previewSceneEvent(scene,controls,liveDock.values,move(70));
    assert.equal(preview.x,80);
    return {basis:editingBasis(scene,components),value:linkedDisplay(metric,controls,new Map(),preview)?.props.value};
  }
  const external=read("/a"),local=read("/s/x");
  assert.deepEqual([external.value,local.value],[20,80]);
  assert.notEqual(external.basis,local.basis);
});

for(const [initial,limit] of [[100,50],[50,100]])test("native Apply checks reachability against staged bounds "+initial+" -> "+limit,()=>{
  const doc=JSON.parse(fixture("native",{
    title:"Travel",values:{x:20,limit:initial},ranges:{x:[0,100],limit:[50,100]},mode:"apply",
    views:[["Track","",0,initial,{marks:[{id:"part",label:"Part",at:"@x",drag:"move"}]}]],
    rules:[{on:"action",target:"resize",label:"Resize",set:{limit}},{on:"move",target:"part",set:{x:40}}],
  }).source);
  doc[0].createSurface.components[1].max={"@path":"/s/limit"};
  const source=JSON.stringify(doc),protocol="a2ui";
  const {components}=projectInline({source,protocol});
  const controls=new Map(components.map(c=>[c.id,c]));
  const resize={on:"action",target:"resize"} as const;
  const state=previewSceneEvent(components[0],controls,{x:20,limit:initial},resize);
  assert.deepEqual(state,{x:20,limit});
  const end={on:"move",target:"part",proposal:{x:limit}} as const;
  assert.deepEqual(previewSceneEvent(components[0],controls,state,end),{x:40,limit});
  if(limit===50)assert.throws(()=>previewSceneEvent(components[0],controls,state,move(100)),/Unreachable Track proposal/);
  const result=projectInline({source,protocol,edit:{componentId:"root",prop:"values",events:[resize,end]}});
  assert.deepEqual(result.dataModel,{$s:{x:40,limit}});
});

test("native Apply resolves an indirect mark endpoint before accepting a snapped start",()=>{
  const {source}=fixture("native",{
    title:"Trim",values:{x:20,limit:100},ranges:{x:[0,100],limit:[50,100]},mode:"apply",
    views:[["Track","",0,100,{marks:[{id:"part",label:"Part",from:"@x",to:{"@input":"/s/limit"},drag:"start"}]}]],
    rules:[{on:"action",target:"resize",label:"Resize",set:{limit:50}},{on:"start",target:"part",set:{x:40}}],
  });
  const {components}=projectInline({source,protocol:"a2ui"});
  const controls=new Map(components.map(c=>[c.id,c]));
  const state=previewSceneEvent(components[0],controls,{x:20,limit:100},{on:"action",target:"resize"});
  const trim=(x:number)=>previewSceneEvent(components[0],controls,state,{on:"start",target:"part",proposal:{x}});
  assert.throws(()=>trim(50),/Unreachable Track proposal/);
  assert.deepEqual(trim(49),{x:40,limit:50});
  assert.deepEqual(components[1].props.mark,{marks:[{id:"part",label:"Part",from:"@x",to:100,drag:"start"}]});
});

test("native Apply rejects shrinking a Drawing below its handle range before staging",()=>{
  const doc=JSON.parse(fixture("native",{
    title:"Panel",values:{x:20,limit:100},ranges:{x:[0,100],limit:[50,100]},mode:"apply",
    views:[["Drawing",100,100,[["target","part","Part",["handle","@x",10,"x","Part"]]]]],
    rules:[{on:"action",target:"resize",label:"Resize",set:{limit:50}}],
  }).source);
  doc[0].createSurface.components[1].width={"@path":"/s/limit"};
  const source=JSON.stringify(doc),protocol="a2ui";
  const {components}=projectInline({source,protocol});
  const controls=new Map(components.map(c=>[c.id,c]));
  const resize={on:"action",target:"resize"} as const;
  assert.throws(()=>previewSceneEvent(components[0],controls,{x:20,limit:100},resize),/handle range/);
  assert.throws(()=>projectInline({source,protocol,edit:{componentId:"root",prop:"values",events:[resize]}}),/handle range/);
});

test("native A2UI nested Scene: Chart path cells preview locally without rewriting an equal external cell",()=>{
  const doc=JSON.parse(fixture("native",liveDock).source),surface=doc[0].createSurface;
  surface.dataModel={mix:surface.dataModel,a:20};
  surface.components[0].values={"@path":"/mix/s"};
  surface.components[0].children.push("positions");
  surface.components.push({id:"positions",component:"Chart",title:"Positions",labels:["Local","Other"],
    values:[{"@path":"/mix/s/x"},{"@path":"/a"}]});
  const {components}=projectInline(inlineProjectRpc.input.parse({source:JSON.stringify(doc),protocol:"a2ui"}));
  const controls=new Map(components.map(c=>[c.id,c]));
  const chart=controls.get("positions")!;
  const preview=previewSceneEvent(components[0],controls,liveDock.values,move(70));
  assert.deepEqual(linkedDisplay(chart,controls,new Map(),preview)?.props.values,[80,20]);
  assert.deepEqual(chart.props.values,[20,20]);
});
