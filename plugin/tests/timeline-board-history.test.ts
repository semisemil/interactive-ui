import assert from "node:assert/strict";
import test from "node:test";
import { projectInline } from "../server/inline.ts";
import { copySurface, view } from "../server/surface-record.ts";
import { editSurface, moveHistory } from "../server/surface-changes.ts";
import type { Span } from "../shared/placement.ts";

for (const protocol of ["openui", "a2ui"] as const) {
  test(protocol + ": shifting one interval preserves verbatim labels on every row", () => {
    const source = '$s=[["a","Voice  ",2,6],["b","Effect",5,9]]\nTrack("Recording",0,12,{step:1},$s)';
    const { components, dataModel } = projectInline({ source, protocol });
    // Apply sends the displayed rows, with only the second interval moved.
    const spans = structuredClone(components[0].props.spans) as Span[];
    spans[1][2] = 6;
    spans[1][3] = 10;
    const edit = { componentId: "root", prop: "spans", value: spans };
    const result = projectInline({ source, protocol, dataModel, edit });
    const expected = [["a", "Voice  ", 2, 6], ["b", "Effect", 6, 10]];
    assert.deepEqual(result.dataModel.$s, expected);

    const pane = copySurface({ agentId: "a", operationId: "copy", source, dataModel }, "panel", protocol);
    editSurface(pane, view(pane).components, { ...edit, agentId: "a", surfaceId: "panel", expectedRevision: 1, operationId: "shift" });
    assert.deepEqual(pane.dataModel.$s, expected);
    moveHistory(pane, "undo");
    assert.deepEqual(pane.dataModel, dataModel);
  });

  for (const axis of [false, true]) {
    test(protocol + ": swapping different lengths with the same name is visible in " + (axis ? "scaled" : "ordinary") + " board history", () => {
      const source = '$s=[["a","Panel","Top"],["b","Panel","Top"]]\n' +
        'Kanban("Shelf",["Top","Base"],$s,{order:true,' + (axis ? "axis:true," : "") + 'sizes:{a:4,b:7},limit:10})';
      const { dataModel } = projectInline({ source, protocol });
      const pane = copySurface({ agentId: "a", operationId: "copy", source, dataModel }, "panel", protocol);
      const value = [{ id: "b", text: "Panel", status: "Top" }, { id: "a", text: "Panel", status: "Top" }];
      editSurface(pane, view(pane).components, {
        agentId: "a", surfaceId: "panel", expectedRevision: 1, operationId: "swap", componentId: "root", prop: "items", value,
      });
      const current = view(pane);
      assert.deepEqual(current.components[0].props.ranges, { b: [0, 7], a: [7, 11] });
      assert.ok(current.history!.entries[0].diffs.some(diff => diff.componentId === "root" && diff.before !== diff.after));
      assert.deepEqual(current.history!.highlight, ["root"]);
      moveHistory(pane, "undo");
      assert.deepEqual(view(pane).components[0].props.ranges, { a: [0, 4], b: [4, 11] });
    });
  }

  test(protocol + ": inserting after a card does not report a move on an untouched, interleaved shelf", () => {
    const source = '$s=[["a","Panel","Top"],["x","Panel","Base"],["b","Panel","Top"],["c","Panel","Top"]]\n' +
      'Kanban("Shelf",["Top","Base"],$s,{axis:true,order:true,sizes:{a:1,x:2,b:3,c:4},limit:10})';
    const { dataModel } = projectInline({ source, protocol });
    const pane = copySurface({ agentId: "a", operationId: "copy", source, dataModel }, "panel", protocol);
    // Place c after a. The only item on Base is still first on Base.
    const value = ["a", "c", "x", "b"].map(id => ({ id, text: "Panel", status: id === "x" ? "Base" : "Top" }));
    editSurface(pane, view(pane).components, {
      agentId: "a", surfaceId: "panel", expectedRevision: 1, operationId: "insert", componentId: "root", prop: "items", value,
    });
    const current = view(pane);
    assert.deepEqual(current.components[0].props.ranges, { a: [0, 1], c: [1, 5], x: [0, 2], b: [5, 8] });
    const { diffs } = current.history!.entries[0];
    assert.ok(diffs.some(diff => diff.before !== diff.after));
    for (const diff of diffs) assert.doesNotMatch(diff.label, /\[x\]/, "The only Base item did not move");
  });
}
