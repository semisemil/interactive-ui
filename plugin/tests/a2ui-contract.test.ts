import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import test, { type TestContext } from "node:test";
import type { PluginSessionOpenRequest } from "@getpaseo/plugin/server";
import type { Result, SurfaceView } from "../shared/surface.ts";

// Exercise the same entry points as existing OpenUI contracts, not a translator's internals.
const pluginRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    try { return nextResolve(specifier, context); }
    catch (error) {
      if ((error as { code?: string }).code !== "ERR_MODULE_NOT_FOUND" || !specifier.startsWith(".") ||
          !context.parentURL?.startsWith("file:") || !fileURLToPath(context.parentURL).startsWith(pluginRoot)) throw error;
      return nextResolve(specifier + ".ts", context);
    }
  },
});
const { sessionContribution } = await import("../server/session.ts");
const { inlineMessages, openUiTimeline } = await import("../shared/inline.ts");
const { paneCommand } = await import("../server/declarative.ts");
const { SurfaceRepository } = await import("../server/repository.ts");
hooks.deregister();

const protocolKey = "interactive-ui.protocol";
const modeKey = "interactive-ui.mode";
const catalogId = "https://paseo.sh/interactive-ui/catalog.json";
const agentId = "a2ui-contract";
const surfaceId = "profile";
const other = { name: "other" } as PluginSessionOpenRequest["tools"][number];
const work = ["catalog", "list", "read", "render"].map(name => ({ name: "interactive_ui_" + name } as PluginSessionOpenRequest["tools"][number]));
const request = { purpose: "interactive", background: false, labels: {}, metadata: {}, tools: [other], appendSystemPrompt: ["existing"] } as PluginSessionOpenRequest;
const envelope = (body: Record<string, unknown>) => ({ version: "1.0", ...body });
const components = [
  { id: "root", component: "Column", children: ["name", "mirror", "status"] },
  { id: "name", component: "TextField", label: "Name", value: { "@path": "/user/name" } },
  { id: "mirror", component: "Text", text: { "@path": "/user/name" } },
  { id: "status", component: "Text", text: { "@path": "/status" } },
];
// A2UI v1.0 public wire contract: flat components and a separate JSON data model.
const messages = [
  envelope({ createSurface: { surfaceId, catalogId } }),
  envelope({ updateComponents: { surfaceId, components } }),
  envelope({ updateDataModel: { surfaceId, value: { user: { name: "Initial" }, status: "Draft" } } }),
];
const source = JSON.stringify(messages);
const fence = (language: string, body: string) => "```" + language + "\n" + body + "\n```";
const pane = (revision: string | number, payload: unknown) => fence("a2ui-pane", JSON.stringify([surfaceId, revision]) + "\n" + JSON.stringify(payload));

function successful(result: Result) {
  assert.equal(result.ok, true, result.error);
  assert.ok(result.surface);
  return result.surface;
}
function props(surface: SurfaceView, id: string) {
  const component = surface.components.find(item => item.id === id);
  assert.ok(component, "missing " + id);
  return component.props;
}
async function fixture(t: TestContext) {
  const dir = await mkdtemp(join(tmpdir(), "interactive-ui-a2ui-contract-"));
  t.after(async () => {
    assert.equal(dirname(resolve(dir)), resolve(tmpdir()));
    await rm(dir, { recursive: true, force: true });
  });
  return { dir, repo: new SurfaceRepository(dir) };
}

test("both backends share one compact prompt and respect inline/panels", () => {
  for (const mode of ["inline", "panels"] as const) {
    for (const selection of ["labels", "metadata"] as const) {
      const selected = sessionContribution({ ...request, [selection]: { [protocolKey]: "a2ui", [modeKey]: mode } }, work)!;
      assert.deepEqual(selected.tools, mode === "inline" ? [other] : [other, ...work]);
      assert.equal(selected.appendSystemPrompt?.[0], "existing");
      const prompt = selected.appendSystemPrompt!.slice(1).join("\n");
      const baseline=sessionContribution({...request,metadata:{[modeKey]:mode}},work)!;
      assert.equal(prompt,baseline.appendSystemPrompt!.at(-1));
      assert.doesNotMatch(prompt,/createSurface|updateComponents|updateDataModel|a2ui-pane/);
    }
    const defaultPrompt = sessionContribution({ ...request, labels: { [modeKey]: mode } }, work)!.appendSystemPrompt!.at(-1)!;
    assert.match(defaultPrompt, /```openui-lang\n/);
    assert.doesNotMatch(defaultPrompt, /```a2ui\n|createSurface/);
  }
});

test("explicit protocol labels override metadata without changing the independent mode", () => {
  for (const [label, metadata] of [["openui", "a2ui"], ["a2ui", "openui"]]) {
    const result = sessionContribution({ ...request, labels: { [protocolKey]: label }, metadata: { [protocolKey]: metadata, [modeKey]: "inline" } }, work)!;
    assert.deepEqual(result.tools, [other]);
    const prompt = result.appendSystemPrompt!.at(-1)!;
    assert.ok(prompt.includes("```openui-lang\n"));
    assert.doesNotMatch(prompt,/createSurface|a2ui-pane/);
  }
  for (const override of [{ background: true }, { purpose: "history" as const }, { labels: { [protocolKey]: "a2ui", "interactive-ui.enabled": "false" } }])
    assert.equal(sessionContribution({ ...request, metadata: { [protocolKey]: "a2ui" }, ...override }, work), undefined);
});

