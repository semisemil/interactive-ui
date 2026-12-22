import { savedSurface as success } from "./surface-result.ts";
import assert from "node:assert/strict";
import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import test, { type TestContext } from "node:test";
import type { EditInput, RenderInput, Result, SurfaceEvent, SurfaceView, Json } from "../shared/surface.ts";

import { linkedDisplay } from "../shared/links.ts";
import { SurfaceRepository } from "../server/repository.ts";

const agentId = "agent-alpha";
const surfaceId = "tasks";
const todoSource = [
  '$tasks = [{id:"t1",text:"Research",done:false},{id:"t2",text:"Draft",done:false}]',
  '$schedule = [{id:"m1",text:"Release",date:"2026-12-15",status:"pending"}]',
  'todo = Todo("Tasks", $tasks)',
  'plan = Plan("Schedule", $schedule)',
  'root = Column([todo, plan])',
].join("\n");
const formSource = [
  '$selected = "Basic"',
  '$quantity = 2',
  'choice = ChoiceForm("Plan", ["Basic","Pro","Team"], $selected)',
  'calc = Calculator("Estimate", $quantity, 12)',
  'root = Column([choice,calc])',
].join("\n");

const inputSource = `$answers = {}
form = InputForm("Release",[{id:"note",label:"Notes",type:"textarea",required:true},{id:"features",label:"Features",type:"multiselect",options:["CSV","SSO"]},{id:"ready",label:"Approve",type:"checkbox",required:true}],$answers)
summary = Card("Summary",[Text("Release overview")])
root = Tabs("Review",["Answers","Summary"],[form,summary])`;

test("input form validates, persists drafts, prepares without sending and sends exactly once",async t=>{
  const {root,repo}=await fixture(t);
  const created=success(await repo.mutate(agentId,{operation:"create",surfaceId,title:"Release",source:inputSource,operationId:"input-create"}));
  assert.equal(component(created,"root").type,"Tabs");
  const sent:string[]=[];
  const send=async(message:string)=>{sent.push(message);};
  const empty=await repo.submit({agentId,surfaceId,componentId:"form",operationId:"empty",expectedRevision:created.revision},send);
  failure(empty);assert.match(empty.error!,/required/);assert.equal(sent.length,0);
  const answers={note:"Keep my Korean note 한글\nSecond line",features:["CSV"],ready:true};
  const edited=success(await repo.edit({agentId,surfaceId,componentId:"form",prop:"answers",value:answers,operationId:"input-edit",expectedRevision:created.revision}));
  const stale=await repo.submit({agentId,surfaceId,componentId:"form",operationId:"stale-compose",expectedRevision:created.revision,destination:"composer"},send);
  failure(stale);assert.equal(stale.message,undefined);assert.equal(sent.length,0);
  const restored=new SurfaceRepository(root);
  assert.deepEqual(component(success(await restored.get(agentId,surfaceId)),"form").props.answers,answers);
  const prepared=await restored.submit({agentId,surfaceId,componentId:"form",operationId:"compose",expectedRevision:edited.revision,destination:"composer"},send);
  assert.equal(prepared.ok,true,prepared.error);assert.equal(sent.length,0);assert.match(prepared.message!,/한글\nSecond line/);
  const request={agentId,surfaceId,componentId:"form",operationId:"send-answers",expectedRevision:edited.revision};
  success(await restored.submit(request,send));success(await restored.submit(request,send));
  assert.equal(sent.length,1);assert.equal(sent[0],"Release\nNotes: Keep my Korean note 한글\nSecond line\nFeatures: CSV\nApprove: true");
});

test("input drafts survive delivery failure and conflicting agent updates block both destinations",async t=>{
  const {repo}=await fixture(t);
  let surface=success(await repo.mutate(agentId,{operation:"create",surfaceId,title:"Release",source:inputSource,operationId:"create-input"}));
  const answers={note:"User answer",ready:true};
  surface=success(await repo.edit({agentId,surfaceId,componentId:"form",prop:"answers",value:answers,operationId:"edit-input",expectedRevision:surface.revision}));
  failure(await repo.submit({agentId,surfaceId,componentId:"form",operationId:"failed-send",expectedRevision:surface.revision},async()=>{throw Error("offline");}));
  assert.deepEqual(component(success(await repo.get(agentId,surfaceId)),"form").props.answers,answers);
  surface=success(await repo.mutate(agentId,{operation:"update",surfaceId,source:'$answers = {note:"Agent answer",ready:true}',expectedRevision:surface.revision,operationId:"agent-input"}));
  assert.equal(surface.conflicts.length,1);
  for(const destination of ["send","composer"] as const) {
    const result=await repo.submit({agentId,surfaceId,componentId:"form",operationId:destination,expectedRevision:surface.revision,destination},async()=>{assert.fail("conflict must not send");});
    failure(result);assert.match(result.error!,/conflict/);
  }
  surface=success(await repo.edit({agentId,surfaceId,componentId:"form",prop:"answers",value:answers,resolve:"user",operationId:"resolve-input",expectedRevision:surface.revision}));
  const prepared=await repo.submit({agentId,surfaceId,componentId:"form",operationId:"resolved-compose",expectedRevision:surface.revision,destination:"composer"},async()=>{assert.fail("compose must not send");});
  assert.equal(prepared.ok,true,prepared.error);assert.match(prepared.message!,/User answer/);
});

test("tabs reject mismatched labels and form edits reject unknown fields or invalid choices atomically",async t=>{
  const {repo}=await fixture(t);
  failure(await repo.mutate(agentId,{operation:"create",surfaceId,title:"Bad tabs",source:'root = Tabs("Bad",["One","Two"],[Text("Only one")])',operationId:"bad-tabs"}));
  let surface=success(await repo.mutate(agentId,{operation:"create",surfaceId,title:"Form",source:inputSource,operationId:"valid-tabs"}));
  const invalidAnswers: Json[] = [{unknown:"oops"},{features:["Missing"]},{features:["CSV","CSV"]},{ready:"true"}];
  for(const value of invalidAnswers) {
    failure(await repo.edit({agentId,surfaceId,componentId:"form",prop:"answers",value,operationId:JSON.stringify(value),expectedRevision:surface.revision}));
    assert.deepEqual(component(success(await repo.get(agentId,surfaceId)),"form").props.answers,{});
  }
});

async function fixture(t: TestContext) {
  const root = await mkdtemp(join(tmpdir(), "interactive-ui-repository-"));
  t.after(async () => {
    // Only remove this test's uniquely allocated fixture directory.
    assert.ok(dirname(resolve(root)) === resolve(tmpdir()));
    await rm(root, { recursive: true, force: true });
  });
  return { root, repo: new SurfaceRepository(root) };
}


