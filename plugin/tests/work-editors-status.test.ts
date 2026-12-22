import assert from "node:assert/strict";
import test from "node:test";
import {act,createElement} from "react";
import {applyProgram,project} from "../shared/engine.ts";
import {colors,loadClient,renderer} from "./render-client.ts";

test("milestones count and select default status aliases but save exact custom values", async t => {
  const load=loadClient({defineTranslations:()=>({})},{
    Platform:{OS:"web"},View:"View",Text:"Text",Pressable:"Pressable",TextInput:"TextInput",
    useWindowDimensions:()=>({width:480,height:800}),
  },()=>{});
  const {EditableRecords}=load("./client/work-editors");
  const {StatusPill,Action}=load("./client/presentation");
  const env=globalThis as typeof globalThis & {IS_REACT_ACT_ENVIRONMENT?:boolean};
  const before=env.IS_REACT_ACT_ENVIRONMENT;
  env.IS_REACT_ACT_ENVIRONMENT=true;
  let tree:ReturnType<typeof renderer.create>;
  t.after(async()=>{
    if(tree)await act(async()=>tree.unmount());
    if(before===undefined)delete env.IS_REACT_ACT_ENVIRONMENT; else env.IS_REACT_ACT_ENVIRONMENT=before;
  });
  const saved:string[]=[];
  async function show(source:string,tableCount=1) {
    const tables=project(applyProgram(undefined,source)).components.filter(c=>c.type==="Table");
    assert.equal(tables.length,tableCount);
    const [component,sibling]=tables;
    if(sibling)assert.equal(sibling.binding,component.binding);
    const context={colors,dirty(){},anchor(){},focusField:component.id+":a:text",
      change:({value}:{value:string})=>saved.push(value)};
    const view=createElement(EditableRecords,{component,context});
    await act(async()=>{if(tree)tree.update(view);else tree=renderer.create(view);});
    return tree.root.findAllByType(StatusPill).map(({props}:any)=>[props.label,props.tone]);
  }
  const buttons=()=>tree.root.findAllByType(Action).map(({props}:any)=>[props.label,props.selected]);
  const press=(label:string)=>act(async()=>tree.root.findAllByType(Action).find(({props}:any)=>props.label===label).props.onPress());
  const milestones=(status:string)=>'Table("Milestones","date status",$rows=[["a","Code freeze","2026-12-14","'+status+'"],'+
    '["b","Beta rollout","2026-12-18","Pending"],["c","GA launch","2026-12-20","Pending"]])';
  assert.deepEqual(await show(milestones("Done")),[
    ["1 / 3","neutral"],["Done","good"],["Pending","neutral"],["Pending","neutral"],
  ]);
  assert.deepEqual(buttons(),[["Pending",false],["In progress",false],["Done",true]]);
  await press("Done");
  assert.deepEqual(saved,[]);
  await press("In progress");
  assert.deepEqual(saved,["in-progress"]);
  saved.length=0;
  await show('Column([Table("Row","status",$rows=[["a","A","Done"]]),'+
    'Table("Other",{edit:["status"],statuses:["Todo","Done"]},$rows)])',2);
  assert.deepEqual(buttons(),[["Pending",false],["In progress",false],["Done",true]]);
  await press("Done");
  assert.deepEqual(saved,[]);
  for(const status of ["In progress"," IN-PROGRESS "]) {
    assert.deepEqual((await show(milestones(status)))[1],["In progress","info"]);
    assert.deepEqual(buttons(),[["Pending",false],["In progress",true],["Done",false]]);
  }
  await show(milestones(" Pending "));
  assert.deepEqual(buttons(),[["Pending",true],["In progress",false],["Done",false]]);
  const custom=(status:string)=>'Table("Custom",{edit:["status"],statuses:["Queued","DoNe"]},$rows=[["a","Ship","'+status+'"]])';
  assert.deepEqual(await show(custom("DoNe")),[["1 / 1","neutral"],["DoNe","good"]]);
  assert.deepEqual(buttons(),[["Queued",false],["DoNe",true]]);
  await press("DoNe");
  assert.deepEqual(saved,[]);
  await show(custom("Queued"));
  await press("DoNe");
  assert.deepEqual(saved,["DoNe"]);
});
