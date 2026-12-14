import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import test, { type TestContext } from "node:test";
import type { Result, SurfaceView } from "../shared/surface.ts";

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
const { SurfaceRepository } = await import("../server/repository.ts");
hooks.deregister();

const agentId = "runtime-compat";
const surfaceId = "saved-native";
const catalogId = "https://paseo.sh/interactive-ui/catalog.json";
const initialTasks = [{ id: "review", text: "Review", done: false }, { id: "ship", text: "Ship", done: false }];
const nativeSource = JSON.stringify([{
  version: "1.0",
  createSurface: {
    surfaceId, catalogId,
    components: [
      { id: "root", component: "Column", children: ["tasks", "qty", "total", "note"] },
      { id: "tasks", component: "Todo", title: "Tasks", items: { "@path": "/tasks" } },
      { id: "qty", component: "NumberInput", label: "Seats", value: { "@path": "/seats" } },
      { id: "total", component: "Calculator", title: "Estimate", quantity: { "@path": "/seats" }, unitPrice: 10 },
      { id: "note", component: "Text", text: { "@path": "/note" } },
    ],
    dataModel: { tasks: initialTasks, seats: 2, note: "Keep [this], unchanged" },
  },
}]);
const rawData = (id: string, path: string, value: unknown) => JSON.stringify([
  { version: "1.0", updateDataModel: { surfaceId: id, path, value } },
]);

function success(result: Result): SurfaceView {
  assert.equal(result.ok, true, result.error);
  assert.ok(result.surface);
  return result.surface;
}
function props(surface: SurfaceView, id: string) {
  const component = surface.components.find(item => item.id === id);
  assert.ok(component, "missing stable component " + id);
  return component.props;
}
async function fixture(t: TestContext) {
  const dir = await mkdtemp(join(tmpdir(), "interactive-ui-runtime-compat-"));
  t.after(async () => {
    assert.equal(dirname(resolve(dir)), resolve(tmpdir()));
    await rm(dir, { recursive: true, force: true });
  });
  return { dir, repo: new SurfaceRepository(dir) };
}
const update = (expectedRevision: number, operationId: string, source: string) => ({
  operation: "update" as const, surfaceId, expectedRevision, operationId, source,
});

test("saved native A2UI accepts compact patches, keeps user state and still accepts raw updates through undo/redo", async t => {
  const { dir, repo } = await fixture(t);
  const initial = success(await repo.mutate(agentId, { operation: "create", surfaceId, title: "Saved", operationId: "native-create", source: nativeSource }));
  assert.equal(initial.revision, 1);
  const zero = success(await repo.edit({ agentId, surfaceId, operationId: "zero-seats", expectedRevision: 1, componentId: "qty", prop: "value", value: 0 }));
  assert.equal(props(zero, "total").total, 0);
  const userTasks = [{ ...initialTasks[0], done: true }, initialTasks[1]];
  const edited = success(await repo.edit({ agentId, surfaceId, operationId: "finish-review", expectedRevision: 2, componentId: "tasks", prop: "items", value: userTasks }));
  assert.equal(edited.revision, 3);

  const reopened = new SurfaceRepository(dir);
  assert.deepEqual(success(await reopened.get(agentId, surfaceId)).components, edited.components);
  const patch = 'tasks=Todo("Renamed",$tasks)\ntotal=Calculator("Adjusted",$seats,12)';
  const compact = success(await reopened.mutate(agentId, update(3, "compact", patch), "openui"));
  assert.equal(compact.revision, 4);
  assert.deepEqual(compact.components.map(item => item.id), initial.components.map(item => item.id));
  assert.equal(props(compact, "tasks").title, "Renamed");
  assert.deepEqual(props(compact, "tasks").items, userTasks);
  assert.equal(props(compact, "qty").value, 0);
  assert.equal(props(compact, "total").total, 0);
  assert.equal(props(compact, "total").unitPrice, 12);
  assert.equal(props(compact, "note").text, "Keep [this], unchanged");
  assert.deepEqual(compact.conflicts, []);

  // A changed session default must not switch this existing pane's backend.
  // Raw A2UI after a compact update also proves that the bridge was not a one-way conversion.
  const afterRaw = success(await new SurfaceRepository(dir).mutate(agentId, update(4, "raw-note", rawData(surfaceId, "/note", "Raw update after compact")), "openui"));
  assert.equal(afterRaw.revision, 5);
  assert.equal(props(afterRaw, "qty").value, 0);
  assert.equal(props(afterRaw, "total").total, 0);
  assert.equal(props(afterRaw, "total").unitPrice, 12);
  assert.equal(props(afterRaw, "note").text, "Raw update after compact");
  assert.deepEqual(props(afterRaw, "tasks").items, userTasks);

  const undoRaw = success(await reopened.history({ agentId, surfaceId, direction: "undo", operationId: "undo-raw", expectedRevision: 5 }));
  assert.deepEqual(undoRaw.components, compact.components);
  const undoCompact = success(await new SurfaceRepository(dir).history({ agentId, surfaceId, direction: "undo", operationId: "undo-compact", expectedRevision: 6 }));
  assert.deepEqual(undoCompact.components, edited.components);
  const redoCompact = success(await reopened.history({ agentId, surfaceId, direction: "redo", operationId: "redo-compact", expectedRevision: 7 }));
  assert.deepEqual(redoCompact.components, compact.components);
  const redoRaw = success(await new SurfaceRepository(dir).history({ agentId, surfaceId, direction: "redo", operationId: "redo-raw", expectedRevision: 8 }));
  assert.deepEqual(redoRaw.components, afterRaw.components);
  assert.equal(redoRaw.revision, 9);
  const followup = success(await reopened.mutate(agentId, update(9, "after-history", 'note=Text("History is editable")')));
  assert.equal(props(followup, "total").total, 0);
  assert.deepEqual(props(followup, "tasks").items, userTasks);
});

