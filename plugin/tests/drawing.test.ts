import test,{type TestContext} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {runInNewContext} from "node:vm";
import {applyProgram,changeValue,project,persist,type SavedProgram} from "../shared/engine.ts";
import {linkedDisplay} from "../shared/links.ts";
import {catalogHelp} from "../shared/catalog.ts";
import {buildHint} from "../server/session.ts";
import {gallery} from "../shared/gallery.ts";
import type {Json} from "../shared/surface.ts";
import type {Layers} from "../shared/drawing.ts";
import {fixture,formats} from "./scene-fixtures.ts";
import {previewSceneEvent} from "../shared/scene-events.ts";
import {act,createElement} from "react";
import {colors,loadClient,renderer} from "./render-client.ts";

const dock=readFileSync(new URL("./browser/scene-cases/dock.openui",import.meta.url),"utf8");
for(const protocol of ["openui","a2ui"]){
  const compile=(source:string)=>applyProgram(undefined,source,protocol==="a2ui"?"test":undefined);
  function read(program:SavedProgram,values?:Record<string,Json>){
    const cs=project(persist(program)).components;
    const lookup=new Map(cs.map(c=>[c.id,c]));
    const props=linkedDisplay(cs.find(c=>c.type==="Drawing")!,lookup,undefined,values??cs[0].props.values as Record<string,Json>)!.props;
    return props.layers as Layers;
  }
  test(protocol+" dock: different steps, derived position, exact contact and persistence",()=>{
    const original=compile(dock);
    for(const [x,y,inside] of [[185,80,false],[190,80,true],[250,120,true],[250,130,false],[255,110,false]] as const){
      const moved=persist(changeValue(original,"root","values",{x,y}));
      const parts=read(moved);
      assert.deepEqual(parts[4],{kind:"box",x:x-20,y:y-20,a:40,b:40,color:"#ffba55"});
      const cs=project(moved).components;
      const verdict=linkedDisplay(cs.at(-1)!,new Map(),undefined,{x,y});
      assert.equal(verdict?.props.text,inside?"완전히 들어왔습니다":"아직 밖에 걸쳐 있습니다");
    }
    for(const values of [{x:81,y:50},{x:80,y:55},{x:0,y:20}])assert.throws(()=>changeValue(original,"root","values",values));
    const robot=read(original)[4];
    assert.equal(robot.kind,"box");
    assert.equal(robot.x,60);
  });
  test(protocol+" readonly layers follow controls and play frames",()=>{
    const program=compile('$x=10\n$double=["*",2,$x]\nColumn([Slider("X",$x,1,20),Drawing(120,80,[["circle",$x,35,$double,"blue"],["text",50,10,"@literal"]])])');
    const slider=project(program).components[1];
    const changed=read(changeValue(program,slider.id,"value",16));
    assert.deepEqual(changed[0],{kind:"circle",x:16,y:35,radius:32,color:"blue"});
    assert.deepEqual(changed[1],{kind:"text",x:50,y:10,text:"@literal",color:"ink"});
    const play=compile('Play("Bounce",{x:20},[{x:70}],[Drawing(100,50,[["ring","@x",24,8,"red"]])])');
    const ring=read(play,{x:70})[0];
    assert.equal(ring.kind,"ring");
    assert.equal(ring.x,70);
  });
  test(protocol+" derived handles, unsafe paint, bad geometry and standalone writes fail closed",()=>{
    for(const bad of [
      dock.replace('"handle","@x"','"handle",["+",0,"@x"]'),
      dock.replace('"@y","xy"','"@x","xy"'),
      dock.replace("280,5","320,5"),
      dock.replace("#10253e","url(file:///x)"),
      dock.replace('"box",0,0','"html",0,0'),
      'Drawing(120,80,[["handle",10,10,"x","x"]])',
      'Play("Bad",{x:10},{x:20},[Drawing(120,80,[["handle","@x",10,"x","x"]])])',
      '$s={x:10,y:20}\nScene("Lock",$s,{x:[0,100],y:[0,100]},[Track("",0,100,{marks:[{label:"L",from:"@x",to:"@y",drag:"move"}]}),Drawing(100,100,[["handle","@x","@y","xy","P"]])])'
    ])assert.throws(()=>compile(bad),bad);
    const invalid=compile(dock.replace('40,40,"#ffba55"','["-",90,"@x"],40,"#ffba55"'));
    assert.throws(()=>changeValue(invalid,"root","values",{x:100,y:50}));
  });
  test(protocol+" watch and horizon move related shapes with the same input",()=>{
    const sample=(id:string)=>compile(gallery.find(item=>item.id===id)!.source);
    const sun=read(changeValue(sample("horizon"),"root","values",{x:80}));
    const disk=sun.find(p=>p.kind==="circle"&&p.radius===21);
    const ground=sun.find(p=>p.kind==="box"&&p.y===109);
    assert.equal(disk?.kind,"circle");
    assert.equal(ground?.kind,"box");
    assert.equal(disk.x,80);
    assert.equal(ground.x,57);
    const watch=read(changeValue(sample("case-width"),"root","values",{right:260}));
    assert.ok(watch.some(p=>p.kind==="circle"&&p.x===180&&p.radius===80));
  });
  test(protocol+" familiar arithmetic forms preserve precision and conditional track titles",()=>{
    const program=compile('$t=3\nColumn([Slider("t",$t,1,5),Metric("m",["round",["min",$t,2.5,5]]),Track(["if",[">",$t,2],"high","low"],0,5,{at:$t})])');
    for(const t of [1,3]){
      const cs=project(program).components;
      const controls=new Map(cs.map(c=>[c.id,c]));
      const edits=new Map([[cs[1].id,t]]);
      assert.equal(linkedDisplay(cs[2],controls,edits)?.props.value,t);
      assert.equal(linkedDisplay(cs[3],controls,edits)?.props.title,t===1?"low":"high");
    }
    assert.throws(()=>compile('Metric("bad",["+",1,2,3])'));
  });
}

