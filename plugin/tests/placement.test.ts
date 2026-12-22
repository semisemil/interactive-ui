import assert from "node:assert/strict";
import test from "node:test";
import {editingBasis} from "../client/edit-state.ts";
import {projectInline} from "../server/inline.ts";
import {applyAgentChange, editSurface, moveHistory} from "../server/surface-changes.ts";
import {copySurface, view} from "../server/surface-record.ts";
import {adjustSpan, packing, place, separation, spanMotion, type Part, type Span} from "../shared/placement.ts";
import {applyProgram, changeValue, persist, project} from "../shared/engine.ts";
import type {Json,EditInput,SurfaceView} from "../shared/surface.ts";
import {act,createElement as h} from "react";
import {loadClient,renderer} from "./render-client.ts";

const board=`$items=[["a","A","I"],["b","B","II"],["c","C","I"]]
Kanban("Placement",["I","II","III"],$items,{axis:true,filter:true,order:true,sizes:{a:0.1,b:0.4,c:0.2},limit:0.3,unit:"m"})`;
const recording=`$s=[["a","First",2,6],["b","Second",5,9]]
Track("Intervals",0,12,{step:1,unit:"s"},$s)`;
const crop=`$origin=[3,5]
Grid("Print",$origin,8,12,{window:[3,4],marks:[[3,5],[5,8]]})`;

test("insertion is relative to the destination after removal, not the unfiltered global index",()=>{
  const items=[{id:"s",text:"Small",status:"A"},{id:"x",text:"Other",status:"B"},
    {id:"m",text:"Medium",status:"A"},{id:"l",text:"Large",status:"A"}];
  assert.equal(place(items,"s",{kind:"before",id:"m"}),items);
  assert.equal(place(items,"m",{kind:"after",id:"s"}),items);
  assert.equal(place(items,"x",{kind:"end",column:"B"}),items);
  const order=(list:Part[])=>list.filter(it=>it.status==="A").map(it=>it.id);
  assert.deepEqual(order(place(items,"s",{kind:"after",id:"m"})),["m","s","l"]);
  assert.deepEqual(order(place(items,"l",{kind:"before",id:"s"})),["l","s","m"]);
  assert.deepEqual(order(place(items,"x",{kind:"before",id:"l"})),["s","m","x","l"]);
  assert.deepEqual(order(place(items,"s",{kind:"swap",id:"l"})),["l","m","s"]);
  const empty=place(items,"m",{kind:"end",column:"C"});
  assert.equal(empty.at(-1)?.status,"C");
  assert.deepEqual(order(items),["s","m","l"]);
});

test("moving both ends and adjusting just the start preserve timing and classify overlap at the actual coordinates",()=>{
  const first:Span=["v","Voice",2,6], initial:Span=["e","Effect",5,9];
  const shift=(span:Span)=>adjustSpan(span,"move",1,0,12)!;
  const touch=shift(initial),gap=shift(touch),final=adjustSpan(gap,"start",-2,0,12)!;
  assert.deepEqual([initial,touch,gap,final].map(row=>separation(first,row)),[
    {gap:-1,from:5,to:6},{gap:0,from:6,to:6},{gap:1,from:6,to:7},{gap:-1,from:5,to:6},
  ]);
  assert.deepEqual(separation(gap,first),{gap:1,from:6,to:7});
  assert.deepEqual(final,["e","Effect",5,11]);
  assert.equal(adjustSpan(gap,"end",2,0,12),undefined);
  assert.equal(adjustSpan(gap,"start",4,0,12),undefined);
  assert.deepEqual(adjustSpan(["h","H",-0.1,0.2],"move",0.1,-0.5,0.3),["h","H",0,0.3]);
});

