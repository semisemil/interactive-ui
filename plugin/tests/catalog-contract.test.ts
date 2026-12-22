import assert from "node:assert/strict";
import test from "node:test";
import { catalogVersion } from "../shared/authoring-source.ts";
import { library } from "../shared/catalog.ts";
import { usageComponents, usageGroups } from "../shared/component-usage.ts";

test("catalog v3 exposes each authorable component once and only the SDK adds RenderError", () => {
  assert.equal(catalogVersion, 3);
  assert.deepEqual(usageGroups, {
    input: ["TextInput","TextArea","NumberInput","DatePicker","Checkbox","Select","MultiSelect","Slider","Grid","Button"],
    layout: ["Column","Row","Card","Tabs","Reveal"],
    visualization: ["Chart","Plot","Track","Drawing","Swatch","Diagram","Table","DataView"],
    interaction: ["Sample","Play","Scene"],
    information: ["Text","Metric"],
    decisions: ["GuidedChoice","InputForm"],
    tasks: ["Kanban"],
  });
  assert.deepEqual([...usageComponents].sort(), Object.values(usageGroups).flat().sort());
  assert.deepEqual(Object.keys(library.toSpec().components).sort(), [...usageComponents, "RenderError"].sort());
});
