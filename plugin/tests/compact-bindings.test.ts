import assert from "node:assert/strict";
import test from "node:test";
import { submissionMessage } from "../shared/choices.ts";
import { applyProgram, changeValue, persist, project, readDeclarations, type SavedProgram } from "../shared/engine.ts";
import { linkedDisplay } from "../shared/links.ts";

const invoice = `$qty=2
$price=5
price=NumberInput("Unit price",$price)
qty=NumberInput("Quantity",$qty)
amount=Metric("Total",["*",$qty,$price])
chart=Chart("Fees",["Total"],[["*",$qty,$price]])
root=Column([price,qty,amount,chart])`;
const priceLabel = 'price=Metric("Unit price",$price)';

function checkInvoice(program: SavedProgram) {
  const byId = new Map(project(program).components.map(c => [c.id, c]));
  const displayed = (id: string) => linkedDisplay(byId.get(id)!, byId)!.props;
  assert.equal(displayed("price").value, 12);
  assert.deepEqual([displayed("amount").value, displayed("chart").values], [24, [24]]);
}

for (const id of [undefined, "work"]) {
  test((id ? "A2UI" : "OpenUI") + ": making an edited price read-only keeps the current price in every formula", () => {
    const initial = applyProgram(undefined, invoice, id);
    const edited = changeValue(initial, "price", "value", 12);
    const saved = persist(applyProgram(persist(edited), priceLabel));
    checkInvoice(applyProgram(undefined, readDeclarations(saved).source, id));
    checkInvoice(saved);
  });
}

test("A2UI: native data-only edits change compact formulas as well as the displayed price", () => {
  const source = invoice.replace('price=NumberInput("Unit price",$price)', priceLabel);
  const initial = applyProgram(undefined, source, "work");
  const update = JSON.stringify([{ version: "1.0", updateDataModel: { surfaceId: "work", path: "/price", value: 12 } }]);
  const edited = applyProgram(persist(initial), update);
  checkInvoice(edited);
  checkInvoice(persist(edited));
});

test("A2UI: a replaced subtree no longer supplies an editor for a new button", () => {
  const source = JSON.stringify([{ version: "1.0", createSurface: {
    surfaceId: "work", dataModel: { n: 5 }, components: [
      { id: "root", component: "Column", children: ["group", "send"] },
      { id: "group", component: "Column", children: ["previous"] },
      { id: "previous", component: "NumberInput", label: "Old", value: { "@path": "/n" } },
      { id: "send", component: "Text", text: "Later" },
    ],
  } }]);
  const initial = applyProgram(undefined, source);
  const edited = applyProgram(initial, 'group=NumberInput("New",$n)\nsend=Button("Use",[$n])');
  assert.equal(submissionMessage(project(persist(edited)).components, "send"), "Use\nNew: 5");
});

test("A2UI: a native sibling stays addressable when its ID starts with another component's name", () => {
  const source = JSON.stringify([{ version: "1.0", createSurface: {
    surfaceId: "work", dataModel: { n: 5 }, components: [
      { id: "root", component: "Column", children: ["group", "group.4", "send"] },
      { id: "group", component: "Text", text: "Title" },
      { id: "group.4", component: "NumberInput", label: "Seats", value: { "@path": "/n" } },
      { id: "send", component: "Text", text: "Later" },
    ],
  } }]);
  const initial = applyProgram(undefined, source);
  const edited = applyProgram(initial, 'group=Text("New title")\nsend=Button("Use",[$n])');
  assert.equal(submissionMessage(project(persist(edited)).components, "send"), "Use\nSeats: 5");
});