test("dragging snaps to the axis step, stops on its last tick and cannot cross the fixed endpoint",()=>{
  // The axis covers 1.05 seconds, but the final step ends at 1 second.
  const sample:Span=["s","Cue",0.2,0.5];
  const drag=(part:"start"|"end"|"move",seconds:number)=>spanMotion(sample,part,0,1.05,0.1).at(seconds/1.05).slice(2);
  assert.deepEqual(drag("move",0.049),[0.2,0.5]);
  assert.deepEqual(drag("move",0.051),[0.3,0.6]);
  assert.deepEqual(drag("move",-1),[0,0.3]);
  assert.deepEqual(drag("move",1),[0.7,1]);
  assert.deepEqual(drag("start",1),[0.4,0.5]);
  assert.deepEqual(drag("end",-1),[0.2,0.3]);
  assert.deepEqual(drag("end",1),[0.2,1]);
  assert.deepEqual(spanMotion(["s","Cue",-0.1,0.2],"move",-0.5,0.3,0.1).at(-0.25),["s","Cue",-0.3,0]);
  assert.deepEqual(sample,["s","Cue",0.2,0.5]);
});

for(const protocol of ["openui","a2ui"] as const){
  const compile=(source:string)=>applyProgram(undefined,source,protocol==="a2ui"?"panel":undefined);

  for(const axis of [false,true])test(protocol+" repeated labels use column positions (axis "+axis+")",()=>{
    const source=board.replace("axis:true","axis:"+axis).replaceAll(/"[ABC]"/g,'"Panel"');
    const {components,dataModel}=projectInline({source,protocol});
    const pane=copySurface({agentId:"a",source,dataModel,operationId:"copy"},"p",protocol);
    const [a,x,b]=components[0].props.items as Part[];
    editSurface(pane,view(pane).components,{componentId:"root",prop:"items",value:[b,x,a],
      agentId:"a",surfaceId:"p",operationId:"swap",expectedRevision:1});
    const {diffs}=view(pane).history!.entries[0];
    assert.deepEqual(diffs,[{componentId:"root",label:"[a] Panel",before:"#1",after:"#2"}]);
  });

  test(protocol+" packing is opt-in, exact at the limit and allows overflow without losing any other amount",()=>{
    const start=project(compile(board)).components[0];
    const rows=start.props.items as Part[];
    assert.deepEqual(start.props.totals,[0.3,0.4,0]);
    assert.deepEqual(start.props.ranges,{a:[0,0.1],b:[0,0.4],c:[0.1,0.3]});
    const update=place(rows,"b",{kind:"swap",id:"a"});
    const packed=packing(["I","II","III"],update,{a:0.1,b:0.4,c:0.2});
    assert.deepEqual(packed,{totals:[0.6,0.1,0],ranges:{a:[0,0.1],b:[0,0.4],c:[0.4,0.6]}});
    const plain=project(compile(board.replace("axis:true,","").replace("b:0.4","b:0"))).components[0];
    assert.deepEqual(plain.props.totals,[0.3,0,0]);
    assert.ok(!Object.hasOwn(plain.props.quick as object,"axis"));
    for(const source of [board.replace("b:0.4","b:0"),board.replace("limit:0.3,",""),board.replace("c:0.2","d:1")])
      assert.throws(()=>compile(source));
  });

  test(protocol+" a proposed edit belongs to its binding, scale and current field, not to the lifted window title",()=>{
    const component=(source:string)=>project(compile(source)).components[0];
    const start=component(recording),basis=editingBasis(start);
    assert.equal(editingBasis(component(recording.replace("Intervals",""))),basis);
    for(const source of [recording.replace("5,9","6,10"),recording.replace("step:1","step:0.5"),
      recording.replaceAll("$s","$t"),recording.replace("0,12","-1,12")])assert.notEqual(editingBasis(component(source)),basis);
    assert.notEqual(editingBasis(component(board)),editingBasis(component(board.replace("limit:0.3","limit:0.5"))));
  });

  test(protocol+" Track adds a binding only for independently editable spans; endpoints and IDs are checked again on edits",()=>{
    for(const mark of ["{at:2}","{from:1,to:2}"]){
      const plain=compile('Track("Read",0,3,'+mark+')');
      assert.deepEqual(project(plain).components[0].editable,[]);
      assert.throws(()=>changeValue(plain,"root","mark",{at:1}));
    }
    const editable=compile(recording);
    assert.deepEqual(project(editable).components[0].editable,["spans"]);
    for(const row of [["q","Second",5,9],["b","Replaced",5,9],["b","Second",7,7],["b","Second",7,13],["b","Second",3.5,9]])
      assert.throws(()=>changeValue(editable,"root","spans",[["a","First",2,6],row]));
    assert.throws(()=>changeValue(editable,"root","spans",[["a","First",2,6]]));
    for(const source of [
      recording.replace('"First"','"    "'),recording.replace('["b",','["a",'),recording.replace(",$s)"," )"),
      recording.replace("step:1,unit:\"s\"","from:1,to:3"),recording.replace("step:1","step:0"),
      recording.replace('Track(', 'Play("P",{v:1},[{v:2}],[Track(')+'])',
      '$on=true\n'+recording.replace('Track(', 'Column([Checkbox("On",$on),Reveal($on,true,[Track(')+'])])',
    ])assert.throws(()=>compile(source),source);
    const decimal=compile('$s=[["i","Item",0.1,0.2]]\nTrack("Time",0,0.3,{step:0.1},$s)');
    assert.deepEqual(project(changeValue(decimal,"root","spans",[["i","Item",0.2,0.3]])).components[0].props.spans,[["i","Item",0.2,0.3]]);
  });

  for(const [kind,source,prop,value] of [
    ["Board",board,"items",[{id:"b",text:"B",status:"I"},{id:"a",text:"A",status:"II"},{id:"c",text:"C",status:"I"}]],
    ["Track",recording,"spans",[["a","First",2,6],["b","Second",5,11]]],
    ["Grid",crop,"value",[3,6]],
  ] as [string,string,string,Json][])test(protocol+" "+kind+" chat → copy → edit → resume → undo/redo → unrelated model change",()=>{
    const start=projectInline({source,protocol}), id=start.components[0].id;
    const original=start.components[0].props[prop];
    const edit={componentId:id,prop,value};
    const inline=projectInline({source,protocol,dataModel:start.dataModel,edit});
    const saved=projectInline({source,protocol,dataModel:inline.dataModel});
    assert.deepEqual(saved.components[0].props[prop],value);
    const copy=copySurface({agentId:"owner",operationId:"copy",source,dataModel:inline.dataModel},"panel",protocol);
    const read=()=>view(copy).components[0].props;
    assert.deepEqual(read()[prop],value);
    assert.equal(copy.past.length,0);
    editSurface(copy,view(copy).components,{...edit,value:original,operationId:"change",agentId:"owner",surfaceId:"panel",expectedRevision:1});
    assert.equal(copy.past.length,1);
    const {diffs}=view(copy).history!.entries[0];
    if(kind==="Track")assert.deepEqual(diffs,[{componentId:id,label:"Second",before:"5–11",after:"5–9"}]);
    if(kind==="Board")assert.equal(diffs.length,2);
    assert.deepEqual(view(JSON.parse(JSON.stringify(copy))).components[0].props[prop],original);
    moveHistory(copy,"undo");
    assert.deepEqual(read()[prop],value);
    moveHistory(copy,"redo");
    assert.deepEqual(read()[prop],original);
    moveHistory(copy,"undo");
    applyAgentChange(copy,{operation:"update",operationId:"title",surfaceId:"panel",source:source.split("\n").at(-1)!.replace(/^[^(]+\("[^"]+"/,m=>m.slice(0,m.indexOf('"'))+'"Updated"')});
    assert.deepEqual(read()[prop],value);
    assert.deepEqual(project(persist(copy)).components[0].props[prop],value);
    if(kind==="Board")assert.deepEqual(read().totals,[0.6,0.1,0]);
    if(kind==="Grid")assert.deepEqual(read().transforms,{window:[3,4],marks:[[3,5],[5,8]]});
  });

  test(protocol+" the print window is one in-bounds origin; fixed marks never turn into selected cells",()=>{
    const program=compile(crop);
    for(const invalid of [[3,10],[6,0],[-2,3],[4.2,2],[[3,5]]])assert.throws(()=>changeValue(program,"root","value",invalid));
    for(const source of [crop.replace("[5,8]","[3,5]"),crop.replace("[5,8]","[5,13]"),crop.replace("})",'},"empty")'),
      crop.replace("[3,4]","[3,10]"),crop.replace("[3,5]","[[3,5]]")])assert.throws(()=>compile(source));
    assert.deepEqual(project(changeValue(program,"root","value",[6,9])).components[0].props.value,[6,9]);
  });
}

test("a queued placement rejects newer geometry; only unrelated concurrent changes may be retried",async t=>{
  const env=globalThis as typeof globalThis & {IS_REACT_ACT_ENVIRONMENT?:boolean};
  const prior=env.IS_REACT_ACT_ENVIRONMENT;
  env.IS_REACT_ACT_ENVIRONMENT=true;
  const initial=projectInline({source:board});
  const record=copySurface({agentId:"a",source:board,dataModel:initial.dataModel,operationId:"initial"},"p");
  const start=view(record);
  const basis=editingBasis(start.components[0]);
  const rows=start.components[0].props.items as Part[];
  const move={componentId:"root",prop:"items",value:place(rows,"a",{kind:"swap",id:"b"})};
  const next={...start,revision:2,components:projectInline({source:board.replace("limit:0.3","limit:0.35")}).components};
  const unrelated={...start,title:"Changed",revision:4};
  let update!:(e:{surface:SurfaceView})=>void, server=next;
  const writes:number[]=[];
  const rpc:Record<string,Function>={
    "surface.get":async()=>({ok:true,surface:server}),
    "surface.edit":async({expectedRevision}:EditInput)=>{
      writes.push(expectedRevision);
      return expectedRevision===server.revision
        ? {ok:true,surface:{...server,revision:expectedRevision+1,components:projectInline({source:board,edit:move}).components}}
        : {ok:false,error:"revision conflict",surface:server};
    }
  };
  const host={
    defineTranslations:()=>({}),usePaseo:()=>({}),useSettings:()=>({status:"ready",values:{}}),
    useTranslation:()=>({locale:"en"}),useRpc:({name}:{name:string})=>rpc[name],
    useSubscription:(_:unknown,__:unknown,receive:typeof update)=>{update=receive;return {status:"open"};},
  };
  const {useSurface}=loadClient(host,{Platform:{OS:"web"}},()=>{})("./client/surface-controller");
  let controller!:ReturnType<typeof import("../client/surface-controller.ts").useSurface>;
  function Probe(){controller=useSurface("h","a","p");return null;}
  let tree:ReturnType<typeof renderer.create>;
  t.after(async()=>{
    try{if(tree)await act(async()=>tree.unmount());}
    finally{if(prior===undefined)delete env.IS_REACT_ACT_ENVIRONMENT;else env.IS_REACT_ACT_ENVIRONMENT=prior;}
  });
  await act(async()=>{tree=renderer.create(h(Probe));});
  await act(async()=>{update({surface:start});});
  await act(async()=>{assert.equal(await controller.change(move,basis),false);});
  assert.deepEqual(writes,[1],"same rows, different limit: do not retry");
  assert.equal(controller.surface!.revision,2);
  await act(async()=>{assert.equal(await controller.change(move,basis),false);});
  assert.deepEqual(writes,[1],"the queued action already targets stale geometry");
  await act(async()=>{update({surface:{...start,revision:3}});});
  server=unrelated;
  await act(async()=>{assert.equal(await controller.change(move,basis),true);});
  assert.deepEqual(writes,[1,3,4],"a title change alone preserves the placement");
  assert.equal(controller.surface!.title,"Changed");
  assert.deepEqual(controller.surface!.components[0].props.items,move.value);
});
