import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import {editingBasis} from "../client/edit-state.ts";
import {projectInline} from "../server/inline.ts";
import {buildHint} from "../server/session.ts";
import {catalogHelp} from "../shared/catalog.ts";
import {disabledCall} from "../shared/component-usage.ts";
import {trackMark} from "../shared/coordinates.ts";
import {applyProgram, changeValue, persist, project} from "../shared/engine.ts";
import {gallery} from "../shared/gallery.ts";
import {describeChange} from "../shared/history.ts";
import {linkedDisplay} from "../shared/links.ts";
import {grips, markMotion, measureMarks, type MarkTrack, type Measurements} from "../shared/scene.ts";
import type {Component, Json} from "../shared/surface.ts";

const fixture=(name:string)=>readFileSync(new URL("./browser/scene-cases/"+name+".openui",import.meta.url),"utf8");
const paint=fixture("paint"), recording=fixture("recording");

function render(components:Component[],drafts?:ReadonlyMap<string,Json>) {
  const byId=new Map(components.map(c=>[c.id,c]));
  const values=byId.get("root")!.props.values as Record<string,Json>|undefined;
  return components.map(c=>linkedDisplay(c,byId,drafts,values)?.props);
}

for (const protocol of ["openui","a2ui"] as const) {
  const compile=(source:string)=>applyProgram(undefined,source,protocol==="a2ui"?"demo":undefined);

  test(protocol+" all 25 paint states use one scale, including contact off center",()=>{
    const base=compile(paint);
    for(let a=20;a<=40;a+=5)for(let b=20;b<=40;b+=5){
      const {components}=project(persist(changeValue(base,"root","values",{a,b})));
      const {rows,guide}=render(components)[1]!.measured as Measurements;
      const redEnd=30+a,blueStart=90-b;
      assert.deepEqual(rows,[
        {from:30-a,to:redEnd,at:30,left:Math.max(0,a-30),right:0},
        {from:blueStart,to:90+b,at:90,left:0,right:Math.max(0,b-30)},
      ]);
      assert.deepEqual(guide,{from:Math.min(redEnd,blueStart),to:Math.max(redEnd,blueStart),gap:60-a-b});
    }
  });

  test(protocol+" every legal recording state preserves the fixed voice and updates duration",()=>{
    const base=compile(recording);
    for(let a=0;a<12;a++)for(let b=a+1;b<=12;b++){
      const {components}=project(persist(changeValue(base,"root","values",{a,b})));
      const [,track,metric]=render(components);
      const {rows,guide}=track!.measured as Measurements;
      assert.deepEqual(rows.map(r=>[r.from,r.to]),[[2,6],[a,b]]);
      const common=Array.from({length:4},(_,i)=>2+i).filter(t=>t>=a && t<b).length;
      assert.equal(guide!.gap,common?-common:Math.max(0,a-6,2-b));
      assert.equal(metric!.value,b-a);
    }
  });

  test(protocol+" one direct point drives another scale, a legacy interval, color, chart, progress and decision",()=>{
    const program=compile(fixture("linked"));
    const updated=changeValue(program,"root","values",{k:9});
    const [root,point,other,legacy,swatch,metric,chart,progress,text]=render(project(updated).components);
    assert.equal((point!.measured as Measurements).rows[0].at,9);
    assert.equal((other!.measured as Measurements).rows[0].at,90);
    assert.deepEqual(trackMark(legacy!,root!.values as Record<string,Json>),{from:0,to:9});
    assert.deepEqual(swatch!.rgb,[225,0,0]);
    assert.equal(metric!.value,9);
    assert.deepEqual(chart!.values,[9,1]);
    assert.equal(progress!.value,9);
    assert.equal(text!.text,"초과");
  });

  test(protocol+" a numeric control can drive a read-only scale without writing through its marks",()=>{
    const base=compile(fixture("external"));
    const {components}=project(base);
    const paper=components.findIndex(c=>c.id==="paper");
    assert.equal((render(components,new Map([["x",40]]))[paper]!.measured as Measurements).guide!.gap,-5);
    assert.equal((render(components)[paper]!.measured as Measurements).guide!.gap,10);
    assert.equal(render(components,new Map([["x","-"]]))[paper],undefined);
    assert.throws(()=>changeValue(base,"paper","values",{a:30}));
  });

  test(protocol+" the copy/restore path cannot resize a move-only clip through a supplied snapshot",()=>{
    const source=recording.replace('drag:"both"','drag:"move"');
    const dataModel=projectInline({source:recording,protocol,edit:{componentId:"root",prop:"values",value:{a:6,b:11}}}).dataModel;
    assert.throws(()=>projectInline({source,protocol,dataModel}),/preserve length/);
    assert.deepEqual(projectInline({source:recording,protocol,dataModel}).components[0].props.values,{a:6,b:11});
  });

  test(protocol+" failed display math is local outside Scene but blocks a partial Scene edit",()=>{
    const point='Track("",0,10,{marks:[{label:"X",at:"@x",drag:"move"}]})';
    const source='$s={x:2}\nScene("Ratio",$s,{x:[0,10]},['+point+',Metric("Y",["/",1,"@x"])])';
    const base=compile(source);
    assert.throws(()=>compile(source.replace("x:2","x:0")),/Invalid Scene result/);
    assert.throws(()=>projectInline({source,protocol,dataModel:{$s:{x:0}}}),/Invalid Scene result/);
    assert.throws(()=>changeValue(base,"root","values",{x:0}),/Invalid Scene result/);
    assert.equal(render(project(persist(base)).components)[2]!.value,0.5);
    const standalone=compile('$n=0\nColumn([Slider("X",$n,0,10),Metric("Y",["/",1,$n])])');
    const {components}=project(standalone);
    assert.equal(render(components)[2],undefined);
    assert.equal(render(project(changeValue(standalone,components[1].id,"value",2)).components)[2]!.value,0.5);
  });

  test(protocol+" rejects undefined targets, contradictory marks and invalid view trees",()=>{
    for(const source of [
      paint.replace(',drag:"resize"',',drag:"move"'),
      paint.replace("center:30","center:40").replace('radius:"@a"','radius:["+",0,"@a"]'),
      paint.replace("center:30",'center:"@a"'),
      paint.replace("inside:[0,120]","inside:[0,140]"),
      paint.replace("inside:[0,120]","inside:[40,30]"),
      paint.replace('color:"blue"','color:"url(value)"'),
      paint.replace("a:[20,40,5]","a:[20,40,0]"),
      paint.replace("a:25","a:26"),
      paint.replace('radius:"@a"','radius:"@missing"'),
      paint.replaceAll('drag:"resize"','drag:"resize",onPress:"x"'),
      recording.replace('Metric("효과음 길이",["-","@b","@a"],"초")','Slider("Bad",$s,0,10)'),
      '$k={a:2}\nScene("Empty",$k,{a:[1,2]},[])',
      '$k={a:2}\nScene("No target",$k,{a:[1,2]},[Metric("Value","@a")])',
      'Track("",0,10,{marks:[{label:"Bad",at:4,drag:"move"}]})',
      'Play("No drag",{a:2},{a:3},[Track("",0,10,{marks:[{label:"Bad",at:"@a",drag:"move"}]})])',
    ])assert.throws(()=>compile(source),source);
  });

  test(protocol+" publishable examples compile and labels survive changes",()=>{
    for(const id of ["spread","trim"]){
      const source=gallery.find(g=>g.id===id)!.source;
      const base=compile(source);
      const before=project(base).components;
      const after=project(changeValue(base,"root","values",id==="spread"?{a:30,b:25}:{a:3,b:11})).components;
      const changes=describeChange(before,after,"user");
      assert.equal(changes.count,id==="spread"?1:2);
      assert.equal(changes.diffs[0].label,before[0].props.title+" / a");
    }
  });

  test(protocol+" one fixed edge may be computed independently of the editable edge",()=>{
    const source='$s={p:6,d:1}\nScene("Offsets",$s,{p:[5,9],d:[0,2]},[Track("",0,10,{marks:[{label:"Origin",at:"@d",drag:"move"},{label:"Span",from:["+",1,"@d"],to:"@p",drag:"end"}]})])';
    const {components}=project(changeValue(compile(source),"root","values",{p:8,d:2}));
    const {rows}=render(components)[1]!.measured as Measurements;
    assert.deepEqual(rows.map(r=>[r.from,r.to]),[[2,2],[3,8]]);
    assert.throws(()=>compile(source.replace('["+",1,"@d"]','["-","@p",1]')),/independent/);
    const conflict=recording.replace('drag:"both"}','drag:"move"},{label:"Loose",at:"@a",drag:"move"}');
    assert.throws(()=>compile(conflict),/always move together/);
  });
}

