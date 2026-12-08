import test from "node:test";
import assert from "node:assert/strict";



const initialItems = [
  { id: "t1", text: "Research", done: false },
  { id: "t2", text: "Build", done: false },
];
const initialMilestones = [
  { id: "p1", text: "Design", date: "2026-12-09", status: "planned" },
  { id: "p2", text: "Delivery", date: "2026-12-16", status: "planned" },
];
const updatedItems = [
  { id: "t2", text: "Build", done: true },
  { id: "t3", text: "Review", done: false },
];
const updatedMilestones = [
  { ...initialMilestones[0], date: "2026-12-10", status: "done" },
  initialMilestones[1],
];

const cases = [
  {
    name: "A2UI Express",
    createSession: async () => (await import("./a2ui.mjs")).createSession(),
    block: (source) => "<a2ui>\nsurface(\"main\")\n" + source + "\n</a2ui>",
    binding: (name) => "$/" + name,
  },
  {
    name: "OpenUI Lang",
    createSession: async () => (await import("./openui.mjs")).createSession(),
    block: (source) => "\x60\x60\x60openui-lang\n" + source + "\n\x60\x60\x60",
    binding: (name) => "$" + name,
  },
];

for (const { name, createSession, block, binding } of cases) {
  test(name + ": first render, local edits, partial changes, and failure atomicity", async () => {
    const session = await createSession();
    assert.ok(session.prompt.length > 0);
    assert.equal(await session.snapshot(), null);
    const assign = (key, value) => binding(key) + " = " + JSON.stringify(value);
    const initial = await session.apply(block([
      assign("tasks", initialItems),
      assign("milestones", initialMilestones),
      assign("quantity", 2),
      assign("selected", "B"),
      "root = Column([todo, plan, calc, form])",
      'todo = Todo("Tasks", ' + binding("tasks") + ")",
      'plan = Plan("Milestones", ' + binding("milestones") + ")",
      'calc = Calculator("Estimate", ' + binding("quantity") + ", 5)",
      'form = ChoiceForm("Option", ["A","B"], ' + binding("selected") + ")",
    ].join("\n")));
    assert.equal(initial.ok, true, JSON.stringify(initial.errors));

    const component = async (type) => {
      const snapshot = await session.snapshot();
      const matching = snapshot.components.filter((entry) => entry.type === type);
      assert.equal(matching.length, 1, type);
      return matching[0];
    };
    const todoId = (await component("Todo")).id;
    const planId = (await component("Plan")).id;
    const calcId = (await component("Calculator")).id;
    const formId = (await component("ChoiceForm")).id;

    assert.deepEqual((await component("Todo")).props.items, initialItems);
    assert.deepEqual((await component("Plan")).props.items, initialMilestones);
    assert.equal((await component("Calculator")).props.quantity, 2);
    assert.equal((await component("Calculator")).props.unitPrice, 5);
    assert.equal((await component("ChoiceForm")).props.selected, "B");

    const editedItems = [initialItems[0], { ...initialItems[1], done: true }];
    for (const [id, prop, value] of [
      [todoId, "items", editedItems],
      [calcId, "quantity", 4],
      [formId, "selected", "A"],
    ]) {
      const edit = await session.edit(id, prop, value);
      assert.equal(edit.ok, true, JSON.stringify(edit.errors));
    }
    assert.deepEqual((await component("Todo")).props.items, editedItems);
    assert.equal((await component("ChoiceForm")).props.selected, "A");
    let calculator = (await component("Calculator")).props;
    assert.equal(calculator.quantity * calculator.unitPrice, 20);

    const planPatch = await session.apply(block(assign("milestones", updatedMilestones)));
    assert.equal(planPatch.ok, true, JSON.stringify(planPatch.errors));
    assert.deepEqual((await component("Todo")).props.items, editedItems);
    assert.deepEqual((await component("Plan")).props.items, updatedMilestones);
    assert.equal((await component("ChoiceForm")).props.selected, "A");
    assert.equal((await component("Calculator")).props.quantity, 4);

    const todoPatch = await session.apply(block(assign("tasks", updatedItems)));
    assert.equal(todoPatch.ok, true, JSON.stringify(todoPatch.errors));
    assert.deepEqual((await component("Todo")).props.items, updatedItems);
    assert.deepEqual((await component("Plan")).props.items, updatedMilestones);

    for (const [type, id] of [
      ["Todo", todoId], ["Plan", planId], ["Calculator", calcId], ["ChoiceForm", formId],
    ]) {
      assert.equal((await component(type)).id, id, type + " changed identity");
    }

    const beforeFailure = structuredClone(await session.snapshot());
    const failed = await session.apply(block([
      assign("quantity", 99),
      'root = UnknownWidget("Invalid")',
    ].join("\n")));
    assert.equal(failed.ok, false, JSON.stringify(failed));
    assert.ok(failed.errors.length > 0);
    assert.deepEqual(await session.snapshot(), beforeFailure, "invalid mixed patch modified prior surface");
  });

  test(name + ": inline chart and comparison render exact values", async () => {
    const session = await createSession();
    const result = await session.apply(block([
      "root = Column([chart, compare])",
      'chart = Chart("Sales", ["Jan","Feb"], [13,29])',
      'compare = Comparison("Options", [{name:"A",value:3},{name:"B",value:5}])',
    ].join("\n")));
    assert.equal(result.ok, true, JSON.stringify(result.errors));
    const { components } = await session.snapshot();
    assert.deepEqual(components.find((entry) => entry.type === "Chart").props, {
      title: "Sales", labels: ["Jan", "Feb"], values: [13, 29],
    });
    assert.deepEqual(components.find((entry) => entry.type === "Comparison").props, {
      title: "Options", rows: [{ name: "A", value: 3 }, { name: "B", value: 5 }],
    });
  });
}

