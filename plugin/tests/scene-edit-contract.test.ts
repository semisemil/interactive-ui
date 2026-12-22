import { savedSurface as saved } from "./surface-result.ts";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import test from "node:test";
import { projectInline } from "../server/inline.ts";
import { SurfaceRepository } from "../server/repository.ts";
import { applyProgram, changeValue, persist, project } from "../shared/engine.ts";
import type { Json, SurfaceView } from "../shared/surface.ts";

const paint = `$r={left:25,right:25}
root=Scene("물감 번짐",$r,{left:[20,40,5],right:[20,40,5]},[
  Track("띠",-10,130,{unit:"cm",inside:[0,120],compare:[1,2],marks:[
    {label:"첫 점",center:30,radius:"@left",drag:"resize"},
    {label:"둘째 점",center:90,radius:"@right",drag:"resize"}]}),
  Metric("왼쪽 유출 (cm)",["max",0,["-","@left",30]]),
  Metric("오른쪽 유출 (cm)",["max",0,["-","@right",30]]),
  Text(["if",["<",["+","@left","@right"],60],"흰 띠",["if",["==",["+","@left","@right"],60],"맞닿음","겹침"]])
])`;

const recording = `$fx={start:5,end:9}
root=Scene("녹음 편집",$fx,{start:[0,11],end:[1,12]},[
  Track("녹음",0,12,{unit:"초",compare:[1,2],marks:[
    {label:"말소리",from:2,to:6},
    {label:"효과음",from:"@start",to:"@end",drag:"both"}]}),
  Metric("효과음 길이 (초)",["-","@end","@start"])
],"apply")`;

function values(view: Pick<SurfaceView, "components">, id = "root") {
  const scene = view.components.find(c => c.id === id);
  assert.ok(scene, id);
  assert.equal(scene.type, "Scene");
  assert.deepEqual(scene.editable, ["values"]);
  return scene.props.values;
}


for (const protocol of ["openui", "a2ui"] as const) test(protocol + ": paint radii survive inline edits beyond the paper edges", () => {
  const input = { source: paint, protocol };
  let view = projectInline(input);
  assert.deepEqual(values(view), { left: 25, right: 25 });
  // The paper is the observation window, not the axis. Contact at 65 still spills 5 cm on the left.
  for (const [left, right] of [[30, 25], [35, 25], [40, 25], [40, 35], [40, 40], [40, 30], [30, 30], [20, 30], [20, 40]]) {
    const edit = { componentId: "root", prop: "values", value: { right, left } };
    view = projectInline({ ...input, dataModel: view.dataModel, edit });
    assert.deepEqual(values(view), { left, right });
  }
  assert.deepEqual(values(projectInline({ ...input, dataModel: view.dataModel })), { left: 20, right: 40 });
  assert.deepEqual(values(projectInline(input)), { left: 25, right: 25 });
});

test("Scene rejects partial, extra, nonnumeric, off-step and out-of-range edits without changing a saved pair", () => {
  const painted = persist(changeValue(applyProgram(undefined, paint), "root", "values", { left: 40, right: 35 }));
  const invalid: Json[] = [
    { left: 30 }, { left: 30, right: 30, other: 0 }, { left: "30", right: 30 },
    { left: 30, right: 27 }, { left: 15, right: 30 }, { left: 30, right: 45 },
  ];
  for (const value of invalid) {
    assert.throws(() => changeValue(painted, "root", "values", value), JSON.stringify(value));
    assert.deepEqual(values(project(painted)), { left: 40, right: 35 });
  }
  assert.throws(() => changeValue(painted, "root", "ranges", { left: [0, 40], right: [0, 40] }));
});

test("Scene requires a real edit target, matching ranges and a comparison of distinct spans", () => {
  assert.deepEqual(values(project(applyProgram(undefined, paint))), { left: 25, right: 25 });
  for (const source of [
    paint.replaceAll(',drag:"resize"', ""),
    paint.replace("right:[20,40,5]", "other:[20,40,5]"),
    paint.replace('radius:"@right"', 'radius:"@missing"'),
    paint.replace("compare:[1,2]", "compare:[1,1]"),
    paint.replace("compare:[1,2]", "compare:[0,1]"),
    paint.replace("compare:[1,2]", "compare:[1,3]"),
    paint.replace('center:90,radius:"@right",drag:"resize"', 'at:"@right",drag:"move"'),
  ]) assert.throws(() => applyProgram(undefined, source), source);
});

test("A point can drive a read-only formula span, but a formula is not a writable coordinate", () => {
  const source = `$a={x:3}
$b={x:2}
a=Scene("A",$a,{x:[1,5]},[Track("A",0,10,{marks:[{label:"위치",at:"@x",drag:"move"},{label:"두 배",from:0,to:["*",2,"@x"]}]})])
b=Scene("B",$b,{x:[1,5]},[Track("B",0,10,{marks:[{label:"위치",at:"@x",drag:"move"}]})])
root=Column([a,b])`;
  const edited = changeValue(applyProgram(undefined, source), "a", "values", { x: 5 });
  const restored = project(persist(edited));
  assert.deepEqual(values(restored, "a"), { x: 5 });
  assert.deepEqual(values(restored, "b"), { x: 2 });
  assert.throws(() => applyProgram(undefined, source.replace('to:["*",2,"@x"]', 'to:["*",2,"@x"],drag:"end"')));
  assert.throws(() => applyProgram(undefined, source.replace('to:["*",2,"@x"]', 'to:["*",4,"@x"]')));
});

