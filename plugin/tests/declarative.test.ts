import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { applyProgram, patchState, persist } from "../shared/engine.ts";
import { paneFence } from "../shared/pane-fence.ts";
import { paneCommand } from "../server/declarative.ts";
import { SurfaceRepository } from "../server/repository.ts";
const block=(value:unknown)=>'```openui-pane\n'+JSON.stringify(value)+'\n```';
const create={operation:"create",surfaceId:"plan",title:"Plan",source:'root = Text("Hello")'};
test("compact source patches preserve the revision and never mix edits with declarations",()=>{
  const fence=(body:string)=>'```openui-pane\n'+body+'\n```';
  const patch='root=Text("Label with [brackets] and a comma, too")';
  const command=paneCommand(fence('["id",3]\r\n'+patch),"turn")!;
  assert.equal(command.operation,"update");
  assert.equal(command.expectedRevision,3);
  assert.equal(command.source,patch);
  for(const body of ['["id","Title"]','["id",0,["a","b","done",true]]','["id",1,["a","b","done"]]',
    '["id",1,["a","b","done",false]]\n'+patch,'["id","Title",1]\n'+patch,'["id",1]'])
    assert.throws(()=>paneCommand(fence(body),"turn"));
});
test("complete pane commands reuse the current mutation contract and stable turn identity",()=>{
  const input=paneCommand(block(create),"t1")!;
  assert.equal(input.presentation,"pane");assert.equal(input.source,create.source);
  assert.equal(input.operationId,paneCommand(block(create),"t1")!.operationId);
  assert.notEqual(input.operationId,paneCommand(block(create),"t2")!.operationId);
  const update={operation:"update",surfaceId:"plan",expectedRevision:1,stateEdits:[{state:"tasks",itemId:"a",field:"done",value:true}]};
  assert.deepEqual(paneCommand(block(update),"t2")!.stateEdits,update.stateEdits);
});

const item = { id: "b", text: "Ship" };
const rows = [["tasks","a","done",true], ["tasks","+",item], ["tasks","-","c"]];
const stateEdits = [
  { state: "tasks", itemId: "a", field: "done", value: true },
  { state: "tasks", op: "add", item },
  { state: "tasks", op: "remove", itemId: "c" },
];

test("compact pane edits distinguish add and remove from four-field edits by arity", () => {
  const edits = (...changes: unknown[]) => paneCommand(block(["plan",2,...changes]), "edit")!.stateEdits;
  assert.deepEqual(edits(["tasks","+",item]), [{ state: "tasks", op: "add", item }]);
  assert.deepEqual(edits(["tasks","-","a"]), [{ state: "tasks", op: "remove", itemId: "a" }]);
  assert.deepEqual(edits(...rows), stateEdits);
  for (const [add, remove] of [["+ ", "- "], [" +", " -"], ["\t+\n", "  -  "]])
    assert.deepEqual(edits(["tasks",add,item], ["tasks",remove,"c"]), stateEdits.slice(1));
  for (const itemId of ["+", "-", "+ ", " -"])
    assert.deepEqual(edits(["tasks",itemId,"done",true]), [{ state: "tasks", itemId, field: "done", value: true }]);
});

test("malformed rows invalidate the whole compact pane header", () => {
  const parse = (row: unknown) => paneCommand(block(["plan",2,...rows,row]), "edit");
  for (const value of [null, "b", 1, false])
    assert.throws(() => parse(["tasks","+",value]), /item object/);
  for (const value of [[], ["a"], ["","B"], [1,"B"], ["a",false], ["a","B",null],
    ["a","B",false,"date","status","extra"], { ...item, ["__proto__"]: {} }])
    assert.throws(() => parse(["tasks","+",value]), JSON.stringify(value));
  for (const value of [null, [], {}, "", 1, false])
    assert.throws(() => parse(["tasks","-",value]), /non-empty string itemId/);
  for (const op of ["*", "", " ", "add", " + - ", ["+"], null])
    assert.throws(() => parse(["tasks",op,item]), /Expected \[state,itemId,field,value\]/);
  for (const row of [null, {}, ["tasks","+"], ["tasks","a","done",true,1]])
    assert.throws(() => parse(row), /Expected \[state,itemId,field,value\]/);
});

const rawPane = (body: string) => '```openui-pane\n' + body + '\n```';

test("compact header recovery preserves literal punctuation, escapes and state-like text", () => {
  const text = "Check $tasks, [a,]";
  const label = 'Escape "\\", [$tasks,], {,}';
  const header = '["rollout",1, [ $tasks , "b","text",' + JSON.stringify(text) + ', ],\n' +
    '["tasks","+",{"id":"h","text":' + JSON.stringify(label) + ', },], ]';
  assert.deepEqual(paneCommand(rawPane(header), "edit")!.stateEdits, [
    {state:"$tasks",itemId:"b",field:"text",value:text},
    {state:"tasks",op:"add",item:{id:"h",text:label}},
  ]);
  assert.throws(() => paneCommand(rawPane('{"operation":"create","surfaceId":"rollout",}'), "verbose"));
});

