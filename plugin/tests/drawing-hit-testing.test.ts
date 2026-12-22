import assert from "node:assert/strict";
import test from "node:test";
import {
  countDrawingItems,groupTransform,hitTargetAtPoint,hitTargetsAtPoint,inversePoint,
  pointInPolygon,projectDrawing,quadraticDistance,transformPoint,
  type DrawingPart,type Point,
} from "../shared/geometry.ts";

const drawing=(...parts:DrawingPart[])=>projectDrawing({width:160,height:150,parts});
test("inward ring border hits only painted radii, not the outer half of a centred stroke",()=>{
  const ring=drawing(["target","r","Ring",["ring",30,30,20,"ink"]]);
  const hits=[16.99,17,17.25,20,20.01,21.5].map(radius=>!!hitTargetAtPoint(ring,[30+radius,30],{strokeWidth:3}));
  assert.deepEqual(hits,[false,true,true,true,false,false]);
});
test("invisible zero-length lines and arrows cannot intercept a pick",()=>{
  const scene=drawing(["target","dot","Dot",["circle",30,30,5,"ink"]],
    ["target","l","Line",["line",30,30,30,30,"ink"]],["target","a","Arrow",["arrow",30,30,30,30,"ink"]]);
  assert.deepEqual(hitTargetsAtPoint(scene,[30,30]),[{target:"dot",name:"Dot"}]);
});
const close=(actual:number,expected:number,tolerance=1e-10)=>
  assert.ok(Math.abs(actual-expected)<=tolerance,`${actual} != ${expected}`);

function area(points:readonly Point[]) {
  return Math.abs(points.reduce((sum,[x,y],i)=>{
    const [u,v]=points[(i+1)%points.length];
    return sum+x*v-y*u;
  },0))/2;
}

test("90 degrees about (80,50) at 2x: exact outline, area, satellite and old/new hit probes",()=>{
  const polygon:Point[]=[[90,50],[120,50],[120,60],[100,60],[96,80],[90,80]];
  const place=(angle:number,scale:number)=>drawing(["target","part","Cut piece",["group",[80,50],angle,scale,[
    ["polygon",polygon,"blue"],["circle",115,75,3,"red"],
  ]]]);
  const before=place(0,1),after=place(90,2),group=after.layers[0];
  assert.equal(group.kind,"group");
  assert.equal(group.svg.transform,"matrix(0 2 -2 0 180 -110)");
  const [body,dot]=group.parts;
  assert.equal(body.kind,"polygon");
  assert.equal(dot.kind,"circle");
  const outline=body.points.map(p=>transformPoint(group,p));
  assert.deepEqual(outline,[[80,70],[80,130],[60,130],[60,90],[20,82],[20,70]]);
  assert.equal(area(polygon),460);
  assert.equal(area(outline),1840);
  assert.deepEqual(transformPoint(group,[dot.x,dot.y]),[30,120]);
  assert.equal(dot.radius*group.scale,6);
  for(const [x,y,oldHit,newHit] of [
    [110,55,true,false],[70,110,false,true],
    [110,70,false,false],[40,110,false,false],
    [98,70,true,false],[40,86,false,true],
    [115,75,true,false],[30,120,false,true],[36,120,false,true],[36.001,120,false,false],
  ] as const){
    assert.equal(hitTargetAtPoint(before,[x,y])?.target,oldHit?"part":undefined,`before (${x},${y})`);
    assert.equal(hitTargetAtPoint(after,[x,y])?.target,newHit?"part":undefined,`after (${x},${y})`);
  }
  assert.deepEqual(JSON.parse(JSON.stringify(after)),place(90,2));
  assert.deepEqual(before,place(0,1));
});

test("even-odd crossing retains both lobes of a zero signed area bow-tie",()=>{
  const bow:Point[]=[[0,0],[20,20],[0,20],[20,0]];
  assert.equal(area(bow),0);
  for(const p of [[10,4],[10,16],[10,10],[18,18],[10,0]] as const)assert.ok(pointInPolygon(bow,p));
  for(const p of [[4,10],[16,10],[10,-1]] as const)assert.ok(!pointInPolygon(bow,p));
  // A twice-wound square is inside by nonzero winding, outside by parity.
  const square:Point[]=[[0,0],[10,0],[10,10],[0,10]];
  assert.equal(pointInPolygon([...square,...square],[5,5]),false);
});

