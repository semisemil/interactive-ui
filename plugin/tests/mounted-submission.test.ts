import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import { act, createElement as h } from "react";
import { createProgram, project } from "../shared/engine.ts";
import type { SurfaceView } from "../shared/surface.ts";
import type { Context } from "../client/surface-context.ts";
import type { SegmentBatchState } from "../client/batch-state.ts";
import { colors, loadClient, renderer } from "./render-client.ts";

const source = [
  '$note="Keep history"',
  'q1=GuidedChoice("Access",[["jwt","JWT","Tokens"],["session","Session","Cookies"]])',
  'q2=GuidedChoice("Storage",[["pg","PostgreSQL","Relational"],["sqlite","SQLite","Local"]])',
  'note=TextArea("Note",$note)',
  'follow=QuickQuestions(["Timeline?"])',
  'send=Button("Apply",["q1","q2","note","follow"])',
  'root=Column([Card("First",[q1]),Card("Second",[q2]),note,follow,send])',
].join("\n");

function pane(source: string, revision = 1): SurfaceView {
  return {
    agentId: "owner", surfaceId: "answers", title: "Setup", revision, presentation: "pane", deleted: false, conflicts: [],
    updatedAt: "", components: project(createProgram(source)).components,
  };
}

function mounted(t: TestContext) {
  const env = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean };
  const prior = env.IS_REACT_ACT_ENVIRONMENT;
  env.IS_REACT_ACT_ENVIRONMENT = true;
  let tree: ReturnType<typeof renderer.create>;
  t.after(async () => {
    try {
      if (tree) await act(async () => tree.unmount());
    } finally {
      if (prior === undefined) delete env.IS_REACT_ACT_ENVIRONMENT;
      else env.IS_REACT_ACT_ENVIRONMENT = prior;
    }
  });
  const settings = { status: "ready", revision: 1, values: { language: "en", theme: "fieldwork", formDestination: "composer" } };
  const native = {
    View: "View", Text: "Text", TextInput: "TextInput", ScrollView: "ScrollView", Pressable: "Pressable",
    Platform: { OS: "web" }, useWindowDimensions: () => ({ width: 900, height: 600 })
  };
  const host = { defineTranslations: () => ({}), useSettings: () => settings, useTranslation: () => ({ locale: "en" }) };
  const { SurfaceContent } = loadClient(host, native, () => {})("./client/surface-content");
  async function render(surface: SurfaceView, context: Context, options?: {
    externalBatch: boolean; onBatchReport: (report: SegmentBatchState | null) => void;
  }) {
    const element = h(SurfaceContent, { surface, context, ...options });
    await act(async () => {
      if (tree) tree.update(element);
      else tree = renderer.create(element);
    });
  }
  function button(label: string) {
    const buttons = tree.root.findAllByType("Pressable");
    const found = buttons.find(({ props }: { props: { accessibilityLabel?: string } }) => props.accessibilityLabel === label);
    assert.ok(found, label);
    return found.props;
  }
  async function unmount() {
    await act(async () => tree.unmount());
    tree = undefined;
  }
  return {
    render, button, unmount,
    count: (type: string) => tree.root.findAllByType(type).length,
    input: () => tree.root.findByType("TextInput").props,
  };
}