test("bare state references outside edit heads and Terra repeat 3 numeric fields remain invalid", () => {
  for (const row of [
    '["tasks","b","text",$oops]', '["tasks",$oops,"text","label"]', '["tasks","b",$oops,true]',
    '["tasks","+",[$oops,"label"]]', '["tasks","b","text",[$oops,1]]', '["tasks","b","text",[,]]',
    '["tasks","cache",1,true],["tasks","cache",2,"Add cache TTL guard"]',
  ]) assert.throws(() => paneCommand(rawPane('["rollout",1,' + row + ']'), "edit"), row);
});

for (const protocol of ["openui", "a2ui"] as const) {
  test(`${protocol}: only the outer closing bracket terminates a multiline pane header`, () => {
    const parse = (body: string) => paneCommand(rawPane(body), "edit", protocol)!;
    for (const state of ['"tasks"', '$tasks']) {
      const command = parse('["rollout",1,[' + state + ',"b","done",true]\n]');
      assert.deepEqual(command.stateEdits, [
        {state:state === '$tasks' ? '$tasks' : 'tasks', itemId:"b", field:"done", value:true},
      ]);
    }
    const text = 'An escaped quote " before ] and a backslash \\';
    const label = parse('["rollout",1,[$tasks,"b","text",' + JSON.stringify(text) + ']\n,]');
    assert.equal(label.stateEdits?.[0].value, text);
    const source = 'root=Text("Hi, [$tasks,]")';
    const patch = parse('["id",\n  1\n] \t\r\n' + source);
    assert.equal(patch.expectedRevision, 1);
    assert.equal(patch.source, source);
    for (const suffix of [' garbage', '\t' + source, '[]\n' + source])
      assert.throws(() => parse('["id",\n1\n]' + suffix), /newline after the pane header/);
    assert.throws(() => parse('["rollout",1,["tasks","b","done",true]'), /Unclosed pane header/);
    assert.throws(() => parse('["rollout",1,[$tasks,"b","done",true]\n]\n' + source), /either a source patch or item edits/);
  });

  test(`${protocol}: Terra repeat 2 bare $tasks edits advance rollout from revision 1 to 2`, async t => {
    const dir = await mkdtemp(join(tmpdir(), "pane-rollout-"));
    t.after(() => rm(dir, {recursive:true,force:true}));
    const repo = new SurfaceRepository(dir);
    const initial = rawPane('["rollout","Rollout"]\nTable("Tasks","done",$tasks=[["b","Draft"]])');
    const update = rawPane('["rollout",1,[$tasks,"b","done",true],[$tasks,"+",["h","..."]]]');
    const created = await repo.mutate("agent", paneCommand(initial, "create", protocol)!, protocol);
    assert.equal(created.surface?.revision, 1, created.error);
    const applied = await repo.mutate("agent", paneCommand(update, "update", protocol)!, protocol);
    assert.equal(applied.surface?.revision, 2, applied.error);
    assert.deepEqual(applied.surface?.components[0].props.items, [
      {id:"b",text:"Draft",done:true}, {id:"h",text:"...",done:false},
    ]);
  });

  for (const [repeat, op] of [[2,"+"], [3,"+ "]] as const) {
    test(`${protocol}: launch repeat ${repeat} renames and appends in revision 3`, async t => {
      const dir = await mkdtemp(join(tmpdir(), "pane-launch-"));
      t.after(() => rm(dir, { recursive: true, force: true }));
      const repo = new SurfaceRepository(dir);
      const initial = { ...create, surfaceId: "launch-v2",
        source: 'Table("Tasks","done",$tasks=[["load","Load test"],["billing","Audit billing webhooks"]])' };
      const turns = [initial, ["launch-v2",1,["tasks","load","done",true]],
        ["launch-v2",2,["tasks","billing","text","verify Stripe webhook retries"],["tasks",op,["rollback","confirm rollback script",false]]]];
      for (const [index, turn] of turns.entries()) {
        const input = paneCommand(block(turn), String(index), protocol)!;
        const result = await repo.mutate("agent", input, protocol);
        assert.ok(result.ok, result.error);
        assert.equal(result.surface?.revision, index + 1);
      }
      const saved = await new SurfaceRepository(dir).get("agent", "launch-v2");
      assert.deepEqual(saved.surface?.components[0].props.items, [
        { id:"load", text:"Load test", done:true },
        { id:"billing", text:"verify Stripe webhook retries", done:false },
        { id:"rollback", text:"confirm rollback script", done:false },
      ]);
    });
  }

  const program = (source: string) => persist(applyProgram(undefined, source, protocol === "a2ui" ? "plan" : undefined));
  const compactEdits = (...rows: unknown[]) => paneCommand(block(["plan",1,...rows]), "edit", protocol)!.stateEdits!;
  test(`${protocol}: Todo and Table default done before same-batch edits for objects and tuples`, () => {
    for (const editor of ['Todo("Old",$tasks)', 'Table("Tasks","done",$tasks)']) {
      const saved = program('$tasks=[]\n' + editor);
      for (const row of [["a","A"], {id:"a",text:"A"}]) {
        const add = ["tasks","+",row];
        const checked = patchState(saved, compactEdits(add, ["tasks","a","done",true]));
        assert.deepEqual(checked.dataModel.$tasks, [{id:"a",text:"A",done:true}]);
        assert.deepEqual(patchState(saved, compactEdits(add)).dataModel.$tasks, [{id:"a",text:"A",done:false}]);
      }
    }
  });

  test(`${protocol}: Plan, Schedule and Table reject impossible dates without advancing the pane revision`, async t => {
    const dir = await mkdtemp(join(tmpdir(), "pane-dates-"));
    t.after(() => rm(dir, { recursive: true, force: true }));
    const repo = new SurfaceRepository(dir);
    const source = `$plan=[]
$events=[]
$dates=[]
Column([Plan("Old",$plan),Schedule("Feb","2026-02",$events),Table("Dates","date",$dates)])`;
    const initial = await repo.mutate("agent", {
      operation:"create", operationId:"create", surfaceId:"plan", title:"Plan", presentation:"pane", source,
    }, protocol);
    assert.ok(initial.surface, initial.error);
    const date = "2026-02-29";
    for (const state of ["plan","events","dates"]) {
      const rows = state === "plan"
        ? [["z","Z",date,"active"], {id:"z",text:"Z",date,status:"active"}]
        : [["z","Z",date], {id:"z",text:"Z",date}];
      for (const [index,row] of rows.entries()) {
        const input = paneCommand(block(["plan",1,[state,"+",row]]), state + index, protocol)!;
        const result = await repo.mutate("agent", input, protocol);
        assert.equal(result.ok, false, JSON.stringify(row));
        assert.match(result.error!, /Invalid schedule date/);
      }
    }
    assert.deepEqual((await new SurfaceRepository(dir).get("agent", "plan")).surface, initial.surface);
    const leapDay = paneCommand(block(["plan",1,["plan","+",{id:"z",text:"Z",date:"2028-02-29",status:"active"}]]), "leap", protocol)!;
    const accepted = await repo.mutate("agent", leapDay, protocol);
    assert.equal(accepted.surface?.revision, 2, accepted.error);
  });

  test(`${protocol}: additions use each bound record schema, including empty and historical lists`, () => {
    const saved = program(`$tasks=[]
$milestones=[]
$dates=[]
$phase=[]
$cards=[]
$ordered=[]
$todo=[]
$plan=[]
$events=[]
opts={edit:["status","date","done"]}
Column([Table("Tasks","done",$tasks),Table("M","date status",$milestones),Table("D","date",$dates),
Table("S","status",$phase),Kanban("Board",["Todo","Done"],$cards),Table("Custom",opts,$ordered),
Todo("Old",$todo),Plan("Roadmap",$plan),Schedule("Dec","2026-12",$events)])`);
    const date = "2026-12-20";
    const edits = compactEdits(["tasks","+",["b","Ship"]], ["tasks","+",["c","Review",true]],
      ["milestones","+",["m4","GA",date,"pending"]], ["dates","+",["d","Visit",date]],
      ["phase","+",["s","Prepare","Ready"]], ["cards","+",["k1","Card","Todo"]],
      ["ordered","+",["o","Check","New",date]], ["ordered","o","done",true],
      ["todo","+",["t","Write"]], ["plan","+",["p","Plan",date,"ok"]], ["events","+",["e","Meet",date]],
      ["tasks","+ ",["temp","Remove"]], ["tasks","- ","temp"]);
    assert.deepEqual(patchState(saved, edits).dataModel, {
      $tasks:[{...item,done:false},{id:"c",text:"Review",done:true}],
      $milestones:[{id:"m4",text:"GA",date,status:"pending"}], $dates:[{id:"d",text:"Visit",date}],
      $phase:[{id:"s",text:"Prepare",status:"Ready"}], $cards:[{id:"k1",text:"Card",status:"Todo"}],
      $ordered:[{id:"o",text:"Check",status:"New",date,done:true}], $todo:[{id:"t",text:"Write",done:false}],
      $plan:[{id:"p",text:"Plan",date,status:"ok"}], $events:[{id:"e",text:"Meet",date}],
    });
  });

  test(`${protocol}: a bad tuple rejects the whole batch, never inferring columns from a row`, () => {
    const saved = program(`$tasks=[["a","Draft"]]
$dates=[]
$phase=[]
$cards=[]
$events=[]
$todo=[]
$plan=[]
$other=[]
Column([Table("Tasks","done",$tasks),Table("Dates","date status",$dates),
Table("Phase",{edit:["status"],statuses:["New"]},$phase),Kanban("Board",["Todo"],$cards),
Schedule("Dec","2026-12",$events),Todo("Old",$todo),Plan("Plan",$plan),Table("Display",["A","B"],$other)])`);
    for (const [state,row] of [
      ["tasks",["a","Duplicate"]], ["tasks",["b","Wrong","false"]], ["tasks",["b","Extra",true,"field"]],
      ["dates",["d","Missing","2026-12-20"]], ["dates",["d","Bad","2026-02-30","pending"]],
      ["phase",["p","Unknown","Bad"]], ["cards",["k","Unknown","Other"]], ["cards",["k","Missing"]],
      ["cards",["k","Extra","Todo",true]], ["events",["e","Invalid","2026-02-29"]],
      ["todo",["t","Bad","yes"]], ["plan",["m","Bad","2026-12-20"]], ["other",["a","Unbound"]],
    ]) {
      const edits = compactEdits(["tasks","a","done",true], [state,"+",row]);
      assert.throws(() => patchState(saved, edits), JSON.stringify([state,row]));
    }
    assert.deepEqual(saved.dataModel.$tasks, [{id:"a",text:"Draft",done:false}]);
  });

  test(`${protocol}: mixed compact edits match verbose stateEdits and replay once after reopen`, async t => {
    const dir = await mkdtemp(join(tmpdir(), "pane-edits-"));
    t.after(() => rm(dir, { recursive: true, force: true }));
    const repo = new SurfaceRepository(dir);
    const source = '$tasks=[["a","Draft"],["c","Review"]]\nTable("Tasks",{edit:["done"]},$tasks)';
    const initial = paneCommand(block({ ...create, source }), "create", protocol)!;
    const compact = paneCommand(block(["plan",1,...rows]), "update", protocol)!;
    const verbose = paneCommand(block({ operation: "update", surfaceId: "plan", expectedRevision: 1, stateEdits }), "update", protocol)!;

    async function apply(agent: string, input: typeof compact) {
      const created = await repo.mutate(agent, initial, protocol);
      assert.ok(created.ok, created.error);
      const applied = await repo.mutate(agent, input, protocol);
      assert.ok(applied.surface, applied.error);
      assert.equal(applied.surface.revision, 2);
      const reopened = new SurfaceRepository(dir);
      assert.deepEqual(await reopened.mutate(agent, verbose, protocol), applied);
      const snapshot = await reopened.read(agent, "plan");
      assert.ok(snapshot);
      const { dataModel } = applyProgram(undefined, snapshot.source, protocol === "a2ui" ? "plan" : undefined);
      return { components: applied.surface.components, dataModel };
    }

    const result = await apply("compact", compact);
    assert.deepEqual(result, await apply("verbose", verbose));
    const tasks = [{ id: "a", text: "Draft", done: true }, { ...item, done: false }];
    assert.deepEqual(result.components[0].props.items, tasks);
    assert.deepEqual(result.dataModel, { $tasks: tasks });
  });
}

