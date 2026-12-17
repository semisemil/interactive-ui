import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import test, { type TestContext } from "node:test";
import { SurfaceRepository } from "../server/repository.ts";
import { projectInline } from "../server/inline.ts";
import { copySurface, readSnapshot, visibleComponents } from "../server/surface-record.ts";
import { acknowledgeDelivery, applyAgentChange, editSurface, prepareDelivery } from "../server/surface-changes.ts";
import { submissionMessage } from "../shared/choices.ts";
import { applyProgram, changeValue, patchState, persist, project, readDeclarations } from "../shared/engine.ts";
import type { Result } from "../shared/surface.ts";

function saved(result: Result) {
  assert.ok(result.ok, result.error);
  assert.ok(result.surface);
  return result.surface;
}

async function paneDirectory(t: TestContext) {
  const dir = await mkdtemp(join(tmpdir(), "pane-isolation-"));
  t.after(async () => {
    assert.equal(dirname(resolve(dir)), resolve(tmpdir()));
    await rm(dir, { recursive: true, force: true });
  });
  return dir;
}

const actions = [
  ["Button", 'Button("Send",', {}, "Send"],
  ["GuidedChoice", 'GuidedChoice("Scope",[["a","Small","Fast"],["b","Large","Complete"]],"a",', { optionId: "a" }, "Scope: Small."],
  ["WeightedChoice", 'WeightedChoice("Scope",[["c","Cost",1],["t","Time",2]],[["a","Small","Fast",[3,4]],["b","Large","Complete",[2,1]]],"Estimate",',
    { optionId: "a", weights: { c: 1, t: 2 } }, "Scope: Small."],
] as const;

const surfaceId = "work";
const layout = ["pick", "layout", "notes", "plan"];
const submitted = ["notes", "plan", "send"];
const selector = { id: "pick", component: "MultiSelect", label: "Pick", options: ["plan", "notes"], value: { "@path": "/selection" } };
function nativePane(editor: object, data: object, path = "/selection") {
  const components = [
    { id: "root", component: "Column", children: { "@path": "/layout" } },
    { id: "notes", component: "TextInput", label: "Notes", value: { "@path": "/notes" } },
    { id: "plan", component: "TextInput", label: "Plan", value: { "@path": "/plan" } },
    { id: "layout", component: "MultiSelect", label: "Layout", options: [...layout, "send"], value: { "@path": "/layout" } },
    editor, { id: "send", component: "Button", label: "Send", fields: { "@path": path } },
  ];
  const dataModel = { notes: "Unrequested", plan: "Basic", layout, ...data };
  return applyProgram(undefined, JSON.stringify([{ version: "1.0", createSurface: { surfaceId, dataModel, components } }]));
}

function showSubmit(path: string, value: unknown) {
  return JSON.stringify([
    { version: "1.0", updateDataModel: { surfaceId, path, value } },
    { version: "1.0", updateDataModel: { surfaceId, path: "/layout", value: submitted } },
  ]);
}

test("changing a bound layout does not turn former inputs into field IDs", () => {
  const pane = nativePane(selector, {selection: ["plan"]});
  const edited = changeValue(pane, "pick", "value", ["notes"]);
  assert.throws(() => changeValue(edited, "layout", "value", submitted), /field|control reference/i);
  const reset = applyProgram(persist(edited), showSubmit("/selection", ["plan"]));
  assert.equal(submissionMessage(project(reset).components, "send"), "Send\nPlan: Basic");
});

