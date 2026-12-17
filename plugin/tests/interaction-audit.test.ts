import assert from "node:assert/strict";
import test from "node:test";
import { projectInline } from "../server/inline.ts";
import { acknowledgeDelivery, editSurface, prepareDelivery } from "../server/surface-changes.ts";
import { copySurface, readSnapshot, visibleComponents } from "../server/surface-record.ts";
import { submissionMessage } from "../shared/choices.ts";
import { applyProgram, changeValue, persist, project, readDeclarations } from "../shared/engine.ts";
import { linkedDisplay } from "../shared/links.ts";
import { livePreview } from "../shared/live-preview.ts";
import type { Component } from "../shared/surface.ts";

const layout = ["layout", "plan", "notes"];
const inline = {
  protocol: "a2ui" as const,
  source: JSON.stringify([{ version: "1.0", createSurface: {
    surfaceId: "work", dataModel: { layout, selection: ["plan"], plan: "Basic", notes: "Not requested", answers: {} },
    components: [
      { id: "root", component: "Column", children: { "@path": "/layout" } },
      { id: "layout", component: "MultiSelect", label: "Visible", options: [...layout, "pick", "form", "send"], value: { "@path": "/layout" } },
      { id: "plan", component: "TextInput", label: "Plan", value: { "@path": "/plan" } },
      { id: "notes", component: "TextInput", label: "Notes", value: { "@path": "/notes" } },
      { id: "pick", component: "MultiSelect", label: "Pick", options: ["plan", "notes"], value: { "@path": "/selection" } },
      { id: "form", component: "InputForm", title: "Private", answers: { "@path": "/answers" }, fields: [{ id: "note", type: "text", label: "Note" }] },
      { id: "send", component: "Button", label: "Send", fields: { "@path": "/selection" } },
    ],
  } }]),
};
const copy = { source: inline.source, agentId: "owner", operationId: "copy" };
const show = (...ids: string[]) => ({ componentId: "layout", prop: "value", value: [...layout, ...ids] });

for (const promote of [false, true]) test((promote ? "Copied pane" : "Inline") + ": hiding a newly revealed selector cannot change delivery targets", () => {
  const revealed = projectInline({ ...inline, edit: show("pick") });
  const selected = projectInline({ ...inline, dataModel: revealed.dataModel, edit: { componentId: "pick", prop: "value", value: ["notes"] } });
  const copied = promote && copySurface({ ...copy, dataModel: selected.dataModel }, "pane", "a2ui");
  const hidden = !promote && projectInline({ ...inline, dataModel: selected.dataModel, edit: show() });
  let components: Component[];
  try {
    if (copied) {
      const updateDataModel = { surfaceId: "pane", path: "/layout", value: show("send").value };
      components = project(applyProgram(persist(copied), JSON.stringify([{ version: "1.0", updateDataModel }]))).components;
    } else {
      assert.ok(hidden);
      components = projectInline({ ...inline, dataModel: hidden.dataModel, edit: show("send") }).components;
    }
  } catch (error) {
    assert.match(String(error), /field|control reference/i);
    return;
  }
  assert.equal(submissionMessage(components, "send"), "Send\nPlan: Basic");
});

for (const hidden of [false, true]) test("Copying a newly opened form" + (hidden ? " after hiding it" : "") + " keeps unsent answers out of model reads", () => {
  const revealed = projectInline({ ...inline, edit: show("form") });
  const answers = { note: "Unsent text" };
  const edited = projectInline({ ...inline, dataModel: revealed.dataModel, edit: { componentId: "form", prop: "answers", value: answers } });
  const view = hidden ? projectInline({ ...inline, dataModel: edited.dataModel, edit: show() }) : edited;
  const pane = copySurface({ ...copy, dataModel: view.dataModel }, "pane", "a2ui");
  if (!hidden) assert.deepEqual(visibleComponents(pane).find(c => c.id === "form")?.props.answers, answers);
  assert.deepEqual(JSON.parse(readSnapshot(pane).source)[0].createSurface.dataModel.answers, {});
});