function failure(result: Result): void {
  assert.equal(result.ok, false, "invalid operation unexpectedly succeeded");
  assert.ok(result.error, "failure must explain the error");
}

function component(surface: SurfaceView, id: string) {
  const view = surface.components.find(item => item.id === id);
  assert.ok(view, "missing stable component ID: " + id);
  return view;
}

function create(source: string, options: Partial<RenderInput> = {}): RenderInput {
  return {
    operation: "create", operationId: "create-1", surfaceId, source,
    title: "Work", presentation: "inline", ...options,
  };
}

function update(source: string, revision: number, operationId: string): RenderInput {
  return { operation: "update", surfaceId, expectedRevision: revision, operationId, source };
}

function edit(revision: number, operationId: string, fields: Partial<EditInput>): EditInput {
  return {
    agentId, surfaceId, expectedRevision: revision, operationId,
    componentId: "todo", prop: "items", value: true, ...fields,
  };
}

test("partial updates keep identities, user edits, and unaffected data; rejected updates are atomic", async t => {
  const { repo, root } = await fixture(t);
  const initial = success(await repo.mutate(agentId, create(todoSource)));
  assert.equal(initial.agentId, agentId);
  assert.equal(initial.surfaceId, surfaceId);
  assert.equal(initial.revision, 1);
  assert.deepEqual(component(initial, "todo").props.items, [
    { id: "t1", text: "Research", done: false },
    { id: "t2", text: "Draft", done: false },
  ]);

  const checked = success(await repo.edit(edit(initial.revision, "check-t1", {
    itemId: "t1", field: "done", value: true,
  })));
  assert.ok(checked.revision > initial.revision);
  assert.deepEqual(component(checked, "todo").props.items, [
    { id: "t1", text: "Research", done: true },
    { id: "t2", text: "Draft", done: false },
  ]);

  // An agent changes only the schedule declaration, not root or Todo.
  const patched = success(await repo.mutate(agentId, update(
    '$schedule = [{id:"m1",text:"Release",date:"2026-12-18",status:"pending"}]',
    checked.revision, "date",
  )));
  assert.deepEqual(component(patched, "todo").props, component(checked, "todo").props);
  assert.deepEqual(component(patched, "plan").props.items, [
    { id: "m1", text: "Release", date: "2026-12-18", status: "pending" },
  ]);
  assert.deepEqual(patched.components.map(item => item.id), checked.components.map(item => item.id));

  const stale=await repo.mutate(agentId, update('$tasks = []', initial.revision, "stale"));
  failure(stale);
  assert.ok(stale.snapshot);
  assert.equal(stale.snapshot.revision, (await repo.read(agentId,surfaceId))?.revision);
  assert.equal(stale.snapshot.source,(await repo.read(agentId,surfaceId))?.source);
  assert.deepEqual(success(await repo.get(agentId, surfaceId)), patched);

  // One bad statement must reject an otherwise valid data patch atomically.
  failure(await repo.mutate(agentId, update(
    '$schedule = []\ntodo = UnsupportedPreset("Unknown")', patched.revision, "bad-patch",
  )));
  assert.deepEqual(success(await repo.get(agentId, surfaceId)), patched);
  failure(await repo.mutate(agentId, update(
    'todo = Todo("Tasks", [{id:"t1",text:"Research",done:true}])',
    patched.revision, "unbind",
  )));
  assert.deepEqual(success(await repo.get(agentId, surfaceId)), patched);

  const reordered = success(await repo.mutate(agentId, update(
    '$tasks = [{id:"t2",text:"Draft",done:false},{id:"t1",text:"Research",done:true}]',
    patched.revision, "reorder",
  )));
  const checkedAgain = success(await repo.edit(edit(reordered.revision, "check-t2", {
    itemId: "t2", field: "done", value: true,
  })));
  assert.deepEqual(component(checkedAgain, "todo").props.items, [
    { id: "t2", text: "Draft", done: true },
    { id: "t1", text: "Research", done: true },
  ]);

  // Reconstruct the repository from the real persisted file, without replaying chat.
  const restored = new SurfaceRepository(root);
  assert.deepEqual(success(await restored.get(agentId, surfaceId)), checkedAgain);
  const read = await restored.read(agentId, surfaceId);
  assert.ok(read);
  assert.ok(JSON.stringify(read).includes("2026-12-18"));
});

test("a failed read releases the queue; racing edits publish only accepted revisions in request order", async t => {
  const { repo, root } = await fixture(t);
  const original = success(await repo.mutate(agentId, create(todoSource)));
  const [file] = (await readdir(root)).filter(name => name.endsWith(".json"));
  const book = join(root, file);
  const saved = await readFile(book);
  const revisions: number[] = [];
  t.after(repo.subscribe(agentId, () => { throw Error("disconnected"); }));
  t.after(repo.subscribe(agentId, event => revisions.push(event.surface.revision)));

  await writeFile(book, "{");
  await assert.rejects(repo.list(agentId), SyntaxError);
  assert.equal(await readFile(book, "utf8"), "{");
  await writeFile(book, saved);

  const first = { agentId, surfaceId, componentId: "todo", prop: "items", itemId: "t1", field: "done",
    expectedRevision: original.revision, operationId: "first", value: true };
  const second = { ...first, operationId: "second", itemId: "t2" };
  const [accepted, stale, replay, corrected] = await Promise.all([
    repo.edit(first), repo.edit(second), repo.edit(first), repo.edit({ ...second, expectedRevision: 2 }),
  ]);
  assert.equal(success(accepted).revision, 2);
  failure(stale);
  assert.equal(stale.surface?.revision, 2);
  assert.equal(success(replay).revision, 2);
  assert.equal(success(corrected).revision, 3);
  assert.deepEqual(revisions, [2, 3]);
  const restored = success(await new SurfaceRepository(root).get(agentId, surfaceId));
  assert.deepEqual(component(restored, "todo").props.items, [
    { id: "t1", text: "Research", done: true }, { id: "t2", text: "Draft", done: true },
  ]);
});