test("mounted grouped decisions keep partial answers, lock delivery, retry on failure and report the same message across blocks", async t => {
  const { render, button, unmount, count } = mounted(t);
  const surface = pane(source);
  const requests: Parameters<Context["submit"]>[] = [];
  let finish!: (ok: boolean) => void;
  const context: Context = {
    colors, pending: false, dirty() { }, anchor() { }, change: async () => true,
    submit: (...args) => {
      requests.push(args);
      return new Promise(resolve => { finish = resolve; });
    },
  };
  const reports: (SegmentBatchState | null)[] = [];
  const onBatchReport = (report: SegmentBatchState | null) => { reports.push(report); };
  function show(dirtyIds: string[] = [], externalBatch = false) {
    return render(surface, { ...context, dirtyIds: new Set(dirtyIds) }, { externalBatch, onBatchReport });
  }

  await show();
  assert.equal(count("Select"), 1);
  assert.equal(button("Apply").disabled, true);
  await act(async () => button("SQLite. Local").onPress());
  assert.deepEqual(reports.at(-1)?.build(), ["Storage: SQLite.\n\nNote: Keep history"]);
  assert.equal(button("Apply (1/2)").disabled, false);
  await show(["note"]);
  assert.equal(button("Apply (1/2)").disabled, true);
  assert.equal(reports.at(-1)?.blocked, true);
  await show();
  await act(async () => button("JWT. Tokens").onPress());
  await act(async () => button("Timeline?").onPress());
  const submit = button("Apply").onPress;
  await act(async () => { submit(); submit(); });
  const expected = ["send", { included: ["q1", "q2"], answers: { q1: { optionId: "jwt" }, q2: { optionId: "sqlite" } }, promptIndices: [0] }, "composer"];
  assert.deepEqual(requests, [expected]);
  await act(async () => finish(false));
  assert.equal(button("Apply").disabled, false);
  await act(async () => button("Apply").onPress());
  await act(async () => finish(true));
  assert.deepEqual(requests, [expected, expected]);
  assert.equal(button("Apply").disabled, true);
  await show([], true);
  assert.equal(count("Select"), 0);
  assert.equal(reports.at(-1)?.answeredCount, 2);
  assert.deepEqual(reports.at(-1)?.build(), ["Access: JWT.\n\nStorage: SQLite.\n\nNote: Keep history\nTimeline?"]);
  await unmount();
  assert.equal(reports.at(-1), null);
});

test("choice forms allow a new submission when the user changes a follow-up", async t => {
  const { render, button } = mounted(t);
  const surface = pane([
    '$plan="Pro"',
    'plan=ChoiceForm("Plan",["Basic","Pro"],$plan)',
    'more=QuickQuestions(["When?"])',
    'root=Column([plan,more])',
  ].join("\n"));
  const requests: Parameters<Context["submit"]>[] = [];
  await render(surface, {
    colors, pending: false, dirty() {}, anchor() {}, change: async () => true,
    submit: async (...args) => { requests.push(args); return true; },
  });
  await act(async () => button("Add to message").onPress());
  assert.equal(button("Added to message input").disabled, true);
  await act(async () => button("When?").onPress());
  assert.equal(button("Add to message").disabled, false);
  await act(async () => button("Add to message").onPress());
  assert.deepEqual(requests, [
    ["plan", undefined, "composer"],
    ["plan", { promptIndices: [0] }, "composer"],
  ]);
});

for (const changed of [false, true]) {
  const result = changed ? "does not send an outdated question" : "submits against the saved revision";
  test("input form waits for its draft and " + result, async t => {
    const { render, button, input } = mounted(t);
    const form = (prompt: string, revision: number) => pane([
      revision === 1 ? '$answers={}' : '$answers={note:"Ready"}',
      'form=InputForm("Status",[{id:"note",label:"Note",type:"text",required:true}],$answers,"Confirm")',
      'more=QuickQuestions(["' + prompt + '"])',
      'root=Column([form,more])',
    ].join("\n"), revision);
    let complete!: (ok: boolean) => void;
    const edits: Parameters<Context["change"]>[0][] = [], deliveries: unknown[] = [];
    const at = (revision: number): Context => ({
      colors, pending: false, dirty() {}, anchor() {},
      change: edit => { edits.push(edit); return new Promise(resolve => { complete = resolve; }); },
      submit: async (...args) => { deliveries.push([revision, ...args]); return true; },
    });
    await render(form("Why?", 1), at(1));
    await act(async () => button("Confirm").onPress());
    assert.deepEqual(edits, []);
    assert.deepEqual(deliveries, []);
    await act(async () => button("Why?").onPress());
    await act(async () => input().onChangeText("Ready"));
    await act(async () => button("Confirm").onPress());
    assert.deepEqual(edits, [{ componentId: "form", prop: "answers", value: { note: "Ready" } }]);
    assert.deepEqual(deliveries, []);
    await render(form(changed ? "When?" : "Why?", 2), at(2));
    await act(async () => complete(true));
    assert.deepEqual(deliveries, changed ? [] : [[2, "form", { promptIndices: [0] }, "composer"]]);
    assert.equal(input().value, "Ready");
    if (changed) assert.equal(button("Confirm").disabled, false);
  });
}