test("a copied hidden form reopens privately and commits only the answer acknowledged during a layout toggle", async t => {
  const dir = await paneDirectory(t);
  const pick = { id:"pick", component:"InputForm", title:"Private", answers:{"@path":"/form"},
    fields:[{id:"note",label:"Note",type:"text"}] };
  const hidden = ["layout","plan","notes"];
  const start = changeValue(nativePane(pick, {form:{}}), "layout", "value", hidden);
  const source = readDeclarations(start).source;
  const edit = {componentId:"layout",prop:"value",value:layout};
  const shown = projectInline({source,edit});
  const answers = {note:"Private answer"};
  const typed = projectInline({source,dataModel:shown.dataModel,edit:{componentId:"pick",prop:"answers",value:answers}});
  const closed = projectInline({source,dataModel:typed.dataModel,edit:{...edit,value:hidden}});
  const agentId = "owner";
  const copy = saved(await new SurfaceRepository(dir).promote({agentId,source,dataModel:closed.dataModel,operationId:"copy"},"a2ui"));
  const repo = new SurfaceRepository(dir);
  const key = {agentId,surfaceId:copy.surfaceId};
  const committed = async () => JSON.parse((await repo.read(agentId,copy.surfaceId))!.source)[0].createSurface.dataModel.form;
  assert.deepEqual(await committed(),{});
  const reopened = saved(await repo.edit({...key,...edit,operationId:"open",expectedRevision:copy.revision}));
  assert.deepEqual(reopened.conflicts,[]);
  assert.deepEqual(reopened.components.find(c=>c.id==="pick")?.props.answers,answers);
  const delivered: string[] = [];
  saved(await repo.submit({...key,componentId:"pick",operationId:"submit",expectedRevision:reopened.revision}, async text => {
    delivered.push(text);
    saved(await repo.edit({...key,...edit,value:hidden,operationId:"close",expectedRevision:reopened.revision}));
    assert.deepEqual(await committed(),{});
  }));
  assert.deepEqual(delivered,["Private\nNote: Private answer"]);
  assert.deepEqual(await committed(),answers);
});

const layoutFields = [
  { id:"visible", type:"multiselect", label:"Show", options:["layout","entry"] },
  { id:"unrelated", type:"select", label:"Other", options:["other"] },
];
for (const selector of [
  { component:"MultiSelect", label:"Layout", options:["layout","entry"], value:{"@path":"/layout/visible"} },
  { component:"Select", label:"Layout", options:["entry","intro"], value:{"@path":"/layout/visible/0"} },
  { component:"InputForm", title:"Layout", fields:layoutFields, answers:{"@path":"/layout"} },
  { component:"InputForm", title:"Bound layout", fields:{"@path":"/fields"}, answers:{"@path":"/layout"} },
]) test((selector.title ?? selector.component) + ": a form unreachable through a bound layout cannot take ownership of a text edit", () => {
  const components = [
    { id:"root", component:"Column", children:{"@path":"/layout/visible"} },
    { id:"layout", ...selector },
    { id:"entry", component:"TextInput", label:"Plan", value:{"@path":"/plan"} },
    { id:"intro", component:"Text", text:"Introduction" },
    { id:"other", component:"ChoiceForm", title:"Later", options:["Basic","Pro"], selected:{"@path":"/plan"} },
    { id:"unused", component:"TextInput", label:"Later field", value:{"@path":"/fields/0/options/0"} },
  ];
  const dataModel = {layout:{visible:["entry","layout"]},plan:"Basic",fields:layoutFields};
  const source = JSON.stringify([{version:"1.0",createSurface:{surfaceId,components,dataModel}}]);
  const edited = projectInline({source,edit:{componentId:"entry",prop:"value",value:"Pro"}});
  const pane = copySurface({agentId:"owner",operationId:"copy",source,dataModel:edited.dataModel},"copy","a2ui");
  assert.equal(visibleComponents(pane).find(c=>c.id==="entry")?.props.value,"Pro");
  assert.equal(JSON.parse(readSnapshot(pane).source)[0].createSurface.dataModel.plan,"Pro");
});

test("a form reached through an edited options list stays private after both lists are restored", () => {
  const names = ["options","layout"], expanded = [...names,"form"];
  const components = [
    { id:"root", component:"Column", children:{"@path":"/layout"} },
    { id:"layout", component:"MultiSelect", label:"Layout", options:{"@path":"/names"}, value:{"@path":"/layout"} },
    { id:"options", component:"MultiSelect", label:"Options", options:expanded, value:{"@path":"/names"} },
    { id:"form", component:"InputForm", title:"Private", answers:{"@path":"/answers"},
      fields:[{id:"note",label:"Note",type:"text"}] },
  ];
  const initial = {layout:names,names,answers:{}};
  const source = JSON.stringify([{version:"1.0",createSurface:{surfaceId,components,dataModel:initial}}]);
  const select = (componentId:string, value:string[]) => ({componentId,prop:"value",value});
  const open = [select("options",expanded),select("layout",expanded)];
  const value = {note:"Unsent"};
  let {dataModel} = projectInline({source});
  for (const edit of [...open,{componentId:"form",prop:"answers",value},select("layout",names),select("options",names)])
    dataModel = projectInline({source,dataModel,edit}).dataModel;
  const agentId = "owner";
  const pane = copySurface({agentId,operationId:"copy",source,dataModel},"copy","a2ui");
  assert.deepEqual(JSON.parse(readSnapshot(pane).source)[0].createSurface.dataModel,initial);
  for (const edit of open)
    editSurface(pane,visibleComponents(pane),{...edit,agentId,surfaceId:"copy",operationId:edit.componentId,expectedRevision:pane.revision});
  assert.deepEqual(visibleComponents(pane).find(c=>c.id==="form")?.props.answers,value);
});