test("agent ownership, operation idempotency, deletion and live pane requests survive the public repository boundary", async t => {
  const { repo, root } = await fixture(t);
  const events: SurfaceEvent[] = [];
  const otherEvents: SurfaceEvent[] = [];
  const unsubscribe = repo.subscribe(agentId, event => events.push(event));
  const unsubscribeOther = repo.subscribe("agent-beta", event => otherEvents.push(event));
  t.after(unsubscribe);
  t.after(unsubscribeOther);

  const original = success(await repo.mutate(agentId, create(todoSource, { presentation: "pane" })));
  const originalEventCount = events.length;
  const open = events.filter(event => event.type === "open");
  assert.equal(open.length, 1, "fresh Pane creation requests open once");
  assert.equal(open[0].surface.surfaceId, surfaceId);
  assert.equal(otherEvents.length, 0);

  const duplicate = success(await repo.mutate(agentId, create(todoSource, { presentation: "pane" })));
  assert.equal(duplicate.revision, original.revision);
  assert.equal(events.length, originalEventCount, "duplicate operation must not emit another event");

  failure(await repo.mutate(agentId, create(todoSource, { operationId: "duplicate-other-id" })));
  assert.equal(events.length, originalEventCount);

  const other = success(await repo.mutate("agent-beta", create(todoSource, { title: "Other owner" })));
  assert.equal(other.agentId, "agent-beta");
  assert.equal(other.title, "Other owner");
  assert.equal((await repo.list(agentId)).filter(item => !item.deleted).length, 1);
  assert.equal((await repo.list("agent-beta")).filter(item => !item.deleted).length, 1);
  assert.equal(success(await repo.get(agentId, surfaceId)).title, "Work");

  const reopened = new SurfaceRepository(root);
  const replay: SurfaceEvent[] = [];
  const stop = reopened.subscribe(agentId, event => replay.push(event));
  t.after(stop);
  assert.equal(replay.filter(event => event.type === "open").length, 0, "restart must not reopen old panes");

  const edited = success(await reopened.edit(edit(original.revision, "edit-after-reload", { itemId: "t1", field: "done" })));
  const repeatEdit = success(await reopened.edit(edit(original.revision, "edit-after-reload", { itemId: "t1", field: "done" })));
  assert.equal(repeatEdit.revision, edited.revision);
  assert.equal(replay.filter(event => event.type === "open").length, 0);
  assert.ok(replay.some(event => event.type === "changed" && event.surface.revision === edited.revision));

  const beforeDelete = replay.length;
  stop();
  const deleted = success(await reopened.mutate(agentId, {
    operation: "delete", surfaceId, operationId: "delete-1", expectedRevision: edited.revision,
  }));
  assert.equal(deleted.deleted, true);
  assert.equal(replay.length, beforeDelete, "unsubscribe must stop notifications");
  assert.equal((await reopened.list(agentId)).filter(item => !item.deleted).length, 0);
  failure(await reopened.mutate(agentId, create(todoSource, { operationId: "recreate" })));
  failure(await reopened.mutate(agentId, update('$tasks=[]', deleted.revision, "dead-update")));
  assert.equal(success(await reopened.get("agent-beta", surfaceId)).deleted, false);

  const preset = success(await reopened.mutate(agentId,create('$items=[]\nTable("New work",{edit:["done"]},$items)',
    {surfaceId:"new-work",title:"New work",operationId:"new-work"})));
  assert.equal(preset.title, "New work");
  assert.notEqual(preset.surfaceId, surfaceId);
  assert.equal(preset.components.some(item => item.type === "Table"), true);
});

test("draft edits survive unrelated changes, expose overlaps, and cannot be submitted until resolved", async t => {
  const { repo } = await fixture(t);
  const initial = success(await repo.mutate(agentId, create(formSource)));
  const draft = success(await repo.edit(edit(initial.revision, "select-pro", {
    componentId: "choice", prop: "selected", value: "Pro",
  })));
  assert.equal(component(draft, "choice").props.selected, "Pro");

  const independent = success(await repo.mutate(agentId, update('$quantity=3', draft.revision, "qty")));
  assert.equal(component(independent, "choice").props.selected, "Pro");
  assert.equal(linkedDisplay(component(independent, "calc~total"),new Map(independent.components.map(c=>[c.id,c])))?.props.value, 36);

  const overlapping = success(await repo.mutate(agentId, update('$selected="Team"', independent.revision, "agent-plan")));
  assert.deepEqual(overlapping.conflicts, [{
    componentId: "choice", prop: "selected", value: "Pro", serverValue: "Team",
  }]);
  let sent = 0;
  failure(await repo.submit({
    agentId, surfaceId, expectedRevision: overlapping.revision, operationId: "blocked-submit", componentId: "choice",
  }, async () => { sent++; }));
  assert.equal(sent, 0, "unresolved conflict must not send to agent");

  const resolved = success(await repo.edit(edit(overlapping.revision, "accept-server", {
    componentId: "choice", prop: "selected", resolve: "server", value: "Team",
  })));
  assert.deepEqual(resolved.conflicts, []);
  assert.equal(component(resolved, "choice").props.selected, "Team");
});

test("failed submission preserves input and in-flight acknowledgement cannot clear a later edit", async t => {
  const { repo } = await fixture(t);
  const initial = success(await repo.mutate(agentId, create(formSource)));
  const first = success(await repo.edit(edit(initial.revision, "select-pro", {
    componentId: "choice", prop: "selected", value: "Pro",
  })));
  const messages: string[] = [];

  failure(await repo.submit({
    agentId, surfaceId, expectedRevision: first.revision, operationId: "failed-send", componentId: "choice",
  }, async message => {
    messages.push(message);
    throw new Error("transport failure");
  }));
  const afterFailure = success(await repo.get(agentId, surfaceId));
  assert.equal(component(afterFailure, "choice").props.selected, "Pro");

  let release!: () => void;
  const sendGate = new Promise<void>(resolve => { release = resolve; });
  let sendEntered!: () => void;
  const entered = new Promise<void>(resolve => { sendEntered = resolve; });
  const pending = repo.submit({
    agentId, surfaceId, expectedRevision: afterFailure.revision, operationId: "send-pro", componentId: "choice",
  }, async message => {
    messages.push(message);
    sendEntered();
    await sendGate;
  });
  try {
    await Promise.race([
      entered,
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error("submit did not begin sending")), 3000)),
    ]);
    assert.match(messages.at(-1) ?? "", /Pro/);

    // An edit during a blocked network send must complete without waiting for acknowledgement.
    const current = success(await repo.get(agentId, surfaceId));
    const newer = await Promise.race([
      repo.edit(edit(current.revision, "select-team", { componentId: "choice", prop: "selected", value: "Team" })),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error("submit blocked an unrelated UI edit")), 3000)),
    ]);
    assert.equal(component(success(newer), "choice").props.selected, "Team");
  } finally {
    release();
  }
  success(await pending);
  const afterAck = success(await repo.get(agentId, surfaceId));
  assert.equal(component(afterAck, "choice").props.selected, "Team", "ack must not clear a more recent input");

  success(await repo.submit({
    agentId, surfaceId, expectedRevision: afterAck.revision, operationId: "send-team", componentId: "choice",
  }, async message => { messages.push(message); }));
  assert.match(messages.at(-1) ?? "", /Team/);
  const afterTeam = success(await repo.get(agentId, surfaceId));
  const count = messages.length;
  success(await repo.submit({
    agentId, surfaceId, expectedRevision: afterAck.revision, operationId: "send-team", componentId: "choice",
  }, async message => { messages.push(message); }));
  assert.equal(messages.length, count, "successful operation replay must not resend");
  assert.equal(success(await repo.get(agentId, surfaceId)).revision, afterTeam.revision);
});