type NativeFrame={html:string;onMessage:(message:unknown)=>void};
// Run the frame's real reporting code with recorded, anchor-relative getBBox
// values so a delayed response carries the identity of the frame that sent it.
function measurement(frame:NativeFrame,...boxes:[number,number,number,number][]){
  const script=frame.html.match(/<script>([\s\S]*?)<\/script>/);
  assert.ok(script);
  const nodes=boxes.map(([x,y,width,height],i)=>({
    textContent:"A",
    getAttribute:(name:string)=>name==="data-testid"?(i?"iui-shape-2":"iui-shape-1-1"):name==="font-size"?"5.76":"0",
    getBBox:()=>({x,y,width,height}),
  }));
  let message:unknown;
  runInNewContext(script[1],{
    document:{querySelectorAll:()=>nodes},
    window:{parent:{postMessage:(value:unknown)=>{message=value;}}},
  });
  assert.ok(message);
  return message;
}

for(const format of formats){
  const curve=["curve",[1,2],[3,4],[5,6],"orange"];
  const group=(parts:unknown[],scale:unknown=1)=>["group",[0,0],90,scale,parts];
  const polygon=(n:number)=>["polygon",Array.from({length:n},(_,i)=>[i,i%2]),"ink"];
  const target=(part:unknown)=>["target","seam","Seam",part];
  function compile(...parts:unknown[]){
    const {source,protocol}=fixture(format,{
      title:"Cut",mode:"live",values:{s:1},ranges:{s:[1,2]},
      views:[["Drawing",100,100,parts]],rules:[{on:"pick",target:"seam",set:{s:2}}],
    });
    return project(persist(applyProgram(undefined,source,protocol==="a2ui"?"inline":undefined))).components;
  }
  function label(angle:number,x=10,y=-20){
    return compile(target(["group",[0,0],angle,"@s",[["text",x,y,"A"]]]));
  }
  function nativeText(t:TestContext){
    const load=loadClient({}, {Platform:{OS:"android"},View:"View",Text:"Text",Pressable:"Pressable"},()=>{});
    const {Drawing}=load("./client/drawing"),{SceneContext}=load("./client/scene");
    const env=globalThis as typeof globalThis & {IS_REACT_ACT_ENVIRONMENT?:boolean};
    const before=env.IS_REACT_ACT_ENVIRONMENT;
    env.IS_REACT_ACT_ENVIRONMENT=true;
    let tree:ReturnType<typeof renderer.create>;
    t.after(async()=>{
      try {if(tree)await act(async()=>tree.unmount());}
      finally {if(before===undefined)delete env.IS_REACT_ACT_ENVIRONMENT;else env.IS_REACT_ACT_ENVIRONMENT=before;}
    });
    const picked:string[]=[];
    const scene={events:{pick:(id:string)=>()=>picked.push(id)}};
    async function draw(cs:ReturnType<typeof label>,s=1):Promise<NativeFrame>{
      const component=linkedDisplay(cs[1],new Map(cs.map(c=>[c.id,c])),undefined,{s},undefined,
        {declarations:cs,validated:new WeakMap()});
      const view=createElement(SceneContext.Provider,{value:scene},createElement(Drawing,{component,colors}));
      await act(async()=>{if(tree)tree.update(view);else tree=renderer.create(view);});
      await act(async()=>tree.root.findByProps({testID:"iui-drawing"}).props.onLayout({nativeEvent:{layout:{width:200}}}));
      return tree.root.findByType("HtmlFrame").props;
    }
    function hit(x:number,y:number){
      picked.length=0;
      tree.root.findByType("Pressable").props.onPress({nativeEvent:{locationX:x*2,locationY:y*2}});
      return picked[0];
    }
    return {draw,hit};
  }
  test(format+" picks on native SVG use unclamped text centers and clip in viewport space",async t=>{
    const {draw,hit}=nativeText(t);
    const frame=await draw(label(90));
    assert.deepEqual([hit(20,10),hit(0,10)],["seam",undefined]);
    // The frame measures its own font. A narrow glyph is not a 50px control.
    frame.onMessage(measurement(frame,[-2,-3,4,6],[-5,-3,10,6]));
    assert.deepEqual([hit(20,10),hit(20,13)],["seam",undefined]);
    await draw(label(0));
    assert.equal(hit(10,1),undefined,"fully clipped text must not slide into view");
    await draw(label(90),2);
    assert.deepEqual([hit(40,20),hit(20,10)],["seam",undefined]);
    await draw(label(90,10,0));
    assert.deepEqual([hit(0,10),hit(-1,10)],["seam",undefined]);
  });
  test(format+" projection: native SVG fully clipped text misses before and after measurement",async t=>{
    const {draw,hit}=nativeText(t);
    const frame=await draw(label(0,-3,10));
    const before=hit(0.5,10);
    frame.onMessage(measurement(frame,[-2.4296875,-3.5,4.5,7]));
    assert.deepEqual([before,hit(0.5,10)],[undefined,undefined]);
    await draw(label(0,-1,10));
    assert.equal(hit(0.5,10),"seam","the visible portion is still tappable before measurement");
  });
  test(format+" projection: native SVG scale changes discard cached and late glyph bounds",async t=>{
    const {draw,hit}=nativeText(t);
    const cs=label(90);
    const first=await draw(cs);
    // Chromium at 200px: the same 5.76-unit A has different hinted bounds.
    const old=measurement(first,[-2.4296875,-3.5,4.5,7]);
    first.onMessage(old);
    assert.equal(hit(23.25,10),"seam");
    const second=await draw(cs,2);
    const probe=()=>hit(40,15.5); // local x is 2.25 units left of the anchor
    assert.equal(probe(),undefined,"the old box must be gone before remeasurement");
    assert.equal(hit(40,20),"seam");
    second.onMessage(measurement(second,[-1.927734375,-3.5,4,7]));
    assert.equal(probe(),undefined,"measured at scale 2");
    first.onMessage(old);
    assert.equal(probe(),undefined,"a detached listener cannot overwrite newer bounds");
    second.onMessage(old); // same WebView dispatching to the current listener
    assert.equal(probe(),undefined,"the active listener must reject an earlier document's reply");
    assert.equal(hit(46.5,20),"seam","a late message must not clear the current measured box");
  });
  test(format+" nested Drawing projects coordinates, registers child names and rejects invalid edits atomically",()=>{
    const cs=compile(group([target(curve),polygon(91)],"@s"),curve);
    const controls=new Map(cs.map(c=>[c.id,c]));
    const view=linkedDisplay(cs[1],controls,undefined,{s:2})!;
    const layer=(view.props.layers as Layers)[0];
    assert.equal(layer.kind,"group");
    assert.equal(layer.svg.transform,"matrix(0 2 -2 0 0 0)");
    const seam=layer.parts[0];
    assert.equal(seam.kind,"curve");
    assert.equal(seam.name,"Seam");
    assert.equal(seam.svg.d,"M 1 2 Q 3 4 5 6");
    const pick={on:"pick",target:"seam"} as const;
    assert.deepEqual(previewSceneEvent(cs[0],controls,{s:1},pick),{s:2});
    const invalid=compile(target(group([["curve",[0,0],[201,1],[2,2],"ink"]],"@s")));
    const before={s:1};
    assert.throws(()=>previewSceneEvent(invalid[0],new Map(invalid.map(c=>[c.id,c])),before,pick),/coordinate/);
    assert.deepEqual(before,{s:1});
  });
  test(format+" Drawing counts wrappers, rejects unsafe nesting, scale and transformed coordinates",()=>{
    assert.doesNotThrow(()=>compile(target(group([polygon(93)]))));
    for(const part of [
      target(group([polygon(94)])),target(group([group([curve])])),target(group([["handle","@s",1,"x","Move"]])),
      target(target(curve)),target(group([target(curve)])),group([target(curve),target(curve)]),
      target(group([["box",199,1,2,2,"blue"]],2)),target(polygon(2)),
      ...[0,-1,["/",1,0],["/",0,0]].map(scale=>target(group([curve],scale))),
      ["target","seam","  ",curve],target(["curve",[1,2],[3,4],[5,6],"url(#id)"]),
    ])assert.throws(()=>compile(part),JSON.stringify(part));
  });
  test(format+" one formula budget covers all nested coordinates and branches",()=>{
    // 4 transform terms plus 42 curves at 12 terms each and a 4-term box.
    const p=[["+",0,1],0],arc=["curve",p,p,p,"ink"];
    const parts=Array(42).fill(arc);
    const box=(x:unknown)=>["box",x,0,1,1,"blue"];
    assert.doesNotThrow(()=>compile(target(group([...parts,box(0)]))));
    assert.throws(()=>compile(target(group([...parts,box(["abs",0])]))),/size limit/);
    const deep=Array.from({length:17}).reduce<unknown>(x=>["abs",x],1);
    assert.throws(()=>compile(target(group([["polygon",[[0,0],[1,0],[0,deep]],"ink"]]))),/size limit/);
  });
  test(format+" nested read-only graphics track external inputs and reject hidden interaction",()=>{
    function picture(part:unknown){
      const components=[
        {id:"root",component:"Column",children:["angle","drawing"]},
        {id:"angle",component:"Slider",label:"Turn",min:0,max:90,value:{"@path":"/a"}},
        {id:"drawing",component:"Drawing",width:100,height:100,parts:[part]},
      ];
      const source=format==="native"?JSON.stringify([{version:"1.0",createSurface:{surfaceId:"inline",components,dataModel:{a:0}}}]):
        '$a=0\nColumn([Slider("Turn",$a,0,90),Drawing(100,100,['+JSON.stringify(part).replaceAll('{"@input":"/a"}',"$a")+'])])';
      return applyProgram(undefined,source,format==="OpenUI"?undefined:"inline");
    }
    const angle={"@input":"/a"};
    const program=picture(["group",[20,20],angle,1,[
      ["polygon",[[0,0],[20,0],[0,["+",angle,5]]],"blue"],["curve",[0,0],[angle,5],[20,30],"accent"],
    ]]);
    const changed=changeValue(program,project(program).components[1].id,"value",90);
    const cs=project(persist(changed)).components;
    const groupLayer=(linkedDisplay(cs[2],new Map(cs.map(c=>[c.id,c])))!.props.layers as Layers)[0];
    assert.equal(groupLayer.kind,"group");
    assert.equal(groupLayer.svg.transform,"matrix(0 1 -1 0 40 0)");
    const [patch,line]=groupLayer.parts;
    assert.equal(patch.kind,"polygon");
    assert.equal(patch.svg.points,"0,0 20,0 0,95");
    assert.equal(line.kind,"curve");
    assert.equal(line.svg.d,"M 0 0 Q 90 5 20 30");
    for(const part of [group([target(curve)]),target(["handle",1,2,"x","X"]),group([["handle",1,2,"x","X"]])])
      assert.throws(()=>picture(part));
  });
}