test("A detached native button keeps its explicit input when a preset is retired", () => {
  const start = applyProgram(undefined, 'item=Calculator("Price",2,4)\nroot=Column([item])', "work");
  const qty = project(start).components.find(c => c.props.label === "Quantity")!;
  const edited = changeValue(start, qty.id, "value", 13);
  const update = (components: object[]) => JSON.stringify([{ version: "1.0", updateComponents: { surfaceId: "work", components } }]);
  const native = applyProgram(persist(edited), update([{ id: "send", component: "Button", label: "Use", fields: [qty.id] }]));
  const reveal = update([{ id: "root", component: "Column", children: [qty.id, "send"] }]);
  assert.equal(submissionMessage(project(applyProgram(native, reveal)).components, "send"), "Use\nQuantity: 13");
  const replaced = applyProgram(persist(native), 'item=Text("Done")');
  const reopened = applyProgram(persist(replaced), reveal);
  assert.equal(submissionMessage(project(reopened).components, "send"), "Use\nQuantity: 13");
});

for (const pane of [undefined, "work"]) {
  const name = pane ? "A2UI" : "OpenUI";
  test(name + ": a formatted table filter matches the displayed number and empty cell", () => {
    const source = [
      '$v="**1,000**"', 'filter=Select("Amount",["**1,000**","*—*"],$v)',
      'prices=Table("Fees",["Amount"],[[1000],["1,000"],[null]],[$v,"Amount"])', 'root=Column([filter,prices])',
    ].join("\n");
    const start = applyProgram(undefined, source, pane);
    const rows = [start, changeValue(start, "filter", "value", "*—*")].map(program => {
      const byId = new Map(project(program).components.map(c => [c.id, c]));
      return linkedDisplay(byId.get("prices")!, byId)?.props.rows;
    });
    assert.deepEqual(rows, [[[1000], ["1,000"]], [[null]]]);
  });

  test(name + ": formatted multi-select answers distinguish one label from two labels", () => {
    const source = '$v=[]\ncity=MultiSelect("City",["**New York**","NY","New York, NY"],$v)\nroot=Column([city,Button("Use",[$v])])';
    const start = applyProgram(undefined, source, pane);
    const messages = [["**New York**", "NY"], ["New York, NY"]].map(value => {
      const { components } = project(changeValue(start, "city", "value", value));
      return submissionMessage(components, components.find(c => c.type === "Button")!.id);
    });
    assert.notEqual(messages[0], messages[1]);
  });

  test(name + ": a nested division and multiplication preserve the original decimal price", () => {
    const source = 'root=Chart("Price",["Original","Recombined"],[0.1,["*",["/",0.1,3],3]])';
    const { components } = project(applyProgram(undefined, source, pane));
    assert.deepEqual(linkedDisplay(components[0], new Map())?.props.values, [0.1, 0.1]);
  });
}

test("A cache estimate at equal unit prices always costs the uncached amount", () => {
  const source = 'root=CacheCost("Cost",134289,66.123456,0.012345,0.012345,"USD")';
  const { components } = project(applyProgram(undefined, source));
  const preview = livePreview(components.find(c => c.type === "CacheCost")!, new Map(components.map(c => [c.id, c])));
  assert.ok(preview.kind === "CacheCost");
  assert.deepEqual([preview.baseline, preview.total, preview.savings], [1657.797705, 1657.797705, 0]);
});

function switchSharedForms() {
  const forms = ["left", "right"].map(id => ({
    id, component: "InputForm", title: id, answers: { "@path": "/answers" },
    fields: [{ id: "note", type: "text", label: "Note" }],
  }));
  const source = JSON.stringify([{ version: "1.0", createSurface: {
    surfaceId: "work", dataModel: { layout: ["layout", "left"], answers: { note: "Original" } },
    components: [
      { id: "root", component: "Column", children: { "@path": "/layout" } },
      { id: "layout", component: "MultiSelect", label: "Visible", options: ["layout", "left", "right"], value: { "@path": "/layout" } },
      ...forms,
    ],
  } }]);
  const { dataModel } = projectInline({ source, edit: { componentId: "left", prop: "answers", value: { note: "Unsent" } } });
  const pane = copySurface({ ...copy, source, dataModel }, "pane", "a2ui");
  const key = { agentId: copy.agentId, surfaceId: pane.surfaceId };
  for (const value of [["layout"], ["layout", "right"]]) {
    editSurface(pane, visibleComponents(pane), { ...key, expectedRevision: pane.revision, operationId: "switch" + value.length,
      componentId: "layout", prop: "value", value });
  }
  const committed = () => JSON.parse(readSnapshot(pane).source)[0].createSurface.dataModel.answers.note;
  assert.equal(committed(), "Original");
  return { pane, key, committed };
}

