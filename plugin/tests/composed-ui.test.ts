import { savedSurface as success } from "./surface-result.ts";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, readdir, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import test, { type TestContext } from "node:test";
import type { Result, SubmitInput, SurfaceView } from "../shared/surface.ts";

import { SurfaceRepository } from "../server/repository.ts";
import * as engine from "../shared/engine.ts";
import { catalogGroups } from "../shared/catalog.ts";
import { checkAuthoring } from "../shared/authoring-source.ts";
import { disabledCall, usageComponents, type UsageComponent } from "../shared/component-usage.ts";
import { openUiFences } from "../shared/pane-fence.ts";
import { buildHint } from "../server/session.ts";
import { paneCommand } from "../server/declarative.ts";
import { rankChoices, submissionMessage } from "../shared/choices.ts";
const agentId = "composed-ui-test";
const surfaceId = "release";
const topic = "Release scope";
const options = [
  { id: "core", title: "Core paths", detail: "Checks payment, but excludes rare combinations." },
  { id: "full", title: "Full regression", detail: "Checks exceptions, but takes longer." },
];
const criteria = [{ id: "speed", title: "Fast completion", weight: 4 }, { id: "depth", title: "Defect discovery", weight: 4 }];
const scoredOptions = [
  { id: "min", title: "Minimum checks", detail: "Checks startup only, but finishes quickly.", scores: { speed: 5, depth: 1 } },
  { ...options[0], scores: { speed: 4, depth: 4 } },
  { ...options[1], scores: { speed: 1, depth: 5 } },
];
const basis = "More checked paths take longer and can reveal more defects.";
const guided = (items = options, recommendedId = "core") => `root = GuidedChoice(${JSON.stringify(topic)},${JSON.stringify(items)},${JSON.stringify(recommendedId)})`;
const weighted = (items: object[] = scoredOptions, weights: object[] = criteria, reason = basis) => `root = WeightedChoice(${JSON.stringify(topic)},${JSON.stringify(weights)},${JSON.stringify(items)},${JSON.stringify(reason)})`;

async function fixture(t: TestContext) {
  const root = await mkdtemp(join(tmpdir(), "interactive-ui-composed-"));
  t.after(async () => {
    assert.equal(dirname(resolve(root)), resolve(tmpdir()));
    await rm(root, { recursive: true, force: true });
  });
  return { root, repo: new SurfaceRepository(root) };
}
function failure(result: Result) {
  assert.equal(result.ok, false, "invalid operation unexpectedly succeeded");
  assert.ok(result.error, "invalid operation must explain its failure");
}
function component(surface: SurfaceView, id = "root") {
  const result = surface.components.find(item => item.id === id);
  assert.ok(result, "missing component " + id);
  return result;
}
function create(repo: InstanceType<typeof SurfaceRepository>, source: string, id = "create") {
  return repo.mutate(agentId, { operation: "create", surfaceId, title: topic, source, operationId: id });
}
function submission(surface: SurfaceView, operationId: string, fields: object = {}) {
  return { agentId, surfaceId, expectedRevision: surface.revision, componentId: "root", operationId, ...fields } as SubmitInput;
}