test("chart and comparison projection preserve data; oversized persisted surfaces are rejected", async t => {
  const { repo } = await fixture(t);
  const source = [
    'chart = Chart("Revenue", ["Jan","Feb"], [12,24])',
    'comparison = Comparison("Costs", [{name:"Local",value:9},{name:"Remote",value:17}])',
    '$units = 3',
    'calc = Calculator("Estimate", $units, 12)',
    'root = Column([chart,comparison,calc])',
  ].join("\n");
  const created = success(await repo.mutate(agentId, create(source)));
  assert.deepEqual(component(created, "chart").props.labels, ["Jan", "Feb"]);
  assert.deepEqual(component(created, "chart").props.values, [12, 24]);
  assert.deepEqual(component(created, "comparison").props, {title:"Costs",labels:["Local","Remote"],values:[9,17],unit:""});
  assert.equal(linkedDisplay(component(created, "calc~total"),new Map(created.components.map(c=>[c.id,c])))?.props.value, 36);
  const adjusted = success(await repo.edit(edit(created.revision, "adjust-quantity", {
    componentId: "calc", prop: "quantity", value: 5,
  })));
  assert.equal(linkedDisplay(component(adjusted, "calc~total"),new Map(adjusted.components.map(c=>[c.id,c])))?.props.value, 60);
  assert.deepEqual(component(adjusted, "chart").props, component(created, "chart").props);

  failure(await repo.mutate(agentId, update('chart = Chart("Revenue", ["Jan"], [12,24])', adjusted.revision, "bad-chart")));
  assert.deepEqual(success(await repo.get(agentId, surfaceId)), adjusted);

  // The source itself is below 60 KiB. The source plus initialized reactive data
  // exceeds the persisted Surface limit; no oversized record may be committed.
  const rows = Array.from({ length: 45 }, (_, index) => ({
    id: "large-" + index, text: "x".repeat(1000), done: false,
  }));
  const oversized = '$tasks = ' + JSON.stringify(rows) + '\nroot = Todo("Large", $tasks)';
  assert.ok(Buffer.byteLength(oversized, "utf8") < 60 * 1024);
  failure(await repo.mutate(agentId, create(oversized, { surfaceId: "large", operationId: "oversize" })));
  failure(await repo.get(agentId, "large"));
  assert.deepEqual(success(await repo.get(agentId, surfaceId)), adjusted);
});

