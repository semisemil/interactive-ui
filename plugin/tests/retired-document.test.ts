import { savedSurface as saved } from "./surface-result.ts";
import assert from "node:assert/strict";
import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import test, { type TestContext } from "node:test";
import { appearance } from "../client/theme.ts";
import { paneCommand } from "../server/declarative.ts";
import { projectInline } from "../server/inline.ts";
import { SurfaceRepository } from "../server/repository.ts";
import { buildHint } from "../server/session.ts";
import { catalogHelp } from "../shared/catalog.ts";
import { usageComponents } from "../shared/component-usage.ts";
import { gallery } from "../shared/gallery.ts";
import { inlineMessages, openUiTimeline } from "../shared/inline.ts";
import { linkedDisplay } from "../shared/links.ts";
import { playFrames } from "../shared/play.ts";
import type { Json } from "../shared/surface.ts";

const agentId = "owner";
const html = '<title>Archive</title><input id=note><script>document.title="Running"</script>';
const fence = (language: string, body: string) => "```" + language + "\n" + body + "\n```";
const replace = 'replace ["Archive","Changed"]';

async function fixture(t: TestContext) {
  const dir = await mkdtemp(join(tmpdir(), "interactive-ui-retired-"));
  t.after(async () => {
    assert.equal(dirname(resolve(dir)), resolve(tmpdir()));
    await rm(dir, { recursive: true, force: true });
  });
  return { dir, repo: new SurfaceRepository(dir) };
}


