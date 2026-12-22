import assert from "node:assert/strict";
import test, {type TestContext} from "node:test";
import {act,createElement as h,type ReactElement} from "react";
import {colors,loadClient,renderer} from "./render-client.ts";

const load=loadClient({useRpc:()=>undefined,defineTranslations:()=>({})},{
  View:"View",Text:"Text",TextInput:"TextInput",Pressable:"Pressable",Platform:{OS:"web"},
  useWindowDimensions:()=>({width:320,height:900}),
},()=>{});
const context={colors,ko:true,dirty:()=>{},anchor:()=>{},ask:async()=>true};

async function render(t:TestContext,element:ReactElement,createNodeMock?:()=>EventTarget){
  const env=globalThis as typeof globalThis & {IS_REACT_ACT_ENVIRONMENT?:boolean};
  const previous=env.IS_REACT_ACT_ENVIRONMENT;
  env.IS_REACT_ACT_ENVIRONMENT=true;
  let tree:ReturnType<typeof renderer.create>;
  t.after(async()=>{
    if(tree)await act(async()=>tree.unmount());
    if(previous===undefined)delete env.IS_REACT_ACT_ENVIRONMENT;
    else env.IS_REACT_ACT_ENVIRONMENT=previous;
  });
  await act(async()=>{tree=renderer.create(element,{createNodeMock});});
  const button=(name:string)=>tree.root.findAllByType("Pressable").find((node:any)=>node.props.accessibilityLabel===name);
  const press=(name:string)=>act(async()=>button(name).props.onPress());
  const view=(id:string)=>tree.root.findAllByType("View").find((node:any)=>node.props.testID===id);
  return {tree,view,press};
}

test("enabled drag targets keep mouse and touch pointerdown out of the pane without cancelling the responder",async t=>{
  const {DragArea}=load("./client/drag-area");
  const area=(disabled:boolean)=>h(DragArea,{disabled,onPreview(){},onCommit(){}});
  const node=new EventTarget();
  const {tree}=await render(t,area(false),()=>node);
  for(const disabled of [false,true]){
    if(disabled)await act(async()=>tree.update(area(true)));
    for(const pointerType of ["touch","mouse"]){
      const event=Object.assign(new Event("pointerdown",{bubbles:true,cancelable:true}),{pointerType});
      node.dispatchEvent(event);
      assert.equal(event.cancelBubble,!disabled,pointerType);
      assert.equal(event.defaultPrevented,false);
    }
  }
});

test("slider keyboard input stays on its decimal grid including the last legal step",async t=>{
  const {FieldControl}=load("./client/field-controls");
  const field={type:"slider",label:"가격",min:0.1,max:3.75,step:0.1,options:[]};
  const changes:number[]=[];
  const {tree}=await render(t,h(FieldControl,{field,colors,value:1.2,disabled:false,onChange:(value:number)=>changes.push(value)}));
  const slider=tree.root.findAllByType("View").find((node:any)=>node.props.accessibilityLabel==="가격");
  assert.equal(slider.props.tabIndex,0);
  assert.equal(slider.props["aria-valuemax"],3.7);
  for(const key of ["ArrowLeft","ArrowDown","ArrowUp","ArrowRight","PageDown","PageUp","End","Home","Tab"]){
    let consumed=false;
    slider.props.onKeyDown({key,preventDefault(){consumed=true;}});
    assert.equal(consumed,key!=="Tab");
  }
  assert.deepEqual(changes,[1.1,1.1,1.3,1.3,0.2,2.2,3.7,0.1]);
});

test("nodes with identical labels never share an open question",async t=>{
  const {Diagram}=load("./client/diagram");
  const nodes=["a","b","c"].map((id,i)=>({id,text:"정류장",detail:["출발","도착","   "][i]}));
  const component={props:{title:"노선",nodes,edges:[{from:"a",to:"b"},{from:"b",to:"c"}]}};
  const {tree,press}=await render(t,h(Diagram,{context,component}));
  const editors=()=>tree.root.findAllByType("TextInput");
  const counts=()=>tree.root.findAllByType("Text").map((node:any)=>node.props.children)
    .filter((text:unknown)=>typeof text==="string"&&text.startsWith("연결 "));
  await press("단계별 보기");
  assert.deepEqual(counts(),["연결 1개"]);
  await press("이 항목에 질문");
  await act(async()=>editors()[0].props.onChangeText("출발지 비공개 초안"));
  await press("다음 단계");
  assert.equal(editors().length,0);
  assert.deepEqual(counts(),["연결 2개"]);
  await press("이 항목에 질문");
  assert.doesNotMatch(editors()[0].props.value,/비공개/);
  await press("다음 단계");
  assert.equal(editors().length,0);
  assert.deepEqual(counts(),[]);
});

test("a short clip exposes both true endpoints and the middle at either ruler edge",async t=>{
  const {Intervals}=load("./client/intervals");
  const component={type:"Track",editable:["spans"],props:{title:"편집",min:0,max:12,mark:{step:1},
    spans:[["a","처음",0,1],["b","마지막",11,12]]}};
  const {view}=await render(t,h(Intervals,{component,context}));
  await act(async()=>view("iui-intervals").props.onLayout({nativeEvent:{layout:{width:288}}}));
  const rulerWidth=view("iui-ruler").props.children[0].props.style.width;
  const gutter=(288-rulerWidth)/2,unit=rulerWidth/12;
  for(const [id,,from] of component.props.spans){
    const left=gutter+Number(from)*unit;
    const handles=["start","block","end"].map(part=>view("iui-"+part+"-"+id).props.style[0]);
    for(const region of handles)assert.ok(region.width>=24);
    const hit=(x:number)=>handles.filter(region=>x>=region.left&&x<region.left+region.width)
      .sort((a,b)=>b.zIndex-a.zIndex)[0];
    assert.equal(hit(left+2),handles[0],"start grip missed the actual clip");
    assert.equal(hit(left+unit/2),handles[1],"trim target obscured the middle");
    assert.equal(hit(left+unit-2),handles[2],"end grip missed the actual clip");
  }
});

test("choosing a speed from a menu opened before a tick preserves that tick",async t=>{
  t.mock.timers.enable({apis:["setTimeout"]});
  const {Player}=load("./client/play");
  const component={id:"movie",props:{title:"재생",initial:{n:0},next:[["<","@n",10],{n:["+","@n",1]}],playback:{}}};
  const {tree,press}=await render(t,h(Player,{component,context}));
  const step=()=>tree.root.findAllByType("View").find((node:any)=>node.props.accessibilityLabel==="단계").props["aria-valuenow"];
  const wait=(ms:number)=>act(async()=>{t.mock.timers.tick(ms);});
  await press("재생");
  const select=tree.root.findByType("Select").props.onValueChange;
  await wait(1000);
  assert.equal(step(),2);
  await act(async()=>select({value:"5"}));
  assert.equal(step(),2);
  await wait(199);
  assert.equal(step(),2);
  await wait(1);
  assert.equal(step(),3);
  await press("일시정지");
  await wait(500);
  assert.equal(step(),3);
});
