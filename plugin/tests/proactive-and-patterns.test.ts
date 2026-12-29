import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  defaultAutoRepair,
  defaultProactiveUi,
  parseProactive,
  proactiveLevels,
  sessionPreferences,
  sessionProactive,
} from "../shared/session-mode.ts";
import { authoring, catalogHelp, compactAuthoringReminder } from "../shared/authoring.ts";
import { catalogKey, catalogVersion } from "../shared/authoring-source.ts";
import { gallery } from "../shared/gallery.ts";
import { experienceGallery } from "../shared/experience-gallery.ts";
import { buildHint, sessionContribution } from "../server/session.ts";
import { createProgram, compileProgram, project } from "../shared/engine.ts";
import { AnswerHistory } from "../shared/answer-history.ts";
import { editableProp, schemas } from "../shared/answer-semantics.ts";
import { library } from "../shared/catalog.ts";
import { submissionLayout, submissionMessage } from "../shared/choices.ts";
import { answerNodes, componentName } from "../shared/answer-tree.ts";
import { projectInline } from "../server/inline.ts";
import { SurfaceRepository } from "../server/repository.ts";
import { buildRepairMessage, maybeRepairTurn, REPAIR_MARKER, RepairTracker } from "../server/repair.ts";
import { registerAgentHooks } from "../server/agent.ts";
import { streamingPreview } from "../client/stream-preview.ts";
import { openUiTimeline } from "../shared/inline.ts";
import { openUiFences, paneFence } from "../shared/pane-fence.ts";
import { buildSlashIuiMessage } from "../client/slash-command.ts";
import { styledComponents, resolveComponentTheme, resolveComponentSize, nodeStyleKey } from "../client/theme.ts";
import { materialSection } from "../client/materials.ts";
import { settingsCopy } from "../client/i18n.ts";
import type { AnswerNode } from "../shared/answer.ts";
import type { Component, Result, SurfaceView } from "../shared/surface.ts";