test("only values allowed by the form's field controls can introduce new layout children", () => {
  const names = ["layout","rename","type","choice","entry"];
  const components = [
    { id:"root", component:"Column", children:{"@path":"/layout/visible"} },
    { id:"layout", component:"InputForm", title:"Layout", fields:{"@path":"/fields"}, answers:{"@path":"/layout"} },
    { id:"rename", component:"Select", label:"Field", options:["visible","initial"], value:{"@path":"/fields/0/id"} },
    { id:"type", component:"Select", label:"Mode", options:["select","multiselect","number","checkbox","text","date"], value:{"@path":"/fields/0/type"} },
    { id:"choice", component:"Select", label:"Section", options:{"@path":"/extras"}, value:{"@path":"/fields/0/options/5"} },
    { id:"entry", component:"TextInput", label:"Plan", value:{"@path":"/plan"} },
    { id:"other", component:"ChoiceForm", title:"Later", options:["Basic","Pro"], selected:{"@path":"/plan"} },
  ];
  const fields = [{id:"visible",type:"multiselect",label:"Show",options:[...names,"intro"]}];
  const dataModel = {layout:{visible:names},plan:"Basic",fields,extras:["intro","help"]};
  const source = JSON.stringify([{version:"1.0",createSurface:{surfaceId,components,dataModel}}]);
  const edited = projectInline({source,edit:{componentId:"entry",prop:"value",value:"Pro"}});
  const pane = copySurface({agentId:"owner",operationId:"copy",source,dataModel:edited.dataModel},"copy","a2ui");
  assert.equal(visibleComponents(pane).find(c=>c.id==="entry")?.props.value,"Pro");
  assert.equal(JSON.parse(readSnapshot(pane).source)[0].createSurface.dataModel.plan,"Pro");
});

test("a layout draft reopens an older private form without committing either draft on a text edit", async t => {
  const components = [
    { id:"root", component:"Column", children:["layout","card"] },
    { id:"layout", component:"InputForm", title:"Layout", answers:{"@path":"/layout"},
      fields:[{id:"visible",type:"select",label:"Section",options:["intro","details"]}] },
    { id:"card", component:"Card", child:{"@path":"/layout/visible"} },
    { id:"intro", component:"Text", text:"Hello" },
    { id:"details", component:"Column", children:["form","entry"] },
    { id:"form", component:"InputForm", title:"Private", answers:{"@path":"/answers"},
      fields:[{id:"note",label:"Note",type:"text"}] },
    { id:"entry", component:"TextInput", label:"Plan", value:{"@path":"/plan"} },
  ];
  const initial = {layout:{visible:"intro"},answers:{},plan:"Basic"};
  const source = JSON.stringify([{version:"1.0",createSurface:{surfaceId,components,dataModel:initial}}]);
  const open = {componentId:"layout",prop:"answers",value:{visible:"details"}};
  const note = {componentId:"form",prop:"answers",value:{note:"Unsent"}};
  let {dataModel} = projectInline({source});
  for (const edit of [open,note,{...open,value:initial.layout}]) dataModel = projectInline({source,dataModel,edit}).dataModel;

  const dir = await paneDirectory(t), agentId = "owner";
  const copy = saved(await new SurfaceRepository(dir).promote({agentId,operationId:"copy",source,dataModel},"a2ui"));
  const repo = new SurfaceRepository(dir);
  const key = {agentId,surfaceId:copy.surfaceId};
  const read = async () => JSON.parse((await repo.read(agentId,copy.surfaceId))!.source)[0].createSurface.dataModel;
  assert.deepEqual(await read(),initial);
  const opened = saved(await repo.edit({...key,...open,operationId:"open",expectedRevision:copy.revision}));
  assert.deepEqual(opened.components.find(c=>c.id==="form")?.props.answers,note.value);
  const edited = saved(await repo.edit({...key,...note,value:{note:"Revised"},operationId:"revise",expectedRevision:opened.revision}));
  const undo = saved(await repo.history({...key,operationId:"undo",direction:"undo",expectedRevision:edited.revision}));
  assert.deepEqual(undo.components.find(c=>c.id==="form")?.props.answers,note.value);
  const redo = saved(await repo.history({...key,operationId:"redo",direction:"redo",expectedRevision:undo.revision}));
  const latest = saved(await repo.edit({...key,componentId:"entry",prop:"value",value:"Pro",operationId:"plan",expectedRevision:redo.revision}));
  assert.deepEqual(await read(),{...initial,plan:"Pro"});
  const delivered: string[] = [];
  saved(await repo.submit({...key,componentId:"form",operationId:"submit",expectedRevision:latest.revision},async text=>{delivered.push(text);}));
  assert.deepEqual(delivered,["Private\nNote: Revised"]);
  assert.deepEqual(await read(),{...initial,plan:"Pro",answers:{note:"Revised"}});
});