test("concavities, implicit closing edge, horizontal ray at a vertex and duplicates",()=>{
  const u:Point[]=[[0,0],[3,0],[3,6],[3,6],[7,6],[7,0],[10,0],[10,10],[0,10]];
  for(const p of [[1,6],[9,6],[5,8],[3,6],[5,6],[0,3],[0,0]] as const)assert.ok(pointInPolygon(u,p));
  assert.equal(pointInPolygon(u,[5,3]),false);
  const l:Point[]=[[0,0],[12,0],[12,4],[4,4],[4,12],[0,12]];
  assert.equal(pointInPolygon(l,[11,11]),false);
  assert.equal(pointInPolygon(l,[3,11]),true);
  assert.equal(pointInPolygon(l,[4,8]),true);
  assert.equal(pointInPolygon(l,[-4.9e-8,6],2),true);
  assert.equal(pointInPolygon(l,[-5.1e-8,6],2),false);
  assert.equal(pointInPolygon(l,[-1e-7,6],1),true);
});

test("collapsed and collinear polygons paint no area, even on a repeated vertex",()=>{
  assert.throws(()=>drawing(["polygon",[[0,0],[1,1]],"red"]),/three/);
  assert.equal(pointInPolygon([[1,2],[1,2],[1,2]],[1,2]),false);
  const edge:Point[]=[[0,0],[0,0],[5,5],[10,10],[5,5]];
  assert.equal(pointInPolygon(edge,[5,5]),false);
  assert.equal(pointInPolygon(edge,[1,9]),false);
});

test("curve projection and hits move with the evaluated control rather than its bounding box",()=>{
  const arch=(y:number)=>projectDrawing<number|string>({
    width:160,height:150,parts:[["target","arch","Arch",["curve",[20,100],[80,"@height"],[140,100],"accent"]]],
  },value=>value==="@height"?y:Number(value));
  const before=arch(0),after=arch(40),layer=before.layers[0];
  assert.equal(layer.kind,"curve");
  assert.deepEqual(layer.svg,{d:"M 20 100 Q 80 0 140 100",fill:"none",strokeLinecap:"round"});
  assert.equal(hitTargetAtPoint(before,[80,50])?.target,"arch");
  assert.equal(hitTargetAtPoint(before,[80,0]),undefined);
  assert.equal(hitTargetAtPoint(before,[80,70]),undefined);
  assert.equal(hitTargetAtPoint(after,[80,70])?.target,"arch");
  assert.equal(hitTargetAtPoint(after,[80,50]),undefined);
  assert.equal(hitTargetAtPoint(after,[80,40]),undefined);
});

test("normal offsets at t=1/8 distinguish both sides of the CSS-adjusted stroke radius",()=>{
  const arch=drawing(["target","a","Arch",["curve",[20,100],[80,0],[140,100],"red"]]);
  // At (35,78.125) the tangent is (120,-150). Offset along the exterior normal (-5,-4).
  const offset=(d:number):Point=>[35-5*d/Math.sqrt(41),78.125-4*d/Math.sqrt(41)];
  for(const delta of [-1e-8,1e-8]){
    const q=offset(1.1+delta);
    close(quadraticDistance([20,100],[80,0],[140,100],q),1.1+delta);
    assert.equal(!!hitTargetAtPoint(arch,q,{cssScale:5,strokeWidth:2}),delta<0);
  }
  // Round end caps rather than extension of the infinite tangent.
  assert.ok(hitTargetAtPoint(arch,[19,101]));
  assert.equal(hitTargetAtPoint(arch,[18,102]),undefined);
});

test("three stationary points: either exterior minimum can be the global one",()=>{
  // x=2t-1, y=x^2. For q=(3/32,1) the nearer normal meets x=3/4, y=9/16.
  const distance=(q:Point)=>quadraticDistance([-1,1],[0,-1],[1,1],q);
  close(distance([3/32,1]),Math.sqrt(637)/32);
  close(distance([-3/32,1]),Math.sqrt(637)/32);
  close(distance([0,0.75]),Math.SQRT1_2);
  close(distance([0,0.5]),0.5); // triple stationary root
});

test("linear, reversing collinear and single-point quadratics include endpoints",()=>{
  close(quadraticDistance([0,0],[5,0],[10,0],[3,4]),4);
  close(quadraticDistance([0,0],[5,0],[10,0],[13,4]),5);
  close(quadraticDistance([0,0],[10,0],[0,0],[8,4]),5);
  close(quadraticDistance([1,0],[-1,0],[1,0],[0,3]),3);
  close(quadraticDistance([3,4],[3,4],[3,4],[0,0]),5);
  const dot=drawing(["target","point","Point",["curve",[7,8],[7,8],[7,8],"blue"]]);
  assert.ok(hitTargetAtPoint(dot,[8.5,8]));
  assert.equal(hitTargetAtPoint(dot,[8.5001,8]),undefined);
});