test("native components resolve children and enforce move-only duration on nested model paths",()=>{
  const source=JSON.stringify([{version:"1.0",createSurface:{
    surfaceId:"inline",dataModel:{edit:{clip:{a:1,b:5}}},
    components:[
      {id:"root",component:"Scene",title:"Edit",values:{"@path":"/edit/clip"},ranges:{a:[0,9],b:[1,10]},children:["clip","size"]},
      {id:"clip",component:"Track",title:"",min:0,max:10,mark:{marks:[{label:"Clip",from:"@a",to:"@b",drag:"move"}]}},
      {id:"size",component:"Metric",title:"Width",value:["-","@b","@a"]},
    ],
  }}]);
  const base=applyProgram(undefined,source);
  const moved=changeValue(base,"root","values",{a:6,b:10});
  assert.deepEqual(project(persist(moved)).dataModel,{$edit:{clip:{a:6,b:10}}});
  assert.throws(()=>changeValue(moved,"root","values",{a:4,b:10}),/preserve length/);
});

test("move, individual trims and symmetric resizing clamp on decimal grids from the grab",()=>{
  const track:MarkTrack={min:0,max:1,mark:{marks:[{label:"Sample",from:"@a",to:"@b",drag:"both"}]}};
  const values={a:0.15,b:0.45};
  const [move,start,end]=grips(track.mark.marks[0]).map(grip=>
    markMotion(track,measureMarks(track,values).rows[0],grip,values,{a:[0.05,0.99,0.1],b:[0.15,1,0.1]}));
  assert.deepEqual(move.at(0.049),values);
  assert.deepEqual(move.at(0.051),{a:0.25,b:0.55});
  assert.deepEqual(move.at(-10),{a:0.05,b:0.35});
  assert.deepEqual(move.at(10),{a:0.65,b:0.95});
  assert.deepEqual(start.at(10),{a:0.35,b:0.45});
  assert.deepEqual(end.at(-10),{a:0.15,b:0.25});
  assert.deepEqual(end.adjust(1),{a:0.15,b:0.55});
  const symmetric:MarkTrack={min:-2,max:10,mark:{marks:[{label:"Wave",center:"@c",radius:"@r",drag:"both"}]}};
  const state={c:1,r:2};
  const [pan,left,right]=grips(symmetric.mark.marks[0]).map(grip=>
    markMotion(symmetric,measureMarks(symmetric,state).rows[0],grip,state,{c:[-2,10],r:[0,8]}));
  assert.deepEqual(pan.at(1),{c:8,r:2});
  assert.deepEqual(pan.at(-1),{c:0,r:2});
  assert.deepEqual(left.at(-1),{c:1,r:3});
  assert.deepEqual(left.at(1),{c:1,r:1});
  assert.deepEqual(right.at(1),{c:1,r:3});
  assert.deepEqual(right.at(-1),{c:1,r:1});
});