test("Track also accepts fixed marks and a slider binding outside a Scene without becoming an editor", () => {
  const fixed = `root=Track("띠",-10,130,{unit:"cm",inside:[0,120],compare:[1,2],marks:[
    {label:"첫 점",center:30,radius:25},{label:"둘째 점",center:90,radius:25}]})`;
  const standalone = project(applyProgram(undefined, fixed)).components.find(c => c.id === "root");
  assert.equal(standalone?.type, "Track");
  assert.ok(!standalone?.editable?.length);
  const linked = `$spread=25
distance=Slider("한쪽 거리",$spread,20,40,5)
${fixed.replace("root=", "paper=").replace("radius:25", "radius:$spread")}
root=Column([distance,paper])`;
  const updated = changeValue(applyProgram(undefined, linked), "distance", "value", 40);
  const { components } = project(persist(updated));
  assert.equal(components.find(c => c.id === "distance")?.props.value, 40);
  const paper = components.find(c => c.id === "paper");
  assert.equal(paper?.type, "Track");
  assert.ok(!paper?.editable?.length);
});

test("Moving alone preserves clip length on the server; move and trim may commit as one edit", () => {
  const moveOnly = recording.replace('drag:"both"', 'drag:"move"');
  const original = applyProgram(undefined, moveOnly);
  const touching = changeValue(original, "root", "values", { start: 6, end: 10 });
  assert.deepEqual(values(project(touching)), { start: 6, end: 10 });
  const gap = persist(changeValue(touching, "root", "values", { start: 7, end: 11 }));
  assert.deepEqual(values(project(gap)), { start: 7, end: 11 });
  assert.throws(() => changeValue(gap, "root", "values", { start: 5, end: 11 }));
  // Here both endpoints change, and so does the duration. A staged editor can commit this in one operation.
  const value = { start: 6, end: 12 };
  const edit = { componentId: "root", prop: "values", value };
  assert.throws(() => projectInline({ source: moveOnly, edit }));
  assert.deepEqual(values(projectInline({ source: recording, edit })), { start: 6, end: 12 });
});

test("Only translating a clip needs equal endpoint steps; trimming can use two different increments", () => {
  const different = recording.replace("end:[1,12]", "end:[1,11,2]");
  const trim = applyProgram(undefined, different.replace('drag:"both"', 'drag:"resize"'));
  assert.deepEqual(values(project(changeValue(trim, "root", "values", { start: 6, end: 9 }))), { start: 6, end: 9 });
  assert.throws(() => applyProgram(undefined, different));
  assert.throws(() => applyProgram(undefined, different.replace('drag:"both"', 'drag:"move"')));
});

test("An applied clip edit is atomic, survives reopening and undoes to the last committed endpoints", async t => {
  const dir = await mkdtemp(join(tmpdir(), "interactive-ui-scene-"));
  t.after(async () => {
    assert.equal(dirname(resolve(dir)), resolve(tmpdir()));
    await rm(dir, { recursive: true, force: true });
  });
  const repo = new SurfaceRepository(dir);
  const agentId = "editor";
  const { dataModel } = projectInline({ source: recording });
  const copy = saved(await repo.promote({ agentId, operationId: "copy", source: recording, dataModel }));
  const key = { agentId, surfaceId: copy.surfaceId };
  const edit = { ...key, componentId: "root", prop: "values", expectedRevision: copy.revision };
  assert.deepEqual(values(copy), { start: 5, end: 9 });
  for (const [start, end] of [[9, 9], [10, 9], [6, 13]]) {
    const rejected = await repo.edit({ ...edit, operationId: "bad-" + start, value: { start, end } });
    assert.equal(rejected.ok, false, "empty, reversed or out-of-bounds clip");
  }
  assert.deepEqual(values(saved(await repo.get(agentId, copy.surfaceId))), { start: 5, end: 9 });
  // The client applies a single edit after moving twice (7 to 11) and trimming just the start (5 to 11).
  const applied = saved(await repo.edit({ ...edit, operationId: "apply", value: { start: 5, end: 11 } }));
  assert.deepEqual(values(applied), { start: 5, end: 11 });
  const reopened = new SurfaceRepository(dir);
  const current = saved(await reopened.get(agentId, copy.surfaceId));
  assert.deepEqual(values(current), { start: 5, end: 11 });
  const undo = saved(await reopened.history({ ...key, operationId: "undo", direction: "undo", expectedRevision: current.revision }));
  assert.deepEqual(values(undo), { start: 5, end: 9 });
  const redo = saved(await reopened.history({ ...key, operationId: "redo", direction: "redo", expectedRevision: undo.revision }));
  assert.deepEqual(values(redo), { start: 5, end: 11 });
});