for (const ordinary of [false,true]) test("dependent " + (ordinary ? "input" : "form") + " survives restart and acknowledgement without publishing other answers", async t => {
  const components = [
    { id:"root", component:"Column", children:["choice","options","preview","tasks","send"] },
    { id:"choice", options:{"@path":"/settings/sections"}, ...(ordinary
      ? {component:"Select",label:"Plan",value:{"@path":"/plan"}}
      : {component:"ChoiceForm",title:"Plan",selected:{"@path":"/plan"}}) },
    { id:"options", component:"InputForm", title:"Options", answers:{"@path":"/settings"},
      fields:[{id:"sections",label:"Sections",type:"multiselect",options:["Basic","Pro"]}] },
    { id:"preview", component:"Text", text:"Before" },
    { id:"tasks", component:"Todo", title:"Review", items:{"@path":"/tasks"} },
    { id:"send", component:"Button", label:"Send", fields:["choice","options"] },
  ];
  const initial = {settings:{sections:["Basic"]},plan:"",tasks:[{id:"t",text:"Review",done:false}]};
  const source = JSON.stringify([{version:"1.0",createSurface:{surfaceId,components,dataModel:initial}}]);
  const options = {componentId:"options",prop:"answers",value:{sections:["Basic","Pro"]}};
  const choice = {componentId:"choice",prop:ordinary?"value":"selected",value:"Pro"};
  const shown = projectInline({source,edit:options});
  const {dataModel} = projectInline({source,dataModel:shown.dataModel,edit:choice});
  const dir = await paneDirectory(t), agentId = "owner";
  const pane = saved(await new SurfaceRepository(dir).promote({agentId,operationId:"copy",source,dataModel},"a2ui"));
  const key = {agentId,surfaceId:pane.surfaceId};
  const repo = new SurfaceRepository(dir);
  const read = async () => JSON.parse((await repo.read(agentId,pane.surfaceId))!.source)[0].createSurface.dataModel;
  assert.deepEqual(await read(),{...initial,plan:ordinary?"Pro":""});
  const current = saved(await repo.get(agentId,pane.surfaceId));
  assert.equal(current.components.find(c=>c.id==="choice")?.props[choice.prop],"Pro");
  const patch = JSON.stringify([{version:"1.0",updateComponents:{surfaceId:pane.surfaceId,
    components:[{id:"preview",component:"Text",text:"Updated"}]}}]);
  const changed = saved(await repo.mutate(agentId,{operation:"update",operationId:"patch",source:patch,
    stateEdits:[{state:"tasks",itemId:"t",field:"done",value:true}],surfaceId:pane.surfaceId,expectedRevision:current.revision}));
  assert.deepEqual(changed.conflicts,[]);
  const request = {...key,operationId:"send",componentId:ordinary?"options":"send",
    ...(!ordinary?{included:["choice","options"]}:{}),expectedRevision:changed.revision};
  const messages: string[] = [];
  const send = async (message:string) => {messages.push(message);};
  saved(await repo.submit(request,send));
  const restarted = new SurfaceRepository(dir);
  const committed = saved(await restarted.submit(request,send));
  const tasks = [{id:"t",text:"Review",done:true}];
  assert.deepEqual(await read(),{settings:options.value,plan:"Pro",tasks});
  const previous = saved(await restarted.history({...key,operationId:"undo",direction:"undo",expectedRevision:committed.revision}));
  assert.deepEqual(await read(),{...initial,plan:ordinary?"Pro":"",tasks});
  assert.equal(previous.components.find(c=>c.id==="choice")?.props[choice.prop],ordinary?"Pro":"");
  const redone = saved(await new SurfaceRepository(dir).history({...key,operationId:"redo",direction:"redo",expectedRevision:previous.revision}));
  assert.deepEqual(redone.conflicts,[]);
  assert.deepEqual(await read(),{settings:options.value,plan:"Pro",tasks});
  assert.deepEqual(messages,[(ordinary?"":"Plan: Pro\n\n")+"Options\nSections: Basic, Pro"]);
});