test("spill is clipped to material actually present and index order does not change containment",()=>{
  const result=measureMarks({min:0,max:100,mark:{inside:[20,70],compare:[2,1],marks:[
    {label:"Whole",from:0,to:100},{label:"Within",from:4,to:8},{label:"Outside",from:75,to:93}]}});
  assert.deepEqual(result.guide,{from:4,to:8,gap:-4});
  assert.deepEqual(result.rows.map(r=>[r.left,r.right]),[[20,30],[4,0],[0,18]]);
});

test("a draft or inverse belongs to the same ordered children, action, binding and scale",()=>{
  const {components:before}=project(applyProgram(undefined,recording));
  const basis=editingBasis(before[0],before);
  for(const change of [recording.replace("0,12,{unit","0,14,{unit"),recording.replace("both","move"),
    recording.replace('from:2','from:1'),recording.replaceAll("$s","$other")]){
    const after=project(applyProgram(undefined,change)).components;
    assert.notEqual(editingBasis(after[0],after),basis);
  }
  assert.equal(editingBasis({...before[0],props:{...before[0].props,title:""}},before),basis);
});

test("both session hints and the catalog advertise only available interactions",()=>{
  const references=(disabled:string[])=>["full","charts","controls"].map(group=>catalogHelp(group,undefined,disabled));
  const hints=(disabled:string[])=>[buildHint(true,true,disabled),buildHint(false,true,disabled),...references(disabled)];
  for(const hint of hints([])){
    assert.match(hint,/Scene\(.*live\/apply.*action\(.*pick.*move\/start\/end.*@next\.x/);
    assert.match(hint,/Track\(.*drag,id.*compare,inside.*center,"±",radius/);
  }
  for(const hint of references(["Drawing"]))assert.match(hint,/Scene\("Range"/);
  for(const hint of references(["Track"]))assert.match(hint,/Scene\("Move"/);
  for(const hint of references(["Track","Drawing"]))assert.match(hint,/Scene\("Switch"/);
  for(const hint of hints(["Track","Drawing"])){
    assert.match(hint,/Scene\(.*action\(/);
    assert.doesNotMatch(hint,/\bpick\b|@next\.|target\(/);
  }
  for(const hint of hints(["Scene"]))assert.doesNotMatch(hint,/\bScene\b/);
  assert.equal(disabledCall(paint,["Scene"]),"Scene");
  assert.equal(disabledCall(paint,["Track"]),"Track");
});