test("nearest visible curve point can be a clip intersection, including tangent-only visibility",()=>{
  // x=t^2-1/4, y=20+10t+10t^2 enters at (0,27.5). The closest unconstrained end is invisible.
  const curve=["curve",[-0.25,20],[-0.25,25],[0.75,40],"blue"] as const;
  const scene=drawing(["target","edge","Edge",curve]);
  const q=[0.1,20] as const;
  close(quadraticDistance(curve[1],curve[2],curve[3],q,scene),Math.hypot(0.1,7.5));
  assert.equal(hitTargetAtPoint(scene,q),undefined);
  assert.equal(hitTargetAtPoint(scene,[-0.01,27.5]),undefined);
  assert.ok(hitTargetAtPoint(scene,[0.1,26.1]));
  assert.equal(quadraticDistance([-1,0],[-1,20],[-1,40],[0,20],scene),Infinity);
  close(quadraticDistance([-1,0],[1,20],[-1,40],[0.25,20],scene),0.25);
  // A clipped-out middle leaves two visible pieces. The nearer one must not be discarded.
  close(quadraticDistance([0,3],[8,-5],[16,3],[10,0],scene),2);
});

test("clipping uses world coordinates even for a rotated and scaled stroke",()=>{
  const scene=drawing(["target","seam","Seam",["group",[20,20],90,2,[
    ["curve",[20,30.125],[22.5,30.125],[30,29.625],"accent"],
  ]]]);
  assert.equal(hitTargetAtPoint(scene,[0.1,20]),undefined);
  assert.equal(hitTargetAtPoint(scene,[-0.1,27.5]),undefined);
  assert.ok(hitTargetAtPoint(scene,[0,27.5]));
  const line=drawing(["target","stitch","Stitch",["group",[0,0],90,2,[
    ["curve",[5,-10],[10,-10],[15,-10],"accent"],
  ]]]);
  assert.ok(hitTargetAtPoint(line,[22.25,20],{cssScale:2}));
  assert.equal(hitTargetAtPoint(line,[22.25001,20],{cssScale:2}),undefined);
});

test("quadrants are exact including negative and multi-turn angles; arbitrary inverses round-trip",()=>{
  assert.deepEqual(groupTransform([10,20],-30,2),groupTransform([10,20],330,2));
  for(const [angle,x,y] of [[0,13,21],[90,9,23],[180,7,19],[270,11,17],[-90,11,17],[810,9,23],[-720,13,21]]){
    const transform=groupTransform([10,20],angle,1);
    assert.deepEqual(transformPoint(transform,[13,21]),[x,y]);
    assert.deepEqual(inversePoint(transform,[x,y]),[13,21]);
  }
  for(const degrees of [-725.25,-30,13,142.6,359.9,12345]){
    for(const scale of [0.125,0.8,1,2.5,7]){
      const t=groupTransform([19.5,41],degrees,scale);
      const [x,y]=transformPoint(t,[45,13]),[u,v]=inversePoint(t,[x,y]);
      close(u,45);close(v,13);
      close(Math.hypot(x-19.5,y-41),scale*Math.hypot(25.5,-28));
    }
  }
});

test("invalid numeric input, non-invertible transformations and out-of-range output fail closed",()=>{
  for(const scale of [0,-1,NaN,Infinity,Number.MIN_VALUE,Number.MAX_VALUE]){
    assert.throws(()=>drawing(["group",[0,0],0,scale,[["circle",2,3,4,"red"]]]));
  }
  for(const n of [NaN,Infinity,-Infinity]){
    assert.throws(()=>groupTransform([n,0],10,1));
    assert.throws(()=>groupTransform([0,0],n,1));
    assert.throws(()=>drawing(["curve",[0,0],[1,n],[2,2],"blue"]));
    assert.throws(()=>drawing(["polygon",[[0,0],[n,1],[1,0]],"ink"]));
  }
  assert.doesNotThrow(()=>drawing(["group",[0,0],90,2,[["circle",320,0,2,"green"]]]));
  assert.throws(()=>drawing(["group",[0,0],90,2,[["circle",320.01,0,2,"green"]]]),/coordinate/);
  assert.throws(()=>drawing(["group",[0,0],0,2,[["box",300,0,21,1,"purple"]]]),/coordinate/);
  assert.throws(()=>drawing(["group",[0,0],0,2,[["curve",[1,2],[321,2],[2,2],"red"]]]),/coordinate/);
  assert.throws(()=>drawing(["group",[0,0],0,0.5,[["polygon",[[0,0],[640.1,0],[0,1]],"red"]]]),/coordinate/);
});