test("acknowledging a selection while the form is unmounted does not authorize a later field list", () => {
  const pick = { id:"pick", component:"InputForm", title:"Fields", answers:{"@path":"/form"},
    fields:[{id:"selection",type:"multiselect",label:"Pick",options:["notes","plan"]}] };
  const pane = nativePane(pick,{form:{}},"/form/selection");
  const agentId = "owner";
  const record = copySurface({agentId,operationId:"copy",source:readDeclarations(pane).source,dataModel:pane.dataModel},surfaceId,"a2ui");
  const replace = (children:string[]) => applyAgentChange(record,{operation:"update",surfaceId,operationId:"layout",
    expectedRevision:record.revision,source:JSON.stringify([{version:"1.0",updateComponents:{surfaceId,
      components:[{id:"root",component:"Column",children}]}}])});
  const key = {agentId,surfaceId,componentId:"pick",operationId:"edit"};
  editSurface(record,visibleComponents(record),{...key,prop:"answers",expectedRevision:record.revision,value:{selection:["notes"]}});
  const delivery = prepareDelivery(record,visibleComponents(record),{...key,operationId:"send",expectedRevision:record.revision});
  assert.equal(delivery.message,"Fields\nPick: notes");
  replace(["plan","notes"]);
  assert.equal(acknowledgeDelivery(record,delivery.drafts),true);
  assert.throws(()=>replace(submitted),/field|control reference/i);
});

test("deleting an earlier native array item cannot turn an edited ID into a field list", () => {
  const pick = { id: "pick", component: "TextInput", label: "Pick", value: { "@path": "/selection/1" } };
  const pane = nativePane(pick, {selection: ["plan", "plan"]});
  const edited = changeValue(pane, "pick", "value", "notes");
  assert.throws(() => applyProgram(persist(edited), showSubmit("/selection/0", null)), /field|control reference/i);
});

test("a nested selection remains protected when a native array shifts", () => {
  const pick = { ...selector, value: { "@path": "/groups/1/selection" } };
  const pane = nativePane(pick, {groups: [{}, {selection: ["plan"]}]}, "/groups/0/selection");
  const edited = changeValue(pane, "pick", "value", ["notes"]);
  assert.throws(() => applyProgram(persist(edited), showSubmit("/groups/0", null)), /field|control reference/i);
});

test("removing an item by ID also moves the origin of the remaining selection", () => {
  const pick = { ...selector, value: { "@path": "/groups/1/selection" } };
  const pane = nativePane(pick, { groups: [{id:"one"}, {id:"two",selection:["plan"]}] }, "/groups/0/selection");
  const edited = changeValue(pane, "pick", "value", ["notes"]);
  const hidden = changeValue(edited, "layout", "value", ["plan", "notes"]);
  const shifted = patchState(persist(hidden), [{ state:"groups", op:"remove", itemId:"one" }]);
  assert.throws(() => applyProgram(persist(shifted), showSubmit("/plan", "New")), /field|control reference/i);
  const reset = applyProgram(persist(shifted), showSubmit("/groups/0/selection", ["plan"]));
  assert.equal(submissionMessage(project(reset).components, "send"), "Send\nPlan: Basic");
});

test("a compact book without origin metadata protects form answers on its first native update", () => {
  const source = [
    '$form={selection:["plan"]}', '$notes="Private"', '$plan="Basic"',
    'notes=TextInput("Notes",$notes)', 'plan=TextInput("Plan",$plan)',
    'pick=InputForm("Pick",[{id:"selection",label:"Targets",type:"multiselect",options:["plan","notes"]}],$form)',
    "root=Column([pick,plan,notes])",
  ].join("\n");
  const pane = applyProgram(undefined, source, surfaceId);
  const saved = persist(changeValue(pane, "pick", "answers", {selection:["notes"]}));
  const legacy = { source:saved.source, runtime:saved.runtime, dataModel:saved.dataModel };
  const components = [{ id:"root", component:"Column", children:submitted },
    { id:"send", component:"Button", label:"Send", fields:{"@path":"/form/selection"} }];
  const update = JSON.stringify([{version:"1.0",updateComponents:{surfaceId,components}}]);
  assert.throws(() => applyProgram(legacy, update), /field|control reference/i);
});