test("Acknowledging a visible form never publishes a hidden answer absent from the message", () => {
  const { pane, key, committed } = switchSharedForms();
  const delivery = prepareDelivery(pane, visibleComponents(pane), { ...key, expectedRevision: pane.revision, operationId: "use", componentId: "right" });
  acknowledgeDelivery(pane, delivery.drafts);
  assert.equal(delivery.message, "right\nNote: " + committed());
});

test("A visible form remains editable while a previous editor of its binding is hidden", () => {
  const { pane, key, committed } = switchSharedForms();
  const value = { note: "Revised" };
  editSurface(pane, visibleComponents(pane), { ...key, expectedRevision: pane.revision, operationId: "revise", componentId: "right", prop: "answers", value });
  assert.deepEqual(visibleComponents(pane).find(c => c.id === "right")?.props.answers, value);
  assert.equal(committed(), "Original");
});

test("A disconnected choice definition cannot reset the user's visible text when copied", () => {
  const source = JSON.stringify([{ version: "1.0", createSurface: {
    surfaceId: "work", dataModel: { plan: "Basic" }, components: [
      { id: "root", component: "TextInput", label: "Plan", value: { "@path": "/plan" } },
      { id: "future", component: "ChoiceForm", title: "Later", options: ["Basic", "Pro"], selected: { "@path": "/plan" } },
    ],
  } }]);
  const edited = projectInline({ source, edit: { componentId: "root", prop: "value", value: "Pro" } });
  const pane = copySurface({ ...copy, source, dataModel: edited.dataModel }, "pane", "a2ui");
  assert.equal(visibleComponents(pane)[0].props.value, "Pro");
});

const nativeUpdate = (components: object[]) => JSON.stringify([{ version: "1.0", updateComponents: { surfaceId: "work", components } }]);

test("Only the quantity still referenced by a detached card survives repeated preset replacement", () => {
  const preset = 'item=Calculator("Price",2,7)';
  let pane = applyProgram(undefined, preset + "\nroot=Column([item])", "work");
  for (const value of [21, 22, 23, 24]) {
    const qty = project(pane).components.find(c => c.props.label === "Quantity")!;
    const edited = changeValue(pane, qty.id, "value", value);
    const linked = applyProgram(persist(edited), nativeUpdate([{ id: "keep", component: "Card", child: qty.id }]));
    pane = applyProgram(persist(linked), preset);
    const reopened = applyProgram(persist(pane), nativeUpdate([{ id: "root", component: "Column", children: ["keep", "item"] }]));
    assert.equal(project(reopened).components.find(c => c.id === qty.id)?.props.value, value);
  }
  const stored = persist(pane);
  const read = JSON.parse(readDeclarations(stored).source);
  assert.deepEqual(Object.values(read[0].createSurface.dataModel).sort(), [2, 7, 24].sort());
  assert.deepEqual(Object.values(stored.dataModel).sort(), [2, 7, 24].sort());
});

test("Renaming a detached button in the same patch as retiring a preset preserves its explicit target", () => {
  const initial = applyProgram(undefined, 'item=Calculator("Price",2,7)\nroot=Column([item])', "work");
  const qty = project(initial).components.find(c => c.props.label === "Quantity")!;
  const edited = changeValue(initial, qty.id, "value", 21);
  const native = applyProgram(persist(edited), nativeUpdate([{ id: "send", component: "Button", label: "Before", fields: [qty.id] }]));
  const patch = 'item=Text("Done")\nsend=Button("After",' + JSON.stringify([qty.id]) + ')';
  const changed = applyProgram(persist(native), patch);
  const restored = applyProgram(persist(changed), nativeUpdate([{ id: "root", component: "Column", children: [qty.id, "send"] }]));
  assert.equal(submissionMessage(project(restored).components, "send"), "After\nQuantity: 21");
});

