import test from "node:test";
import assert from "node:assert/strict";
import {mkdtemp,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {SurfaceRepository} from "../server/repository.ts";
import {createSurface,readSnapshot} from "../server/surface-record.ts";
import {applyAgentChange} from "../server/surface-changes.ts";
import {applyDisplay,patchState,project} from "../shared/engine.ts";
import {projectInline} from "../server/inline.ts";
import {registerAgentHooks} from "../server/agent.ts";
import type {Component,Result,SurfaceView} from "../shared/surface.ts";

function surface(result:Result):SurfaceView {assert.equal(result.ok,true,result.error);assert.ok(result.surface);return result.surface;}
function control(view:{components:Component[]},type:string):Component {const item=view.components.find(item=>item.type===type);assert.ok(item,`Missing ${type}`);return item;}
async function workspace(t:any){const root=await mkdtemp(join(tmpdir(),"answer-contract-"));t.after(()=>rm(root,{recursive:true,force:true}));return {root,repo:new SurfaceRepository(root)};}
test("the standalone patch and pane helpers still return a projectable program and an editable record",()=>{
  const source='const state={n:1};<text>Count {state.n}</text>';
  const program=patchState(applyDisplay(source),[{state:"n",value:2}]);
  assert.equal(control(project(program),"Text").props.text,"Count 2");
  const pane=createSurface("owner",{operation:"create",operationId:"start",surfaceId:"card",title:"Card",source});
  applyAgentChange(pane,{operation:"update",operationId:"update",surfaceId:"card",expectedRevision:1,
    source:'const state={n:0};<text>New {state.n}</text>',stateEdits:[{state:"n",value:3}]});
  assert.equal(readSnapshot(pane).revision,2);
  assert.equal(control(project(pane),"Text").props.text,"New 3");
});

test("inline calculations and handlers see the stored shape of compact table rows",()=>{
  const source=`const state={rows:[["x","A",false]],n:0};
    <box>
      <text>{state.rows[0].text ?? "unnamed"}</text>
      <table title="Tasks" fields="done" rows={state.rows} onChange={rows=>({rows})}/>
      <slider label="Count" min={0} max={10} value={state.n} onChange={n=>({n:state.rows[0].id==="x"?n:0,rows:[["x","B",true]]})}/>
    </box>`;
  const initial=projectInline({source});
  assert.equal(control(initial,"Text").props.text,"A");
  const changed=projectInline({source,edit:{componentId:control(initial,"Slider").id,prop:"value",value:3}});
  assert.equal(changed.dataModel.n,3);
  assert.equal(control(changed,"Text").props.text,"B");
});

test("editable table keeps display columns and positional calculations across pane saves",async t=>{
  const {root,repo}=await workspace(t);
  const source=`const state={rows:[["a","Review","Needs evidence",false],["b","Deploy","Ready",true]]};
    <box><text>{state.rows.filter(r=>r[3]).length+"/2"}</text>
    <table id="tasks" columns={["Task","Notes","Done"]} fields="done" rows={state.rows} onChange={rows=>({rows})}/></box>`;
  const created=surface(await repo.mutate("owner",{operation:"create",surfaceId:"tasks",operationId:"create",title:"Tasks",source}));
  assert.equal(control(created,"Text").props.text,"1/2");
  const edit={componentId:"tasks",prop:"items",field:"done",itemId:"a",value:true};
  surface(await repo.edit({agentId:"owner",surfaceId:"tasks",operationId:"check",expectedRevision:1,...edit}));
  const saved=surface(await new SurfaceRepository(root).get("owner","tasks"));
  assert.equal(control(saved,"Text").props.text,"2/2");
  assert.deepEqual(saved.plan!.initial.rows,[["a","Review","Needs evidence",true],["b","Deploy","Ready",true]]);
  assert.equal(control(projectInline({source,edit}),"Text").props.text,"2/2");
  const updated=surface(await repo.mutate("owner",{operation:"update",surfaceId:"tasks",operationId:"patch",expectedRevision:2,stateEdits:[
    {state:"rows",op:"add",item:["c","Publish","Internal only",false]},
    {state:"rows",itemId:"c",field:"done",value:true},
    {state:"rows",op:"remove",itemId:"a"},
  ]}));
  assert.deepEqual(updated.plan!.initial.rows,[["b","Deploy","Ready",true],["c","Publish","Internal only",true]]);
});

test("shared positional edits use the field's column regardless of table order",()=>{
  for(const order of [["done","date done"],["date done","done"]]){
    const tables=order.map(fields=>`<table fields="${fields}" columns={["Task","Date","Done"]} rows={state.rows} onChange={rows=>({rows})}/>`);
    const program=applyDisplay(`const state={rows:[["a","Task","2026-01-01",false]]};<box>${tables.join("")}</box>`);
    const updated=patchState(program,[
      {state:"rows",itemId:"a",field:"date",value:"2026-03-03"},
      {state:"rows",itemId:"a",field:"done",value:true},
    ]);
    assert.deepEqual(updated.dataModel.rows,[["a","Task","2026-03-03",true]]);
  }
});

test("conflicting shared column positions reject the entire pane update in either order",async t=>{
  const {root,repo}=await workspace(t);
  for(const order of [["status","status date"],["status date","status"]]){
    const tables=order.map(fields=>`<table fields="${fields}" columns={["Task","Middle","Last"]} rows={state.rows} onChange={rows=>({rows})}/>`);
    const source=`const state={rows:[["a","Task","2026-01-01","2026-02-02"]]};<box>${tables.join("")}</box>`;
    const surfaceId=order[0];
    surface(await repo.mutate("owner",{operation:"create",operationId:"create-"+surfaceId,surfaceId,title:"Tasks",source}));
    const result=await repo.mutate("owner",{operation:"update",operationId:"edit-"+surfaceId,surfaceId,expectedRevision:1,stateEdits:[
      {state:"rows",itemId:"a",field:"text",value:"Changed"},
      {state:"rows",itemId:"a",field:"status",value:"2026-03-03"},
    ]});
    assert.equal(result.ok,false);
    assert.match(result.error!,/Ambiguous item field status/);
    const saved=surface(await new SurfaceRepository(root).get("owner",surfaceId));
    assert.equal(saved.revision,1);
    assert.deepEqual(saved.plan!.initial.rows,[["a","Task","2026-01-01","2026-02-02"]]);
  }
});

test("a positional table that overrides its binding must render the stored rows",async t=>{
  const {repo}=await workspace(t);
  const source=`const state={rows:[["a","Before",false]]};
    <box><text>{state.rows[0]?.[1]??"Empty"}</text>
    <table columns={["Task","Done"]} fields="done" rows={state.rows}
      {...{rows:[["a","After",false]]}} onChange={rows=>({rows})}/></box>`;
  const projected=projectInline({source});
  assert.equal(control(projected,"Text").props.text,"After");
  const created=surface(await repo.mutate("owner",{operation:"create",surfaceId:"tasks",operationId:"create",title:"Tasks",source}));
  assert.equal(control(created,"Text").props.text,"After");
  const copied=surface(await repo.promote({agentId:"owner",operationId:"copy",source,dataModel:projected.dataModel}));
  assert.equal(control(copied,"Text").props.text,"After");
  assert.deepEqual(copied.plan!.initial.rows,[["a","After",false]]);
  const changed=surface(await repo.mutate("owner",{operation:"update",surfaceId:"tasks",operationId:"edit",expectedRevision:1,
    stateEdits:[{state:"rows",itemId:"a",field:"done",value:true},{state:"rows",itemId:"a",field:"text",value:"Saved"}]}));
  assert.deepEqual(changed.plan!.initial.rows,[["a","Saved",true]]);
  const layout=surface(await repo.mutate("owner",{operation:"update",surfaceId:"tasks",operationId:"layout",expectedRevision:2,source}));
  assert.deepEqual(layout.plan!.initial.rows,[["a","Saved",true]]);
  surface(await repo.mutate("owner",{operation:"update",surfaceId:"tasks",operationId:"remove",expectedRevision:3,
    stateEdits:[{state:"rows",op:"remove",itemId:"a"}]}));
  const empty=surface(await repo.mutate("owner",{operation:"update",surfaceId:"tasks",operationId:"restore",expectedRevision:4,
    source}));
  assert.deepEqual(empty.plan!.initial.rows,[]);
});

test("editable table maps trailing fields without changing display cells",()=>{
  const source=`const state={rows:[["a","Review",5,null,"2026-12-28","pending",false]]};
    <table id="t" columns={["Task","Points","Notes","Date","Status","Done"]} fields="date status done"
      rows={state.rows} onChange={rows=>({rows})}/>`;
  const edit={componentId:"t",prop:"items",field:"status",itemId:"a",value:"ready"};
  assert.deepEqual(projectInline({source,edit}).dataModel.rows,[["a","Review",5,null,"2026-12-28","ready",false]]);
  assert.throws(()=>projectInline({source:source.replace("5,null","5")}),/hidden row ID/);
  assert.throws(()=>projectInline({source,edit:{...edit,field:"id"}}));
});

test("inline restoration preserves observable key order and edited values",()=>{
  const source='const state={a:1,b:2};<text>{Object.keys(state).join("")+state.b}</text>';
  for(const [dataModel,expected] of [[{a:1,b:2},"ab2"],[{b:2,a:1},"ba2"],[{a:1,b:4},"ab4"]] as const){
    assert.equal(control(projectInline({source,dataModel}),"Text").props.text,expected);
  }
});

test("consecutive pane saves isolate returned plans, rejected edits and another writer",async t=>{
  const {root,repo}=await workspace(t);
  const source='const state={n:1};<box><text>{state.n}</text>{state.n===3?<metric title="n" value={3}/>:null}</box>';
  for(const id of ["a","b"]){
    const created=surface(await repo.mutate("owner",{operation:"create",surfaceId:id,operationId:id,title:id,source}));
    created.plan!.root.view="null";
  }
  const edit={agentId:"owner",surfaceId:"b",expectedRevision:1,operationId:"set",patch:{n:2}};
  const saved=surface(await repo.edit(edit));
  assert.equal(control(saved,"Text").props.text,"2");
  saved.plan!.root.view="null";
  const rejected=await repo.edit({...edit,expectedRevision:2,operationId:"reject",patch:{unknown:3}});
  assert.equal(rejected.ok,false);
  assert.ok(rejected.error);
  assert.equal(control(surface(await repo.get("owner","b")),"Text").props.text,"2");
  surface(await repo.edit({...edit,surfaceId:"a",operationId:"other"}));
  const writer=new SurfaceRepository(root);
  surface(await writer.edit({...edit,expectedRevision:2,operationId:"replace",patch:{n:4}}));
  const fresh=surface(await repo.get("owner","b"));
  assert.equal(fresh.revision,3);
  assert.equal(control(fresh,"Text").props.text,"4");
});

test("a JS answer keeps unsent text private after reopening a work pane",async t=>{
  const {root,repo}=await workspace(t);
  const source=`const state={a:{},numbers:[5,7,3]};
    const largest=state.numbers.toSorted((a,b)=>a-b).at(-1);
    <box><text>{largest}</text>
    <inputform id="notes" title="Notes" fields={[["memo","Memo","text",false]]}
      answers={state.a} onChange={a=>({a})}/></box>`;
  const created=surface(await repo.mutate("owner",{operation:"create",surfaceId:"plan",operationId:"create",
    title:"Plan",presentation:"pane",source},"openui"));
  const memo='DRAFT-521 <button>not markup</button>';
  surface(await repo.edit({agentId:"owner",surfaceId:"plan",operationId:"draft",expectedRevision:created.revision,
    componentId:control(created,"InputForm").id,prop:"answers",value:{memo}}));
  const resumed=new SurfaceRepository(root);
  const visible=surface(await resumed.get("owner","plan"));
  assert.deepEqual(control(visible,"InputForm").props.answers,{memo});
  const read=await resumed.read("owner","plan");
  assert.ok(read);
  assert.doesNotMatch(JSON.stringify(read),/DRAFT-521/);
});

const openui='Column([Slider("Units",$n=2,0,10),InputForm("Private note",[["note","Note","text"]],$a={}),GuidedChoice("Delivery",[["fast","Fast","One day"],["careful","Careful","Two days"]])])';
function native(version="1.0"){
  const bind=(name:string)=>version==="1.0"?{"@path":"/"+name}:{path:"/"+name};
  const components=[
    {id:"root",component:"Column",children:["units","notes","delivery"]},
    {id:"units",component:"Slider",label:"Units",value:bind("n"),min:0,max:10,step:1},
    {id:"notes",component:"InputForm",title:"Private note",fields:[["note","Note","text"]],answers:bind("a")},
    {id:"delivery",component:"GuidedChoice",topic:"Delivery",options:[["fast","Fast","One day"],["careful","Careful","Two days"]]},
  ];
  return JSON.stringify(version==="1.0"?[{version,createSurface:{surfaceId:"plan",components,dataModel:{n:2,a:{}}}}]:[
    {version,createSurface:{surfaceId:"plan",catalogId:"https://paseo.sh/interactive-ui/catalog.json"}},
    {version,updateComponents:{surfaceId:"plan",components}},
    {version,updateDataModel:{surfaceId:"plan",value:{n:2,a:{}}}},
  ]);
}

for(const [format,source,protocol] of [["OpenUI",openui,"openui"],["A2UI 1.0",native(),"a2ui"],["A2UI v0.9.1",native("v0.9.1"),"a2ui"]] as const){
  test(`${format}: reopening preserves edits, private drafts and original identities`,async t=>{
    const {root,repo}=await workspace(t);
    let current=surface(await repo.mutate("owner",{operation:"create",surfaceId:"plan",operationId:"create",title:"Plan",presentation:"pane",source},protocol));
    const slider=control(current,"Slider"),form=control(current,"InputForm");
    current=surface(await repo.edit({agentId:"owner",surfaceId:"plan",operationId:"units",expectedRevision:current.revision,componentId:slider.id,prop:"value",value:7}));
    current=surface(await repo.edit({agentId:"owner",surfaceId:"plan",operationId:"draft",expectedRevision:current.revision,componentId:form.id,prop:"answers",value:{note:"PRIVATE-DRAFT-817"}}));
    const resumed=new SurfaceRepository(root);
    current=surface(await resumed.get("owner","plan"));
    assert.equal(control(current,"Slider").id,slider.id);
    assert.equal(control(current,"Slider").props.value,7);
    assert.deepEqual(control(current,"InputForm").props.answers,{note:"PRIVATE-DRAFT-817"});
    assert.equal(control(current,"InputForm").id,form.id);
    assert.ok(!("history" in current));
    const read=await resumed.read("owner","plan");
    assert.ok(read);
    assert.ok(!JSON.stringify(read).includes("PRIVATE-DRAFT-817"),"Agent reads cannot see unsubmitted form state");
    assert.equal((await resumed.get("other-owner","plan")).ok,false);
  });

  test(`${format}: promotion copies live values and choices without disclosing drafts or linking the original`,async t=>{
    const {root,repo}=await workspace(t);
    const original=projectInline({source,protocol});
    const slider=control(original,"Slider"),form=control(original,"InputForm"),choice=control(original,"GuidedChoice");
    const changed=projectInline({source,protocol,dataModel:original.dataModel,edit:{componentId:slider.id,prop:"value",value:6}});
    const draft=projectInline({source,protocol,dataModel:changed.dataModel,edit:{componentId:form.id,prop:"answers",value:{note:"PRIVATE-COPY-819"}}});
    const selection={optionId:"careful"};
    let copy=surface(await repo.promote({agentId:"owner",operationId:"copy",source,dataModel:draft.dataModel,selections:{[choice.id]:selection}},protocol));
    const copyId=copy.surfaceId;
    assert.equal(copy.presentation,"pane");
    assert.equal(control(copy,"Slider").props.value,6);
    assert.deepEqual(control(copy,"InputForm").props.answers,{note:"PRIVATE-COPY-819"});
    assert.deepEqual(copy.selections?.[choice.id],selection);
    const fresh=new SurfaceRepository(root);
    copy=surface(await fresh.get("owner",copyId));
    assert.deepEqual(copy.selections?.[choice.id],selection);
    assert.ok(!JSON.stringify(await fresh.read("owner",copyId)).includes("PRIVATE-COPY-819"));
    copy=surface(await fresh.edit({agentId:"owner",surfaceId:copyId,operationId:"copy-edit",expectedRevision:copy.revision,componentId:slider.id,prop:"value",value:9}));
    assert.equal(control(copy,"Slider").props.value,9);
    assert.equal(control(projectInline({source,protocol,dataModel:draft.dataModel}),"Slider").props.value,6);
    assert.equal(control(original,"Slider").props.value,2);
    const invalid=await fresh.promote({agentId:"owner",operationId:"bad-copy",source,dataModel:draft.dataModel,selections:{[choice.id]:{optionId:"missing"}}},protocol);
    assert.equal(invalid.ok,false);
    assert.equal((await fresh.list("owner")).length,1,"A failed conversion cannot create a partially initialized pane");
  });

  test(`${format}: rejected edits and stale agent requests cannot replace valid state`,async t=>{
    const {repo}=await workspace(t);
    let current=surface(await repo.mutate("owner",{operation:"create",surfaceId:"plan",operationId:"create",title:"Plan",source},protocol));
    const slider=control(current,"Slider");
    const before=current;
    const invalid=await repo.edit({agentId:"owner",surfaceId:"plan",operationId:"range",expectedRevision:current.revision,componentId:slider.id,prop:"value",value:99});
    assert.equal(invalid.ok,false);
    assert.deepEqual(surface(await repo.get("owner","plan")),before);
    current=surface(await repo.edit({agentId:"owner",surfaceId:"plan",operationId:"valid",expectedRevision:current.revision,componentId:slider.id,prop:"value",value:5}));
    const stale=await repo.mutate("owner",{operation:"update",surfaceId:"plan",operationId:"stale",expectedRevision:1,stateEdits:[{state:"n",value:3}]});
    assert.equal(stale.ok,false);
    assert.deepEqual(surface(await repo.get("owner","plan")),current);
    const broken=await repo.mutate("owner",{operation:"update",surfaceId:"plan",operationId:"broken",expectedRevision:current.revision,source:"not a closed valid program ("});
    assert.equal(broken.ok,false);
    assert.deepEqual(surface(await repo.get("owner","plan")),current);
  });
}

test("a private draft hidden by a native layout survives reopening without entering agent reads",async t=>{
  const {root,repo}=await workspace(t);
  const source=JSON.stringify([{version:"1.0",createSurface:{surfaceId:"notes",dataModel:{shown:["notes"],a:{}},components:[
    {id:"root",component:"Column",children:{"@path":"/shown"}},
    {id:"notes",component:"InputForm",title:"Notes",fields:[["note","Note","text"]],answers:{"@path":"/a"}},
    {id:"placeholder",component:"Text",text:"The private form is hidden"},
  ]}}]);
  let current=surface(await repo.mutate("owner",{operation:"create",surfaceId:"notes",operationId:"create",title:"Notes",source},"a2ui"));
  current=surface(await repo.edit({agentId:"owner",surfaceId:"notes",operationId:"draft",expectedRevision:current.revision,componentId:"notes",prop:"answers",value:{note:"HIDDEN-PRIVATE-823"}}));
  const patch=(shown:string[])=>JSON.stringify([{version:"1.0",updateDataModel:{surfaceId:"notes",path:"/shown",value:shown}}]);
  current=surface(await repo.mutate("owner",{operation:"update",surfaceId:"notes",operationId:"hide",expectedRevision:current.revision,source:patch(["placeholder"])}));
  assert.equal(current.components.some(item=>item.id==="notes"),false);
  const reopened=new SurfaceRepository(root);
  assert.ok(!JSON.stringify(await reopened.read("owner","notes")).includes("HIDDEN-PRIVATE-823"));
  current=surface(await reopened.mutate("owner",{operation:"update",surfaceId:"notes",operationId:"show",expectedRevision:current.revision,source:patch(["notes"])}));
  assert.deepEqual(control(current,"InputForm").props.answers,{note:"HIDDEN-PRIVATE-823"});
  assert.ok(!JSON.stringify(await reopened.read("owner","notes")).includes("HIDDEN-PRIVATE-823"));
});

test("real agent-open hooks teach only the new syntax in fresh, old and pane sessions",async()=>{
  for(const storedProactive of [true,false,"max","proactive","conservative"] as const){
    const hooks=new Map<string,Function>();
    const server={registerSettings(){return {read:async()=>({status:"ready",values:{proactiveUi:storedProactive,defaultMode:"panels",defaultProtocol:"openui",disabledComponents:[]}})};},addHook(name:string,fn:Function){hooks.set(name,fn);return ()=>{};}};
    const stop=registerAgentHooks(server as any,{} as any,{} as any);
    try{
      for(const mode of ["inline","panels"]){
        for(const metadata of [{},{"interactive-ui.catalog":0},{"interactive-ui.catalog":4},{"interactive-ui.protocol":"a2ui"}]){
          const result=await hooks.get("agent.open.before")!({request:{agentId:"agent",purpose:"interactive",background:false,labels:{"interactive-ui.mode":mode},metadata,tools:[],appendSystemPrompt:[]}});
          const prompt=result.appendSystemPrompt.join("\n");
          assert.match(prompt,/```answer\s*\n/);
          assert.doesNotMatch(prompt,/```openui-lang|\b(?:Column|Slider|Table|Text|Scene|Play)\s*\(|\$[A-Za-z_]\w*\s*=/,"Old sessions must not continue teaching retired authoring grammar");
          if(mode==="panels"){
            assert.match(prompt,/openui-pane/);
            for(const match of prompt.matchAll(/```openui-pane\s*\n([^]*?)```/g)){
              const body=match[1].trim().split("\n").slice(1).join("\n").trim();
              assert.match(body,/^(?:const\s|<)/,"Pane create examples must use the new answer language after the identity header");
            }
          }
        }
      }
    }finally{if(typeof stop==="function")stop();}
  }
});
test("pane relayout resolves legacy stored table values without replaying the old override",()=>{
  const source='const state={tasks:[["a","Review",false]]};<table columns={["Task","Done"]} fields="done" rows={state.tasks} {...{rows:[["a","New",true]]}} onChange={tasks=>({tasks})}/>';
  const old=createSurface("owner",{operation:"create",surfaceId:"old",title:"Old",operationId:"old",
    source:'root = Text("Test")\n$tasks = [["a","Saved",false]]'});
  applyAgentChange(old,{operation:"update",surfaceId:"old",operationId:"upgrade",expectedRevision:1,source});
  assert.deepEqual(project(old).dataModel.tasks,[["a","Saved",false]]);
  const pane=createSurface("owner",{operation:"create",surfaceId:"list",title:"List",operationId:"start",source});
  pane.plan!.root.view='__element("table",{"columns":["Task","Done"],"fields":"done","rows":state.tasks,...({rows:[["a","New",true]]}),"onChange":tasks=>({tasks})},[],null,{"rows":"tasks"})';
  applyAgentChange(pane,{operation:"update",surfaceId:"list",operationId:"edit",expectedRevision:1,
    stateEdits:[{state:"tasks",itemId:"a",field:"done",value:false}]});
  assert.deepEqual(project(pane).dataModel.tasks,[["a","New",false]]);
});

test("pane relayout resolves final rows before saving or editing",async t=>{
  const {root,repo}=await workspace(t);
  const source='const state={tasks:[["a","Review",false],["b","Publish",false]],other:[["a","Other",false]]};';
  const table='<table id="list" columns={["Task","Done"]} fields="done" rows={state.tasks}';
  const base={surfaceId:"list",title:"Tasks"};
  const partial=source+table+' {...{rows:[["a","Other",true]]}} onChange={tasks=>({tasks})}/>';
  assert.equal((await repo.mutate("owner",{...base,operation:"create",operationId:"partial",source:partial})).ok,false);
  surface(await repo.mutate("owner",{...base,operation:"create",operationId:"start",source:source+table+"/>"}));
  for(const [i,layout] of [
    ' {...{rows:state.tasks.slice(0,1)}}/>',
    ' {...{rows:state.tasks.slice(0,1)}} onChange={tasks=>({tasks})}/>',
    ' {...{rows:state.other}} onChange={tasks=>({tasks})}/>',
    ' {...{rows:state.tasks.slice()}}/>',
    ' {...{rows:state.tasks.map(([id])=>[id,"Other",true])}} onChange={tasks=>({tasks})}/>',
  ].entries()){
    const result=await repo.mutate("owner",{...base,operation:"update",operationId:"reject"+i,expectedRevision:1,source:source+table+layout});
    assert.equal(result.ok,false,layout);
    assert.doesNotMatch(result.error??"",/resource limit/i);
    assert.equal(surface(await repo.get("owner","list")).revision,1);
  }
  surface(await repo.mutate("owner",{...base,operation:"update",operationId:"switch",expectedRevision:1,
    source:source+table+' {...{rows:state.other}}/>'}));
  surface(await repo.edit({agentId:"owner",surfaceId:"list",operationId:"toggle",expectedRevision:2,
    componentId:"list",prop:"items",field:"done",itemId:"a",value:true}));
  const saved=surface(await new SurfaceRepository(root).get("owner","list"));
  assert.deepEqual(saved.plan!.initial,{tasks:[["a","Review",false],["b","Publish",false]],other:[["a","Other",true]]});
});

test("editable pane tables keep their backing list across relayout, agent changes and client edits",async t=>{
  const {root,repo}=await workspace(t);
  const source='const state={tasks:[["a","Review",false],["b","Publish",false]]};';
  const table='<table id="tasks" fields="done" rows={state.tasks}/>';
  const base={surfaceId:"tasks",title:"Tasks"};
  surface(await repo.mutate("owner",{...base,operation:"create",operationId:"start",source:source+table.replace("/>", " onChange={tasks=>({tasks})}/>")}));
  let revision=1;
  for(const layout of [table,table.replace("state.tasks",'state["tasks"]'),"const list=state.tasks;"+table.replace("<table","<Table").replace("state.tasks","list")]){
    const result=surface(await repo.mutate("owner",{...base,operation:"update",operationId:"layout"+revision,expectedRevision:revision,source:source+layout}));
    revision=result.revision;
  }
  surface(await repo.mutate("owner",{operation:"update",operationId:"agent",surfaceId:"tasks",expectedRevision:revision,
    stateEdits:[{state:"tasks",itemId:"a",field:"done",value:true}]}));
  surface(await repo.edit({agentId:"owner",surfaceId:"tasks",operationId:"client",expectedRevision:revision+1,
    componentId:"tasks",prop:"items",field:"done",itemId:"b",value:true}));
  for(const rows of ["state.tasks.slice(0,1)",'[["a","Review",false]]']){
    const rejected=await repo.mutate("owner",{...base,operation:"update",operationId:"invalid"+rows.length,expectedRevision:revision+2,
      source:source+table.replace("state.tasks",rows).replace("/>", " onChange={tasks=>({tasks})}/>")});
    assert.equal(rejected.ok,false);
    assert.ok(rejected.error);
  }
  const saved=surface(await new SurfaceRepository(root).get("owner","tasks"));
  assert.equal(saved.revision,revision+2);
  assert.deepEqual(saved.plan!.initial.tasks,[{id:"a",text:"Review",done:true},{id:"b",text:"Publish",done:true}]);
});