test("the default authoring paths, gallery and upgraded settings no longer offer a document runner", () => {
  for (const hint of [buildHint(true), buildHint(false), catalogHelp(), catalogHelp("full")])
    assert.doesNotMatch(hint, /openui-preview|\biui\(|Preview: HTML|patch with replace/);
  assert.ok(!new Set<string>(usageComponents).has("Preview"));
  const settings = appearance.schema.parse({ theme: "ledger", autoRunPreviews: true });
  assert.equal(settings.theme, "ledger");
  assert.equal(Object.hasOwn(settings, "autoRunPreviews"), false);
  assert.ok(gallery.length > 0);
  for (const { id, source } of gallery)
    assert.ok(projectInline({ source }).components.every(c => c.type !== "Preview"), id);
});

for (const protocol of ["openui", "a2ui"] as const) {
  test(protocol + ": old chat documents, pane bodies, tool input and copies cannot produce a working surface", async t => {
    const { repo } = await fixture(t);
    const sibling = 'Text("Still here")';
    const text = fence("openui-preview", html) + "\n" + fence("openui-lang", sibling);
    assert.deepEqual(inlineMessages(text).map(item => item.source), [sibling]);
    for (const phase of ["streaming", "complete"] as const) {
      const items = openUiTimeline(text, phase, protocol)?.items ?? [];
      assert.deepEqual(items.flatMap(({ data }) => "source" in data ? [data.source] : []), [sibling]);
    }
    assert.throws(() => projectInline({ protocol, source: html }));
    const embedded = "<!-- archived -->\nroot=Text(\"not a declaration\")";
    for (const source of [embedded, fence("openui-lang",embedded), fence("openui-preview",embedded)])
      assert.throws(() => projectInline({ protocol, source }));
    const named = protocol === "openui" ? 'Preview("<title>Archive</title>")' : JSON.stringify([
      { version: "1.0", createSurface: { surfaceId: "raw", catalogId: "https://paseo.sh/interactive-ui/catalog.json" } },
      { version: "1.0", updateComponents: { surfaceId: "raw", components: [{ id: "root", component: "Preview", html }] } },
    ]);
    assert.throws(() => projectInline({ protocol, source: named }));
    const copy = await repo.promote({ agentId, operationId: "copy", source: html, dataModel: { $preview: { note: "unsent-copy" } } }, protocol);
    assert.equal(copy.ok, false);
    const create = await repo.mutate(agentId, { operation: "create", operationId: "tool", surfaceId: "raw", title: "Raw", source: html }, protocol);
    assert.equal(create.ok, false);
    let command;
    try { command = paneCommand(fence("openui-pane", '["pane","Archive"]\n' + html), "pane", protocol); }
    catch (error) { assert.ok(error instanceof Error && error.message); }
    if (command) assert.equal((await repo.mutate(agentId, command, protocol)).ok, false);
    assert.deepEqual(await repo.list(agentId), []);
  });

  test(protocol + ": a real input still drives a static sample, arithmetic, playback and deliberate delivery", async t => {
    const { dir, repo } = await fixture(t);
    // A user variable named $preview is not a document.
    const source = `$preview=4
space=NumberInput("Gap",$preview)
example=Sample("<button style='background:#abc'>Join</button>",{paddingInline:$preview})
total=Metric("Double",["*",$preview,2])
timing=Play("Step",{n:0},[["<","@step",2],{n:["+","@n",$preview]}])
send=Button("Use",[$preview])
root=Column([space,example,total,timing,send])`;
    const edit = { componentId: "space", prop: "value", value: 6 };
    const { dataModel } = projectInline({ source, protocol, edit });
    const first = saved(await repo.promote({ agentId, operationId: "save", source, dataModel }, protocol));
    const { surfaceId } = first;
    for (const [operationId, patch] of [["document", html], ["old-patch", replace]]) {
      const result = await repo.mutate(agentId, { operation: "update", operationId, surfaceId, expectedRevision: 1, source: patch }, protocol);
      assert.equal(result.ok, false);
      assert.deepEqual(saved(await repo.get(agentId, surfaceId)), first);
    }
    const reopened = new SurfaceRepository(dir);
    const next = saved(await reopened.edit({ agentId, surfaceId, operationId: "change", expectedRevision: 1, ...edit, value: 8 }));
    const map = new Map(next.components.map(c => [c.id, c]));
    const display = (id: string) => linkedDisplay(map.get(id)!, map)!.props;
    assert.deepEqual(display("example").tree, { tag: "button", styles: { background: "#abc" }, children: ["Join"] });
    assert.deepEqual(display("example").styles, { paddingInline: 8 });
    assert.equal(display("total").value, 16);
    const { initial, next: steps, reads } = display("timing");
    assert.deepEqual(playFrames(initial as Record<string, Json>, steps, reads as Record<string, Json>).map(frame => frame.state.n), [0, 8, 16]);
    const request = { agentId, surfaceId, expectedRevision: 2 };
    const draft = await reopened.submit({ ...request, operationId: "draft", componentId: "send", destination: "composer" }, async () => assert.fail("sent"));
    assert.equal(draft.message, "Use\nGap: 8");
    const undo = saved(await reopened.history({ ...request, operationId: "undo", direction: "undo" }));
    assert.equal(undo.components.find(c => c.id === "space")?.props.value, 6);
    assert.throws(() => projectInline({ protocol, source: 'Sample("<button onclick=send()>Join</button>",{})' }));
    assert.throws(() => projectInline({ protocol, source: 'Sample("<script>send()</script>",{})' }));
  });
}

// Version 1 book: copy with a private answer, edit twice, then undo once.
// Seed the saved format directly so the test needs no retired implementation.
const time = "2026-12-19T12:00:00.000Z";
const content = (note: string) => ({ source: html, title: "Archive", presentation: "pane", dataModel: { $preview: { note } } });
function step(target: string, before: string, after: string) {
  const diff = { componentId: "root", label: "Archive", before: JSON.stringify({ note: before }), after: JSON.stringify({ note: after }) };
  return { target: content(target), change: { by: "user", time, count: 1, diffs: [diff] } };
}
const archived = {
  ...content("unsent-now"), agentId, surfaceId: "old", revision: 4, deleted: false, updatedAt: time, drafts: [], undone: true,
  past: [step("unsent-before", "unsent-before", "unsent-now")], future: [step("unsent-after", "unsent-now", "unsent-after")],
};

test("a sibling edit preserves the archived source, private values and both history branches without reactivating them", async t => {
  const { dir, repo } = await fixture(t);
  const source = '$n=2\nroot=NumberInput("Count",$n)';
  saved(await repo.mutate(agentId, { operation: "create", operationId: "new", surfaceId: "live", title: "Live", presentation: "pane", source }));
  const path = join(dir, (await readdir(dir))[0]);
  const load = async () => JSON.parse(await readFile(path, "utf8"));
  const book = await load();
  book.surfaces.push(archived);
  await writeFile(path, JSON.stringify(book));

  const restored = new SurfaceRepository(dir);
  const key = { agentId, surfaceId: archived.surfaceId, expectedRevision: archived.revision };
  const opened = await restored.get(agentId, key.surfaceId);
  assert.match(JSON.stringify(opened), /retir|removed|no longer|unsupported|not supported|discontinued|지원.{0,8}(종료|중단)|더 이상|미지원|제거|폐기/i);
  assert.ok(!opened.surface?.components.some(c => c.type === "Preview"));
  assert.doesNotMatch(JSON.stringify(opened), /unsent-|<script>|<input/);
  for (const destination of ["send", "composer"] as const) {
    const result = await restored.submit({ ...key, componentId: "root", operationId: destination, destination }, async () => assert.fail("unexpected delivery"));
    assert.equal(result.ok, false);
    assert.doesNotMatch(JSON.stringify(result), /unsent-|<script>|<input/);
  }
  const update = { operation: "update" as const, surfaceId: key.surfaceId, source: replace };
  const stale = await restored.mutate(agentId, { ...update, expectedRevision: 1, operationId: "stale" });
  assert.equal(stale.ok, false);
  assert.doesNotMatch(JSON.stringify([stale.error, stale.snapshot, await restored.list(agentId)]), /unsent-/);
  for (const declarations of [undefined, ["root"], ["$preview"]]) {
    const read = await restored.read(agentId, key.surfaceId, declarations).catch(error => String(error));
    assert.doesNotMatch(JSON.stringify(read), /unsent-/);
  }
  assert.equal((await restored.mutate(agentId, { ...update, expectedRevision: 4, operationId: "patch" })).ok, false);
  assert.equal((await restored.edit({ ...key, operationId: "write", componentId: "root", prop: "answers", value: { note: "new" } })).ok, false);
  saved(await restored.edit({ agentId, surfaceId: "live", expectedRevision: 1, operationId: "count", componentId: "root", prop: "value", value: 7 }));
  const restarted = new SurfaceRepository(dir);
  assert.equal(saved(await restarted.get(agentId, "live")).components[0].props.value, 7);
  const stored = async (): Promise<typeof archived> => (await load()).surfaces.find((s: typeof archived) => s.surfaceId === key.surfaceId);
  let current = await stored();
  assert.deepEqual(current, archived);

  // A history request may be refused or offer an inert view, never a runnable document.
  for (const direction of ["undo", "redo"] as const) {
    const replay = await restarted.history({ ...key, operationId: direction, direction });
    const after = await stored();
    if (replay.ok) {
      key.expectedRevision = saved(replay).revision;
      const versions = [...after.past.map(s => s.target), after, ...after.future.map(s => s.target).reverse()];
      assert.deepEqual(versions.map(s => s.source), [html, html, html]);
      assert.deepEqual(versions.map(s => s.dataModel.$preview.note), ["unsent-before", "unsent-now", "unsent-after"]);
    } else assert.deepEqual(after, current);
    current = after;
    for (const result of [replay, await restarted.get(agentId, key.surfaceId)])
      assert.ok(!result.surface?.components.some(c => c.type === "Preview" || Object.hasOwn(c.props, "html")));
  }
});