for (const variant of ["read-only options binding", "disconnected layout selector"]) {
  test("A " + variant + " cannot give an unreachable form ownership of a visible text edit", () => {
    const names = ["layout", "entry"];
    const selector = { id: "layout", component: "MultiSelect", label: "Show", value: { "@path": "/layout" } };
    const components = [
      { id: "root", component: "Column", children: { "@path": "/layout" } },
      { ...selector, options: variant === "read-only options binding" ? { "@path": "/names" } : names },
      { id: "entry", component: "TextInput", label: "Plan", value: { "@path": "/plan" } },
      { id: "future", component: "ChoiceForm", title: "Later", options: ["Basic", "Pro"], selected: { "@path": "/plan" } },
      ...(variant === "disconnected layout selector" ? [{ ...selector, id: "unused", options: [...names, "future"] }] : []),
    ];
    const dataModel = { layout: names, names, plan: "Basic" };
    const source = JSON.stringify([{ version: "1.0", createSurface: { surfaceId: "work", components, dataModel } }]);
    const edited = projectInline({ source, edit: { componentId: "entry", prop: "value", value: "Pro" } });
    assert.deepEqual(edited.components.find(c => c.id === "layout")?.props.options, names);
    const pane = copySurface({ ...copy, source, dataModel: edited.dataModel }, "pane", "a2ui");
    const visible = visibleComponents(pane).find(c => c.id === "entry")?.props.value;
    const committed = JSON.parse(readSnapshot(pane).source)[0].createSurface.dataModel.plan;
    assert.deepEqual([visible, committed], ["Pro", "Pro"]);
  });
}

test("A form temporarily revealed by changing a layout field ID stays private after copying", () => {
  const initial = {
    layout: { visible: ["title"] }, answers: {},
    fields: [{ id: "initial", type: "multiselect", label: "Sections", options: ["title", "layout", "private"] }],
  };
  const components = [
    { id: "root", component: "Column", children: ["name", "switch", "section"] },
    { id: "name", component: "Select", label: "Control", options: ["initial", "visible"], value: { "@path": "/fields/0/id" } },
    { id: "switch", component: "Select", label: "Page", options: ["title", "layout"], value: { "@path": "/layout/visible/0" } },
    { id: "section", component: "Column", children: { "@path": "/layout/visible" } },
    { id: "title", component: "Text", text: "Title" },
    { id: "layout", component: "InputForm", title: "Sections", fields: { "@path": "/fields" }, answers: { "@path": "/layout" } },
    { id: "private", component: "InputForm", title: "Private", fields: [{ id: "note", type: "text", label: "Note" }], answers: { "@path": "/answers" } },
  ];
  const source = JSON.stringify([{ version: "1.0", createSurface: { surfaceId: "work", components, dataModel: initial } }]);
  const edits: NonNullable<Parameters<typeof projectInline>[0]["edit"]>[] = [
    { componentId: "name", prop: "value", value: "visible" },
    { componentId: "switch", prop: "value", value: "layout" },
    { componentId: "layout", prop: "answers", value: { visible: ["layout", "private"] } },
    { componentId: "private", prop: "answers", value: { note: "Unsent draft" } },
    { componentId: "layout", prop: "answers", value: { visible: ["layout"] } },
    { componentId: "switch", prop: "value", value: "title" },
    { componentId: "name", prop: "value", value: "initial" },
  ];
  let { dataModel } = projectInline({ source });
  for (const edit of edits) dataModel = projectInline({ source, dataModel, edit }).dataModel;
  const pane = copySurface({ ...copy, source, dataModel }, "pane", "a2ui");
  assert.deepEqual(JSON.parse(readSnapshot(pane).source)[0].createSurface.dataModel, initial);
});

test("A layout field's editable label cannot make an unrelated form capture an ordinary text edit", () => {
  const ids = ["layout", "entry", "rename"];
  const components = [
    { id: "root", component: "Column", children: { "@path": "/layout/visible" } },
    { id: "layout", component: "InputForm", title: "Sections", fields: { "@path": "/fields" }, answers: { "@path": "/layout" } },
    { id: "rename", component: "TextInput", label: "Name", value: { "@path": "/fields/0/label" } },
    { id: "entry", component: "TextInput", label: "Plan", value: { "@path": "/plan" } },
    { id: "future", component: "ChoiceForm", title: "Later", options: ["Basic", "Pro"], selected: { "@path": "/plan" } },
  ];
  const fields = [{ id: "visible", type: "multiselect", label: "Show", options: ids }];
  const dataModel = { layout: { visible: ids }, fields, plan: "Basic" };
  const source = JSON.stringify([{ version: "1.0", createSurface: { surfaceId: "work", components, dataModel } }]);
  const edited = projectInline({ source, edit: { componentId: "entry", prop: "value", value: "Pro" } });
  const pane = copySurface({ ...copy, source, dataModel: edited.dataModel }, "pane", "a2ui");
  const visible = visibleComponents(pane).find(c => c.id === "entry")?.props.value;
  const committed = JSON.parse(readSnapshot(pane).source)[0].createSurface.dataModel.plan;
  assert.deepEqual([visible, committed], ["Pro", "Pro"]);
});

