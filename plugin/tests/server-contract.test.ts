import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { type TestContext } from "node:test";
import type { AgentToolContext, AgentToolDefinition, PluginServerContext } from "@getpaseo/plugin/server";
import contribute from "../index.server.ts";
import type { Result, SurfaceEvent } from "../shared/surface.ts";

type Handler = (input: unknown, context: unknown) => Promise<unknown>;
type Row = { id: string; kind: string; data: Record<string, unknown> };
const agentId = "owner", surfaceId = "plan";
const source = '$tasks=[["a","Draft",false]]\nroot=Table("Tasks",{edit:["done"]},$tasks)';
const create = { operation: "create", operationId: "first", surfaceId, title: "Work", source, presentation: "pane" };
const edit = { agentId, surfaceId, operationId: "tick", expectedRevision: 1, componentId: "root", prop: "items", itemId: "a", field: "done", value: true };

async function host(t: TestContext, disabledComponents: string[] = [], toolsEnabled = true, defaultProtocol = "openui") {
  const root = await mkdtemp(join(tmpdir(), "interactive-ui-server-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const hooks = new Map<string, Handler>(), handlers = new Map<string, Handler>();
  const home = process.env.PASEO_HOME;
  let dispose: () => void;
  try {
    process.env.PASEO_HOME = root;
    dispose = contribute({
      registerSettings: () => ({ read: async () => ({ status: "ready", values: {defaultMode:"panels", defaultProtocol, disabledComponents} }) }),
      addHook: (name: string, hook: Handler) => hooks.set(name, hook),
      handle: ({ name }: { name: string }, handler: Handler) => handlers.set(name, handler),
    } as unknown as PluginServerContext);
    t.after(dispose);
  } finally {
    if (home === undefined) delete process.env.PASEO_HOME;
    else process.env.PASEO_HOME = home;
  }

  const rows: Row[] = [];
  const timeline = {
    refetch: async () => ({ entries: [] as { turnId: string; item: { type: string; text: string } }[] }),
    append: async (row: Row) => { rows.push(row); },
  };
  const paseo = {
    agents: {
      ref: (id: string) => ({
        timeline, refresh: async () => ({ agent: { id, labels: {}, metadata, archivedAt: id === "archived" ? "yesterday" : null } }),
      })
    }
  };
  const agent = { id: agentId };
  const {metadata} = await hooks.get("agent.create.before")!({request:{config:{},metadata:{}}},{paseo}) as {metadata:object};
  const request = { agentId, labels: {}, metadata, purpose: "interactive", background: false, tools: [],
    capabilities:{tools:toolsEnabled,disabledTools:[],appendSystemPrompt:true} };
  const { tools, appendSystemPrompt } = await hooks.get("agent.open.before")!({ request }, { paseo }) as { tools: AgentToolDefinition[]; appendSystemPrompt:string[] };
  const render = tools.find(tool => tool.name === "interactive_ui_render")!;
  const catalog = tools.find(tool => tool.name === "interactive_ui_catalog");
  return {
    rows, timeline, dispose, prompt:appendSystemPrompt[0], renderInput:render?.input,
    catalog:async(group:string)=>(await catalog!.execute({group},{agent,paseo} as unknown as AgentToolContext)).text!,
    execute: (input: unknown, id = agentId) => render.execute(input, { agent: { id }, paseo } as unknown as AgentToolContext),
    rpc: async (name: string, input: unknown, context = {}) => handlers.get(name)!(input, { paseo, ...context }),
    turn: async (turnId: string, texts: string[], kind = "completed") => {
      timeline.refetch = async () => ({
        entries: [
          ...texts.map(text => ({ turnId, item: { type: "assistant_message", text } })),
          { turnId: "elsewhere", item: { type: "assistant_message", text: "unrelated" } },
        ],
      });
      await hooks.get("agent.turn.after")!({ agent, turnId, outcome: { kind } }, { paseo });
    },
  };
}

test("a new conversation uses the same switches for its prompt, tool catalog, pane fences and render tool", async t => {
  const {prompt, catalog, rows, turn, execute}=await host(t,["Table","Metric","InputForm","Button","Diagram","Scene"]);
  for(const instructions of [prompt,await catalog("full"),await catalog("work,planning,preview,forms,decisions,explore,diagram")]){
    assert.doesNotMatch(instructions,/\b(Table|InputForm|Button|Todo|Metric|ChoiceForm|Form|QuickQuestions|Diagram|WeightedChoice|Scene|Step|Compare|KnowledgeCheck|Timeline|Board|Calendar|Badge|Callout|Progress)\b|openui-preview|iui\(/);
    assert.match(instructions,/Kanban\(/);
    assert.match(instructions,/GuidedChoice\(/);
  }
  for(const content of [source,'Metric("Total",14,"USD")',
    '$v=""\nColumn([Form("Choose",["A","B"],$v)])']){
    const result=await execute({...create,source:content});
    assert.ok(result.isError);
    assert.match(result.text!,/Component disabled/);
  }
  const obsolete=await execute({...create,source:'<title>demo</title><button>OK</button>'});
  assert.ok(obsolete.isError);
  assert.doesNotMatch(obsolete.text!,/Component disabled/);
  await turn("blocked",['```openui-pane\n["plan","Work"]\n'+source+'\n```']);
  assert.deepEqual(rows.map(row=>row.kind),["pane-failure"]);
  const ok=await execute({...create,source:'Text("Todo(a) is only text")'});
  assert.equal(JSON.parse(ok.text!).revision,1);
  const update=await execute({operation:"update",operationId:"update",surfaceId,expectedRevision:1,source});
  assert.match(update.text!,/Component disabled/);
  assert.deepEqual(rows.map(row=>row.kind),["pane-failure","surface"]);
});

for(const protocol of ["openui","a2ui"]){
  test(protocol+": interactive_ui_render accepts tuple and object additions through the same stateEdits contract",async t=>{
    const {execute,rpc,renderInput}=await host(t,[],true,protocol);
    const source='Column([Table("Tasks","done",$tasks=[]),Kanban("Board",["Todo"],$cards=[])])';
    assert.equal(JSON.parse((await execute({...create,source})).text!).revision,1);
    const update={operation:"update",operationId:"append",surfaceId,expectedRevision:1,stateEdits:[
      {state:"tasks",op:"add",item:["a","Draft"]},
      {state:"tasks",itemId:"a",field:"done",value:true},
      {state:"tasks",op:"add",item:{id:"b",text:"Ship",done:false}},
      {state:"$cards",op:"add",item:["k1","Card","Todo"]},
    ]};
    for(const item of [[],[1,"bad"],["a",{}],{id:"b",text:"Ship",["__proto__"]:{}}])
      assert.equal(renderInput.safeParse({...update,stateEdits:[{state:"tasks",op:"add",item}]}).success,false);
    const invalid={...update,stateEdits:[...update.stateEdits,{state:"cards",op:"add",item:["k2","Bad","Other"]}]};
    assert.ok((await execute(renderInput.parse(invalid))).isError);
    const result=await execute(renderInput.parse(update));
    assert.equal(JSON.parse(result.text!).revision,2);
    const {surface}=await rpc("surface.get",{agentId,surfaceId}) as Result;
    assert.deepEqual(surface?.components.find(c=>c.type==="Table")?.props.items,
      [{id:"a",text:"Draft",done:true},{id:"b",text:"Ship",done:false}]);
    assert.deepEqual(surface?.components.find(c=>c.type==="Kanban")?.props.items,[{id:"k1",text:"Card",status:"Todo"}]);
  });
  test(protocol+": repository checks disabled bars against the merged pane before committing a patch",async t=>{
    const {execute,rpc,rows}=await host(t,["Chart"],true,protocol);
    assert.equal(JSON.parse((await execute({...create,source:'k="bar";Text(k)'})).text!).revision,1);
    const patch=await execute({operation:"update",operationId:"show",surfaceId,expectedRevision:1,
      source:'Plot("T",k,["A"],[["a",[1]],["b",[2]]])'});
    assert.match(patch.text!,/Component disabled.*Chart/);
    assert.equal((await rpc("surface.get",{agentId,surfaceId}) as Result).surface?.revision,1);
    assert.equal(rows.length,1);
  });
  test(protocol+": repository rejects a disabled bar switch without losing the allowed pane",async t=>{
    const {execute,rpc}=await host(t,["Chart"],true,protocol);
    const source='Column([Input("Kind",$k="line",["line","bar"]),Plot("T",$k,["A"],[["a",[1]],["b",[2]]])])';
    assert.equal(JSON.parse((await execute({...create,source})).text!).revision,1);
    const result=await rpc("surface.edit",{agentId,surfaceId,operationId:"switch",expectedRevision:1,componentId:"root.0",prop:"value",value:"bar"}) as Result;
    assert.equal(result.ok,false);
    assert.match(result.error!,/Component disabled.*Chart/);
    const {surface}=await rpc("surface.get",{agentId,surfaceId}) as Result;
    assert.ok(surface);
    assert.equal(surface.revision,1);
    assert.equal(surface.components[2].props.kind,"line");
  });
}

test("a pane can still be created from a reply when no tools are delivered", async t => {
  const {prompt,rows,turn}=await host(t,[],false);
  assert.doesNotMatch(prompt,/interactive_ui_/);
  await turn("new",['```openui-pane\n["plan","Work"]\n'+source+'\n```']);
  assert.deepEqual(rows.map(row=>row.kind),["surface"]);
});

test("client watches distinguish snapshots, scoped changes and one-time open requests, then release on abort or unload", async t => {
  const { rpc, execute, dispose } = await host(t);
  assert.ok(!(await execute(create)).isError);
  const updates: string[] = [], openings: string[] = [];
  const reader = new AbortController(), opener = new AbortController();
  const opening = rpc("surface.watch", { agentId, eventsOnly: true }, {
    signal: opener.signal, push: async (event: SurfaceEvent) => { openings.push([event.type, event.surface.surfaceId, event.requestId].join(":")); },
  });
  let started!: () => void;
  const snapshot = new Promise<void>(resolve => { started = resolve; });
  const watching = rpc("surface.watch", { agentId, surfaceId }, {
    signal: reader.signal,
    push: async (event: SurfaceEvent) => {
      updates.push([event.type, event.surface.surfaceId, event.surface.revision].join(":"));
      if (event.type === "snapshot") started();
    },
  });
  await snapshot;
  await execute({ ...create, operationId: "second", surfaceId: "board" });
  await execute({ ...create, operationId: "second", surfaceId: "board" });
  await execute(create, "someone-else");
  await rpc("surface.edit", edit);
  assert.deepEqual(updates, ["snapshot:plan:1", "changed:plan:2"]);
  assert.deepEqual(openings, ["open:board:second"]);
  reader.abort();
  await watching;
  await rpc("surface.history", { agentId, surfaceId, operationId: "back", expectedRevision: 2, direction: "undo" });
  assert.equal(updates.length, 2);
  assert.equal(openings.length, 1);
  dispose();
  await opening;
  assert.equal(opener.signal.aborted, false);
});

test("a pending timeline marker can be retried without creating a second pane or losing an intervening edit", async t => {
  const { rows, timeline, rpc, execute } = await host(t);
  const append = timeline.append;
  let attempted = "";
  timeline.append = async row => { attempted = row.id; throw Error("offline"); };
  const pending = await execute(create);
  assert.deepEqual(JSON.parse(pending.text!), { surfaceId, title: "Work", revision: 1, presentation: "pane", deleted: false, timeline: "pending" });
  assert.ok(attempted);
  await rpc("surface.edit", edit);
  timeline.append = append;
  const retry = await execute(create);
  assert.deepEqual(JSON.parse(retry.text!), { surfaceId, title: "Work", revision: 2, presentation: "pane", deleted: false });
  assert.deepEqual(rows.map(row => [row.id, row.kind, row.data.surfaceId]), [[attempted, "surface", surfaceId]]);
});

test("only the final message of a completed turn can apply a pane, and failed commands disclose no source", async t => {
  const { rows, turn } = await host(t);
  const pane = '```openui-pane\n["plan","Work"]\n' + source + '\n```';
  await turn("skipped", [pane, "no command"]);
  await turn("cancelled", [pane], "cancelled");
  assert.equal(rows.length, 0);
  await turn("created", ["draft text", pane]);
  await turn("created", ["draft text", pane]);
  await turn("partial", [pane.slice(0, -3)]);
  await turn("multiple", [pane + "\n" + pane]);
  await turn("stale", ['```openui-pane\n["plan",7,["tasks","a","done",true]]\n```']);
  assert.deepEqual(rows.map(row => row.kind), ["surface", "pane-failure", "pane-failure", "pane-failure"]);
  assert.deepEqual(rows[1].data, { message: "Incomplete or multiple pane commands; no changes applied" });
  assert.deepEqual(rows[2].data, rows[1].data);
  assert.deepEqual(rows[3].data, { message: "Revision conflict; reapply intent to current state", surfaceId, revision: 1 });
});

test("archived agents have no pane access but stateless inline edits still validate the actual component binding", async t => {
  const { rpc } = await host(t);
  for (const method of ["surface.get", "surface.watch", "surface.edit", "surface.history", "surface.submit", "inline.promote", "dataset.read"]) {
    await assert.rejects(rpc(method, { ...edit, agentId: "archived" }), /missing or archived/);
  }
  const item = { componentId: "root", prop: "items", itemId: "a", field: "done", value: true };
  const result = await rpc("inline.project", { source, edit: item }) as { components: { props: Record<string, unknown> }[] };
  assert.deepEqual(result.components[0].props.items, [{ id: "a", text: "Draft", done: true }]);
  await assert.rejects(rpc("inline.project", { source, edit: { ...item, itemId: "z" } }), /Unknown item/);
  await assert.rejects(rpc("inline.project", { source, edit: { ...item, field: "status" } }), /Unknown field/);
  await assert.rejects(rpc("inline.project", { source, edit: { ...item, prop: "title" } }), /not writable/);
});
