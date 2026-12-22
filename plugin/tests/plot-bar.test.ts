import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import test from "node:test";
import { clientFactory } from "./render-client.ts";
import { marksPerFrame, plotDocument, type PlotData } from "../client/plot-document.ts";

const colors = {
  styleId: "fieldwork", foreground: "#222", foregroundMuted: "#555", border: "#aaa",
  surface0: "#fff", surface1: "#eee", surface2: "#ddd", accent: "#037", accentForeground: "#fff",
  statusWarning: "#c60", statusDanger: "#c00", statusSuccess: "#060",
  series: ["#037", "#073", "#703", "#730", "#307"],
} satisfies Parameters<typeof plotDocument>[1];

function bars(a: (number|null)[], b: (number|null)[]): PlotData {
  return { title: "Revenue", kind: "bar", labels: ["Jan", "Feb"],
    series: [{name: "East", values: a}, {name: "West", values: b}] };
}

const attrs = (tag: string) => Object.fromEntries(
  Array.from(tag.matchAll(/([\w-]+)="([^"]*)"/g), ([, key, value]) => [key, value]));

function rectangles(html: string) {
  return Array.from(html.matchAll(/<g class="mark" ([^>]+)><rect ([^>]+)>/g), ([,group,rect]) => {
    const mark = attrs(group), { x, y, width, height, fill, class: emphasis } = attrs(rect);
    return { row: +mark["data-row"], series: +mark["data-series"], value: +mark["data-value"],
      label: mark["aria-label"], focus: emphasis==="focus", x: +x, y: +y, width: +width, height: +height, fill };
  }).sort((a,b) => a.row-b.row || a.series-b.series);
}
function baseline(html: string) {
  const line = html.match(/<line [^>]+stroke="#555"\/>/);
  assert.ok(line, "shared zero axis");
  return +attrs(line[0]).y1;
}
const near = (actual: number, expected: number) =>
  assert.ok(Math.abs(actual-expected)<1e-8, `${actual} ≠ ${expected}`);

for (const [name, data] of [
  ["positive", bars([2, 8], [4, 6])],
  ["negative", bars([-2, -8], [-4, -6])],
  ["mixed", bars([2, -8], [-4, 6])],
] as const) {
  test(`grouped ${name} bars have independent heights and a shared zero at 320 and 1420 px`, () => {
    for (const width of [320, 1420]) {
      const html = plotDocument(data, colors, width);
      const marks = rectangles(html), zero = baseline(html);
      assert.equal(marks.length, 4);
      const values = data.series.flatMap(s => s.values as number[]);
      const span = Math.max(0,...values)-Math.min(0,...values);
      const pixels = 208/span; // 270px frame less top and bottom axes
      near(zero, 24+Math.max(0,...values)*pixels);
      marks.forEach(({x,y,height,width:w,fill,row,series,value},i) => {
        assert.equal(value, data.series[series].values[row]);
        assert.equal(fill, colors.series[series]);
        assert.ok(x>=0 && w>0 && x+w<=width);
        if (i) assert.ok(marks[i-1].x+marks[i-1].width<x, "separate series and categories");
        near(height, Math.abs(value)*pixels);
        near(value<0 ? y : y+height, zero);
      });
      near(marks[1].x-marks[0].x, marks[3].x-marks[2].x);
    }
  });
}

test("missing values leave a slot and zero remains keyboard and pointer accessible", () => {
  const html = plotDocument(bars([null,0], [5,5]), colors, 320);
  const marks = rectangles(html);
  assert.equal(marks.length, 3);
  assert.equal(marks[0].series, 1);
  assert.equal(marks[1].height, 0);
  near(marks[1].y, baseline(html));
  near(marks[2].x-marks[0].x, (320-62-22)/2);
  const zero = Array.from(html.matchAll(/<g ([^>]+)>(.*?)<\/g>/gs))
    .find(([, tag]) => attrs(tag)["aria-label"] === "Feb, East: 0");
  assert.ok(zero);
  const group = attrs(zero[1]);
  assert.equal(group.tabindex, "0");
  assert.equal(group.role, "button");
  assert.match(zero[2], /<line /);
  const hit = Array.from(zero[2].matchAll(/<rect ([^>]+)>/g), ([, tag]) => attrs(tag))
    .find(rect => rect.class === "hit");
  assert.ok(hit && +hit.width > 0 && +hit.height > 0);
  near(+hit.y + +hit.height / 2, baseline(html));
});

test("grouped SVG geometry stays finite and centered across theme styles and extreme signed values", () => {
  const data = bars([Number.MAX_VALUE,0],[-Number.MAX_VALUE,0]);
  const styles = ["fieldwork","ledger","paseo","editorial","soft","studio","aurora","glass","winxp","win95"] as const;
  for (const styleId of styles) {
    const html = plotDocument(data,{...colors,styleId},320);
    assert.doesNotMatch(html, /NaN|Infinity/);
    const [gain,loss] = rectangles(html), zero = baseline(html);
    near(gain.height,loss.height);
    near(gain.y+gain.height,zero);
    near(loss.y,zero);
    assert.notEqual(gain.fill,loss.fill);
  }
});

test("rule expands the signed scale and focus highlights only the named series in every category", () => {
  const data = {...bars([2,6], [4,8]), unit: "kg & lb", rule: -8, focus: "West"};
  const html = plotDocument(data, colors, 320);
  const marks = rectangles(html);
  assert.equal(marks[3].label, "Feb, West: 8 kg &amp; lb");
  near(marks[3].height, 104);
  near(baseline(html), 128);
  const rule = html.match(/<line class="rule" [^>]+>/);
  assert.ok(rule && html.indexOf(rule[0]) > html.lastIndexOf("</g>"), "rule overlays rather than hiding behind bars");
  near(+attrs(rule[0]).y1, 232);
  assert.deepEqual(marks.map(mark=>mark.focus), [false,true,false,true]);
  for (const focus of ["Feb","unknown"]) {
    assert.doesNotMatch(plotDocument({...data,focus}, colors, 320), /class="focus"|fill-opacity/);
  }
});

test("line, stacked, scatter and heatmap retain distinct geometries", () => {
  const data = bars([3,2], [5,4]);
  const render = (kind: PlotData["kind"]) => plotDocument({...data,kind}, colors, 320);
  const line = render("line"), scatter = render("scatter");
  assert.equal(line.match(/<path /g)?.length, 2);
  assert.equal(line.match(/<circle class="hit"/g)?.length, 4);
  assert.doesNotMatch(scatter, /<path /);
  assert.equal(scatter.match(/<circle class="hit"/g)?.length, 4);
  const [bottom,top] = rectangles(render("stacked"));
  near(bottom.x, top.x);
  near(bottom.y, top.y+top.height);
  const [upper,lower] = rectangles(render("heatmap"));
  near(upper.x, lower.x);
  near(upper.height, lower.height);
  assert.ok(upper.y<lower.y);
});

test("static non-bar Plot dims only marks outside the focused series",()=>{
  for(const kind of ["line","stacked","scatter","heatmap"] as const){
    const doc=plotDocument({...bars([1,2],[3,4]),kind,focus:"West"},colors,320);
    assert.equal(doc.match(/data-series="0" opacity="0.55"/g)?.length,2);
    assert.doesNotMatch(doc,/data-series="1" opacity=/);
  }
});

// Node strips .ts but not .tsx. Run the owned renderers with React and host UI
// stand-ins, keeping the real component registry and chart document builder.
const require = createRequire(import.meta.url);
const React = require("react");
const {act,create} = require("react-test-renderer");
Object.assign(globalThis, {IS_REACT_ACT_ENVIRONMENT: true});
function client(name: string, mocks: Record<string, unknown>) {
  const file = new URL(`../client/${name}.tsx`, import.meta.url);
  const exports: Record<string, any> = {};
  const runtime = createRequire(file);
  clientFactory(fileURLToPath(file))((id: string) =>
    mocks[id] ?? (id.startsWith(".") ? runtime(id+".ts") : runtime(id)), exports);
  return exports;
}

const names = new Proxy({}, {get: (_,key) => key});
test("Analytics forwards bar options, pages whole categories and reuses the frame on selection", () => {
  let builds = 0;
  const host = {"react-native": names, "./presentation": names, "./display-text": names};
  const {Plot} = client("plot", {
    ...host, "@getpaseo/plugin/client/ui": names, "./data-question": names, "./data-frame": names,
    "./plot-document": {marksPerFrame, plotDocument(...args: Parameters<typeof plotDocument>) {
      builds++;
      return plotDocument(...args);
    }},
  });
  const {Analytics} = client("analytics", {
    ...host, "./plot": {Plot}, "@getpaseo/plugin/client": {}, "../shared/dataset": {},
    "../shared/decimal": {}, "./requests": {}, "./explore-table": {},
  });
  const labels = Array.from({length:12}, (_,i) => "월별 생산량 "+(i+1));
  const series = ["East","West"].map((name,si) => ({name,values:labels.map((_,i) => si ? i-6 : i+1)}));
  const render = (focus: unknown) => {
    const props = {title:"Production", kind:"bar", labels, series, unit:"kg", options:{rule:3,focus}};
    return React.createElement(Analytics, {component:{type:"Plot",props},context:{colors,ko:true}});
  };
  let screen: any;
  act(() => { screen = create(render("West")); });
  const layout = (width:number) => act(() =>
    screen.root.find((node:any) => node.props.onLayout).props.onLayout({nativeEvent:{layout:{width}}}));
  const frame = () => screen.root.findByType("DataFrame").props;
  layout(320);
  assert.equal(builds, 1);
  assert.match(frame().html, /class="rule"/);
  assert.match(frame().html, /class="focus"/);
  const marks = rectangles(frame().html);
  assert.ok(marks.length<24);
  assert.equal(marks[0].label, labels[0]+", East: 1 kg");
  assert.ok(marks.every(mark => mark.focus===(mark.series===1)));
  for (const [i,item] of series.entries()) {
    const legend = screen.root.findByProps({label:item.name});
    assert.equal(legend.parent.children[0].props.style.backgroundColor, colors.series[i]);
    act(() => legend.props.onPress());
  }
  assert.equal(frame().selection.series, 1);
  act(() => frame().onSelect({row:2,series:0}));
  assert.deepEqual(frame().selection,{row:2,series:0});
  assert.equal(builds, 1, "legend and mark selection must not regenerate the SVG");
  const zero = baseline(frame().html);
  act(() => screen.root.findByProps({label:"다음 구간"}).props.onPress());
  act(() => frame().onSelect({row:1,series:1}));
  near(baseline(frame().html), zero);
  const page = rectangles(frame().html)[0].label;
  assert.notEqual(page,marks[0].label);
  act(() => screen.update(render("East")));
  assert.ok(rectangles(frame().html).every(mark => mark.focus===(mark.series===0)));
  assert.deepEqual(frame().selection,{row:1,series:1});
  assert.equal(rectangles(frame().html)[0].label,page, "focus must not seek to a different page");
  for (const invalid of [labels[0], 0]) {
    act(() => screen.update(render(invalid)));
    assert.doesNotMatch(frame().html, /class="focus"/);
    assert.deepEqual(frame().selection,{row:1,series:1});
  }
  assert.equal(builds, 4);
  layout(1420);
  assert.equal(builds, 5);
  near(baseline(frame().html), zero);
  assert.equal(rectangles(frame().html).length, 24);
  act(() => screen.unmount());
});

test("Component Usage aliases filter existing switches without duplicating them", () => {
  const copy = {components: names, groups: names, usage: names};
  const {ComponentUsageSettings} = client("component-usage-settings", {
    "react-native": names, "@getpaseo/plugin/client/ui": names,
    "@getpaseo/plugin/client": {useSettings: () => ({status: "ready", values: {disabledComponents: []}})},
    "../shared/session-mode": {}, "./settings-controls": names,
    "./preferences": {usePluginPreferences: () => ({copy})},
    "./design": {body: () => ({}), input: () => ({})},
  });
  let screen: any;
  act(() => { screen = create(React.createElement(ComponentUsageSettings, {theme: {colors}})); });
  const find = (query: string) => {
    act(() => screen.root.findByType("TextInput").props.onChangeText(query));
    return screen.root.findAllByType("SettingsSwitch").map((node: any) => node.props.label).sort();
  };
  const all = find("");
  assert.equal(all.length, 31);
  assert.equal(new Set(all).size, 31);
  assert.equal(screen.root.findAllByType("SettingsSection").length, 7);
  assert.deepEqual(find("Input"), ["TextInput","TextArea","NumberInput","DatePicker","Checkbox","Select","MultiSelect"].sort());
  for (const query of ["Plot bar","bar","  PLOT   BAR "]) assert.deepEqual(find(query), ["Chart","Plot"]);
  assert.deepEqual(find("DatePicker"), ["DatePicker"]);
  assert.deepEqual(find(""), all);
  act(() => screen.unmount());
});