test("all gallery programs parse and project through the production OpenUI engine", async () => {
  const { gallery } = await import("../shared/gallery.ts");
  const { applyProgram, project, catalogHelp } = await import("../shared/engine.ts");
  const rendered = new Set<string>();
  for(const example of gallery) {
    const {components} = project(applyProgram(undefined,example.source));
    assert.ok(components.length>0, example.id);
    assert.equal(new Set(components.map(c=>c.id)).size,components.length, example.id);
    components.forEach(component=>rendered.add(component.type));
  }
  for(const type of ["Metric","Play","Scene","Reveal","Table","Checkbox","Select","Row","Kanban","Diagram","GuidedChoice","Button","Chart","NumberInput","InputForm","Card","Text"]) assert.ok(rendered.has(type),type);
  assert.match(catalogHelp("data"),/Table\(/);
  assert.doesNotMatch(catalogHelp("data"),/Calendar\(/);
  assert.throws(()=>applyProgram(undefined,'root = Table("Invalid",["A","B"],[[1]])'),/column count/);
});

test("Kanban and Schedule preserve edits, reject invalid items, and restore after restart", async t => {
  const {repo,root}=await fixture(t);
  const source=[
    '$cards = [{id:"a",text:"Review",status:"To do"},{id:"b",text:"Build",status:"Doing"}]',
    '$events = [{id:"e",text:"Release",date:"2026-12-18"}]',
    'board = Kanban("Board",["To do","Doing","Done"],$cards)',
    'schedule = Schedule("Schedule","2026-12",$events)',
    'root = Column([board,schedule])',
  ].join("\n");
  const initial=success(await repo.mutate(agentId,create(source)));
  const moved=success(await repo.edit(edit(initial.revision,"move",{componentId:"board",itemId:"a",field:"status",value:"Done"})));
  assert.deepEqual(component(moved,"board").props.items,[{id:"a",text:"Review",status:"Done"},{id:"b",text:"Build",status:"Doing"}]);
  const rescheduled=success(await repo.edit(edit(moved.revision,"reschedule",{componentId:"schedule",itemId:"e",field:"date",value:"2026-12-20"})));
  assert.deepEqual(component(rescheduled,"schedule").props.items,[{id:"e",text:"Release",date:"2026-12-20"}]);
  failure(await repo.edit(edit(rescheduled.revision,"invalid-date",{componentId:"schedule",itemId:"e",field:"date",value:"2026-02-30"})));
  failure(await repo.edit(edit(rescheduled.revision,"invalid-status",{componentId:"board",itemId:"a",field:"status",value:"Unknown"})));
  const added=success(await repo.edit(edit(rescheduled.revision,"add-card",{componentId:"board",value:[...component(rescheduled,"board").props.items as [],{id:"c",text:"Test",status:"To do"}]})));
  const patched=success(await repo.mutate(agentId,update('schedule = Schedule("Updated","2027-01",$events)',added.revision,"change-month")));
  assert.deepEqual(component(patched,"board").props,component(added,"board").props);
  assert.deepEqual(component(patched,"schedule").props.items,component(rescheduled,"schedule").props.items);
  assert.deepEqual(success(await new SurfaceRepository(root).get(agentId,surfaceId)),patched);
  for(const [preset,call] of [["Kanban",'Kanban("Cards",["To do","Done"],$items)'],["Table",'Table("Dates",{edit:["date"],month:"2026-12"},$items)']]){
    const created=success(await repo.mutate(agentId,create('$items=[]\n'+call,{surfaceId:"new-"+preset,operationId:"new-"+preset})));
    assert.equal(created.components[0].type,preset);
    assert.deepEqual(created.components[0].props.items,[]);
  }
});

test("Pele renders directed graphs including cycles and returns SVG node identifiers",async()=>{
  const {applyProgram}=await import("../shared/engine.ts");
  const {renderDiagram}=await import("../server/diagram-renderer.ts");
  const nodes=[{id:"a",text:"Start"},{id:"b",text:"Review"},{id:"c",text:"Done"}];
  const edges=[{from:"a",to:"b"},{from:"b",to:"a"},{from:"b",to:"c"}];
  assert.doesNotThrow(()=>applyProgram(undefined,"root = Diagram(\"Flow\","+JSON.stringify(nodes)+","+JSON.stringify(edges)+")"));
  assert.throws(()=>applyProgram(undefined,'root = Diagram("Invalid",[{id:"a",text:"A"}],[{from:"a",to:"missing"}])'),/endpoints/);
  const colors={surface0:"#191b1a",surface1:"#202321",surface2:"#282c29",foreground:"#ffffff",foregroundMuted:"#aaaaaa",border:"#454a47",accent:"#36a070"};
  for(const width of [320,900]){
    const image=renderDiagram({nodes,edges,width,colors});
    assert.ok(image.width>0&&image.height>0);
    for(let index=0;index<nodes.length;index++)assert.ok(image.svg.includes('data-id="n'+index+'"'));
    assert.ok(image.svg.includes("<svg"));
    assert.match(image.svg,/font-family:var\(--pele-font,\s*inherit\)/);
  }
  const korean=renderDiagram({nodes:[{id:"a",text:"검증 및 사용자 리뷰"},{id:"b",text:"<script>unsafe</script>"}],edges:[{from:"a",to:"b"}],width:360,colors});
  assert.ok(korean.svg.includes("검증"));
  assert.ok(!korean.svg.includes("<script>unsafe</script>"));
  assert.throws(()=>renderDiagram({nodes,edges:[{from:"a",to:"missing"}],width:320,colors}),/Invalid diagram graph/);
});

test("tab labels and rails never combine a rounded edge with a bottom-only selection line",async()=>{
  const {tabStyle}=await import("../client/form-styles.ts");
  const {themeIds}=await import("../client/theme.ts");
  for(const styleId of themeIds){
    const {list,item,selected}=tabStyle({styleId,foreground:"#ffffff",foregroundMuted:"#aaaaaa",accent:"#36a070",
      accentForeground:"#101418",surface0:"#191b1a",surface1:"#202321",surface2:"#282c29",border:"#454a47",
      statusSuccess:"#34D399",statusWarning:"#F59E0B",statusDanger:"#EF4444"});
    const active={...item,...selected};
    if(styleId==="fieldwork")assert.notEqual(active.backgroundColor,item.backgroundColor??list.backgroundColor);
    for(const style of [list,item,active]){
      const bottomOnly=(style.borderBottomWidth??0)>(style.borderWidth??0);
      const rounded=Boolean(style.borderRadius||style.borderBottomLeftRadius||style.borderBottomRightRadius);
      assert.ok(!(rounded&&bottomOnly),styleId+" has a curved underline");
      if(styleId==="fieldwork")assert.ok(!bottomOnly,"Fieldwork uses a filled selection instead of an underline");
    }
  }
});

test("signed bar charts share a zero baseline and a finite scale",async()=>{
  const {barDomain}=await import("../client/chart-domain.ts");
  const mixed=barDomain([-4,0,12]);
  assert.equal(mixed.zero,25);
  assert.equal(mixed.bar(-4).left,0);
  assert.equal(mixed.bar(-4).width,25);
  assert.equal(mixed.bar(12).left,25);
  assert.equal(mixed.bar(12).width,75);
  assert.equal(mixed.bar(0).width,0);
  assert.equal(barDomain([5,10]).bar(5).width,50);
  assert.equal(barDomain([-10,-5]).bar(-5).left,50);
  assert.equal(barDomain([0,0]).bar(0).width,0);
  const large=barDomain([-Number.MAX_VALUE,Number.MAX_VALUE]);
  assert.equal(large.zero,50);
  assert.equal(large.bar(Number.MAX_VALUE).width,50);
});

test("scoped reads return current requested state and omit unrelated declarations",async t=>{
  const {repo}=await fixture(t);
  const initial=success(await repo.mutate(agentId,create(todoSource)));
  const changed=success(await repo.edit(edit(initial.revision,"check-first",{itemId:"t1",field:"done",value:true})));
  const full=await repo.read(agentId,surfaceId);
  const partial=await repo.read(agentId,surfaceId,["todo","$tasks"]);
  assert.ok(full&&partial);
  assert.equal(full.revision,changed.revision);
  assert.ok(full.source.includes("$tasks ="));
  const {applyProgram}=await import("../shared/engine.ts");
  assert.deepEqual(applyProgram(undefined,full.source).dataModel.$tasks,[{id:"t1",text:"Research",done:true},{id:"t2",text:"Draft",done:false}]);
  assert.ok(!Object.hasOwn(full,"agentId"));
  assert.equal(partial.revision,changed.revision);
  assert.ok(partial.source.includes('todo = Todo("Tasks", $tasks)'));
  assert.ok(partial.source.includes('"done":true'));
  assert.ok(!partial.source.includes("$schedule"));
  assert.ok(JSON.stringify(partial).length<JSON.stringify(full).length);
  await assert.rejects(repo.read(agentId,surfaceId,["unknown"]),/Unknown declarations/);
  const updated=success(await repo.mutate(agentId,update('$tasks = [{id:"t1",text:"Research",done:true},{id:"t2",text:"Draft",done:true}]',partial.revision,"complete")));
  assert.deepEqual(component(updated,"plan").props,component(changed,"plan").props);
});

test("table and board distribute spare width without shrinking minimum columns",async()=>{
  const {spreadWidths,estimateTextWidth,tableColumnWidths}=await import("../client/responsive.ts");
  assert.deepEqual(spreadWidths([100,120,100],800),[260,280,260]);
  assert.deepEqual(spreadWidths([176,176,176],300,12),[176,176,176]);
  assert.equal(spreadWidths([176,176,176],799,12).reduce((sum,width)=>sum+width,24),799);
  assert.ok(estimateTextWidth("개선 작업물")>estimateTextWidth("Status"),"CJK text width must exceed equal-length ASCII");
  const long=[212,220,220,200], text=[false,false,false,false], floors=[120,120,120,120];
  for(const room of [480,521,739,811]){
    const wrapped=tableColumnWidths(long,text,room,floors);
    assert.equal(wrapped.reduce((sum,w)=>sum+w,0),room);
    assert.ok(wrapped.every((w,i)=>w>=floors[i]&&w<=long[i]));
  }
  assert.deepEqual(tableColumnWidths(long,text,320,floors),floors);
  assert.deepEqual(tableColumnWidths([220,93],[false,true],265,[120,93]),[172,93]);
  const wide=tableColumnWidths([96,80,80],[false,true,true],960);
  assert.equal(wide.reduce((sum,w)=>sum+w,0),960);
  assert.ok(wide[1]<=136&&wide[2]<=136,"wide numeric columns stay compact");
  assert.ok(wide[0]>600,"label column absorbs wide spare space");
});

test("targeted state edits preserve unchanged values, reject stale revisions and recover without a read",async t=>{
  const {repo}=await fixture(t);
  const initial=success(await repo.mutate(agentId,create(todoSource)));
  const user=success(await repo.edit(edit(initial.revision,"user-check",{itemId:"t1",field:"done",value:true})));
  const intent={operation:"update" as const,operationId:"targeted",surfaceId,expectedRevision:initial.revision,stateEdits:[{state:"$tasks",itemId:"t2",field:"text" as const,value:"Draft accessibility"}]};
  const stale=await repo.mutate(agentId,intent);
  assert.equal(stale.ok,false);
  assert.equal(stale.snapshot?.revision,user.revision);
  const result=success(await repo.mutate(agentId,{...intent,expectedRevision:stale.snapshot!.revision}));
  assert.deepEqual(component(result,"todo").props.items,[{id:"t1",text:"Research",done:true},{id:"t2",text:"Draft accessibility",done:false}]);
  assert.deepEqual(component(result,"plan").props,component(user,"plan").props);
  const invalid=await repo.mutate(agentId,{...intent,operationId:"bad-targeted",expectedRevision:result.revision,stateEdits:[{state:"$tasks",itemId:"t1",field:"done",value:false},{state:"$tasks",itemId:"missing",field:"text",value:"Bad"}]});
  assert.equal(invalid.ok,false);
  assert.deepEqual(success(await repo.get(agentId,surfaceId)),result);
});

test("inline OpenUI fence only claims a complete top-level program and preserves prose",async()=>{
  const {inlineMessage,inlineMessages}=await import("../shared/inline.ts");
  const {applyProgram,project}=await import("../shared/engine.ts");
  const fence="```openui-lang\n"+todoSource+"\n```";
  assert.deepEqual(inlineMessages(fence.slice(0,-3)),[]);
  assert.deepEqual(inlineMessages("````markdown\n"+fence+"\n````"),[]);
  assert.deepEqual(inlineMessages("plain response"),[]);
  const [item]=inlineMessages("Before\n"+fence+"\nAfter");
  assert.ok(item);
  assert.deepEqual(inlineMessage("Before\n"+fence+"\nAfter"),item);
  assert.equal(inlineMessage(fence+"\n"+fence),undefined);
  assert.equal(item.before,"Before");assert.equal(item.after,"After");
  assert.equal(project(applyProgram(undefined,item.source)).components.find(c=>c.id==="todo")?.type,"Todo");
});

test("inline OpenUI renders every complete block in order with independent programs and surrounding Markdown",async()=>{
  const {inlineMessages}=await import("../shared/inline.ts");
  const {applyProgram,project}=await import("../shared/engine.ts");
  const fence=(source:string)=>"```openui-lang\n"+source+"\n```";
  const chart='root = Chart("Weekly",["Mon","Tue"],[3,8])';
  const metric='root = Metric("Total",11)';
  const example="````markdown\n"+fence(metric)+"\n````";
  const text=["## Intro",fence(todoSource),"## Comparison\n"+example,fence(chart),"## Summary",fence(metric),"Final note"].join("\r\n\r\n");
  const items=inlineMessages(text);
  assert.deepEqual(items,[
    {source:todoSource.trim(),before:"## Intro",after:""},
    {source:chart,before:"## Comparison\n"+example,after:""},
    {source:metric,before:"## Summary",after:"Final note"},
  ]);
  const types=items.map(item=>project(applyProgram(undefined,item.source)).components.map(c=>c.type));
  assert.ok(types[0].includes("Todo"));assert.deepEqual(types[1],["Chart"]);assert.deepEqual(types[2],["Metric"]);
});

test("inline OpenUI preserves unclaimed fences and trailing incomplete source between valid blocks",async()=>{
  const {inlineMessages}=await import("../shared/inline.ts");
  const source='root = Text("Same program")';
  const fence="```openui-lang\n"+source+"\n```";
  const empty="```openui-lang\n\n```";
  const other="```js\nconsole.log(1)\n```";
  const incomplete="```openui-lang\nroot = Text(";
  const items=inlineMessages([fence,empty,other,fence,incomplete].join("\n\n"));
  assert.deepEqual(items,[{source,before:"",after:""},{source,before:empty+"\n\n"+other,after:incomplete}]);
});

test("the timeline never prints a growing UI program and reveals a closed block before the turn ends", async () => {
  const { openUiTimeline } = await import("../shared/inline.ts");
  const source='root = Tabs("개발 로드맵",["사용성","최적화"],[ux,opt])\nux = Text("스크롤 최소화")\nopt = Text("중복 정리")';
  const start="5단계를 추가했습니다.\r\n\r\n```openui-lang";
  const content="\r\n"+source+"\r\n```";
  const pending={type:"plugin",kind:"inline-openui",version:1,data:{before:"5단계를 추가했습니다.",status:"pending",after:""}};
  for(let i=0;i<content.length;i++){
    assert.deepEqual(openUiTimeline(start+content.slice(0,i),"streaming"),{items:[pending]}, "offset "+i);
  }
  const expected={type:"plugin",kind:"inline-openui",version:1,data:{before:"5단계를 추가했습니다.",source,after:""}};
  assert.deepEqual(openUiTimeline(start+content,"streaming"),{items:[expected]});
  for(const phase of ["streaming","complete"] as const){
    assert.deepEqual(openUiTimeline(start+content+"\n\n단, **개발 중에도**",phase),{
      items:[{...expected,data:{...expected.data,after:"단, **개발 중에도**"}}],
    });
  }
});

test("the timeline keeps normal Markdown, other languages and quoted examples while a second UI is streaming", async () => {
  const { openUiTimeline } = await import("../shared/inline.ts");
  const example='````markdown\n```openui-lang\nroot = Text("Example")\n```\n````';
  const code='```ts\nconst copy = 42;\n```';
  for (const ordinary of ["plain",code,example,"~~~md\n```openui-lang\n~~~","```openui-language\nnot our UI","> ```openui-lang\n> root = Text()"]){
    assert.equal(openUiTimeline(ordinary,"streaming"),undefined);
    assert.equal(openUiTimeline(ordinary,"complete"),undefined);
  }
  const first='```openui-lang\nroot = Text("First")\n```';
  const text=[example,first,code,'```openui-lang\nroot = Text("Second'].join("\n\n");
  const firstItem={type:"plugin",kind:"inline-openui",version:1,data:{before:example,source:'root = Text("First")',after:""}};
  for(const phase of ["streaming","complete"] as const){
    assert.deepEqual(openUiTimeline(text,phase),{items:[firstItem,{
      type:"plugin",kind:"inline-openui",version:1,data:{before:code,status:phase==="streaming"?"pending":"incomplete",after:""}
    }]});
  }
  assert.deepEqual(openUiTimeline(text+'")\n```\nDone',"streaming"),{items:[firstItem,{
    type:"plugin",kind:"inline-openui",version:1,data:{before:code,source:'root = Text("Second")',after:"Done"}
  }]});
});

test("the timeline withholds pane JSON and unrenderable UI instead of falling back to raw code", async () => {
  const { openUiTimeline } = await import("../shared/inline.ts");
  const start='Before\n```openui-pane\n';
  const body='{"operation":"create","surfaceId":"plan","title":"Title","source":"root = Text()"}';
  for(let i=0;i<=body.length;i++){
    const view=openUiTimeline(start+body.slice(0,i),"streaming");
    assert.ok(view);
    assert.deepEqual(view.items.map(item=>item.data),[{before:"Before",status:"pending",after:""}]);
  }
  const command=start+body+"\n```";
  for(const phase of ["streaming","complete"] as const){
    assert.deepEqual(openUiTimeline(command.slice("Before\n".length),phase),{items:[]});
    assert.deepEqual(openUiTimeline(command+"\nAfter",phase)?.items.map(item=>item.data),[{before:"Before",after:"After"}]);
    assert.deepEqual(openUiTimeline(command+"\nAfter\n```openui-lang\nroot = Text(1)\n```",phase)?.items.map(item=>item.data),
      [{before:"Before\n\nAfter",source:"root = Text(1)",after:""}]);
    for(const source of ["","x".repeat(61441)]){
      const view=openUiTimeline("```openui-lang\n"+source+"\n```",phase);
      assert.deepEqual(view?.items.map(item=>item.data),[{before:"",status:"incomplete",after:""}]);
    }
  }
});

test("a UI-only reply has a valid placeholder, independent closed blocks and no source fallback after interruption",async()=>{
  const {openUiTimeline,inlineViewSchema}=await import("../shared/inline.ts");
  const program='root = Text("Ready")';
  const first="```openui-lang\n"+program;
  const stream=first+"\n```\n\n"+first+"\n``";
  const views=(text:string,phase:"streaming"|"complete")=>openUiTimeline(text,phase)?.items.map(item=>inlineViewSchema.parse(item.data));
  const ready={source:program,before:"",after:""};
  const pending={status:"pending",before:"",after:""};
  assert.deepEqual(views(first,"streaming"),[pending]);
  assert.deepEqual(views(stream,"streaming"),[ready,pending]);
  assert.deepEqual(views(stream,"complete"),[ready,{...pending,status:"incomplete"}]);
  assert.deepEqual(views(stream+"`","complete"),[ready,ready]);
});

test("an unanswered choice renders, cannot be delivered, and accepts only listed answers",async t=>{
  const {applyProgram,project}=await import("../shared/engine.ts");
  const source='root = ChoiceForm("다음 단계",["비교","설계"],$next)\n$next = ""';
  const choice=project(applyProgram(undefined,source)).components[0];
  assert.equal(choice.props.selected,"");
  assert.deepEqual(choice.props.options,["비교","설계"]);
  assert.throws(()=>project(applyProgram(undefined,source.replace('""','"기타"'))),/must be an option/);

  const {repo}=await fixture(t);
  const initial=success(await repo.mutate(agentId,create(source)));
  const target={agentId,surfaceId,componentId:choice.id,expectedRevision:initial.revision};
  for(const destination of ["send","composer"] as const){
    const result=await repo.submit({...target,destination,operationId:destination},async()=>assert.fail("empty choice sent"));
    failure(result);
    assert.match(result.error!,/choose an option/i);
    assert.equal(result.message,undefined);
  }
  const selected=success(await repo.edit(edit(initial.revision,"choose",{componentId:choice.id,prop:"selected",value:"설계"})));
  const prepared=await repo.submit({...target,expectedRevision:selected.revision,destination:"composer",operationId:"prepare"},async()=>assert.fail("unexpected send"));
  assert.equal(prepared.message,"다음 단계: 설계");
});

test("optional Metric note renders direct inline programs with concise signatures",async()=>{
  const {applyProgram,project}=await import("../shared/engine.ts");
  const value=project(applyProgram(undefined,'root = Metric("Release date","2026-12-18")')).components[0];
  assert.equal(value.props.value,"2026-12-18");
  assert.equal(value.props.note,"");
});

test("compact controls stay together without absorbing surrounding report sections",async()=>{
  const {groupSiblings}=await import("../client/responsive.ts");
  const types=["Text","Checkbox","Button","Chart","Metric","Metric","Select","Slider","Button","Text"];
  const components=new Map(types.map((type,i)=>[String(i),{type}]));
  assert.deepEqual(groupSiblings([...components.keys()],components),[["0"],["1","2"],["3"],["4","5"],["6","7","8"],["9"]]);
});

test("report metric grouping preserves declaration order and numeric display precision",async()=>{
  const {groupSiblings}=await import("../client/responsive.ts");
  const {displayValue}=await import("../client/design.ts");
  const components=new Map([["a",{type:"Metric"}],["b",{type:"Metric"}],["c",{type:"Chart"}],["d",{type:"Metric"}]]);
  assert.deepEqual(groupSiblings(["a","b","c","d"],components),[["a","b"],["c"],["d"]]);
  assert.equal(displayValue(262477),"262,477");
  assert.equal(displayValue(-78243.33),"-78,243.33");
  assert.equal(displayValue("00123"),"00123");
  assert.equal(displayValue(1e-30),"1e-30");
});

test("stateEdits normalize optional $ prefix and support atomic item add, set and remove without read",async t=>{
  const {repo}=await fixture(t);
  const initial=success(await repo.mutate(agentId,create(todoSource)));
  const user=success(await repo.edit(edit(initial.revision,"user-check",{itemId:"t1",field:"done",value:true})));

  // Omitting $ in state name works for set, add, remove and shares the same idempotency fingerprint
  const edits=[
    {state:"tasks",itemId:"t2",field:"text" as const,value:"Verify webhook retries"},
    {state:"tasks",op:"add" as const,item:{id:"t3",text:"Confirm rollback script",done:false} as Record<string,string|boolean>},
    {state:"schedule",op:"add" as const,item:{id:"m2",text:"GA launch",date:"2026-12-20",status:"pending"} as Record<string,string|boolean>},
  ];
  const batch={
    operation:"update" as const,
    operationId:"batch-add-set-remove",
    surfaceId,
    expectedRevision:user.revision,
    stateEdits:edits,
  };
  const updated=success(await repo.mutate(agentId,batch));
  assert.deepEqual(component(updated,"todo").props.items,[
    {id:"t1",text:"Research",done:true},
    {id:"t2",text:"Verify webhook retries",done:false},
    {id:"t3",text:"Confirm rollback script",done:false},
  ]);
  assert.deepEqual(component(updated,"plan").props.items,[
    {id:"m1",text:"Release",date:"2026-12-15",status:"pending"},
    {id:"m2",text:"GA launch",date:"2026-12-20",status:"pending"},
  ]);

  // Same operationId with explicit $ prefix is idempotent
  const replay=success(await repo.mutate(agentId,{
    ...batch,
    stateEdits:edits.map(entry=>({...entry,state:"$"+entry.state})),
  }));
  assert.equal(replay.revision,updated.revision);

  // readDeclarations resolves both "$tasks" and "tasks" and reflects live added items
  const snap=await repo.read(agentId,surfaceId,["tasks"]);
  assert.ok(snap?.source.includes("Confirm rollback script"));

  // Remove works without reading and preserves remaining items
  const removed=success(await repo.mutate(agentId,{
    operation:"update",
    operationId:"remove-t2",
    surfaceId,
    expectedRevision:updated.revision,
    stateEdits:[{state:"tasks",op:"remove",itemId:"t2"}],
  }));
  assert.deepEqual(component(removed,"todo").props.items,[
    {id:"t1",text:"Research",done:true},
    {id:"t3",text:"Confirm rollback script",done:false},
  ]);

  // Invalid add (duplicate ID) or invalid remove (unknown ID) rolls back the entire batch atomically
  const dup=await repo.mutate(agentId,{
    operation:"update",
    operationId:"dup-add",
    surfaceId,
    expectedRevision:removed.revision,
    stateEdits:[
      {state:"$tasks",itemId:"t1",field:"done",value:false},
      {state:"$tasks",op:"add",item:{id:"t3",text:"Duplicate",done:false}},
    ],
  });
  assert.equal(dup.ok,false);
  assert.deepEqual(success(await repo.get(agentId,surfaceId)),removed);

  const badRemove=await repo.mutate(agentId,{
    operation:"update",
    operationId:"bad-remove",
    surfaceId,
    expectedRevision:removed.revision,
    stateEdits:[{state:"$tasks",op:"remove",itemId:"missing"}],
  });
  assert.equal(badRemove.ok,false);
  assert.deepEqual(success(await repo.get(agentId,surfaceId)),removed);
});

test("stateEdits add validates Kanban column membership and Schedule ISO dates",async t=>{
  const {repo}=await fixture(t);
  const kanbanSrc='$board = [{id:"k1",text:"Init",status:"Todo"}]\nroot = Kanban("Board",["Todo","Done"],$board)';
  const k0=success(await repo.mutate(agentId,{operation:"create",operationId:"k-create",surfaceId:"k-board",title:"Board",presentation:"pane",source:kanbanSrc}));
  const badCol=await repo.mutate(agentId,{
    operation:"update",operationId:"k-bad",surfaceId:"k-board",expectedRevision:k0.revision,
    stateEdits:[{state:"board",op:"add",item:{id:"k2",text:"Oops",status:"Unknown"}}],
  });
  assert.equal(badCol.ok,false);
  const okCol=success(await repo.mutate(agentId,{
    operation:"update",operationId:"k-ok",surfaceId:"k-board",expectedRevision:k0.revision,
    stateEdits:[{state:"board",op:"add",item:{id:"k2",text:"Ship",status:"Done"}}],
  }));
  assert.equal((component(okCol,"root").props.items as unknown[]).length,2);

  const schedSrc='$sched = [{id:"s1",text:"Kickoff",date:"2026-12-01"}]\nroot = Schedule("Dec","2026-12",$sched)';
  const s0=success(await repo.mutate(agentId,{operation:"create",operationId:"s-create",surfaceId:"s-cal",title:"Dec",presentation:"pane",source:schedSrc}));
  const badDate=await repo.mutate(agentId,{
    operation:"update",operationId:"s-bad",surfaceId:"s-cal",expectedRevision:s0.revision,
    stateEdits:[{state:"sched",op:"add",item:{id:"s2",text:"Invalid",date:"2026-02-30"}}],
  });
  assert.equal(badDate.ok,false);
  const okDate=success(await repo.mutate(agentId,{
    operation:"update",operationId:"s-ok",surfaceId:"s-cal",expectedRevision:s0.revision,
    stateEdits:[{state:"sched",op:"add",item:{id:"s2",text:"Launch",date:"2026-12-20"}}],
  }));
  assert.equal((component(okDate,"root").props.items as unknown[]).length,2);
});

test("declarative mutations reject stale revisions without overwriting local edits and can retry",async t=>{
  const {repo}=await fixture(t);
  const {paneCommand}=await import("../server/declarative.ts");
  const command=(input:unknown,turn:string)=>paneCommand('```openui-pane\n'+JSON.stringify(input)+'\n```',turn)!;
  const first=command({operation:"create",surfaceId,title:"Plan",
    source:'$tasks=[["t1","Research"],["t2","Draft"]]\ntodo=Table("Tasks",{edit:["done"]},$tasks)\nroot=Column([todo])'},"first");
  const initial=success(await repo.mutate(agentId,first));
  assert.equal((await repo.mutate(agentId,first)).surface?.revision,initial.revision);
  const local=success(await repo.edit(edit(initial.revision,"local-edit",{itemId:"t1",field:"done",value:true})));
  const input={operation:"update",surfaceId,expectedRevision:initial.revision,stateEdits:[{state:"tasks",itemId:"t2",field:"text",value:"New task"}]};
  const rejected=await repo.mutate(agentId,command(input,"second"));
  assert.equal(rejected.ok,false);
  assert.equal(rejected.snapshot?.revision,local.revision);
  assert.deepEqual(success(await repo.get(agentId,surfaceId)),local);
  const retried=success(await repo.mutate(agentId,command({...input,expectedRevision:local.revision},"third")));
  assert.deepEqual(component(retried,"todo").props.items,[{id:"t1",text:"Research",done:true},{id:"t2",text:"New task",done:false}]);
});