test("reject incomplete, duplicate, nested and invalid commands",()=>{
  assert.equal(paneCommand(block(create).slice(0,-3),"t1"),undefined);
  assert.equal(paneCommand(block(create)+"\n"+block(create),"t1"),undefined);
  assert.equal(paneCommand('````markdown\n'+block(create)+'\n````',"t1"),undefined);
  assert.equal(paneCommand('````markdown title=example\n'+block(create)+'\n`````',"t1"),undefined);
  assert.throws(()=>paneCommand(block({operation:"delete",surfaceId:"plan",expectedRevision:1}),"t1"),
    /Declarative delete is not supported/);
  assert.throws(()=>paneCommand(block({...create,surfaceId:""}),"t1"));
});

test("pane fence projection preserves surrounding prose and leaves ordinary examples untouched",()=>{
  const value=paneFence("Before\n\n"+block(create)+"\n\nAfter");
  assert.equal(value.count,1);
  assert.deepEqual(value.block,{source:JSON.stringify(create),before:"Before",after:"After"});
  assert.equal(paneFence(block(create).slice(0,-3)).count,1);
  assert.equal(paneFence(block(create)+"\n"+block(create)).count,2);
  assert.equal(paneFence('````markdown title=example\n'+block(create)+'\n````').count,0);
});