test("replacing a form answer with a declared native list restores its static meaning", () => {
  const pick = { id: "pick", component: "InputForm", title: "Pick", answers: { "@path": "/form" },
    fields: [{ id: "selection", label: "Choose", type: "multiselect", options: ["plan", "notes"] }] };
  const pane = nativePane(pick, {form: {}}, "/form/selection");
  const edited = changeValue(pane, "pick", "answers", {selection: ["notes"]});
  assert.throws(() => applyProgram(persist(edited), showSubmit("/plan", "New")), /field|control reference/i);
  const reset = applyProgram(persist(edited), showSubmit("/form/selection", ["plan"]));
  assert.equal(submissionMessage(project(reset).components, "send"), "Send\nPlan: Basic");
});

test("editing a form in one array slot leaves a static list in a sibling slot usable", () => {
  const pick = { id: "pick", component: "InputForm", title: "Pick", answers: { "@path": "/groups/0" },
    fields: [{ id: "selection", label: "Choose", type: "multiselect", options: ["plan", "notes"] }] };
  const pane = nativePane(pick, {groups: [{}, {selection: ["plan"]}]}, "/groups/1/selection");
  const edited = changeValue(pane, "pick", "answers", {selection: ["notes"]});
  const updated = applyProgram(persist(edited), showSubmit("/plan", "Revised"));
  assert.equal(submissionMessage(project(updated).components, "send"), "Send\nPlan: Revised");
});

for (const protocol of ["openui", "a2ui"] as const) {
  test(protocol + ": replacing unanswered form fields does not accumulate previous field IDs", () => {
    const form = (id: number) => 'root=InputForm("F",[{id:"f' + id + '",label:"F",type:"multiselect",options:["a"]}],$a)';
    const first = persist(applyProgram(undefined, '$a={}\n' + form(10), protocol === "a2ui" ? surfaceId : undefined));
    let current = first;
    for (let id = 11; id < 60; id++) current = persist(applyProgram(current, form(id)));
    assert.equal(JSON.stringify(current).length, JSON.stringify(first).length);
  });
  for (const [name, action, answer, heading] of actions) {
    test(protocol + ": removing a MultiSelect cannot redirect " + name + " to an unrequested field", async t => {
      const dir = await paneDirectory(t);
      const repo = new SurfaceRepository(dir);
      const key = { agentId: "owner", surfaceId: "work" };
      const isButton = name === "Button";
      const send = (fields: string) => "send=" + action + fields + ")";
      const source = [
        '$selection=["plan"]', '$fixed=["plan"]', '$plan="Basic"',
        'pick=MultiSelect("Selected",["plan","notes"],$selection)',
        'plan=TextInput("Plan",$plan)',
        isButton ? '$answers={}\nnotes=InputForm("Details",[{id:"note",label:"Note",type:"text"}],$answers)'
          : '$text="Not requested"\nnotes=TextArea("Notes",$text)',
        send("[$selection]"), "root=Column([pick,plan,notes,send])",
      ].join("\n");
      const create = { operation: "create" as const, operationId: "start", surfaceId: key.surfaceId, title: "Work", source };
      let pane = saved(await repo.mutate(key.agentId, create, protocol));
      const draft = { note: "Unsent draft" };
      if (isButton) pane = saved(await repo.edit({
        ...key, expectedRevision: pane.revision, operationId: "draft", componentId: "notes", prop: "answers", value: draft,
      }));
      pane = saved(await repo.edit({
        ...key, expectedRevision: pane.revision, operationId: "select", componentId: "pick", prop: "value", value: ["notes"],
      }));
      assert.equal(submissionMessage(pane.components, "send", answer), heading + "\nSelected: notes");

      const update = { operation: "update" as const, surfaceId: key.surfaceId };
      pane = saved(await repo.mutate(key.agentId, {
        ...update, expectedRevision: pane.revision, operationId: "fixed",
        source: isButton ? send('["plan"]') : 'pick=Text("Done")\n' + send("$fixed"),
      }));
      const restored = new SurfaceRepository(dir);
      // Whether the patch is rejected or resolves the declared list, the user's selection is never a list of field IDs.
      await restored.mutate(key.agentId, {
        ...update, expectedRevision: pane.revision, operationId: "replace",
        source: (isButton ? 'pick=Text("Done")\n' : "") + send("$selection"),
      });
      pane = saved(await restored.get(key.agentId, key.surfaceId));
      const delivered: string[] = [];
      const sent = saved(await restored.submit({
        ...key, expectedRevision: pane.revision, operationId: "send", componentId: "send", ...answer,
      }, async text => { delivered.push(text); }));
      assert.deepEqual(delivered, [heading + "\nPlan: Basic"]);
      if (isButton) {
        assert.deepEqual(sent.components.find(c => c.id === "notes")?.props.answers, draft);
        const snapshot = await restored.read(key.agentId, key.surfaceId);
        assert.ok(snapshot);
        assert.doesNotMatch(snapshot.source, /Unsent draft/);
      }
    });
  }
}