test("all compact hint and catalog examples project without recovery in OpenUI and A2UI",async t=>{
  const examples=new Set<string>(),paneSequences=new Set<string>();
  const variants:UsageComponent[][]=[
    [],...usageComponents.map(id=>[id]),...usageComponents.map(only=>usageComponents.filter(id=>id!==only)),
    ["Table","Text"],["Track","Drawing"],["Slider","Metric","Select","Button","Column","Chart"],
    ["Drawing","Track","Metric","Text","Chart","Swatch"],["Column","InputForm","MultiSelect","Checkbox","Play"],
  ];
  for(const disabled of variants)for(const text of [
    buildHint(false,true,disabled),buildHint(true,true,disabled),
    engine.catalogHelp(undefined,undefined,disabled),engine.catalogHelp("full",undefined,disabled),
    ...catalogGroups.split(",").map(group=>engine.catalogHelp(group,undefined,disabled)),
  ]){
    const lines=text.split("\n"),panes:string[]=[];
    for(const {kind,start,end} of openUiFences(lines)){
      assert.ok(end!==undefined,"unclosed "+lines[start]);
      const block=lines.slice(start,end+1).join("\n");
      const source=kind==="pane"?paneCommand(block,"check")!.source:lines.slice(start+1,end).join("\n");
      if(source)assert.equal(disabledCall(source,disabled),undefined,block);
      if(kind==="pane")panes.push(block);
      else examples.add(source!);
    }
    if(panes.length)paneSequences.add(panes.join("\n"));
  }
  const seen=new Set<string>();
  for(const source of examples){
    checkAuthoring(source);
    const open=engine.project(engine.applyProgram(undefined,source));
    assert.deepEqual(engine.project(engine.applyProgram(undefined,source,"work")),open,source);
    assert.ok(open.components.length>0 && open.components.every(c=>c.type!=="RenderError"),source);
    for(const c of open.components)seen.add(c.type);
  }
  for(const name of ["Slider","Table","Scene","Drawing","Play","Track","Sample","InputForm","GuidedChoice","Button",
    "TextInput","TextArea","DatePicker","Checkbox","NumberInput","Select","MultiSelect","Grid","Chart","Plot","Kanban",
    "Text","Metric","Diagram"])
    assert.ok(seen.has(name),name);
  const sources=[...examples].join("\n");
  for(const syntax of [/Input\(/,/Plot\(.*"bar"/,/Table\(.*"done date status"/,/Kanban\(.*,"order filter axis"/,
    /Track\(.*\[\["A",1,4\]/,/circle\(\d+,\d+,\d+\)/,/group\(.*polygon\(.*curve\(/])
    assert.match(sources,syntax);

  const {repo}=await fixture(t);
  assert.equal(paneSequences.size,2); // hint; catalog also demonstrates a declaration patch
  for(const protocol of ["openui","a2ui"] as const)for(const sequence of paneSequences){
    const lines=sequence.split("\n"),blocks=openUiFences(lines);
    const agent=protocol+"-"+blocks.length;
    for(const [index,{start,end}] of blocks.entries()){
      const command=paneCommand(lines.slice(start,end!+1).join("\n"),"turn-"+index,protocol)!;
      if(index===1)assert.deepEqual(command.stateEdits,[
        {state:"tasks",itemId:"a",field:"done",value:true},
        {state:"tasks",op:"add",item:{id:"b",text:"Ship"}},
        {state:"tasks",op:"remove",itemId:"a"},
      ]);
      const next=success(await repo.mutate(agent,command,protocol));
      assert.equal(next.surfaceId,"plan");
      assert.equal(next.revision,index+1);
      assert.equal(component(next).props.title,index===2?"Shipping":"Tasks");
      assert.deepEqual(component(next).props.items,index===0?[{id:"a",text:"Draft",done:false}]:[{id:"b",text:"Ship",done:false}]);
    }
  }
});

test("the session and catalog examples update work in place and collect choices and questions only in chat", async t => {
  const { repo } = await fixture(t);
  const { inlineHint, sessionHint } = await import("../server/session.ts");
  const { openUiTimeline } = await import("../shared/inline.ts");
  const [chat, initial] = sessionHint.match(/```openui-(?:lang|pane)\n[^]*?\n```/g)!;
  const [create,patch] = engine.catalogHelp("work").match(/```openui-pane\n[^]*?\n```/g)!;
  assert.equal(initial,create);
  const [decision] = engine.catalogHelp("decisions").match(/```openui-lang\n[^]*?\n```/g)!;
  assert.ok(inlineHint.includes(chat));
  assert.ok(!sessionHint.includes(decision));
  assert.equal(paneCommand(chat, "chat"), undefined);
  assert.deepEqual(openUiTimeline(chat, "complete")?.items.map(item => item.kind), ["inline-openui"]);
  const created = success(await repo.mutate(agentId, paneCommand(initial, "start")!));
  assert.deepEqual(component(created).props.items, [{id:"a",text:"Draft",done:false}]);
  const reply = [decision, patch].join("\n");
  const timeline = openUiTimeline(reply, "complete");
  assert.deepEqual(timeline?.items.map(item => item.kind), ["inline-openui"]);
  const data = timeline!.items[0].data;
  assert.ok("source" in data);
  assert.equal(data.before + data.after, "");
  const inline = engine.project(engine.applyDisplay(data.source)).components;
  const choice = inline.find(c => c.type === "GuidedChoice")!;
  assert.equal(submissionMessage(inline, choice.id, {optionId:"a",promptIndices:[1]}), "Tier: Basic.\nLimits?");
  const command=paneCommand(reply,"next")!;
  // Check the field edit on its own as well as the full add/remove batch.
  const fieldOnly=engine.patchState(engine.applyProgram(undefined,paneCommand(initial,"start")!.source!),command.stateEdits!.slice(0,1));
  assert.deepEqual(engine.project(fieldOnly).components[0].props.items,[{id:"a",text:"Draft",done:true}]);
  const updated = success(await repo.mutate(agentId,command));
  assert.equal(updated.surfaceId, created.surfaceId);
  assert.equal(updated.revision, 2);
  assert.deepEqual(updated.components.map(c => c.type), ["Table"]);
  assert.deepEqual(component(updated).props.items, [{id:"b",text:"Ship",done:false}]);
});

test("QuickQuestions keeps every question and delivers only the requested visible question", async t => {
  const { repo } = await fixture(t);
  const prompts = Array.from({ length: 12 }, (_, index) => `What does verification step ${index + 1} cover?`);
  const created = success(await create(repo, `questions = QuickQuestions(${JSON.stringify(prompts)})\nroot = Card("Follow-up",[questions])`));
  assert.deepEqual(component(created, "questions").props.prompts, prompts);
  const sent: string[] = [];
  const send = async (message: string) => { sent.push(message); };
  const request = { ...submission(created, "last-question", { promptIndex: 11 }), componentId: "questions" };
  const prepared = await repo.submit({ ...request, operationId: "prepare-last", destination: "composer" }, send);
  assert.equal(prepared.ok, true, prepared.error);
  assert.equal(prepared.message, prompts[11]);
  assert.deepEqual(sent, []);
  success(await repo.submit(request, send));
  success(await repo.submit(request, send));
  assert.deepEqual(sent, [prompts[11]], "a repeated successful operation must not send twice");
  for (const fields of [{ promptIndex: 12 }, { promptIndex: -1 }, { promptIndex: 0.5 }, { promptIndex: 0, optionId: "core" }, { promptIndex: 0, message: "Unshown command" }]) {
    failure(await repo.submit({ ...submission(created, JSON.stringify(fields), fields), componentId: "questions" }, send));
  }
  assert.deepEqual(sent, [prompts[11]], "invalid submissions must have no delivery effect");
});

test("combined delivery sends one choice, named note and optional checked questions in display order", async t => {
  const { repo } = await fixture(t);
  const created = success(await create(repo, [
    guided().replace("root =", "scope ="),
    'questions = QuickQuestions(["How long?", "Which checks?", "What could go wrong?"])',
    '$note = "Tomorrow"', 'note = TextArea("Deadline",$note)',
    'send = Button("Deliver together",["scope","questions","note"])',
    'root = Card("Release",[scope,questions,note,send])',
  ].join("\n")));
  const sent: string[] = [];
  const send = async (message: string) => { sent.push(message); };
  const request = submission(created, "combined", { componentId:"send", optionId:"full", promptIndices:[2,0] });
  const expected = "Release scope: Full regression.\nDeadline: Tomorrow\nHow long?\nWhat could go wrong?";
  const preview = await repo.submit({ ...request, operationId:"prepare", destination:"composer" }, send);
  assert.equal(preview.message, expected, preview.error);
  assert.deepEqual(sent, []);
  success(await repo.submit(request, send));
  success(await repo.submit(request, send));
  for (const fields of [{promptIndices:[0,0]}, {promptIndices:[3]}, {promptIndices:[-1]}, {promptIndices:[0.5]},
    {promptIndex:1}, {optionId:undefined}, {componentId:"questions", optionId:undefined, promptIndex:1, promptIndices:undefined}]) {
    failure(await repo.submit({ ...request, operationId:JSON.stringify(fields), ...fields }, send));
  }
  assert.deepEqual(sent, [expected]);
  assert.equal(submissionMessage(created.components,"scope",{optionId:"core"}), "Release scope: Core paths.\nDeadline: Tomorrow");
});

test("combined delivery works without an explicit button and never borrows questions across tabs", () => {
  const project = (source: string) => engine.project(engine.applyProgram(undefined,source)).components;
  const questions = 'q = QuickQuestions(["When?", "Why?"])';
  const source = weighted().replace("root =", "scope =") + "\n" + questions;
  const choice = {optionId:"core", weights:{speed:0, depth:5}, promptIndices:[1]};
  assert.equal(submissionMessage(project(source+'\nroot = Column([scope,q])'),"scope",choice),
    "Release scope: Core paths.\nFast completion: 0\nDefect discovery: 5\nWhy?");
  const tabs = project(source+'\nroot = Tabs("Tabs",["Decision","Questions"],[scope,q])');
  assert.throws(()=>submissionMessage(tabs,"scope",choice));
  assert.equal(submissionMessage(tabs,"q",{promptIndex:0}),"When?");
  for(const form of ['f = ChoiceForm("Scope",["A","B"],$selected)\n$selected = "A"',
    'f = InputForm("Scope",[{id:"note",label:"Note",type:"text"}],$answers)\n$answers = {note:"A"}',
    'f = Button("Proceed")']) {
    const components = project([form,questions,'root = Column([f,q])'].join("\n"));
    const original = submissionMessage(components,"f");
    assert.equal(submissionMessage(components,"f",{promptIndices:[0,1]}),original+"\nWhen?\nWhy?");
  }
});

test("the authoring catalog offers decisions and controls without the internal error placeholder", () => {
  const full = engine.catalogHelp("full");
  assert.doesNotMatch(full,/RenderError/);
  for(const component of ["Tabs","Button","GuidedChoice","InputForm","DataView","Plot"])
    assert.ok(full.includes(component+"("),component);
  const decisions = engine.catalogHelp("decisions");
  assert.match(decisions,/no count limit/);
  assert.doesNotMatch(decisions,/DataView/);
});

test("scoped syntax lookups return just the requested groups, not general authoring examples", () => {
  const scoped=engine.catalogHelp("charts, DATA, charts");
  assert.match(scoped,/Plot\(/);
  assert.match(scoped,/DataView\(/);
  assert.equal(scoped.match(/Chart\(/g)?.length,1);
  assert.doesNotMatch(scoped,/Todo\(|root\s*=|group=full/);
  assert.match(engine.catalogHelp("work"),/stateEdits/);
  assert.match(engine.catalogHelp(),/root\s*=/);
  assert.equal(engine.catalogHelp("unknown"),engine.catalogHelp());
});

test("syntax available on demand in panel mode remains in the tool-free chat prompt", async () => {
  const {inlineHint,sessionHint}=await import("../server/session.ts");
  assert.match(sessionHint,/interactive_ui_catalog/);
  assert.doesNotMatch(inlineHint,/interactive_ui_/);
  const groups={summary:["Metric"],charts:["Chart"],data:["Table"],forms:["InputForm"],
    layout:["Row","Card"],planning:["Kanban","Table"],diagram:["Diagram"]};
  for(const [group,names] of Object.entries(groups)){
    const scoped=engine.catalogHelp(group);
    for(const name of names){
      assert.ok(scoped.includes(name+"("),group+": "+name);
      if(name==="Chart")assert.match(inlineHint,/Plot\(.*\bbar\b/);
      else assert.ok(inlineHint.includes(name+"("),name);
    }
  }
});

test("GuidedChoice requires a deliberate choice and delivers its visible topic and title, not its recommendation", async t => {
  const { repo } = await fixture(t);
  const created = success(await create(repo, guided()));
  const sent: string[] = [];
  const send = async (message: string) => { sent.push(message); };
  failure(await repo.submit(submission(created, "no-choice"), send));
  failure(await repo.submit(submission(created, "unknown-choice", { optionId: "invisible" }), send));
  const prepared = await repo.submit(submission(created, "prepare-full", { optionId: "full", destination: "composer" }), send);
  assert.equal(prepared.ok, true, prepared.error);
  assert.equal(prepared.message, "Release scope: Full regression.");
  assert.deepEqual(sent, []);
  success(await repo.submit(submission(created, "send-full", { optionId: "full" }), send));
  assert.deepEqual(sent, [prepared.message]);
  const changed = success(await repo.mutate(agentId, { operation: "update", surfaceId, expectedRevision: created.revision, operationId: "change-definition", source: guided([{ ...options[0], title: "Updated core" }, options[1]]) }));
  assert.notEqual(changed.revision, created.revision);
  failure(await repo.submit(submission(created, "stale-choice", { optionId: "full" }), send));
  assert.equal(sent.length, 1, "stale definitions cannot authorize delivery");
});

test("WeightedChoice submits the deliberate choice and every final importance, including zero", async t => {
  const { repo } = await fixture(t);
  const created = success(await create(repo, weighted()));
  const sent: string[] = [];
  const send = async (message: string) => { sent.push(message); };
  const weights = { speed: 0, depth: 4 };
  const prepared = await repo.submit(submission(created, "weighted-compose", { optionId: "core", weights, destination: "composer" }), send);
  assert.equal(prepared.ok, true, prepared.error);
  assert.match(prepared.message!, /Release scope: Core paths\./);
  assert.match(prepared.message!, /Fast completion[^\n]*0/);
  assert.match(prepared.message!, /Defect discovery[^\n]*4/);
  assert.deepEqual(sent, []);
  success(await repo.submit(submission(created, "weighted-send", { optionId: "core", weights }), send));
  assert.deepEqual(sent, [prepared.message]);
  failure(await repo.submit(submission(created, "weight-map-required", {optionId:"core"}), send));
  for (const invalid of [{ speed: 0 }, { speed: 0, depth: 4, hidden: 5 }, { speed: 0, depth: 6 }, { speed: 1.5, depth: 4 }]) {
    failure(await repo.submit(submission(created, "invalid-" + JSON.stringify(invalid), { optionId: "core", weights: invalid }), send));
  }
  const zero = await repo.submit(submission(created, "all-zero", { optionId: "min", weights: { speed: 0, depth: 0 }, destination: "composer" }), send);
  assert.equal(zero.ok, true, zero.error);
  assert.match(zero.message!, /Minimum checks/);
  assert.equal(sent.length, 1, "importance validation and composer preparation must not send");
});

test("decision submission failure retains the definition and allows only an explicit retry", async t => {
  const { repo, root } = await fixture(t);
  const created = success(await create(repo, guided()));
  let attempts = 0;
  failure(await repo.submit(submission(created, "failed-full", { optionId: "full" }), async () => { attempts++; throw Error("offline"); }));
  assert.equal(attempts, 1);
  const restored = new SurfaceRepository(root);
  assert.deepEqual(component(success(await restored.get(agentId, surfaceId))).props, component(created).props);
  success(await restored.submit(submission(created, "manual-retry", { optionId: "full" }), async message => { attempts++; assert.equal(message, "Release scope: Full regression."); }));
  assert.equal(attempts, 2);
});

test("invalid decision definitions explain their errors before a surface is stored", async t => {
  const { repo } = await fixture(t);
  const invalidSources = [
    'root = QuickQuestions(["Same question?"," Same question? "])',
    guided([{ ...options[0], id: "same" }, { ...options[1], id: " same " }]),
    guided([{ ...options[0], title: "Same" }, { ...options[1], title: " Same " }]),
    guided(options, "missing"),
    guided([{ ...options[0], detail: " " }, options[1]]),
    weighted(scoredOptions, [{ ...criteria[0], weight: 6 }, criteria[1]]),
    weighted([{ ...scoredOptions[0], scores: { speed: 0, depth: 1 } }, ...scoredOptions.slice(1)]),
    weighted(scoredOptions, [{ ...criteria[0], id: "same" }, { ...criteria[1], id: " same " }]),
  ];
  for (const [index, source] of invalidSources.entries()) {
    const result = await create(repo, source, "invalid-definition-" + index);
    failure(result);
    assert.doesNotMatch(result.error!, /Unknown component/, "the requested component must validate its definition");
  }
  assert.deepEqual(await repo.list(agentId), [], "invalid definitions must not leave a surface behind");
});

test("a broken weighting model keeps valid alternatives available without inventing missing scores", async t => {
  const { repo } = await fixture(t);
  const missing = [{ ...scoredOptions[0], scores: { speed: 5 } }, ...scoredOptions.slice(1)];
  const created = success(await create(repo, weighted(missing)));
  const prepared = await repo.submit(submission(created, "fallback-choice", { optionId: "full", destination: "composer" }), async () => { assert.fail("fallback composer must not send"); });
  assert.equal(prepared.ok, true, prepared.error);
  assert.equal(prepared.message, "Release scope: Full regression.");
});

test("InputForm delivers plain-text answers without JSON payload and rejects decision fields", async t => {
  const { repo } = await fixture(t);
  const created = success(await create(repo, '$answers = {note:"Keep draft 한글"}\nroot = InputForm("Release",[{id:"note",label:"Notes",type:"text"}],$answers)'));
  const prepared = await repo.submit(submission(created, "old-form", { destination: "composer" }), async () => { assert.fail("composer must not send"); });
  assert.equal(prepared.ok, true, prepared.error);
  assert.equal(prepared.message, "Release\nNotes: Keep draft 한글");
  failure(await repo.submit(submission(created, "old-form-decision-fields", { optionId: "full", destination: "composer" }), async () => { assert.fail("invalid form request must not send"); }));
});

const controlSource = [
  '$name = ""', '$note = ""', '$quantity = 2', '$date = ""', '$plan = ""', '$features = []', '$ready = false', '$priority = 2',
  'name = TextInput("Name",$name)',
  'note = TextArea("Notes",$note)',
  'quantity = NumberInput("Quantity",$quantity)',
  'date = DatePicker("Release date",$date)',
  'plan = Select("Plan",["Basic","Pro"],$plan)',
  'features = MultiSelect("Features",["CSV","SSO"],$features)',
  'ready = Checkbox("Ready",$ready)',
  'priority = Slider("Priority",$priority,0,5,1)',
  'mirror = TextInput("Name mirror",$name)',
  'inputs = Card("Registration",[name,note,quantity,date,plan,features,ready,priority])',
  'tabs = Tabs("Details",["Inputs","Mirror"],[inputs,mirror])',
  'summary = Text("Review the values")',
  'send = Button("Send registration",["name","note","quantity","date","plan","features","ready","priority"])',
  'root = Column([tabs,summary,send])',
].join("\n");

test("standalone controls share bindings and preserve every edit through updates, restart and Button delivery", async t => {
  const { repo, root } = await fixture(t);
  let current = success(await create(repo, controlSource));
  const values = { name: "Kim 한글", note: "Keep this draft\nSecond line", quantity: 7, date: "2026-12-15", plan: "Pro", features: ["CSV", "SSO"], ready: true, priority: 5 };
  for (const [componentId, value] of Object.entries(values)) current = success(await repo.edit({ agentId, surfaceId, componentId, prop: "value", value, operationId: "edit-" + componentId, expectedRevision: current.revision }));
  assert.equal(component(current, "mirror").props.value, values.name, "the second control must see the same bound value");
  current = success(await repo.mutate(agentId, { operation: "update", surfaceId, expectedRevision: current.revision, operationId: "unrelated-summary", source: 'summary = Text("Updated explanation")' }));
  const restored = new SurfaceRepository(root);
  current = success(await restored.get(agentId, surfaceId));
  for (const [id, value] of Object.entries(values)) assert.deepEqual(component(current, id).props.value, value, "lost edit for " + id);
  const sent: string[] = [];
  const prepared = await restored.submit({ ...submission(current, "controls-compose", { destination: "composer" }), componentId: "send" }, async message => { sent.push(message); });
  assert.equal(prepared.ok, true, prepared.error);
  assert.match(prepared.message!, /^Send registration/);
  for (const text of ["Name", values.name, "Notes", values.note, "Quantity", "7", "Release date", values.date, "Plan", "Pro", "Features", "CSV", "SSO", "Ready", "true", "Priority", "5"]) assert.ok(prepared.message!.includes(text), "missing visible field value: " + text);
  assert.doesNotMatch(prepared.message!, /Name mirror|Updated explanation/, "Button must not add controls or context outside its named fields");
  assert.deepEqual(sent, []);
});

test("standalone control edits validate values atomically", async t => {
  const { repo } = await fixture(t);
  const created = success(await create(repo, controlSource));
  for (const [componentId, value] of [["quantity", "seven"], ["date", "2026-02-30"], ["plan", "Missing"], ["features", ["CSV", "CSV"]], ["ready", "true"], ["priority", 6], ["priority", 2.5]] as const) {
    failure(await repo.edit({ agentId, surfaceId, componentId, prop: "value", value: typeof value === "object" ? [...value] : value, operationId: "invalid-" + componentId + JSON.stringify(value), expectedRevision: created.revision }));
    assert.deepEqual(success(await repo.get(agentId, surfaceId)), created, "an invalid control edit must leave all state unchanged");
  }
});

test("an edit blocks delivery of the same state through another input, not an unrelated one", async t => {
  const { pendingControls } = await import("../shared/controls.ts");
  const { repo } = await fixture(t);
  const view = success(await create(repo, controlSource));
  const pending = pendingControls(view.components, new Set(["mirror"]));
  assert.ok(pending?.has("name"));
  assert.ok(pending?.has("mirror"));
  assert.ok(!pending?.has("note"), "another blank text field has a separate binding");
  assert.ok(!pending?.has("quantity"));
  assert.equal(pendingControls(view.components, new Set())?.size, 0);
});

test("numeric input preserves incomplete drafts and commits signed fractional numbers", async () => {
  const {numberDraft,validControl} = await import("../shared/controls.ts");
  for (const text of ["","-",".","10.","-1e","1e-","0x10","1e999"]) {
    const value = numberDraft(text);
    assert.equal(value,text);
    assert.equal(validControl("NumberInput",{value}),false);
  }
  for (const [text, expected] of [
    ["-10.0", -10], ["-10.05", -10.05], [".0018", 0.0018], ["2e-3", 0.002],
    ["9007199254740991", 9007199254740991], ["0e-324", 0], ["0.1000", 0.1], ["-1.250E-7", -1.25e-7],
  ] as const) {
    const value = numberDraft(text);
    assert.equal(value, expected, text);
    assert.equal(validControl("NumberInput", { value }), true, text);
  }
});

test("NumberInput preserves the original draft and marks it invalid when conversion changes its value", async () => {
  const { numberDraft, validControl } = await import("../shared/controls.ts");
  const drafts = ["9007199254740993", "1e-324", "0.10000000000000001", "-10000000000000001e-16"];
  const actual = drafts.map(text => {
    const value = numberDraft(text);
    return { value, valid: validControl("NumberInput", { value }) };
  });
  assert.deepEqual(actual, drafts.map(value => ({ value, valid: false })));
});

test("a decision can include named visible control values without losing its natural-language choice", async t => {
  const { repo } = await fixture(t);
  const source = `$note = "Keep the release small"\nnote = TextArea("Release note",$note)\nchoice = GuidedChoice(${JSON.stringify(topic)},${JSON.stringify(options)},"core",["note"])\nroot = Column([note,choice])`;
  let current = success(await create(repo, source));
  current = success(await repo.edit({ agentId, surfaceId, componentId: "note", prop: "value", value: "Check invoices first", operationId: "edit-decision-note", expectedRevision: current.revision }));
  const prepared = await repo.submit({ ...submission(current, "choice-with-note", { optionId: "full", destination: "composer" }), componentId: "choice" }, async () => { assert.fail("composer must not send"); });
  assert.equal(prepared.ok, true, prepared.error);
  assert.match(prepared.message!, /Release scope: Full regression\./);
  assert.match(prepared.message!, /Release note[^\n]*Check invoices first/);
  assert.doesNotMatch(prepared.message!, /Keep the release small/);
});

test("undo and redo restore user edits, survive repository restart and discard a replaced redo branch", async t => {
  const { repo, root } = await fixture(t);
  let current = success(await create(repo, '$name = "Initial"\nroot = TextInput("Name",$name)'));
  const history = repo as typeof repo & { history(input: { agentId: string; surfaceId: string; operationId: string; expectedRevision: number; direction: "undo" | "redo" }): Promise<Result> };
  current = success(await repo.edit({ agentId, surfaceId, componentId: "root", prop: "value", value: "First edit", operationId: "first", expectedRevision: current.revision }));
  current = success(await history.history({ agentId, surfaceId, operationId: "undo-first", expectedRevision: current.revision, direction: "undo" }));
  assert.equal(component(current).props.value, "Initial");
  assert.equal((current as SurfaceView & { history: { canRedo: boolean } }).history.canRedo, true);
  const restored = new SurfaceRepository(root) as typeof history;
  current = success(await restored.history({ agentId, surfaceId, operationId: "redo-first", expectedRevision: current.revision, direction: "redo" }));
  assert.equal(component(current).props.value, "First edit");
  current = success(await restored.history({ agentId, surfaceId, operationId: "undo-again", expectedRevision: current.revision, direction: "undo" }));
  current = success(await restored.edit({ agentId, surfaceId, componentId: "root", prop: "value", value: "Replacement edit", operationId: "replacement", expectedRevision: current.revision }));
  assert.equal((current as SurfaceView & { history: { canRedo: boolean } }).history.canRedo, false);
  failure(await restored.history({ agentId, surfaceId, operationId: "discarded-redo", expectedRevision: current.revision, direction: "redo" }));
  assert.equal(component(success(await restored.get(agentId, surfaceId))).props.value, "Replacement edit");
});

test("display rendering isolates malformed table tabs and still allows editing an intact tab", () => {
  const display = engine as typeof engine & { applyDisplay(source: string): ReturnType<typeof engine.applyProgram> };
  for (const broken of ['bad = Table(["Item"],[["First"]])', 'bad = Table("Broken",["Item"],[["First"])']) {
    const program = display.applyDisplay(`$note = "Keep my note"\ngood = TextInput("Note",$note)\n${broken}\nroot = Tabs("Review",["Good","Broken"],[good,bad])`);
    const projected = engine.project(program);
    assert.equal(projected.components.find(item => item.id === "root")?.type, "Tabs");
    assert.equal(projected.components.find(item => item.id === "good")?.props.value, "Keep my note");
    assert.ok(projected.components.some(item => item.type === "RenderError"), "the broken tab must contain a visible diagnostic");
    const edited = engine.changeValue(program, "good", "value", "Edited while another tab is broken");
    assert.equal(engine.project(edited).components.find(item => item.id === "good")?.props.value, "Edited while another tab is broken");
  }
});

test("Plot preserves multi-series chart data and DataView names a workspace data source", () => {
  const series = [{ name: "Actual", values: [1, 3] }, { name: "Target", values: [2, 4] }];
  for (const kind of ["line", "stacked", "scatter", "heatmap"]) {
    const program = engine.applyProgram(undefined, `root = Plot("Results",${JSON.stringify(kind)},[1,2],${JSON.stringify(series)},"ms")`);
    const plot = engine.project(program).components.find(item => item.id === "root")!;
    assert.equal(plot.type, "Plot");
    assert.equal(plot.props.kind, kind);
    assert.deepEqual(plot.props.series, series);
    assert.equal(plot.props.unit, "ms");
  }
  const data = engine.project(engine.applyProgram(undefined, 'root = DataView("Measurements","data/results.csv","day",["actual","target"],"line")')).components.find(item => item.id === "root")!;
  assert.equal(data.type, "DataView");
  assert.equal(data.props.path, "data/results.csv");
});

test("workspace CSV and JSON loading preserves quoted content and scalar values and blocks path escape", async t => {
  const { root } = await fixture(t);
  await writeFile(join(root, "measurements.csv"), 'name,note,value\nAlpha,"first, quoted",3\nBeta,"line one\nline two",4\n', "utf8");
  await writeFile(join(root, "measurements.json"), JSON.stringify([{ name: "Alpha", count: 3, ready: true, note: null }, { name: "Beta", count: 4, ready: false, note: "한글" }]), "utf8");
  const { readDataset } = await import("../server/data.ts");
  const csv = await readDataset(root, "measurements.csv");
  assert.deepEqual(csv.columns, ["name", "note", "value"]);
  assert.deepEqual(csv.rows.map(row => row.map(String)), [["Alpha", "first, quoted", "3"], ["Beta", "line one\nline two", "4"]]);
  const json = await readDataset(root, "measurements.json");
  assert.deepEqual(json.columns, ["name", "count", "ready", "note"]);
  assert.deepEqual(json.rows, [["Alpha", 3, true, null], ["Beta", 4, false, "한글"]]);
  await assert.rejects(() => readDataset(root, "../outside.json"), /workspace|outside|escape|path/i);
});

test("ranking uses final importance without reordering, tie breaking or inventing a zero-weight winner", () => {
  assert.deepEqual(rankChoices(scoredOptions, criteria, { speed: 4, depth: 4 }), { scores: [3, 4, 3], leaders: ["core"] });
  assert.deepEqual(rankChoices(scoredOptions, criteria, { speed: 0, depth: 4 }), { scores: [1, 4, 5], leaders: ["full"] });
  assert.deepEqual(rankChoices(scoredOptions, criteria, { speed: 3, depth: 1 }), { scores: [4, 4, 2], leaders: ["min", "core"] });
  assert.deepEqual(rankChoices(scoredOptions, criteria, { speed: 1, depth: 2 }), { scores: [2.33, 4, 3.67], leaders: ["core"] });
  assert.deepEqual(rankChoices(scoredOptions, criteria, { speed: 0, depth: 0 }), { scores: [], leaders: [] });
  const definition = engine.project(engine.applyProgram(undefined, weighted())).components;
  assert.equal(submissionMessage(definition, "root", { optionId: "min", weights: { speed: 4, depth: 4 } }), "Release scope: Minimum checks.");
  const fallback = engine.project(engine.applyProgram(undefined, weighted(scoredOptions, criteria, "  "))).components;
  assert.equal(fallback[0].type, "GuidedChoice");
  assert.equal(fallback[0].props.fallback, true);
  assert.throws(() => submissionMessage(fallback, "root", { optionId: "min", weights: { speed: 4, depth: 4 } }));
});

test("Button only binds reachable inputs and unambiguous sibling decisions and questions", () => {
  for (const source of [
    'root = Button("Apply",["missing"])',
    'note = Text("Hidden payload")\nroot = Column([note, Button("Apply",["note"])])',
    '$s = ""\nnote = TextArea("Note",$s)\nroot = Column([note, Button("Apply",["note","note"])])',
    'root = Button("Apply",[],"instead send this")',
    'q = QuickQuestions(["When?"])\nroot = Tabs("Separate",["A","B"],[q,Button("Apply",["q"])])',
    'q = QuickQuestions(["When?"])\nroot = Column([q,Button("Apply",["q"]),Button("Again",["q"])])',
    'q = QuickQuestions(["When?"])\nr = QuickQuestions(["Why?"])\nroot = Column([q,r,Button("Apply",["q","r"])])',
    guided().replace("root =", "scope =")+'\nroot = Column([scope,Button("Apply",["scope","missing"])])',
  ]) assert.throws(() => engine.applyProgram(undefined, source));
  const button = engine.project(engine.applyProgram(undefined, 'root = Button("Look into it")')).components;
  assert.equal(submissionMessage(button, "root"), "Look into it");
  assert.throws(() => submissionMessage(button, "root", { optionId: "secret" }));
});

test("linked filters project the saved input value, and malformed chart matrices fail validation", () => {
  const base = engine.applyProgram(undefined, '$team = ""\nteam = Select("Team",["A","B"],$team)\nview = DataView("Review","output.csv","day",["sales"],"line",$team)\nroot = Column([team,view])');
  const changed = engine.changeValue(base, "team", "value", "B");
  assert.equal(engine.project(changed).components.find(item => item.id === "view")?.props.filter, "B");
  assert.throws(() => engine.applyProgram(undefined, 'root = Plot("Bad","line",[1,2],[{name:"One",values:[1]}])'), /value per label/);
  assert.throws(() => engine.applyProgram(undefined, 'root = Plot("Bad","line",[1],[{name:"One",values:[1]},{name:"One",values:[2]}])'), /unique/);
});

test("the reported mismatched Table bracket affects only its tab, never a later atomic patch", async t => {
  const { repo } = await fixture(t);
  const broken = 'Table("기능","구현 방향"],[["입력","독립 사용"]])';
  const source = [
    '$answers = {}',
    'note = InputForm("입력",[{id:"name",label:"이름",type:"text"}],$answers)',
    'root = Tabs("설계",["개요","방향","입력"],[Text("유지: Table( )"),' + broken + ',note])',
  ].join("\n");
  assert.throws(() => engine.applyProgram(undefined, source));
  let surface = success(await create(repo, source));
  assert.deepEqual(surface.components.map(c => c.type), ["Tabs", "Text", "RenderError", "InputForm"]);
  surface = success(await repo.edit({agentId,surfaceId,componentId:"note",prop:"answers",value:{name:"기존 입력"},operationId:"typed",expectedRevision:surface.revision}));
  failure(await repo.mutate(agentId, {operation:"update",surfaceId,operationId:"again",source: 'root = Column([note,'+broken+'])',expectedRevision:surface.revision}));
  assert.deepEqual(success(await repo.get(agentId,surfaceId)), surface);
  const multi = engine.applyDisplay('root = Column([Text("Must survive"),Table("T",["a"],[[1,2]]),Chart("C",["A"],[1,2])])');
  assert.deepEqual(engine.project(multi).components.map(c=>c.type), ["Column","Text","RenderError","RenderError"]);
  assert.throws(() => engine.applyDisplay('root = Tabs("Bad",["A"],[Text("X"),Text("Y")])'));
  assert.throws(() => engine.applyDisplay('root = Table("Broken",["X"],[[1,2]])'));
});

test("history respects idempotence, stale clients, restart, drafts, conflicts and manual delivery", async t => {
  const { repo,root } = await fixture(t);
  const source='$answers = {}\nform = InputForm("Notes",[{id:"note",type:"text",label:"Note"}],$answers)\ntext = Text("Old")\nroot = Column([form,text])';
  let surface=success(await create(repo,source));
  const nav=(direction:"undo"|"redo",operationId:string)=>({agentId,surfaceId,expectedRevision:surface.revision,direction,operationId});
  const edit={agentId,surfaceId,componentId:"form",prop:"answers",value:{note:"unsent"},operationId:"draft",expectedRevision:surface.revision};
  surface=success(await repo.edit(edit));
  surface=success(await repo.mutate(agentId,{operation:"update",surfaceId,operationId:"agent",expectedRevision:surface.revision,source:'text = Text("New")'}));
  assert.equal(surface.history?.entries[0].by,"agent");
  assert.deepEqual(surface.history?.highlight,["text"]);
  const undo=nav("undo","undo-agent");
  surface=success(await repo.history(undo));
  assert.equal(surface.revision,undo.expectedRevision+1);
  assert.equal(component(surface,"text").props.text,"Old");
  assert.deepEqual(component(surface,"form").props.answers,{note:"unsent"});
  assert.deepEqual(success(await repo.history(undo)),surface);
  failure(await repo.history({...undo,operationId:"stale"}));
  failure(await repo.history({...undo,direction:"redo"}));
  assert.deepEqual(success(await new SurfaceRepository(root).get(agentId,surfaceId)),surface);
  surface=success(await repo.history(nav("undo","undo-draft")));
  assert.deepEqual(component(surface,"form").props.answers,{});
  surface=success(await repo.history(nav("redo","redo-draft")));
  assert.deepEqual(component(surface,"form").props.answers,{note:"unsent"});
  surface=success(await repo.mutate(agentId,{operation:"update",surfaceId,operationId:"conflict",expectedRevision:surface.revision,source:'$answers = {note:"agent"}'}));
  assert.equal(surface.conflicts.length,1);
  failure(await repo.history(nav("undo","conflicting-undo")));
  assert.deepEqual(success(await repo.get(agentId,surfaceId)),surface);
  surface=success(await repo.edit({...edit,operationId:"keep",resolve:"user",expectedRevision:surface.revision}));
  let sends=0;
  surface=success(await repo.submit({...submission(surface,"submit"),componentId:"form"},async()=>{sends++;}));
  surface=success(await repo.history(nav("undo","undo-committed-input")));
  assert.deepEqual(component(surface,"form").props.answers,{note:"agent"});
  surface=success(await repo.history(nav("redo","redo-committed-input")));
  assert.deepEqual(component(surface,"form").props.answers,{note:"unsent"});
  assert.equal(sends,1);
});

test("history is bounded and deleted with its pane",async t=>{
  const {repo,root}=await fixture(t);
  let surface=success(await create(repo,'$n = 0\nroot = NumberInput("Count",$n)'));
  for(let i=1;i<25;i++)surface=success(await repo.edit({agentId,surfaceId,componentId:"root",prop:"value",value:i,expectedRevision:surface.revision,operationId:"step"+i}));
  assert.equal(surface.history?.entries.length,20);
  assert.deepEqual(surface.history?.entries[0].diffs,[{componentId:"root",label:"Count",before:"23",after:"24"}]);
  surface=success(await repo.mutate(agentId,{surfaceId,operation:"delete",expectedRevision:surface.revision,operationId:"remove"}));
  assert.equal(surface.history,undefined);
  failure(await new SurfaceRepository(root).history({agentId,surfaceId,expectedRevision:surface.revision,operationId:"undo-delete",direction:"undo"}));
});

test("a saved pane from before history support opens with its existing draft and no changes", async t => {
  const {root,repo} = await fixture(t);
  const created = success(await create(repo, '$a = {}\nroot = InputForm("Release",[{id:"n",label:"Note",type:"text"}],$a)'));
  const draft = success(await repo.edit({agentId,surfaceId,operationId:"edit",expectedRevision:created.revision,
    componentId:"root",prop:"answers",value:{n:"미전송 초안"}}));
  const files = await readdir(root);
  assert.equal(files.length,1);
  const path = join(root,files[0]);
  const book = JSON.parse(await readFile(path,"utf8"));
  for (const key of ["past","future","undone"]) delete book.surfaces[0][key];
  await writeFile(path,JSON.stringify(book));
  const restored = new SurfaceRepository(root);
  const current = success(await restored.get(agentId,surfaceId));
  assert.equal(current.revision,draft.revision);
  assert.deepEqual(component(current).props.answers,{n:"미전송 초안"});
  assert.deepEqual(current.history,{canUndo:false,canRedo:false,entries:[],highlight:[]});
  const edit = success(await restored.edit({agentId,surfaceId,operationId:"edit2",expectedRevision:current.revision,
    componentId:"root",prop:"answers",value:{n:"두 번째"}}));
  const reverted = success(await restored.history({agentId,surfaceId,operationId:"undo",expectedRevision:edit.revision,direction:"undo"}));
  assert.deepEqual(component(reverted).props.answers,{n:"미전송 초안"});
});

test("plot frames keep labels as text and expose a selectable mark for every non-missing value", async () => {
  const { plotDocument } = await import("../client/plot-document.ts");
  const colors = {surface0:"#111111",foreground:"#eeeeee",foregroundMuted:"#cccccc",accent:"#338855",
    statusDanger:"#ff4444",border:"#323232"} as Parameters<typeof plotDocument>[1];
  for (const kind of ["line","stacked","scatter","heatmap"] as const) {
    const html=plotDocument({kind,title:'Sales </script><img src="hidden">',unit:"<units>",
      labels:kind==="scatter"?[-1e308,0,1e308]:["A","B","C"],
      series:[{name:'A & "B"',values:[1e308,null,-1e308]},{name:"C",values:[1e308,0,-1e308]}]},colors,310);
    assert.equal(html.match(/class="mark"/g)?.length,5,kind);
    assert.equal(html.match(/<script>/g)?.length,1);
    assert.doesNotMatch(html,/<img|NaN|Infinity/);
    assert.match(html,/&lt;\/script&gt;&lt;img/);
    assert.match(html,/A &amp; &quot;B&quot;/);
    assert.match(html,/data-row="2" data-series="1"/);
    assert.doesNotMatch(html,/data-row="1" data-series="0"/);
  }
});

test("plot marks expose full labels, series and units even when axis text is abbreviated", async () => {
  const { plotDocument } = await import("../client/plot-document.ts");
  const colors = {surface0:"#111111",foreground:"#eeeeee",foregroundMuted:"#cccccc",accent:"#338855",
    statusDanger:"#ff4444",border:"#323232"} as Parameters<typeof plotDocument>[1];
  const html = plotDocument({
    kind:"stacked", title:"매출", labels:["2026년 11월 전체 플랫폼별 판매 실적"], unit:"만원",
    series:[{name:"모바일 & 태블릿",values:[310]}],
  },colors,320);
  assert.match(html,/aria-label="2026년 11월 전체 플랫폼별 판매 실적, 모바일 &amp; 태블릿: 310 만원"/);
  assert.match(html,/role="tooltip" hidden/);
  const gold = plotDocument({
    kind:"line", title:"보유 골드", labels:["가","나"],
    series:[{name:"골드",values:[6_150_000_000_000_000,8_100_000_000_000_000]}],
  },colors,320,true);
  assert.match(gold,/>6150조<|>6,150조</);
  assert.match(gold,/aria-label="가, 골드: 6,150,000,000,000,000"/);
});

test("file charts fall back to the table when full mark labels would overwhelm one frame", async () => {
  const { fitsPlotFrame } = await import("../client/plot-document.ts");
  const names = Array.from({ length: 513 }, (_, i) => "n" + i);
  assert.equal(fitsPlotFrame(["A".repeat(1024 * 1024)], names), false);
  assert.equal(fitsPlotFrame(["A".repeat(32 * 1024)], names.slice(0, 100)), false);
  assert.equal(fitsPlotFrame(Array(200).fill("date"), ["series".repeat(2000)]), false);
  assert.equal(fitsPlotFrame(Array(12_001).fill("A".repeat(100)), ["amount"]), true);
  assert.equal(fitsPlotFrame(["a", "b"], names.slice(0, 200)), true);
});

test("workspace file loading rejects unsafe targets before reading and constrains expanded data", async t => {
  const { readDataset } = await import("../server/data.ts");
  const {root} = await fixture(t);
  const workspace=join(root,"work");
  await mkdir(workspace);
  await mkdir(join(workspace,"directory.csv"));
  await mkdir(join(workspace,".config"));
  await mkdir(join(root,"outside"));
  await writeFile(join(root,"outside","outside.json"),'[{"id":1}]');
  await symlink(join(root,"outside"), join(workspace,"link"), process.platform==="win32"?"junction":"dir");
  for (const path of ["link/outside.json",join(root,"outside.json"),"../outside.json","C:\\outside.json","\\\\host\\share\\remote.json",
    "/root/data.json",".config/config.json",".secret.json","directory.csv","stream.csv:private.json","nul.csv","fake.ts"]) {
    await assert.rejects(()=>readDataset(workspace,path),/workspace|relative|supported|regular file/i,path);
  }
  await writeFile(join(workspace,"large.csv"),"A\n"+"A".repeat(2*1024*1024));
  await assert.rejects(()=>readDataset(workspace,"large.csv"),/MiB/);
  await writeFile(join(workspace,"expanded.json"),JSON.stringify(Array.from({length:2000},(_,i)=>({["c"+i%60]:i}))));
  await assert.rejects(()=>readDataset(workspace,"expanded.json"),/cells/);
});

test("CSV preserves distinct large integers, lossy decimals and IDs without turning ordinary measurements into text", async t => {
  const { readDataset } = await import("../server/data.ts");
  const { root } = await fixture(t);
  await writeFile(join(root, "precision.csv"), [
    "id,count,measurement",
    "007,9007199254740992,0.10000000000000001",
    "008,9007199254740993,1e-324",
    "009,9007199254740991,-10000000000000001e-16",
    "010,0,0.1000",
    "011,1,-1.250E-7",
  ].join("\n"));
  assert.deepEqual((await readDataset(root, "precision.csv")).rows, [
    ["007", "9007199254740992", "0.10000000000000001"],
    ["008", "9007199254740993", "1e-324"],
    ["009", 9007199254740991, "-10000000000000001e-16"],
    ["010", 0, 0.1],
    ["011", 1, -1.25e-7],
  ]);
});

test("DataView sorts retained decimals by value rather than digit count or rounded ties", async () => {
  const { compareDecimalText } = await import("../shared/decimal.ts");
  const values = ["0.2", "0.10000000000000001", "-1e-324", "0.1", "-0.20000000000000001", "-0.2", "0"];
  assert.deepEqual(values.sort((a,b) => compareDecimalText(a,b) ?? assert.fail("Expected decimal values")), [
    "-0.20000000000000001", "-0.2", "-1e-324", "0", "0.1", "0.10000000000000001", "0.2",
  ]);
  assert.equal(compareDecimalText("-.012500", "-1.25e-2"), 0);
  assert.equal(compareDecimalText("2026-12-03", "2026-11-03"), undefined);
});

test("DataView keeps the numeric token when reading JSON would change a measurement", async t => {
  const { readDataset } = await import("../server/data.ts");
  const { root } = await fixture(t);
  await writeFile(join(root, "values.json"),
    '[{"count":9007199254740993,"value":1e-324},{"count":7,"value":-1.250E-7},{"count":"007","value":0.10000000000000001}]');
  assert.deepEqual((await readDataset(root, "values.json")).rows, [
    ["9007199254740993", "1e-324"], [7, -1.25e-7], ["007", "0.10000000000000001"],
  ]);
});

test("CSV quotes, UTF-8, safe number handling and JSON sparse columns are deterministic",async t=>{
  const {readDataset}=await import("../server/data.ts");
  const {root}=await fixture(t);
  await writeFile(join(root,"file.csv"),'\uFEFFcode,value,note,empty\r\n001,-1.25,"he said ""한글""",\r\n009,2e3,"a\r\nb",9007199254740993\r\n');
  assert.deepEqual(await readDataset(root,"./file.csv"),{
    columns:["code","value","note","empty"],
    rows:[["001",-1.25,'he said "한글"',""],["009",2000,"a\r\nb","9007199254740993"]],
  });
  await writeFile(join(root,"file.json"),'[{"name":"A","text":"=1+2"},{"name":"B","later":false}]');
  assert.deepEqual(await readDataset(root,"file.json"),{columns:["name","text","later"],rows:[["A","=1+2",null],["B",null,false]]});
  for(const contents of ['a,a\n1,2','a,b\n1','name\n"unterminated','name\n"a"x','a,b\n1,"2",3']){
    await writeFile(join(root,"bad.csv"),contents);
    await assert.rejects(()=>readDataset(root,"bad.csv"));
  }
  for(const contents of ['{"key":1}','[{"nested":[]}]','[null]','[{"bad":1e999}]','not json']){
    await writeFile(join(root,"bad.json"),contents);
    await assert.rejects(()=>readDataset(root,"bad.json"));
  }
});
