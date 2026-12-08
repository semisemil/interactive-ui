import assert from "node:assert/strict";

const initialTodo = [
  { id: "t1", text: "Collect requirements", done: false },
  { id: "t2", text: "Design surface", done: false },
  { id: "t3", text: "Review", done: false },
];
const initialPlan = [
  { id: "p1", text: "Design", date: "2026-12-08", status: "in-progress" },
  { id: "p2", text: "Implement", date: "2026-12-12", status: "pending" },
];
const itemData = structuredClone(initialTodo);
const planData = structuredClone(initialPlan);

function expectedWork(tasks, plan) {
  return [
    { type: "Todo", props: { title: "Tasks", items: structuredClone(tasks) } },
    { type: "Plan", props: { title: "Schedule", items: structuredClone(plan) } },
  ];
}

export const commonInstruction = [
  "You are generating a UI with the supplied component catalog. Use only its components and the documented generation format.",
  "Use one surface called main. A Column can group multiple components.",
  "Use stable names/IDs for components and item IDs as supplied. Bind all editable props to reactive data/state; edits must be possible without an additional model call.",
  "On follow-up requests change only the existing component or data statements needed for the requested edit. Do not recreate the surface or regenerate unrelated components.",
  "Do not add commentary; produce only the required structured UI code. Preserve the exact supplied data, titles and ordering.",
].join("\n");

const oneShotExpected = [
  { type: "Chart", props: { title: "Sales", labels: ["A", "B", "C"], values: [12, 24, 18] } },
  { type: "Comparison", props: { title: "Costs", rows: [{ name: "Local", value: 9 }, { name: "Remote", value: 17 }] } },
  { type: "ChoiceForm", props: { title: "Choose plan", options: ["Basic", "Pro"], selected: "Basic" } },
  { type: "Calculator", props: { title: "Estimate", quantity: 3, unitPrice: 12 } },
];

const oneShot = {
  id: "inline",
  turns: [{
    message: 'Create an inline dashboard with a sales chart titled "Sales" (A=12, B=24, C=18 in that order); a cost comparison titled "Costs" (Local=9, Remote=17); a choice form titled "Choose plan" (Basic, Pro; initially Basic); and a calculator titled "Estimate" (quantity 3, unit price 12). The choice and quantity must bind to editable state. Show all four components in that order.',
    expected: oneShotExpected,
  }],
  editsAfter: {
    0: [
      { type: "ChoiceForm", prop: "selected", value: "Pro", expected: "Pro" },
      { type: "Calculator", prop: "quantity", value: 5, expected: 5, calculation: 60 },
    ],
  },
};

const work = {
  id: "persistent",
  turns: [],
  editsAfter: {},
};
work.turns.push({
  message: 'Create one work dashboard in a persistent Surface with Todo titled "Tasks" and Plan titled "Schedule", in that order. The items are: Todo ' + JSON.stringify(initialTodo) + '; Plan ' + JSON.stringify(initialPlan) + '. Bind both items collections to editable state, preserving every explicit ID and order.',
  expected: expectedWork(itemData, planData),
});
itemData[0].done = true;
work.editsAfter[0] = [{ type: "Todo", prop: "items", value: structuredClone(itemData), expected: structuredClone(itemData) }];
itemData.push({ id: "t4", text: "Add tests", done: false });
work.turns.push({ message: 'The user has checked t1 (Collect requirements) in the UI; the current value is done=true. Add t4 "Add tests" at the end, done=false. Preserve the user edit and the schedule.', expected: expectedWork(itemData, planData) });
itemData.splice(itemData.findIndex(i => i.id === "t3"), 1);
work.turns.push({ message: "Remove the task with ID t3 only. Keep the other tasks and the schedule.", expected: expectedWork(itemData, planData) });
itemData.unshift(itemData.pop());
work.turns.push({ message: "Move t4 to the first position, keeping all other relative order and values.", expected: expectedWork(itemData, planData) });
planData[0].status = "done";
work.editsAfter[3] = [{ type: "Plan", prop: "items", value: structuredClone(planData), expected: structuredClone(planData) }];
itemData.find(i => i.id === "t2").done = true;
work.turns.push({ message: "The user marked milestone p1 Design status=done in the UI. Mark task t2 done=true and preserve that user milestone edit and all other data.", expected: expectedWork(itemData, planData) });
planData[1].date = "2026-12-15";
planData[1].status = "in-progress";
work.turns.push({ message: "Change only milestone p2's date to 2026-12-15 and status to in-progress. Keep all tasks, p1 and component identities.", expected: expectedWork(itemData, planData) });

export const workloads = [oneShot, work];

export function verifySnapshot(snapshot, expected, previousIds = null) {
  assert.ok(snapshot?.components, "No reachable UI snapshot");
  const components = snapshot.components.filter(c => c.type !== "Column");
  assert.deepEqual(components.map(c => c.type), expected.map(c => c.type), "Missing, unexpected or reordered components");
  const ids = {};
  for (const [index, wanted] of expected.entries()) {
    const actual = components[index];
    assert.equal(typeof actual.id, "string", "Missing component identity");
    assert.ok(actual.id.length > 0, "Empty component identity");
    ids[actual.type] = actual.id;
    if (previousIds) assert.equal(actual.id, previousIds[actual.type], "Component ID changed during patch: " + actual.type);
    for (const [key, value] of Object.entries(wanted.props)) {
      assert.deepEqual(actual.props[key], value, actual.type + "." + key + " differs");
    }
  }
  assert.equal(new Set(Object.values(ids)).size, Object.keys(ids).length, "Duplicate component identities");
  return ids;
}

export function verifyEdit(snapshot, edit, previousSnapshot) {
  const before = previousSnapshot?.components?.find(c => c.type === edit.type);
  const after = snapshot?.components?.find(c => c.type === edit.type);
  assert.ok(before && after, "Missing target component");
  assert.equal(after.id, before.id, "Identity changed during local edit");
  assert.deepEqual(after.props[edit.prop], edit.expected, "Local binding edit did not update rendered property");
  if (edit.calculation !== undefined) {
    // This is the deterministic calculation by the common Calculator preset, not LLM output.
    assert.equal(after.props.quantity * after.props.unitPrice, edit.calculation, "Expected calculated amount");
    assert.equal(after.props.total, edit.calculation, "Actual calculated view value");
  }
  return after;
}