test("mixed complete chat fences retain ordering, independent source and surrounding prose", () => {
  const openui = 'root=Text("OpenUI still works")';
  const text = ["Before", fence("a2ui", source), "Between", fence("openui-lang", openui), "After"].join("\n\n");
  const items = inlineMessages(text);
  assert.equal(items.length, 2);
  assert.equal(items[0].source, source);
  assert.equal(items[0].before, "Before");
  assert.equal(items[1].source, openui);
  assert.equal(items[1].before, "Between");
  assert.equal(items[1].after, "After");
  const timeline = openUiTimeline(text, "complete");
  assert.equal(timeline?.items.length, 2);
});

test("A2UI code examples remain literal and streaming never forwards a partial JSON program", () => {
  const complete = fence("a2ui", source);
  assert.deepEqual(inlineMessages("````markdown title=example\n" + complete + "\n````"), []);
  const partial = "Before\n```a2ui\n" + source.slice(0, -1);
  assert.deepEqual(inlineMessages(partial), []);
  const streaming = openUiTimeline(partial, "streaming")!;
  const finished = openUiTimeline(partial, "complete")!;
  assert.ok(streaming);
  assert.ok(finished);
  assert.ok(streaming.items.some(item => (item.data as Record<string, unknown>).status === "pending"));
  assert.ok(finished.items.some(item => (item.data as Record<string, unknown>).status === "incomplete"));
  for (const timeline of [streaming, finished])
    assert.ok(timeline.items.every(item => !("source" in item.data)), "partial JSON must not become a renderable source");
});

test("A2UI pane parsing preserves complete-command and stable operation identity contracts", () => {
  const create = pane("Profile", messages);
  const parsed = paneCommand(create, "turn-1")!;
  assert.ok(parsed);
  assert.equal(parsed.operation, "create");
  assert.equal(parsed.surfaceId, surfaceId);
  assert.equal(parsed.presentation, "pane");
  assert.equal(parsed.title, "Profile");
  assert.equal(parsed.operationId, paneCommand(create, "turn-1")!.operationId);
  assert.notEqual(parsed.operationId, paneCommand(create, "turn-2")!.operationId);
  assert.equal(paneCommand(create.slice(0, -3), "turn"), undefined);
  assert.equal(paneCommand(create + "\n" + create, "turn"), undefined);
  assert.equal(paneCommand("````markdown\n" + create + "\n````", "turn"), undefined);
});

test("A2UI input binding, revision checks and unrelated state survive pane updates and restart", async t => {
  const { dir, repo } = await fixture(t);
  const created = successful(await repo.mutate(agentId, paneCommand(pane("Profile", messages), "create")!));
  assert.equal(created.revision, 1);
  assert.equal(props(created, "name").value, "Initial");
  assert.equal(props(created, "mirror").text, "Initial");
  assert.equal(props(created, "status").text, "Draft");
  const edited = successful(await repo.edit({ agentId, surfaceId, operationId: "user-name", expectedRevision: 1, componentId: "name", prop: "value", value: "사용자\n\"quoted\"" }));
  assert.equal(edited.revision, 2);
  assert.equal(props(edited, "mirror").text, "사용자\n\"quoted\"");
  const update = [envelope({ updateDataModel: { surfaceId, path: "/status", value: "Ready" } })];
  const reopened = new SurfaceRepository(dir);
  assert.equal((await reopened.mutate(agentId, paneCommand(pane(1, update), "stale")!)).ok, false);
  const next = successful(await reopened.mutate(agentId, paneCommand(pane(2, update), "status")!));
  assert.equal(next.revision, 3);
  // A targeted A2UI data update is not a replacement of the whole data model.
  assert.equal(props(next, "name").value, "사용자\n\"quoted\"");
  assert.equal(props(next, "mirror").text, "사용자\n\"quoted\"");
  assert.equal(props(next, "status").text, "Ready");
  const final = successful(await new SurfaceRepository(dir).get(agentId, surfaceId));
  assert.deepEqual(final.components, next.components);
  assert.equal(final.revision, 3);
  assert.deepEqual(await reopened.list("another-agent"), []);
});

test("A2UI updateComponents replaces named definitions without deleting unmentioned components or data", async t => {
  const { repo } = await fixture(t);
  successful(await repo.mutate(agentId, paneCommand(pane("Profile", messages), "create")!));
  const update = [envelope({ updateComponents: { surfaceId, components: [{ id: "status", component: "Text", text: "New definition" }] } })];
  const result = successful(await repo.mutate(agentId, paneCommand(pane(1, update), "replace-status")!));
  assert.equal(props(result, "status").text, "New definition");
  assert.equal(props(result, "name").value, "Initial");
  assert.equal(props(result, "mirror").text, "Initial");
});