test("compact state replacements on native A2UI are intentional, while omitted state and stale failures stay unchanged", async t => {
  const { dir, repo } = await fixture(t);
  success(await repo.mutate(agentId, { operation: "create", surfaceId, title: "Saved", operationId: "create", source: nativeSource }));
  const edited = success(await repo.edit({ agentId, surfaceId, operationId: "zero", expectedRevision: 1, componentId: "qty", prop: "value", value: 0 }));
  const patch = '$tasks=[["new","Replacement",true]]\ntasks=Todo("Replaced",$tasks)';
  const rejected = await repo.mutate(agentId, update(1, "stale-compact", patch));
  assert.equal(rejected.ok, false);
  const unchanged = success(await new SurfaceRepository(dir).get(agentId, surfaceId));
  assert.equal(unchanged.revision, 2);
  assert.deepEqual(unchanged.components, edited.components);

  const replaced = success(await repo.mutate(agentId, update(2, "replace-state", patch)));
  // Compact $state declarations replace that state; omitting $seats must retain the user's zero.
  assert.deepEqual(props(replaced, "tasks").items, [{ id: "new", text: "Replacement", done: true }]);
  assert.equal(props(replaced, "qty").value, 0);
  assert.equal(props(replaced, "note").text, "Keep [this], unchanged");
  const raw = success(await new SurfaceRepository(dir).mutate(agentId, update(3, "raw-after-state", rawData(surfaceId, "/note", "Raw remains supported"))));
  assert.equal(props(raw, "note").text, "Raw remains supported");
  assert.deepEqual(props(raw, "tasks").items, props(replaced, "tasks").items);
  assert.equal(props(raw, "qty").value, 0);
});

test("OpenUI stays the default and both saved backends ignore a later opposite default", async t => {
  const { dir, repo } = await fixture(t);
  const compactSource = '$seats=2\nroot=NumberInput("Seats",$seats)';
  for (const backend of ["openui", "a2ui"] as const) {
    const id = "backend-" + backend;
    const input = { operation: "create" as const, surfaceId: id, title: backend, operationId: id, source: compactSource };
    const created = success(backend === "openui" ? await repo.mutate(agentId, input) : await repo.mutate(agentId, input, "a2ui"));
    assert.equal(props(created, "root").value, 2);
    const opposite = backend === "openui" ? "a2ui" : "openui";
    const reopened = new SurfaceRepository(dir);
    const changed = success(await reopened.mutate(agentId, { operation: "update", surfaceId: id, operationId: id + "-compact", expectedRevision: 1, source: '$seats=0' }, opposite));
    assert.equal(props(changed, "root").value, 0);
    const raw = await reopened.mutate(agentId, { operation: "update", surfaceId: id, operationId: id + "-raw", expectedRevision: 2, source: rawData(id, "/seats", 3) }, opposite);
    if (backend === "a2ui") {
      assert.equal(props(success(raw), "root").value, 3);
    } else {
      assert.equal(raw.ok, false, "a later A2UI default must not reclassify an existing default-OpenUI pane");
      const saved = success(await new SurfaceRepository(dir).get(agentId, id));
      assert.equal(saved.revision, 2);
      assert.equal(props(saved, "root").value, 0);
    }
  }
});