test("A2UI: a compact button follows its editor when the native replacement uses a hyphenated ID", () => {
  const source = `$qty=3
qty=NumberInput("Quantity",$qty)
send=Button("Send",[$qty])
root=Column([qty,send])`;
  const initial = changeValue(applyProgram(undefined, source, "work"), "qty", "value", 4);
  const components = [
    { id: "root", component: "Column", children: ["qty-input", "send"] },
    { id: "qty-input", component: "TextField", variant: "number", label: "Units", value: { "@path": "/qty" } },
  ];
  const replaced = applyProgram(initial, JSON.stringify([{ version: "1.0", updateComponents: { surfaceId: "work", components } }]));
  const copy = applyProgram(undefined, readDeclarations(persist(replaced)).source);
  assert.equal(submissionMessage(project(copy).components, "send"), "Send\nUnits: 4");
  const edited = changeValue(copy, "qty-input", "value", 6);
  assert.equal(submissionMessage(project(edited).components, "send"), "Send\nUnits: 6");
});

for (const visible of [true, false]) {
  test("A2UI: expanding a preset preserves a " + (visible ? "visible" : "temporarily detached") + " native sibling with a colliding ID", () => {
    const root = { id: "root", component: "Column", children: ["group", "group.2"] };
    const source = JSON.stringify([{ version: "1.0", createSurface: {
      surfaceId: "work", dataModel: { count: 3 }, components: [
        root,
        { id: "group", component: "Text", text: "Estimate pending" },
        { id: "group.2", component: "NumberInput", label: "Notes", value: { "@path": "/count" } },
      ],
    } }]);
    const edited = changeValue(applyProgram(undefined, source), "group.2", "value", 13);
    const layout = (children: string[]) => JSON.stringify([{ version: "1.0", updateComponents: {
      surfaceId: "work", components: [{ ...root, children }],
    } }]);
    const before = visible ? edited : applyProgram(edited, layout(["group"]));
    const expanded = applyProgram(before, 'group=Calculator("Amount",2,4,"GBP","Use")');
    const after = visible ? expanded : applyProgram(persist(expanded), layout(root.children));
    const { components } = project(after);
    assert.equal(components.find(c => c.id === "group.2")?.props.value, 13);
    const send = components.find(c => c.type === "Button")!;
    assert.equal(submissionMessage(components, send.id), "Use\nQuantity: 2\nUnit price: 4");
  });
}

for (const nested of [true, false]) {
  test("A2UI: an explicit target survives " + (nested ? "adding" : "removing") + " a row inside a replaced group", () => {
    const flat = 'group=Column([Text("Heading"),Text("Details"),NumberInput("Qty",$n)])';
    const row = 'group=Column([Text("Heading"),Row([NumberInput("Units",$n)])])';
    const initial = applyProgram(undefined, [
      "$n=3", nested ? flat : row, 'send=Button("Send",["group.2"])', "root=Column([group,send])",
    ].join("\n"), "work");
    const components = [{ id: "group.0", component: "Text", text: "Estimate" }];
    const native = applyProgram(initial, JSON.stringify([{ version: "1.0", updateComponents: { surfaceId: "work", components } }]));
    const edited = applyProgram(persist(native), nested ? row : flat);
    assert.equal(submissionMessage(project(edited).components, "send"), nested ? "Send\nUnits: 3" : "Send\nQty: 3");
  });
}

test("A2UI: an opaque child retained by name protects its descendants from new anonymous IDs", () => {
  const components = [
    { id: "root", component: "Column", children: ["group", "send"] },
    { id: "group", component: "Column", children: ["keep"] },
    { id: "keep", component: "Row", children: ["group.0"] },
    { id: "group.0", component: "NumberInput", label: "Existing", value: { "@path": "/existing" } },
    { id: "send", component: "Button", label: "Use", fields: ["group.0"] },
  ];
  const createSurface = { surfaceId: "work", dataModel: { existing: 13 }, components };
  const original = applyProgram(undefined, JSON.stringify([{ version: "1.0", createSurface }]));
  const edited = applyProgram(original, 'group=Column([keep,Text("Added")])');
  const result = project(persist(edited)).components;
  assert.equal(result.find(c => c.type === "Text")?.props.text, "Added");
  assert.equal(submissionMessage(result, "send"), "Use\nExisting: 13");
});