function surface(result: Result): SurfaceView {
  assert.equal(result.ok, true, result.error);
  assert.ok(result.surface);
  return result.surface;
}
function control(view: { components: Component[] }, type: string): Component {
  const item = view.components.find(item => item.type === type);
  assert.ok(item, `Missing ${type}`);
  return item;
}
function allNodes(node: AnswerNode): AnswerNode[] {
  return [node, ...node.children.flatMap(child => (typeof child === "string" ? [] : allNodes(child)))];
}
async function tempRepo(t: test.TestContext) {
  const root = await mkdtemp(join(tmpdir(), "iui-proactive-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  return { root, repo: new SurfaceRepository(root) };
}

test("proactiveUi 3-level enum, legacy coercion, and settings schema strip retired keys", () => {
  assert.equal(defaultProactiveUi, "max");
  assert.equal(defaultAutoRepair, true);
  assert.deepEqual([...proactiveLevels], ["max", "proactive", "conservative"]);

  assert.equal(parseProactive("max"), "max");
  assert.equal(parseProactive("proactive"), "proactive");
  assert.equal(parseProactive("conservative"), "conservative");
  assert.equal(parseProactive(true), "max");
  assert.equal(parseProactive("true"), "max");
  assert.equal(parseProactive(false), "conservative");
  assert.equal(parseProactive("false"), "conservative");
  assert.equal(parseProactive("unknown"), undefined);
  assert.equal(parseProactive(undefined), undefined);

  const defaults = sessionPreferences.schema.parse({});
  assert.deepEqual(defaults, { defaultMode: "panels", proactiveUi: "max", autoRepair: true });

  const migratedTrue = sessionPreferences.schema.parse({
    defaultMode: "inline",
    proactiveUi: true,
    defaultProtocol: "a2ui",
    disabledComponents: ["Metric", "GuidedChoice"],
  });
  assert.deepEqual(migratedTrue, { defaultMode: "inline", proactiveUi: "max", autoRepair: true });
  assert.equal("defaultProtocol" in migratedTrue, false);
  assert.equal("disabledComponents" in migratedTrue, false);

  const migratedFalse = sessionPreferences.schema.parse({ proactiveUi: false, autoRepair: false });
  assert.deepEqual(migratedFalse, { defaultMode: "panels", proactiveUi: "conservative", autoRepair: false });

  assert.equal(sessionPreferences.schema.parse({ proactiveUi: "true" }).proactiveUi, "max");
  assert.equal(sessionPreferences.schema.parse({ proactiveUi: "false" }).proactiveUi, "conservative");

  assert.equal(sessionProactive({ "interactive-ui.proactive": "conservative" }, { "interactive-ui.proactive": "max" }, "proactive"), "conservative");
  assert.equal(sessionProactive({}, { "interactive-ui.proactive": "false" }, "max"), "conservative");
  assert.equal(sessionProactive({}, {}, true), "max");
  assert.equal(sessionProactive({}, {}, false), "conservative");
  assert.equal(sessionProactive({}, {}, "invalid"), "max");
});

test("prefer native Markdown for images that need no UI", () => {
  for (const level of proactiveLevels) for (const inline of [true, false]) {
    assert.ok(buildHint(inline, level).includes("Use Markdown ![alt](path) for standalone images."));
  }
  const motion = catalogHelp("motion");
  assert.doesNotMatch(motion, /```answer\s*<image /);
  assert.match(motion, /<details [^>]*><image /);
});

test("session hints distinguish standalone and embedded Mermaid diagrams", () => {
  for (const level of proactiveLevels) for (const inline of [true, false]) {
    const hint = buildHint(inline, level);
    assert.match(hint, /Standalone diagrams: use a `mermaid` fence/);
    assert.match(hint, /item ID or visible label/);
    assert.match(hint, /diagram\(title,mermaid=.*sequenceDiagram.* OR nodes=/);
    assert.doesNotMatch(hint, /(?:flows?|flow)\/architecture.*? -> diagram/);
  }
});

test("session hints reserve disclosure for lengthy optional material", () => {
  for (const level of ["max", "proactive"] as const) for (const inline of [true, false]) {
    const hint = buildHint(inline, level);
    assert.doesNotMatch(hint, /review findings\/FAQ -> details|review\/detail sections -> details|<details title="Expiry"/);
    assert.match(hint, /keep main content visible; use details only for lengthy optional material/i);
  }
});

test("buildHint and authoring differentiate max/proactive/conservative levels, examples, and catalogHelp", () => {
  const countExamples = (text: string) => [...text.matchAll(/```answer\b/g)].length;

  const panelMax = buildHint(false, "max");
  const panelProactive = buildHint(false, "proactive");
  const panelConservative = buildHint(false, "conservative");
  const inlineMax = buildHint(true, "max");
  const inlineProactive = buildHint(true, "proactive");
  const inlineConservative = buildHint(true, "conservative");

  assert.equal(countExamples(panelMax), 3);
  assert.equal(countExamples(panelProactive), 2);
  assert.equal(countExamples(panelConservative), 1);
  assert.equal(countExamples(inlineMax), 3);
  assert.equal(countExamples(inlineProactive), 2);
  assert.equal(countExamples(inlineConservative), 1);

  for (const hint of [panelMax, panelProactive, panelConservative, inlineMax, inlineProactive, inlineConservative])
    assert.match(hint, /Honor explicit user requests for plain text or Markdown/);
  for (const hint of [panelMax, inlineMax, panelProactive, inlineProactive])
    assert.match(hint, /examples or variants read one at a time -> tabs instead of stacked headings; keep side-by-side comparisons visible/);
  for (const hint of [panelMax, inlineMax])
    assert.match(hint, /Before replying: unless the user explicitly requested plain text or Markdown, convert/);
  assert.match(panelMax, /skills specify Markdown templates/);
  assert.doesNotMatch(panelProactive, /Before replying:/);
  assert.match(panelProactive, /skills specify Markdown templates/);
  assert.match(panelConservative, /Give plain answers by default/);
  assert.doesNotMatch(panelConservative, /Before replying:/);
  assert.doesNotMatch(panelConservative, /skills specify Markdown templates/);

  assert.equal(catalogVersion, 11);
  for (const hint of [inlineMax,panelMax,inlineProactive,panelProactive,catalogHelp("motion")])
    assert.match(hint,/image\(path,alt\); drawing\(src\? workspace PNG\/JPEG\/GIF\/WebP/);
  for (const hint of [inlineConservative,panelConservative])
    assert.match(hint,/image\(workspace path,alt\); drawing\(src\? default 100x100/);
  // Restored existing capabilities and new elements are documented in all levels.
  for (const hint of [panelMax, panelProactive, panelConservative]) {
    assert.match(hint, /details\(title,open\)/);
    assert.match(hint, /steps\(title,items=/);
    assert.match(hint, /metric\(title,value,note,tone,max; neutral\/info\/good\/warn\/bad\)/);
    assert.match(hint, /lineLimit/);
    assert.match(hint, /follow-ups/);
    assert.match(hint, /quick=\{\{/);
    assert.match(hint, /focus=\{\{source\}\}/);
    assert.match(hint, /transforms/);
    assert.match(hint, /spans/);
  }
  // catalogHelp returns examples for every group, and experienceGallery uses <steps> / <details>.
  for (const group of ["basics", "controls", "data", "motion"]) {
    assert.match(catalogHelp(group), /```answer\n/, `Missing answer example in catalogHelp("${group}")`);
  }
  assert.match(experienceGallery.find(item => item.id === "step")?.source ?? "", /<steps\b/);
  assert.match(experienceGallery.find(item => item.id === "exploration")?.source ?? "", /<details\b/);

  // Monotonic prompt length guard across levels and modes.
  assert.ok(panelConservative.length < panelProactive.length && panelProactive.length < panelMax.length);
  assert.ok(inlineConservative.length < inlineProactive.length && inlineProactive.length < inlineMax.length);
  assert.ok(inlineMax.length < panelMax.length);
  assert.doesNotMatch(inlineMax, /openui-pane/);

  // catalogHelp("pane") must emit openui-pane fences with JSON [id, title] header.
  const paneHelp = catalogHelp("pane");
  const paneBlocks = [...paneHelp.matchAll(/```openui-pane\n([^\n]+)\n([^]*?)```/g)];
  assert.ok(paneBlocks.length >= 2, "Expected pane examples in catalogHelp('pane')");
  for (const [, header, body] of paneBlocks) {
    const parsed = JSON.parse(header);
    assert.ok(Array.isArray(parsed) && parsed.length === 2 && typeof parsed[0] === "string" && typeof parsed[1] === "string");
    assert.doesNotThrow(() => projectInline({ source: body.trim() }));
  }

  // Every built-in example in authoring("max") and every gallery/experience item compiles cleanly.
  for (const [, body] of authoring(false, "max").matchAll(/```answer\n([^]*?)```/g)) {
    assert.doesNotThrow(() => projectInline({ source: body.trim() }));
  }
  for (const item of [...gallery, ...experienceGallery]) {
    assert.doesNotThrow(() => projectInline({ source: item.source }), `Gallery item ${item.id} failed to compile`);
  }

  // sessionContribution respects proactive level and inline/panel gating.
  const tools = [{ name: "interactive_ui_catalog" }, { name: "interactive_ui_read" }] as any[];
  const panelRes = sessionContribution({
    agentId: "a1", purpose: "interactive", background: false, labels: {}, metadata: {}, tools: [], appendSystemPrompt: [],
  } as any, tools, "proactive");
  assert.ok(panelRes && panelRes.appendSystemPrompt);
  assert.equal(panelRes.tools.length, 2);
  assert.equal(countExamples(panelRes.appendSystemPrompt[0]), 2);

  const inlineRes = sessionContribution({
    agentId: "a2", purpose: "interactive", background: false,
    labels: { "interactive-ui.mode": "inline", "interactive-ui.proactive": "conservative" },
    metadata: {}, tools: [], appendSystemPrompt: [],
  } as any, tools, "max");
  assert.ok(inlineRes && inlineRes.appendSystemPrompt);
  assert.equal(inlineRes.tools.length, 0);
  assert.equal(countExamples(inlineRes.appendSystemPrompt[0]), 1);
});

test("<details>: validation, legacy schema isolation, container serialization, and choice boundaries", () => {
  // Neither Details nor Steps enters exported `schemas` or legacy catalog `library`.
  assert.equal(Object.hasOwn(schemas, "Details"), false);
  assert.equal(Object.hasOwn(schemas, "Steps"), false);
  const libraryNames = Object.keys(library.components);
  assert.equal(libraryNames.includes("Details"), false);
  assert.equal(libraryNames.includes("Steps"), false);
  // Legacy openui-lang isolateLeaves must not parse Details(...) or Steps(...).
  assert.throws(() => project(createProgram('Details("More",[Text("hi")])', "openui")));
  assert.throws(() => project(createProgram('Steps("Flow",[["A","B","done"]])', "openui")));

  // Default open is false; explicit open={true} preserved; children serialized as component IDs.
  const closed = projectInline({ source: '<details title="More info"><text>Hidden body</text></details>' });
  const det = control(closed, "Details");
  assert.equal(det.props.title, "More info");
  assert.equal(det.props.open, false);
  const detChildren = det.children;
  assert.ok(Array.isArray(detChildren) && detChildren.length === 1);
  assert.equal(typeof detChildren[0], "string");
  assert.equal(closed.components.find(c => c.id === detChildren[0])?.type, "Text");

  const opened = projectInline({ source: '<details title="Expanded" open={true}><text>Shown</text></details>' });
  assert.equal(control(opened, "Details").props.open, true);

  // Empty children, blank title, or >200-char title rejected.
  assert.throws(() => projectInline({ source: '<details title="Empty"/>' }));
  assert.throws(() => projectInline({ source: '<details title="Empty"></details>' }));
  assert.throws(() => projectInline({ source: '<details title="   "><text>Body</text></details>' }));
  assert.throws(() => projectInline({ source: `<details title="${"a".repeat(201)}"><text>Body</text></details>` }));

  // choices.ts boundary: an outer submit button referencing a follow-up inside <details> crosses the boundary and is rejected,
  // while a GuidedChoice and sibling follow-up chips inside the same <details> pair cleanly via submissionLayout.
  assert.throws(() => projectInline({
    source: `<box>
      <button label="Ask" fields={["qs"]}/>
      <details title="Optional" open={true}>
        <button id="qs" label={["Follow up 1"]}/>
      </details>
    </box>`,
  }));
  const pairedSource = `<details title="Feedback" open={true}>
      <guidedchoice id="pick" topic="Mode" options={[["a","A","Alpha"],["b","B","Beta"]]}/>
      <button label={["Follow up 1","Follow up 2"]}/>
    </details>`;
  const innerPaired = projectInline({ source: pairedSource });
  const program = compileProgram(createProgram(pairedSource));
  const layout = submissionLayout(answerNodes(program.render(program.initial, 0)));
  const chips = control(innerPaired, "Button");
  assert.ok(layout.attached.has(chips.id));
  assert.equal(layout.groups.get("pick")?.questions?.id, chips.id);
  assert.equal(control(innerPaired, "GuidedChoice").props.topic, "Mode");
});

test("a trailing submit sends the combined choices in display order, including across tabs", () => {
  const choices = ["Scope", "Unit", "Order"].map(topic =>
    `<guidedchoice id="${topic}" topic="${topic}" options={[["a","Alpha","First"],["b","Beta","Second"]]}/>`).join("");
  for (const body of [choices, `<tabs labels={["One","Two","Three"]}>${choices}</tabs>`]) {
    const program = compileProgram(createProgram(`<box>${body}<button id="send" label="Build mockup"/></box>`));
    const nodes = answerNodes(program.render(program.initial, 0));
    assert.equal(submissionLayout(nodes).batch, undefined);
    assert.equal(submissionMessage([...nodes.values()], "send", {
      answers: { Order: { optionId: "b" }, Scope: { optionId: "a" }, Unit: { optionId: "b" } },
    }), "Scope: Alpha.\n\nUnit: Beta.\n\nOrder: Beta.");
  }
});

test("<steps>: tuple/object normalization, static/readonly/controlled modes, tick, and pane persistence", async t => {
  // Mode 3: static display without current or onChange, titleless allowed, no invented chrome.
  const staticView = projectInline({
    source: '<steps items={[["Step 1"],["Step 2","More detail"],["Step 3","Warning","warn"],{title:"Step 4",detail:"Done",status:"done"}]}/>',
  });
  const stepComp = control(staticView, "Steps");
  assert.equal(stepComp.props.title, "");
  assert.deepEqual(stepComp.props.items, [
    { title: "Step 1" },
    { title: "Step 2", detail: "More detail" },
    { title: "Step 3", detail: "Warning", status: "warn" },
    { title: "Step 4", detail: "Done", status: "done" },
  ]);
  assert.equal(staticView.components.some(c => c.type === "Button" || c.type === "Slider"), false);
  assert.equal(editableProp("Steps", { items: [["A"]] }), undefined);

  // Validation failures: empty items, >24 items, >200 title, >2000 detail, bad status, negative/non-int/out-of-range current, unbound onChange.
  assert.throws(() => projectInline({ source: '<steps items={[]}/>' }));
  assert.throws(() => projectInline({ source: `<steps items={${JSON.stringify(Array.from({ length: 25 }, (_, i) => [`S${i}`]))}}/>` }));
  assert.throws(() => projectInline({ source: `<steps title="${"t".repeat(201)}" items={[["A"]]}/>` }));
  assert.throws(() => projectInline({ source: `<steps items={[["A","${"d".repeat(2001)}"]]}/>` }));
  assert.throws(() => projectInline({ source: '<steps items={[["A","","invalid"]]}/>' }));
  assert.throws(() => projectInline({ source: '<steps items={[["A"]]} current={1}/>' }));
  assert.throws(() => projectInline({ source: '<steps items={[["A"]]} current={-1}/>' }));
  assert.throws(() => projectInline({ source: '<steps items={[["A"],["B"]]} current={0.5}/>' }));
  assert.throws(() => projectInline({ source: 'const state={i:0};<steps items={[["A"],["B"]]} current={0} onChange={i=>({i})}/>' }));
  assert.throws(() => projectInline({ source: 'const state={i:0};<steps items={[["A"],["B"]]} onChange={i=>({i})}/>' }));

  // Mode 2: readonly current bound to state (without onChange) has no Steps editor, still updates via button or tick.
  const readonlySrc = `const state={i:0};
    const tick=dt=>state.i<2?{i:state.i+1}:{};
    <box>
      <steps title="Build" items={[["Lint"],["Test"],["Deploy"]]} current={state.i}/>
      <button onClick={()=>({i:2})}>Jump</button>
    </box>`;
  const readonlyPlan = compileProgram(createProgram(readonlySrc));
  assert.equal((readonlyPlan.plan.editors ?? []).some(e => e.prop === "current"), false);
  const hist = new AnswerHistory(readonlyPlan);
  assert.equal(allNodes(hist.view).find(n => n.tag === "steps")?.props.current, 0);
  hist.advance();
  assert.equal(allNodes(hist.view).find(n => n.tag === "steps")?.props.current, 1);

  // Mode 1: controlled current + onChange updates state and sibling metric, rejects out-of-range edit.
  const controlledSrc = `const state={i:0};
    <box>
      <steps title="Walkthrough" items={[["Parse","AST"],["Check","Types"],["Run","QuickJS"]]} current={state.i} onChange={i=>({i})}/>
      <metric title="Stage" value={state.i+1}/>
    </box>`;
  const initial = projectInline({ source: controlledSrc });
  const steps = control(initial, "Steps");
  assert.equal(steps.props.current, 0);
  assert.equal(control(initial, "Metric").props.value, 1);
  const updated = projectInline({
    source: controlledSrc,
    dataModel: initial.dataModel,
    edit: { componentId: steps.id, prop: "current", value: 2 },
  });
  assert.equal(updated.dataModel.i, 2);
  assert.equal(control(updated, "Steps").props.current, 2);
  assert.equal(control(updated, "Metric").props.value, 3);
  assert.throws(() => projectInline({
    source: controlledSrc,
    dataModel: initial.dataModel,
    edit: { componentId: steps.id, prop: "current", value: 5 },
  }));

  // Pane persistence roundtrip for <steps> + <details>.
  const { root, repo } = await tempRepo(t);
  const paneSrc = `const state={i:0};
    <box>
      <steps title="Runbook" items={[["Prepare"],["Migrate"],["Verify"]]} current={state.i} onChange={i=>({i})}/>
      <details title="Notes"><text>Check replicas first.</text></details>
    </box>`;
  const created = surface(await repo.mutate("owner", {
    operation: "create", surfaceId: "runbook", operationId: "c1", title: "Runbook", presentation: "pane", source: paneSrc,
  }));
  const saved = surface(await repo.edit({
    agentId: "owner", surfaceId: "runbook", operationId: "e1", expectedRevision: created.revision,
    componentId: control(created, "Steps").id, prop: "current", value: 1,
  }));
  assert.equal(control(saved, "Steps").props.current, 1);
  const reopened = surface(await new SurfaceRepository(root).get("owner", "runbook"));
  assert.equal(control(reopened, "Steps").props.current, 1);
  assert.equal(control(reopened, "Details").props.title, "Notes");
});

test("public registry sync: styledComponents matches i18n and Details/Steps map to Card theme & size", () => {
  const expected = [...styledComponents].sort();
  assert.deepEqual(Object.keys(settingsCopy.en.components).sort(), expected);
  assert.deepEqual(Object.keys(settingsCopy.ko.components).sort(), expected);

  assert.equal(componentName("details"), "Details");
  assert.equal(componentName("steps"), "Steps");
  assert.equal(materialSection("Steps"), true);
  assert.equal(materialSection("Details"), false);

  const detailsTree = compileProgram(createProgram('<details title="Info"><text>Hi</text></details>'));
  const stepsTree = compileProgram(createProgram('<steps items={[["A"]]}/>'));
  for (const rootNode of [detailsTree.render(detailsTree.initial, 0), stepsTree.render(stepsTree.initial, 0)]) {
    const key = nodeStyleKey(rootNode);
    assert.equal(resolveComponentTheme(key, "fieldwork", { byType: { Card: "winxp", Chart: "aurora" } }), "winxp");
    assert.equal(resolveComponentSize(key, { Card: "large", Chart: "compact" }), "large");
  }
});

test("answer streaming preview closes safe prefixes, backtracks unsafe tails, and pauses autoplay", () => {
  // Complete phase never produces streaming preview.
  assert.equal(streamingPreview('```answer\n<box><text>Hi</text></box>', "complete", "openui"), undefined);

  // During const setup -> undefined.
  assert.equal(streamingPreview('```answer\nconst state={n:1};\nconst x=state.n+1;\n', "streaming", "openui"), undefined);

  // Comparison `<` in setup does not trigger false JSX root.
  assert.equal(streamingPreview('```answer\nconst ok = 1 < 2;\nconst b = 3 < 4\n', "streaming", "openui"), undefined);

  // Helper JSX (with and without semicolon) does not trigger false root; once root has a child it closes cleanly.
  const helperMid = '```answer\nconst row = x => <text>{x}</text>\nconst y = 1\n';
  assert.equal(streamingPreview(helperMid, "streaming", "openui"), undefined);
  const helperReady = '```answer\nconst row = x => <text>{x}</text>\n<box>\n  {row("A")}\n  <text>partial';
  const helperPreview = streamingPreview(helperReady, "streaming", "openui");
  assert.ok(helperPreview);
  assert.doesNotThrow(() => projectInline({ source: helperPreview }));

  // 0-child <details> does not emit invalid empty <details>; backtracks to preceding valid sibling.
  const emptyDetailsOnly = '```answer\n<details title="More">\n  <text>incomplete';
  assert.equal(streamingPreview(emptyDetailsOnly, "streaming", "openui"), undefined);

  const siblingThenEmptyDetails = '```answer\n<box>\n  <text>Ready</text>\n  <details title="More">\n    <text>incomp';
  const backtrackedDetails = streamingPreview(siblingThenEmptyDetails, "streaming", "openui");
  assert.ok(backtrackedDetails);
  assert.doesNotMatch(backtrackedDetails, /<details/);
  assert.doesNotThrow(() => projectInline({ source: backtrackedDetails }));

  // Open <details> WITH at least one completed child closes cleanly.
  const populatedDetails = '```answer\n<box>\n  <details title="More" open={true}>\n    <text>Done</text>\n    <text>part';
  const detailsPreview = streamingPreview(populatedDetails, "streaming", "openui");
  assert.ok(detailsPreview);
  assert.match(detailsPreview, /<\/details><\/box>$/);
  assert.doesNotThrow(() => projectInline({ source: detailsPreview }));

  // JSX comment inside <details> must not count as a child or defeat backtracking.
  const commentInDetails = '```answer\n<box>\n  <text>Ready</text>\n  <details title="Info">\n    {/* pending */}\n    <text>part';
  const commentPreview = streamingPreview(commentInDetails, "streaming", "openui");
  assert.ok(commentPreview);
  assert.doesNotMatch(commentPreview, /<details/);
  assert.doesNotThrow(() => projectInline({ source: commentPreview }));

  // PascalCase tags preserve casing when auto-closed.
  const pascalPartial = '```answer\n<Box title="A">\n  <Text>Ready</Text>\n  <Text>part';
  const pascalPreview = streamingPreview(pascalPartial, "streaming", "openui");
  assert.ok(pascalPreview);
  assert.match(pascalPreview, /<\/Box>$/);
  assert.doesNotThrow(() => projectInline({ source: pascalPreview }));

  // Regex literal and parenthesized JSX helper before root work cleanly.
  const regexSetup = '```answer\nconst clean = s => s.replace(/"/g, "");\nconst row = x => (<text>1) {clean(x)}</text>);\n<box>\n  {row("A")}\n  <text>part';
  const regexPreview = streamingPreview(regexSetup, "streaming", "openui");
  assert.ok(regexPreview);
  assert.doesNotThrow(() => projectInline({ source: regexPreview }));

  // Non-closable <tabs> backtracks to preceding safe sibling.
  const tabsPartial = '```answer\n<box>\n  <metric title="Count" value={4}/>\n  <tabs labels={["A","B"]}>\n    <text>Tab A</text>\n    <text>Tab B';
  const backtrackedTabs = streamingPreview(tabsPartial, "streaming", "openui");
  assert.ok(backtrackedTabs);
  assert.doesNotMatch(backtrackedTabs, /<tabs/);
  assert.doesNotThrow(() => projectInline({ source: backtrackedTabs }));

  // Safe containers drawing and fragment <> close cleanly; works in both openui and a2ui protocols.
  const drawingPartial = '```answer\n<drawing width={200} height={100}>\n  <circle cx={40} cy={40} r={10} fill="#2563eb"/>\n  <line x1={0}';
  for (const proto of ["openui", "a2ui"] as const) {
    const drawPreview = streamingPreview(drawingPartial, "streaming", proto);
    assert.ok(drawPreview, `Expected drawing preview for ${proto}`);
    assert.match(drawPreview, /<\/drawing>$/);
    assert.doesNotThrow(() => projectInline({ source: drawPreview, protocol: proto }));
  }

  const fragmentPartial = '```answer\n<>\n  <text>One</text>\n  <text>Two';
  const fragPreview = streamingPreview(fragmentPartial, "streaming", "a2ui");
  assert.ok(fragPreview);
  assert.match(fragPreview, /<\/>$/);
  assert.doesNotThrow(() => projectInline({ source: fragPreview }));

  // Legacy openui-lang streaming preview stays openui-only.
  const legacyStream = '```openui-lang\nroot = Column([Text("Hi")])\nText("partial';
  assert.ok(streamingPreview(legacyStream, "streaming", "openui"));
  assert.equal(streamingPreview(legacyStream, "streaming", "a2ui"), undefined);

  // AnswerHistory paused=true suppresses autoplay during streaming preview.
  const tickProgram = compileProgram(createProgram('const state={x:0}; const tick=dt=>({x:state.x+1}); <text>{state.x}</text>'));
  assert.equal(tickProgram.autoplay, true);
  assert.equal(new AnswerHistory(tickProgram).running, true);
  assert.equal(new AnswerHistory(tickProgram, "replay", true).running, false);
});

test("quoted notification fences never enter autoRepair or affect real block numbering", () => {
  const broken = "```answer\n<text>{x:1120, y:950}</text>\n```";
  const repair = (text:string) => buildRepairMessage({
    entries:[{turnId:"t",item:{type:"assistant_message",text}}],
  }, "t", "openui");
  assert.match(repair(broken)!, /Block #1: Unexpected token/);
  for (const wrapper of ["agent-response","USER_REQUEST"]) {
    const quote = "<"+wrapper+">\n"+broken+"\n</"+wrapper+">";
    assert.equal(repair(quote), null);
    assert.equal(repair(quote+"\n"+broken),repair(broken));
  }
});

test("pane commands ignore nested, attributed and incomplete notifications", () => {
  const pane = '```openui-pane\n["id","Title"]\n<text>test</text>\n```';
  const nested = '<AGENT-response id="a>b"><user_request>\n'+pane+'\n</USER_REQUEST>\n'+pane;
  assert.equal(paneFence("<agent-response>\n"+pane+"\n</agent-response>").count,0);
  assert.equal(paneFence('<agent-response\n  id="x">\n'+pane+'\n</agent-response>').count,0);
  assert.equal(paneFence("<agent-response/>\n"+pane).count,1);
  assert.equal(paneFence(nested).count,0);
  assert.equal(paneFence(nested+"\n</agent-response>\n"+pane).count,1);
});

test("closing a notification unwinds a truncated inner response and restores real answers", () => {
  const text = "<USER_REQUEST>\n<agent-response>\n```answer\n<broken/>\n```\n</USER_REQUEST>\n"+
    "```answer\n<text>After</text>\n```";
  assert.deepEqual(openUiTimeline(text,"complete")?.items.map(({data})=>"source" in data && data.source),
    ["<text>After</text>"]);
});

test("a literal closing notification in quoted Markdown cannot expose a quoted pane", () => {
  for (const fence of ["```", "~~~~"]) {
    const quoted = ["<agent-response>", fence+"xml", "</agent-response>", fence,
      "```openui-pane", '["danger","Example"]', "<text>quoted</text>", "```", "</agent-response>"];
    const text = [...quoted,"```answer","<text>After</text>","```"].join("\n");
    assert.equal(paneFence(text).count,0);
    assert.deepEqual(openUiTimeline(text,"complete")?.items.map(({data})=>"source" in data && data.source),["<text>After</text>"]);
  }
});

test("an unterminated fence inside a notification cannot swallow the next real block", () => {
  const prefix = "<USER_REQUEST>\n<agent-response>\n```answer\n<box><text>truncated\n</agent-response>\n</USER_REQUEST>\n";
  const after = "<text>After</text>";
  const text = prefix + "```answer\n" + after + "\n```";
  assert.deepEqual(openUiFences(text.split("\n")), [{kind:"answer",start:6,end:8}]);
  assert.deepEqual(openUiTimeline(text,"complete")?.items.map(({data})=>"source" in data && data.source),[after]);
  assert.equal(streamingPreview(text.slice(0,-3),"streaming","openui"),after);
  assert.equal(paneFence(text).count,0);
  assert.equal(paneFence(text.replace("```answer\n"+after,"```openui-pane\n"+after)).block?.source,after);
  const repair = (text:string) => buildRepairMessage({entries:[{turnId:"t",item:{type:"assistant_message",text}}]}, "t", "openui");
  assert.equal(repair(text),null);
  assert.match(repair(text.replace(after,"<text>{x:1120, y:950}</text>"))!, /Block #1: Unexpected token/);
});

test("timeline and partial previews skip notification contents but retain surrounding answers", () => {
  const answer = (value:string) => "```answer\n<text>"+value+"</text>\n";
  const quote = '<agent-response status="ok">\n'+answer("quoted");
  assert.equal(streamingPreview(quote,"streaming","openui"),undefined);
  const closed = quote+"```\n</agent-response>";
  assert.equal(openUiTimeline(closed,"complete"),undefined);
  const mix = answer("before")+"```\n"+closed+"\n<USER_REQUEST>x</USER_REQUEST>\n"+answer("after");
  assert.equal(streamingPreview(mix,"streaming","openui"),"<text>after</text>");
  assert.deepEqual(openUiTimeline(mix+"```","complete")?.items.map(({data})=>"source" in data && data.source),
    ["<text>before</text>","<text>after</text>"]);
});

test("wrapper literals in fenced Markdown and JSX cannot suppress real answers", () => {
  const source = '<text>{"<agent-response> <USER_REQUEST>"}</text>';
  const block = "```answer\n"+source+"\n```";
  const text = "Example: `<agent-response>`\n~~~~xml\n<USER_REQUEST>\n~~~~\n"+block+"\n"+block;
  const items = openUiTimeline(text,"complete")?.items;
  assert.equal(items?.length,2);
  for (const {data} of items!) {
    assert("source" in data);
    assert.equal(data.source,source);
    assert(projectInline({source:data.source}).plan);
  }
});

test("repair leaves valid layouts, repeated topics and private inputs alone", () => {
  const repair = (source:string) => buildRepairMessage({entries:[{turnId:"t",item:{type:"assistant_message",text:
    '```answer\nconst state={note:""};\n<box>'+source+'</box>\n```'}}]}, "t", "openui");
  const questions = ["scope","time"].map(id =>
    `<guidedchoice id="${id}" topic="${id}" options={[["a","Alpha","First"],["b","Beta","Second"]]}/>`).join("");
  const tabs = `<tabs labels={["Scope","Time"]}>${questions}</tabs>`;
  const note = '<input id="note" label="Note" type="textarea" value={state.note} onChange={note=>({note})}/>';
  const submit = '<button label="Send" fields={["scope","time","note"]}/>';
  assert.equal(repair(tabs+note+submit),null);
  assert.equal(repair(questions+note+submit),null);
  assert.equal(repair(tabs+'<box>'+note+'<button label="Send" fields={["note"]}/></box>'),null);
  assert.equal(repair(tabs+note+'<button label="Send" fields={["scope","time"]}/>'),null);
  assert.equal(repair(tabs+note),null);
  assert.equal(repair(tabs.replace('topic="time"','topic="scope"')+note+submit),null);
  assert.match(repair(tabs+submit)!, /Expected a named input: note/);
  assert.equal(repair('<box>'+tabs+note+submit+'</box><box>'+tabs.replaceAll("scope","city").replaceAll("time","day")+
    '<button label="Other" fields={["city","day"]}/></box>'),null);
});

test("server autoRepair builds targeted repair once, enforces all guards, and cleans up", async t => {
  const brokenTurn = {
    agent: { status: "idle", archivedAt: null },
    entries: [
      { turnId: "t1", item: { type: "user_message", text: "Show cost" } },
      { turnId: "t1", item: { type: "assistant_message", text: 'Summary.\n```answer\n<details title="Empty"/>\n```' } },
    ],
  };
  const msg = buildRepairMessage(brokenTurn, "t1", "openui");
  assert.ok(msg && msg.startsWith(REPAIR_MARKER));
test("nested submit uses named questions in display order and excludes private notes", () => {
  const program = compileProgram(createProgram(`const state={note:"Shared",privateNote:"Private"};
    <box>
      <tabs labels={["Place","Meal"]}>
        <guidedchoice id="place" topic="Place" options={[["a","Hall","Large"],["b","Room","Small"]]}/>
        <guidedchoice id="meal" topic="Meal" options={[["a","Buffet","Hot"],["b","Lunchbox","Cold"]]}/>
      </tabs>
      <box title="Requests">
        <input id="private" label="Personal" type="textarea" value={state.privateNote} onChange={privateNote=>({privateNote})}/>
        <input id="note" label="Note" type="textarea" value={state.note} onChange={note=>({note})}/>
        <button id="send" label="Send" fields={["meal","note","place"]}/>
      </box>
    </box>`));
  const nodes = answerNodes(program.render(program.initial, 0));
  assert.equal(submissionLayout(nodes).batch, undefined);
  assert.equal(submissionMessage([...nodes.values()], "send", {answers:{place:{optionId:"a"},meal:{optionId:"b"}}}),
    "Place: Hall.\n\nMeal: Lunchbox.\n\nNote: Shared");
});

  assert.match(msg, /Block #1:/);
  const numberRepair = (value: string) => buildRepairMessage({
    entries: [{ turnId: "t1", item: { type: "assistant_message", text:
      '```answer\nconst state={a:"' + value + '"};<input type="number" label="Factor" value={state.a} onChange={a=>({a})}/>\n```' } }],
  }, "t1", "openui");
  assert.equal(numberRepair(""), null);
  assert.equal(numberRepair("abc"), REPAIR_MARKER + " Return only corrected ```answer blocks for these errors:\nBlock #1: value: Expected a number or empty string");

  const longError = buildRepairMessage({
    entries: [{ turnId: "t1", item: { type: "assistant_message", text: '```answer\n<' + "x".repeat(300) + '/>\n```' } }],
  }, "t1", "openui");
  assert.match(longError ?? "", /^Block #1: .{240}$/m);

  // Valid block -> null.
  assert.equal(buildRepairMessage({
    agent: { status: "idle" },
    entries: [{ turnId: "t1", item: { type: "assistant_message", text: '```answer\n<text>OK</text>\n```' } }],
  }, "t1", "openui"), null);

  // Empty answer block -> error; openui-lang starting with `<` or `[` -> error.
  assert.match(buildRepairMessage({
    entries: [{ turnId: "t1", item: { type: "assistant_message", text: '```answer\n   \n```' } }],
  }, "t1", "openui") ?? "", /Empty UI block/);
  assert.match(buildRepairMessage({
    entries: [{ turnId: "t1", item: { type: "assistant_message", text: '```openui-lang\n<text>Wrong fence</text>\n```' } }],
  }, "t1", "openui") ?? "", /openui-lang block cannot start/);
  assert.match(buildRepairMessage({
    entries: [{ turnId: "t1", item: { type: "assistant_message", text: '```openui-lang\n[{"version":"1.0"}]\n```' } }],
  }, "t1", "openui") ?? "", /openui-lang block cannot start/);

  // Unclosed fence and openui-pane errors -> null.
  assert.equal(buildRepairMessage({
    entries: [{ turnId: "t1", item: { type: "assistant_message", text: '```answer\n<details title="Empty"/>' } }],
  }, "t1", "openui"), null);
  assert.equal(buildRepairMessage({
    entries: [{ turnId: "t1", item: { type: "assistant_message", text: '```openui-pane\n["id","T"]\n<details title="Empty"/>\n```' } }],
  }, "t1", "openui"), null);

  // Whole-turn REPAIR_MARKER guard prevents loops for that turn, while a later normal user turn can still repair.
  assert.equal(buildRepairMessage({
    entries: [
      { turnId: "t2", item: { type: "user_message", text: `${REPAIR_MARKER} fix` } },
      { turnId: "t2", item: { type: "assistant_message", text: '```answer\n<details title="Empty"/>\n```' } },
    ],
  }, "t2", "openui"), null);
  for (const turnId of ["t1", undefined]) {
    assert.equal(buildRepairMessage({ entries: [
      { turnId, item: { type: "user_message", text: msg } },
      { turnId: "t1", item: { type: "assistant_message", text: "Checking" } },
      ...brokenTurn.entries,
    ] }, "t1", "openui"), null);
  }
  const laterTurnMsg = buildRepairMessage({
    entries: [
      { turnId: "t1", item: { type: "user_message", text: `${REPAIR_MARKER} earlier` } },
      { turnId: "t1", item: { type: "assistant_message", text: '```answer\n<text>Fixed</text>\n```' } },
      { turnId: "t3", item: { type: "user_message", text: "New question" } },
      { turnId: "t3", item: { type: "assistant_message", text: '```answer\n<metric title="X" value={1} tone="warning"/>\n```' } },
    ],
  }, "t3", "openui");
  assert.ok(laterTurnMsg && laterTurnMsg.includes('"warn"') && laterTurnMsg.includes('"bad"'), "Compact Zod error should preserve full enum list");

  // Running / archived / newer user_message / earlier turn mismatch -> null.
  assert.equal(buildRepairMessage({ ...brokenTurn, agent: { status: "running" } }, "t1", "openui"), null);
  assert.equal(buildRepairMessage({ ...brokenTurn, agent: { status: "idle", archivedAt: "2026-12-26T00:00:00Z" } }, "t1", "openui"), null);
  assert.equal(buildRepairMessage({
    entries: [...brokenTurn.entries, { turnId: "t2", item: { type: "user_message", text: "Actually never mind" } }],
  }, "t1", "openui"), null);
  assert.equal(buildRepairMessage(brokenTurn, "t2", "openui"), null);

  // maybeRepairTurn sends once with queue, checks refresh() idle/archived, and tracker enforces 1,024 cap.
  const sent: { text: string; opts: unknown }[] = [];
  let refreshState: any = { agent: { status: "idle", archivedAt: null } };
  const paseo = {
    agents: {
      ref: () => ({
        refresh: async () => refreshState,
        send: async (text: string, opts: unknown) => { sent.push({ text, opts }); },
      }),
    },
  } as any;
  const tracker = new RepairTracker();
  assert.equal(await maybeRepairTurn(paseo, "a1", "t1", brokenTurn, "openui", tracker), true);
  assert.equal(sent.length, 1);
  assert.deepEqual(sent[0].opts, { activeTurnBehavior: "queue" });
  // Duplicate turnId skipped.
  assert.equal(await maybeRepairTurn(paseo, "a1", "t1", brokenTurn, "openui", tracker), false);
  assert.equal(sent.length, 1);
  // Non-idle or archived on refresh() skipped.
  refreshState = { agent: { status: "running", archivedAt: null } };
  assert.equal(await maybeRepairTurn(paseo, "a1", "t2", {
    entries: [{ turnId: "t2", item: { type: "assistant_message", text: '```answer\n<details title="Empty"/>\n```' } }],
  }, "openui", tracker), false);
  refreshState = { agent: { status: "idle", archivedAt: "2026-12-26T00:00:00Z" } };
  assert.equal(await maybeRepairTurn(paseo, "a1", "t3", {
    entries: [{ turnId: "t3", item: { type: "assistant_message", text: '```answer\n<details title="Empty"/>\n```' } }],
  }, "openui", tracker), false);
  assert.equal(sent.length, 1);

  // RepairTracker bounded cap & clearAgent.
  const capped = new RepairTracker();
  for (let i = 0; i < 1030; i++) capped.record("agentA", `turn-${i}`);
  assert.equal(capped.has("agentA", "turn-0"), false);
  assert.equal(capped.has("agentA", "turn-1029"), true);
  capped.record("agentB", "turn-1");
  capped.clearAgent("agentA");
  assert.equal(capped.has("agentA", "turn-1029"), false);
  assert.equal(capped.has("agentB", "turn-1"), true);

  // Full registerAgentHooks integration: inline-only blocks openui-pane yet allows autoRepair; autoRepair=false skips.
  const { repo } = await tempRepo(t);
  const hooks = new Map<string, Function>();
  let prefAutoRepair = true;
  const server = {
    registerSettings() {
      return { read: async () => ({ status: "ready", values: { proactiveUi: "max", defaultMode: "panels", autoRepair: prefAutoRepair } }) };
    },
    addHook(name: string, fn: Function) { hooks.set(name, fn); return () => {}; },
  };
  const stop = registerAgentHooks(server as any, repo, { notify() {}, settle: async () => {}, tryPublish: async () => true } as any);
  t.after(() => { if (typeof stop === "function") stop(); });

  await hooks.get("agent.open.before")!({
    request: {
      agentId: "inline-agent", purpose: "interactive", background: false,
      labels: { "interactive-ui.mode": "inline" }, metadata: {}, tools: [], appendSystemPrompt: [],
    },
  });

  const hookSent: { text: string; opts: unknown }[] = [];
  const makeCtx = (entries: any[]) => ({
    paseo: {
      agents: {
        ref: () => ({
          timeline: { refetch: async () => ({ agent: { status: "idle", archivedAt: null }, entries }) },
          refresh: async () => ({ agent: { status: "idle", archivedAt: null } }),
          send: async (text: string, opts: unknown) => { hookSent.push({ text, opts }); },
        }),
      },
    },
  });

  // Inline-only session: openui-pane MUST NOT create a pane, while broken ```answer triggers 1 autoRepair.
  const mixedEntries = [
    {
      turnId: "turn-inline-1",
      item: {
        type: "assistant_message",
        text: '```openui-pane\n["blocked","Blocked"]\n<text>Should not persist</text>\n```\n```answer\n<details title="Empty"/>\n```',
      },
    },
  ];
  await hooks.get("agent.turn.after")!({
    turnId: "turn-inline-1",
    agent: { id: "inline-agent", background: false, labels: { "interactive-ui.mode": "inline" }, metadata: {}, parentAgentId: null },
    outcome: { kind: "completed" },
  }, makeCtx(mixedEntries));
  assert.equal((await repo.list("inline-agent")).length, 0, "Inline-only session must not apply openui-pane");
  assert.equal(hookSent.length, 1, "Inline-only session must still run autoRepair");
  assert.deepEqual(hookSent[0].opts, { activeTurnBehavior: "queue" });

  // autoRepair=false, non-completed, subagent (parentAgentId !== null), background, disabled agent -> 0 sends.
  prefAutoRepair = false;
  await hooks.get("agent.turn.after")!({
    turnId: "turn-inline-2",
    agent: { id: "inline-agent", background: false, labels: { "interactive-ui.mode": "inline" }, metadata: {}, parentAgentId: null },
    outcome: { kind: "completed" },
  }, makeCtx([{ turnId: "turn-inline-2", item: { type: "assistant_message", text: '```answer\n<details title="Empty"/>\n```' } }]));
  assert.equal(hookSent.length, 1);

  prefAutoRepair = true;
  await hooks.get("agent.turn.after")!({
    turnId: "turn-inline-3",
    agent: { id: "inline-agent", background: false, labels: { "interactive-ui.mode": "inline" }, metadata: {}, parentAgentId: "parent-1" },
    outcome: { kind: "completed" },
  }, makeCtx([{ turnId: "turn-inline-3", item: { type: "assistant_message", text: '```answer\n<details title="Empty"/>\n```' } }]));
  await hooks.get("agent.turn.after")!({
    turnId: "turn-inline-4",
    agent: { id: "inline-agent", background: false, labels: { "interactive-ui.mode": "inline" }, metadata: {}, parentAgentId: null },
    outcome: { kind: "cancelled" },
  }, makeCtx([{ turnId: "turn-inline-4", item: { type: "assistant_message", text: '```answer\n<details title="Empty"/>\n```' } }]));
  await hooks.get("agent.turn.after")!({
    turnId: "turn-inline-5",
    agent: { id: "inline-agent", background: true, labels: { "interactive-ui.mode": "inline" }, metadata: {}, parentAgentId: null },
    outcome: { kind: "completed" },
  }, makeCtx([{ turnId: "turn-inline-5", item: { type: "assistant_message", text: '```answer\n<details title="Empty"/>\n```' } }]));
  await hooks.get("agent.turn.after")!({
    turnId: "turn-inline-6",
    agent: { id: "disabled-agent", background: false, labels: { "interactive-ui.enabled": "false" }, metadata: {}, parentAgentId: null },
    outcome: { kind: "completed" },
  }, {
    paseo: {
      agents: {
        ref: () => ({
          timeline: { refetch: async () => ({ agent: { status: "idle", archivedAt: null }, entries: [{ turnId: "turn-inline-6", item: { type: "assistant_message", text: '```answer\n<details title="Empty"/>\n```' } }] }) },
          refresh: async () => ({ agent: { status: "idle", archivedAt: null, background: false, labels: { "interactive-ui.enabled": "false" }, metadata: {} } }),
          send: async (text: string, opts: unknown) => { hookSent.push({ text, opts }); },
        }),
      },
    },
  });
  assert.equal(hookSent.length, 1);

  // Close/archive hooks run cleanly.
  await hooks.get("agent.close.after")!({ agent: { id: "inline-agent" } });
  await hooks.get("agent.archive.after")!({ agent: { id: "inline-agent" } });

  // Reload-resilient session lookup: uncached agent refreshes lazily and uses a single shared refetch in panel mode.
  let refetchCalls = 0;
  const reloadedSent: { text: string; opts: unknown }[] = [];
  await hooks.get("agent.turn.after")!({
    turnId: "turn-reload-1",
    agent: { id: "reloaded-panel-agent", background: false, labels: {}, metadata: {}, parentAgentId: null },
    outcome: { kind: "completed" },
  }, {
    paseo: {
      agents: {
        ref: () => ({
          refresh: async () => ({ agent: { status: "idle", archivedAt: null, background: false, labels: {}, metadata: {} } }),
          timeline: {
            refetch: async () => {
              refetchCalls++;
              return {
                agent: { status: "idle", archivedAt: null },
                entries: [{ turnId: "turn-reload-1", item: { type: "assistant_message", text: '```answer\n<details title="Empty"/>\n```' } }],
              };
            },
          },
          send: async (text: string, opts: unknown) => { reloadedSent.push({ text, opts }); },
        }),
      },
    },
  });
  assert.equal(refetchCalls, 1, "Panel turn.after must share one timeline.refetch");
  assert.equal(reloadedSent.length, 1, "Reloaded uncached session must still run autoRepair");
});

test("/iui slash command builds rewrite/prompt messages, attaches reminder only when stale, and respects disabled", () => {
  assert.equal(buildSlashIuiMessage({ labels: { "interactive-ui.enabled": "false" }, metadata: {} }, "cost"), null);

  for (const mode of ["inline","panels"]) {
    const labels = {"interactive-ui.mode":mode};
    for (const version of [6,7,8,9,10,catalogVersion]) {
      const body = buildSlashIuiMessage({labels,metadata:{[catalogKey]:version}}, "show image");
      assert.equal(body?.includes("image(workspace path,alt)"),version<catalogVersion);
      assert.equal(body?.endsWith(compactAuthoringReminder(mode==="inline")),version<catalogVersion);
    }
  }
  const currentAgent = { labels: {}, metadata: { [catalogKey]: catalogVersion } };
  const rewrite = buildSlashIuiMessage(currentAgent, "   ");
  assert.ok(rewrite && rewrite.includes("last reply") && !rewrite.includes("Sync JS"));

  const prompted = buildSlashIuiMessage(currentAgent, "compare PostgreSQL and SQLite");
  assert.ok(prompted && prompted.includes("compare PostgreSQL and SQLite") && !prompted.includes("Sync JS"));

  const stalePanel = buildSlashIuiMessage({ labels: {}, metadata: { [catalogKey]: catalogVersion - 1 } }, "show flow");
  assert.ok(stalePanel && stalePanel.includes("show flow") && stalePanel.includes(compactAuthoringReminder(false)));
  assert.match(stalePanel, /openui-pane/);

  const staleInline = buildSlashIuiMessage({ labels: { "interactive-ui.mode": "inline" }, metadata: {} }, "");
  assert.ok(staleInline && staleInline.includes(compactAuthoringReminder(true)));
  assert.doesNotMatch(staleInline, /openui-pane/);
});