test("native fallback uses the projected transform and keeps text inert",async t=>{
  const {Drawing}=loadClient({}, {Platform:{OS:"android"},View:"View",Text:"Text"},()=>{})("./client/drawing");
  const source='Drawing(100,100,[["group",[5,5],90,2,[["curve",[1,2],[3,4],[5,6],"ink"],["text",5,5,"</text><image href=bad>"]]]])';
  const component=linkedDisplay(project(applyProgram(undefined,source)).components[0],new Map());
  const env=globalThis as typeof globalThis & {IS_REACT_ACT_ENVIRONMENT?:boolean};
  const before=env.IS_REACT_ACT_ENVIRONMENT;
  env.IS_REACT_ACT_ENVIRONMENT=true;
  let tree:ReturnType<typeof renderer.create>;
  t.after(async()=>{
    if(tree)await act(async()=>tree.unmount());
    if(before===undefined)delete env.IS_REACT_ACT_ENVIRONMENT;
    else env.IS_REACT_ACT_ENVIRONMENT=before;
  });
  await act(async()=>{tree=renderer.create(createElement(Drawing,{component,colors}));});
  await act(async()=>tree.root.findByProps({testID:"iui-drawing"}).props.onLayout({nativeEvent:{layout:{width:200}}}));
  const {html}=tree.root.findByType("HtmlFrame").props;
  assert.match(html,/transform="matrix\(0 2 -2 0 15 -5\)"/);
  assert.match(html,/d="M 1 2 Q 3 4 5 6"/);
  assert.match(html,/&lt;\/text&gt;&lt;image href=bad&gt;/);
  assert.doesNotMatch(html,/<image|<script/);
});

test("discoverable drawing contracts do not leak disabled interactions",()=>{
  for(const inline of [true,false]){
    const hint=buildHint(inline);
    assert.match(hint,/Drawing\(.*polygon\(.*curve\(.*group\(.*target\(.*x\/y\/xy\(/);
    const example=catalogHelp("charts").match(/^Scene\("Move".+$/m)![0];
    for(const surface of [undefined,"work"]){
      const view=project(applyProgram(undefined,example,surface)).components[1];
      assert.equal(view.type,"Drawing");
      assert.deepEqual(view.props.parts,[["handle","@x",5,"x","X"]]);
    }
    assert.doesNotMatch(buildHint(inline,true,["Drawing"]),/Drawing\(|"handle"|target\(|x\/y\/xy\(/);
    assert.doesNotMatch(buildHint(inline,true,["Scene"]),/"handle"|target\(|x\/y\/xy\(/);
  }
  assert.match(catalogHelp("charts"),/Drawing\(/);
  assert.doesNotMatch(catalogHelp("full",undefined,["Drawing"]),/\bDrawing\b/);
});