const basicSections = { layout: { visible: ["basic"] }, pick: "" };
const expandSections = { componentId: "layout", prop: "answers", value: { visible: ["basic", "advanced"] } };
const chooseSection = { componentId: "pick", prop: "selected", value: "advanced" };
const sectionOrder = ["layout", "sections", "pick", "send"];
const sectionForm = { component: "ChoiceForm", title: "Preferred", selected: { "@path": "/pick" } };

function sectionPane(children: string[], edits: NonNullable<Parameters<typeof projectInline>[0]["edit"]>[], picker: object = sectionForm) {
  const components = [
    { id: "root", component: "Column", children },
    { id: "layout", component: "InputForm", title: "Show", answers: { "@path": "/layout" },
      fields: [{ id: "visible", type: "multiselect", label: "Sections", options: ["basic", "advanced"] }] },
    { id: "sections", component: "Column", children: { "@path": "/layout/visible" } },
    { id: "basic", component: "Text", text: "Basic" },
    { id: "advanced", component: "Text", text: "Advanced" },
    { id: "pick", options: { "@path": "/layout/visible" }, ...picker },
    { id: "send", component: "Button", label: "Send", fields: ["pick", "layout"] },
  ];
  const source = JSON.stringify([{ version: "1.0", createSurface: { surfaceId: "work", components, dataModel: basicSections } }]);
  let { dataModel } = projectInline({ source });
  for (const edit of edits) dataModel = projectInline({ source, dataModel, edit }).dataModel;
  return copySurface({ ...copy, source, dataModel }, "pane", "a2ui");
}

test("Copying a preferred section works when its choices come from a later layout form", () => {
  const pane = sectionPane(["pick", "layout", "sections", "send"], [expandSections, chooseSection]);
  assert.deepEqual(JSON.parse(readSnapshot(pane).source)[0].createSurface.dataModel, basicSections);
  assert.equal(visibleComponents(pane).find(c => c.id === "pick")?.props.selected, "advanced");
});

test("Selecting a newly shown section in a pane is not a conflict with the saved layout", () => {
  const pane = sectionPane(sectionOrder, []);
  for (const edit of [expandSections, chooseSection]) {
    editSurface(pane, visibleComponents(pane), { ...edit, agentId: copy.agentId, surfaceId: pane.surfaceId,
      operationId: edit.componentId, expectedRevision: pane.revision });
  }
  assert.deepEqual(JSON.parse(readSnapshot(pane).source)[0].createSurface.dataModel, basicSections);
  assert.equal(visibleComponents(pane).find(c => c.id === "pick")?.props.selected, "advanced");
});

test("A successful submission commits both dependent answers regardless of the order of included IDs", () => {
  const pane = sectionPane(sectionOrder, [expandSections, chooseSection]);
  const delivery = prepareDelivery(pane, visibleComponents(pane), {
    agentId: copy.agentId, surfaceId: pane.surfaceId, expectedRevision: pane.revision,
    operationId: "send", componentId: "send", included: ["pick", "layout"],
  });
  assert.equal(delivery.message, "Show\nSections: basic, advanced\n\nPreferred: advanced");
  acknowledgeDelivery(pane, delivery.drafts);
  const committed = JSON.parse(readSnapshot(pane).source)[0].createSurface.dataModel;
  assert.deepEqual(committed, { layout: expandSections.value, pick: "advanced" });
});

test("A copied Select keeps its value without exposing the draft that supplied its options", () => {
  const picker = { component: "Select", label: "Preferred", value: { "@path": "/pick" } };
  const pane = sectionPane(sectionOrder, [expandSections, { ...chooseSection, prop: "value" }], picker);
  assert.deepEqual(JSON.parse(readSnapshot(pane).source)[0].createSurface.dataModel.layout, basicSections.layout);
  assert.equal(visibleComponents(pane).find(c => c.id === "pick")?.props.value, "advanced");
});