test("runtime rejects nested groups, grouped handles and two targets on any child",()=>{
  const box=["box",1,1,2,2,"red"] as const;
  for(const part of [
    ["group",[0,0],30,1,[["group",[0,0],0,1,[box]]]],
    ["group",[0,0],30,1,[["handle",1,1,"x","Move"]]],
    ["group",[0,0],30,1,[["target","inner","Move",["handle",1,1,"x","Move"]]]],
    ["target","outer","Outer",["target","inner","Inner",box]],
    ["target","outer","Outer",["group",[0,0],0,1,[["target","inner","Inner",box]]]],
  ])assert.throws(()=>drawing(part as unknown as DrawingPart),/group|target/);
});

test("SVG projection is closed over validated numeric coordinates and existing paint names",()=>{
  const polygon=drawing(["polygon",[[0,1],[2,3],[-4,5.5]],"#A1b2C3"]).layers[0];
  assert.equal(polygon.kind,"polygon");
  assert.deepEqual(polygon.svg,{points:"0,1 2,3 -4,5.5",fillRule:"evenodd"});
  for(const raw of ["<svg/>","M 0 1 Q 2 3 4 5","url(#filter)","fill: red","red;stroke:blue"]){
    assert.throws(()=>drawing(["polygon",[[0,0],[1,0],[0,1]],raw]),/paint/);
    assert.throws(()=>drawing(["curve",[0,0],[1,1],[2,2],raw]),/paint/);
    assert.throws(()=>drawing(["curve",[0,0],[raw as unknown as number,1],[2,2],"ink"]),/number/);
    assert.throws(()=>drawing(["curve",[0,0],[1,1],[2,2],"ink",raw] as unknown as DrawingPart),/part/);
    assert.throws(()=>drawing([raw,0,0,1,1,"blue"] as unknown as DrawingPart));
  }
});

test("viewport edges are inclusive; outside probes never hit clipped fills",()=>{
  const picture=drawing(
    ["target","patch","Patch",["polygon",[[-10,-10],[90,-10],[90,80],[-10,80]],"blue"]],
    ["target","dot","Dot",["circle",159,149,20,"red"]],
  );
  assert.equal(hitTargetAtPoint(picture,[0,0])?.target,"patch");
  assert.equal(hitTargetAtPoint(picture,[160,150])?.target,"dot");
  for(const p of [[-0.01,4],[10,-1],[161,146],[154,151]] as const)assert.deepEqual(hitTargetsAtPoint(picture,p),[]);
});

test("topmost first, underlying names remain available, group union counts once and has a gap",()=>{
  const picture=drawing(
    ["target","bottom","Back",["box",0,0,100,100,"paper"]],
    ["target","middle","Cutouts",["group",[50,50],90,1,[
      ["circle",30,50,5,"blue"],["circle",31,50,4,"red"],["circle",70,50,5,"blue"],
    ]]],
    ["group",[50,50],180,1,[
      ["target","top","Front",["circle",50,70,4,"purple"]],
      ["target","tip","Tip",["box",49,69,2,2,"ink"]],
    ]],
  );
  const expected=[
    {target:"tip",name:"Tip"},{target:"top",name:"Front"},
    {target:"middle",name:"Cutouts"},{target:"bottom",name:"Back"},
  ];
  assert.deepEqual(hitTargetAtPoint(picture,[50,30]),expected[0]);
  assert.deepEqual(hitTargetsAtPoint(picture,[50,30]),expected);
  assert.deepEqual(hitTargetsAtPoint(picture,[50,50]),expected.slice(3));
  assert.deepEqual(hitTargetsAtPoint(picture,[50,70]),expected.slice(2));
});