test("native A2UI: undo and redo restore the preset and its live values across restarts", async t => {
  const dir = await paneDirectory(t);
  const repo = new SurfaceRepository(dir);
  const key = { agentId: "owner", surfaceId };
  const components = [{id: "root", component: "Text", text: "Start"}];
  const source = JSON.stringify([{version:"1.0",createSurface:{surfaceId,components,dataModel:{unrelated:21}}}]);
  let pane = saved(await repo.mutate(key.agentId, {operation:"create", operationId:"start", title:"Work", surfaceId, source}, "a2ui"));
  const update = {operation:"update" as const, surfaceId};
  pane = saved(await repo.mutate(key.agentId, {...update,operationId:"first",expectedRevision:pane.revision,
    source:'root=Calculator("Total",5,2,"USD","Send")'}));
  const qty = pane.components.find(c=>c.props.label==="Quantity")!;
  pane = saved(await repo.edit({...key,operationId:"edit",expectedRevision:pane.revision,componentId:qty.id,prop:"value",value:12}));
  const calculator = pane.components;
  pane = saved(await repo.mutate(key.agentId, {...update,operationId:"second",expectedRevision:pane.revision,
    source:'root=CardPreview("Card","Body")'}));
  const card = pane.components;
  const reopened = new SurfaceRepository(dir);
  for (const direction of ["undo","redo"] as const) {
    pane = saved(await reopened.history({...key,direction,operationId:direction,expectedRevision:pane.revision}));
    assert.deepEqual(pane.components,direction==="undo" ? calculator : card);
  }
  const restored = new SurfaceRepository(dir);
  saved(await restored.mutate(key.agentId, {...update,operationId:"end",expectedRevision:pane.revision,source:'root=Text("Done")'}));
  const snapshot = await restored.read(key.agentId,surfaceId);
  assert.ok(snapshot);
  const result = JSON.parse(snapshot.source)[0].createSurface;
  assert.deepEqual(result.dataModel,{unrelated:21});
  assert.deepEqual(result.components,[{id:"root",component:"Text",text:"Done"}]);
});

test("native A2UI: replacing a preset retires only its own inputs across restarts and native reads", () => {
  const surfaceId = "work";
  const root = { id: "root", component: "Column", children: ["group", "group.2"] };
  const peer = { id: "group.2", component: "NumberInput", label: "Other", value: { "@path": "/iui0_group_qty" } };
  const dataModel = { iui0_group_qty: 87, unused: "Keep me" };
  const createSurface = { surfaceId, dataModel, components: [root, peer, { id: "group", component: "Text", text: "Pending" }] };
  const layout = (children: string[]) => JSON.stringify([{ version: "1.0", updateComponents: {
    surfaceId, components: [{ ...root, children }],
  } }]);
  const original = applyProgram(undefined, JSON.stringify([{ version: "1.0", createSurface }]));
  const edited = changeValue(original, peer.id, "value", 81);
  const detached = applyProgram(edited, layout(["group"]));
  const card = applyProgram(detached, 'group=CardPreview("Sample","Body","Send")');
  let state = persist(card);
  for (const qty of [3, 5, 7]) {
    const next = applyProgram(JSON.parse(JSON.stringify(state)), 'group=Calculator("Total",' + qty + ',4,"USD","Use")');
    const { components } = project(next);
    const button = components.find(c => c.type === "Button")!;
    assert.equal(submissionMessage(components, button.id), "Use\nQuantity: " + qty + "\nUnit price: 4");
    const price = components.find(c => c.props.label === "Unit price")!;
    state = persist(changeValue(next, price.id, "value", 13));
    const read = JSON.parse(readDeclarations(state).source)[0].createSurface;
    // A calculator owns two values. The detached peer and unused native data still belong to the pane.
    const expected = [81, "Keep me", qty, 13].sort();
    assert.deepEqual(Object.values(state.dataModel).sort(), expected);
    assert.deepEqual(Object.values(read.dataModel).sort(), expected);
    assert.deepEqual(read.components.map((c: { id: string }) => c.id).sort(), [...components.map(c => c.id), peer.id].sort());
  }
  const removed = applyProgram(state, 'group=Text("Done")');
  const restored = applyProgram(persist(removed), layout(root.children));
  assert.equal(project(restored).components.find(c => c.id === peer.id)?.props.value, 81);
  const read = JSON.parse(readDeclarations(restored).source)[0].createSurface;
  assert.deepEqual(read.dataModel, { ...dataModel, iui0_group_qty: 81 });
  assert.deepEqual(read.components.find((c: { id: string }) => c.id === peer.id), peer);
});

