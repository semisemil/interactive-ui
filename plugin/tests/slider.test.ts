import assert from "node:assert/strict";
import test from "node:test";
import fc from "fast-check";
import {act, createElement as h} from "react";
import {themeColors} from "../client/theme.ts";
import {validControl} from "../shared/controls.ts";
import {colors, loadClient, renderer} from "./render-client.ts";

test("sliders expose and commit reachable decimal steps without overflowing native positions", async t => {
  const env = globalThis as typeof globalThis & {IS_REACT_ACT_ENVIRONMENT?:boolean};
  const previous = env.IS_REACT_ACT_ENVIRONMENT;
  env.IS_REACT_ACT_ENVIRONMENT = true;
  let tree: ReturnType<typeof renderer.create>;
  t.after(async () => {
    try { if (tree) await act(async () => tree.unmount()); }
    finally {
      if (previous === undefined) delete env.IS_REACT_ACT_ENVIRONMENT;
      else env.IS_REACT_ACT_ENVIRONMENT = previous;
    }
  });
  const native = {
    Platform:{OS:"android"}, View:"View", Text:"Text", Pressable:"Pressable",
    useWindowDimensions:() => ({width:390, height:844}),
  };
  const {FieldControl} = loadClient({}, native, () => {})("./client/field-controls");
  const palette = themeColors(colors, "winxp");

  // Build the oracle in integer cents, not by subtracting floating-point prices.
  const range = fc.record({
    start:fc.integer({min:-10_000_000_000, max:10_000_000_000}),
    cents:fc.integer({min:1, max:1000}), ticks:fc.integer({min:1, max:1000}),
    remainder:fc.integer({min:0, max:999}),
  });
  async function mount(min:number, max:number, step:number, value:number) {
    const field = {type:"slider", label:"Price", min, max, step, options:[]};
    const changes:number[] = [];
    await act(async () => {
      const ui = h(FieldControl, {field, value, colors:palette, onChange:(n:number) => changes.push(n)});
      if (tree) tree.update(ui);
      else tree = renderer.create(ui);
    });
    const slider = tree.root.findAllByType("View").find((v:{props:{accessibilityRole?:string}}) =>
      v.props.accessibilityRole === "adjustable").props;
    const drag = (x:number) => {
      slider.onLayout({nativeEvent:{layout:{width:300, height:44}}});
      const event = {nativeEvent:{pageX:10+x, pageY:20, locationX:x, locationY:20}};
      slider.onResponderGrant(event);
      slider.onResponderRelease(event);
    };
    return {slider, changes, drag};
  }
  // An intermediate value can be small even when the interval has more than 2^53 ticks.
  const dense = await mount(-1, 1, 1e-20, 0);
  await act(async () => {
    dense.slider.onAccessibilityAction({nativeEvent:{actionName:"decrement"}});
    dense.slider.onAccessibilityAction({nativeEvent:{actionName:"increment"}});
  });
  assert.deepEqual(dense.changes, [-1e-20, 1e-20]);
  for (const [min,max,step] of [[-1e308,1e308,1e308],[0,1,Number.MIN_VALUE]]) {
    const {slider,changes,drag} = await mount(min, max, step, min);
    assert.deepEqual(slider.accessibilityValue, {min, max, now:min});
    await act(async () => { drag(0); drag(150); drag(300); });
    assert.deepEqual(changes, [min, (min+max)/2, max]);
    for (const value of changes) assert.ok(validControl("Slider", {min,max,step,value}));
  }
  await fc.assert(fc.asyncProperty(range, async ({start, cents, ticks, remainder}) => {
    const min = start/100, step = cents/100;
    const end = start + ticks*cents, max = (end + remainder%cents)/100;
    const before = (end-cents)/100, last = end/100;
    const {slider,changes,drag} = await mount(min, max, step, before);
    assert.deepEqual(slider.accessibilityValue, {min, max:last, now:before});
    await act(async () => {
      slider.onAccessibilityAction({nativeEvent:{actionName:"increment"}});
      drag(300);
    });
    assert.deepEqual(changes, [last, last]);
    assert.equal(validControl("Slider", {min, max, step, value:last}), true, "Server rejected the selected step");
    assert.equal(validControl("Slider", {min, max, step, value:last-step/2}), false);
  }), {
    seed:20261217, numRuns:100,
    examples:[[{start:12_976_457, cents:1, ticks:2, remainder:0}], [{start:10_000_000_000, cents:1, ticks:2, remainder:0}]],
  });
});