test("old primitive fields survive projection; decoration hits use measured local coordinates",()=>{
  const scene=drawing(
    ["target","g","Label",["group",[0,0],90,1,[["text",10,-20,"A"]]]],
    ["target","line","Line",["line",10,20,30,20,"ink"]],
    ["target","ring","Ring",["ring",40,20,10,"muted"]],
    ["target","arrow","Arrow",["arrow",10,50,50,50,"orange"]],
    ["target","handle","Move",["handle",5,5,"xy","Drag"]],
  );
  assert.deepEqual(scene.layers[4],{kind:"handle",x:5,y:5,axes:"xy",label:"Drag",target:"handle",name:"Move"});
  assert.deepEqual(hitTargetsAtPoint(scene,[20,20]),[{target:"line",name:"Line"}]);
  assert.equal(hitTargetAtPoint(scene,[40,20]),undefined);
  assert.equal(hitTargetAtPoint(scene,[50,20])?.target,"ring");
  assert.equal(hitTargetAtPoint(scene,[40,50])?.target,"arrow");
  const hitDecoration=(layer:{kind:string},[x,y]:Point)=>layer.kind==="text"&&x===10&&y===-20;
  assert.equal(hitTargetAtPoint(scene,[20,10],{hitDecoration})?.target,"g");
});

test("96/97 accounting across wrappers, sibling forests and polygon vertices; curve costs one",()=>{
  const curve=["curve",[1,2],[3,4],[5,6],"orange"] as const;
  const ordinary:DrawingPart[]=[
    ["circle",1,2,3,"paper"],["ring",1,2,3,"accent"],["box",1,2,3,4,"red"],["line",1,2,3,4,"ink"],
    ["arrow",1,2,3,4,"ink"],["text",1,2,"A"],["handle",1,2,"x","Handle"],curve,
  ];
  const full=Array.from({length:12},()=>ordinary).flat();
  const polygon=(n:number)=>["polygon",Array.from({length:n},(_,i):Point=>[i,i%2]),"ink"] as const;
  const wrapped=(n:number)=>["target","seam","Seam",["group",[0,0],0,1,[polygon(n)]]] as const;
  assert.equal(countDrawingItems([curve]),1);
  for(const [p96,p97] of [
    [full,[...full,curve]],
    [[polygon(95)],[polygon(96)]],
    [[wrapped(93)],[wrapped(94)]],
    [[wrapped(40),polygon(49),curve,curve,curve],[wrapped(40),polygon(50),curve,curve,curve]],
  ]){
    assert.equal(countDrawingItems(p96),96);
    assert.equal(countDrawingItems(p97),97);
    assert.doesNotThrow(()=>drawing(...p96));
    assert.throws(()=>drawing(...p97),/96/);
  }
});

test("textile cutting: notched seam allowance and three independently adjustable seam points",()=>{
  // A quarter turn about (60,60) maps the pattern to (y,120-x).
  const panel:Point[]=[[10,10],[70,10],[70,55],[44,55],[40,47],[36,55],[10,55]];
  const cut=(start:Point,control:Point,end:Point)=>drawing(
    ["group",[60,60],-90,1,[
      ["target","cloth","Seam allowance",["polygon",panel,"blue"]],
      ["target","seam","Cut line",["curve",start,control,end,"orange"]],
    ]],
  );
  const initial=cut([10,10],[40,-6],[70,10]),changed=cut([10,10],[40,6],[70,10]);
  assert.equal(area(panel),60*45-8*8/2);
  assert.equal(hitTargetAtPoint(initial,[52,80]),undefined); // notch
  assert.equal(hitTargetAtPoint(initial,[52,90])?.target,"cloth");
  assert.equal(hitTargetAtPoint(initial,[51,82])?.target,"cloth"); // notch slope
  assert.equal(hitTargetAtPoint(initial,[65,40]),undefined);
  assert.equal(hitTargetAtPoint(initial,[2,80])?.target,"seam");
  assert.equal(hitTargetAtPoint(initial,[8,80]),undefined);
  assert.equal(hitTargetAtPoint(changed,[8,80])?.target,"seam");
  assert.equal(hitTargetAtPoint(changed,[2,80]),undefined);
  const tailored=cut([10,6],[40,6],[70,2]);
  for(const p of [[6,110],[5,80],[2,50]] as const)assert.equal(hitTargetAtPoint(tailored,p)?.target,"seam");
  // The bounding rectangle fills the notch; a straight chord misses the curved cut.
  const baseline=drawing(["target","rect","Rectangle",["box",10,50,45,60,"blue"]],["target","chord","Chord",["line",10,110,10,50,"orange"]]);
  assert.equal(hitTargetAtPoint(baseline,[52,80])?.target,"rect");
  assert.equal(hitTargetAtPoint(baseline,[2,80]),undefined);
});