test("native A2UI: an unchanged card stays the same size through repeated replacements", () => {
  const components = [{id: "root", component: "Text", text: "Initial"}];
  const native = applyProgram(undefined, JSON.stringify([{version:"1.0",createSurface:{surfaceId,components}}]));
  const source = 'root=CardPreview("Layout","Example","Send")';
  const first = persist(applyProgram(native,source));
  let current = first;
  for(let i=1;i<125;i++)current=persist(applyProgram(current,source));
  assert.equal(JSON.stringify(current).length,JSON.stringify(first).length);
  assert.deepEqual(readDeclarations(current),readDeclarations(first));
});

test("a literal that resembles a retired input is not a data binding", () => {
  const original = applyProgram(undefined,'root=Calculator("Price",1,12)',surfaceId);
  const price = project(original).components.find(c=>c.props.label==="Unit price")!;
  const native = applyProgram(original,JSON.stringify([{version:"1.0",updateComponents:{surfaceId,
    components:[{id:"other",component:"Text",text:"Other"}]}}]));
  const changed = applyProgram(native,'root=Text('+JSON.stringify(price.binding)+')');
  assert.equal(project(changed).components[0].props.text,price.binding);
  assert.deepEqual(changed.dataModel,{});
});

test("compact to native: a detached consumer keeps its input while unshared inputs retire", () => {
  const original = applyProgram(undefined,'item=Calculator("Price",2,4,"USD")\nroot=Column([item])',surfaceId);
  const components = project(original).components;
  const qty = components.find(c=>c.props.label==="Quantity")!;
  const price = components.find(c=>c.props.label==="Unit price")!;
  const edited = changeValue(changeValue(original,qty.id,"value",37),price.id,"value",91);
  const retain = {id:"retained",component:"Card",child:qty.id};
  const update = (components: object[]) => JSON.stringify([{version:"1.0",updateComponents:{surfaceId,components}}]);
  const native = applyProgram(persist(edited),update([retain]));
  const changed = applyProgram(persist(native),'item=Calculator("New",1,12,"USD")');
  const restored = applyProgram(persist(changed),update([{id:"root",component:"Column",children:["item","retained"]}]));
  const result = project(restored);
  assert.equal(result.components.find(c=>c.id===qty.id)?.props.value,37);
  assert.deepEqual(result.components.filter(c=>c.type==="NumberInput").map(c=>c.props.value),[1,12,37]);
  assert.deepEqual(Object.values(result.dataModel).sort(),[1,12,37]);
});

test("a detached native decision can reference a retired preset's editor by binding or by a static field list", () => {
  const pane = applyProgram(undefined,'item=Calculator("Price",2,4)\nroot=Column([item])',surfaceId);
  const qty = project(pane).components.find(c=>c.props.label==="Quantity")!;
  const edited = changeValue(pane,qty.id,"value",18);
  const set = (components:object[]) => ({version:"1.0",updateComponents:{surfaceId,components}});
  for(const fields of [[{"@input":"/"+qty.binding!.slice(1)}], {"@path":"/fields"}]){
    const native = applyProgram(persist(edited),JSON.stringify([
      {version:"1.0",updateDataModel:{surfaceId,path:"/fields",value:[qty.id]}},
      set([{id:"choice",component:"GuidedChoice",topic:"Plan",options:[
        {id:"a",title:"One",detail:"First"},{id:"b",title:"Two",detail:"Second"}],fields}]),
    ]));
    const removed = applyProgram(persist(native),'item=Text("Done")');
    const restored = applyProgram(persist(removed),JSON.stringify([set([{id:"root",component:"Column",children:[qty.id,"choice"]}])]));
    assert.equal(submissionMessage(project(restored).components,"choice",{optionId:"a"}),"Plan: One.\nQuantity: 18");
  }
});
