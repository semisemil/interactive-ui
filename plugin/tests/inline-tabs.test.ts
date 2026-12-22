import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import { act, createElement as h } from "react";
import type { ComponentThemes, ThemeId } from "../client/theme.ts";
import { projectInline } from "../server/inline.ts";
import { renderDiagram } from "../server/diagram-renderer.ts";
import { colors, loadClient, renderer } from "./render-client.ts";

const nestedTabs = [
  "Visitors", "```openui-lang",
  'chart=Plot("Traffic","line",["May","June"],[["Mobile",[80,110]]])',
  'rows=Table("Details",["Month","Total"],[["May",80],["June",110]])',
  'flow=Diagram("Flow",[{id:"a",text:"Start"},{id:"b",text:"End"}],[{from:"a",to:"b"}])',
  'details=Tabs("Data",["Table","Diagram"],[rows,flow])',
  'root=Tabs("Visitors",["Chart","Details"],[chart,details])',
  "```", "End",
].join("\n");

const simpleTabs = [
  "```openui-lang",
  'root=Tabs("탭 테스트",["첫 번째","두 번째"],[Text("첫 번째 내용입니다."),Text("두 번째 내용입니다.")])',
  "```",
].join("\n");

async function mountInlineTabs(t: TestContext, text = nestedTabs, settings: { theme?: ThemeId; componentThemes?: Partial<ComponentThemes> } = {}, catalogVersion?:number,
  session: {protocol?: string; disabled?: string[]} = {}) {
  const env = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean };
  const prior = env.IS_REACT_ACT_ENVIRONMENT;
  env.IS_REACT_ACT_ENVIRONMENT = true;
  let tree: ReturnType<typeof renderer.create>;
  t.after(async () => {
    try { if (tree) await act(async () => tree.unmount()); }
    finally {
      if (prior === undefined) delete env.IS_REACT_ACT_ENVIRONMENT;
      else env.IS_REACT_ACT_ENVIRONMENT = prior;
    }
  });

  let diagramRequests = 0;
  const sent: unknown[] = [];
  const project = t.mock.fn(projectInline);
  const rpc: Record<string, Function> = {
    "inline.project": async (input: Parameters<typeof projectInline>[0]) => project(input),
    "diagram.render": async (input: Parameters<typeof renderDiagram>[0]) => {
      diagramRequests++;
      return renderDiagram(input);
    },
  };
  const host = {
    defineTranslations: () => ({}), useTranslation: () => ({ locale: "en" }),
    useSettings: () => ({ status: "ready", values: { language: "en", theme: "fieldwork", formDestination: "composer", ...settings } }),
    useAgent: () => ({ protocol: "openui", workspaceId: "w", catalogVersion, ...session }), useWorkspaceLayout: () => ({}),
    usePaseo: () => ({}), useRpc: ({ name }: { name: string }) => rpc[name],
  };
  const native = {
    View: "View", Text: "Text", TextInput: "TextInput", ScrollView: "ScrollView", Pressable: "Pressable",
    Platform: { OS: "android" }, useWindowDimensions: () => ({ width: 390, height: 844 }),
  };
  const { ProtocolTimeline } = loadClient(host, native, () => {})("./client/protocol-timeline");
  let timestamp = new Date(0), generation = 0;
  const timeline = () => h(ProtocolTimeline, {
    key:generation, timestamp, agentId: "a", host: { id: "h" }, theme: { colors }, item: { data: { text, phase: "complete" } },
  });
  await act(async () => {
    tree = renderer.create(timeline(), {
      createNodeMock({ type }: { type: unknown }) {
        return type === "HtmlFrame" ? { postMessage: (value: unknown) => sent.push(value) } : null;
      },
    });
  });
  // Native layouts can keep their last positive width while a parent is hidden.
  await act(async () => {
    for (const view of tree.root.findAllByType("View")) {
      view.props.onLayout?.({ nativeEvent: { layout: { width: 320, height: 240, x: 0, y: 0 } } });
    }
  });
  const buttons = (label: string) => tree.root.findAllByType("Pressable")
    .filter(({ props }: { props: { accessibilityLabel?: string } }) => props.accessibilityLabel === label);
  const button = (label: string) => buttons(label)[0];
  async function changeTheme(theme: ThemeId) {
    settings = { ...settings, theme };
    await act(async () => tree.update(timeline()));
  }
  async function remount(row = timestamp) {
    timestamp = row;
    generation++;
    await act(async () => tree.update(timeline()));
  }
  async function press(label: string) {
    const target = button(label);
    assert.ok(target, label);
    await act(async () => target.props.onPress());
  }
  const documents = () => tree.root.findAllByType("HtmlFrame").filter(({ props }: { props: { active?: boolean } }) => props.active !== false);
  const hasText = (text: string) => tree.root.findAllByType("Text")
    .some(({ props: { children } }: { props: { children: unknown } }) =>
      (Array.isArray(children) ? children.join("") : children) === text);
  return { tree, press, button, buttons, changeTheme, remount, documents, hasText, sent, project, diagramRequests: () => diagramRequests };
}

for(const protocol of ["openui","a2ui"]){
  const mount=(t: TestContext,source:string,...disabled:string[])=>mountInlineTabs(t,
    ["```openui-lang",source,"```"].join("\n"),{theme:"paseo"},3,{protocol,disabled});
  for(const labels of ["$xs","xs"]){
    test(protocol+": ProtocolTimeline keeps grouped bar cells for "+labels+" before, during and after saving",async t=>{
      t.mock.timers.enable({apis:["setTimeout"]});
      const source=labels+'=[1,2];Column([Input("N",$n=2),Plot("T","bar",'+labels+',[["A",[$n,4]],["B",[5,$n]]])])';
      const {tree,documents,project}=await mount(t,source);
      function checkBars(n:number){
        const html:string=documents()[0].props.html;
        const marks=Array.from(html.matchAll(/aria-label="(\d, [AB]: \d)"/g),m=>m[1]).sort();
        assert.deepEqual(marks,["1, A: "+n,"1, B: 5","2, A: 4","2, B: "+n]);
      }
      checkBars(2);
      await act(async()=>tree.root.findByType("TextInput").props.onChangeText("7"));
      checkBars(7);
      assert.equal(project.mock.callCount(),1);
      await act(async()=>t.mock.timers.tick(1000));
      assert.equal(project.mock.calls[1].result?.dataModel.$n,7);
      checkBars(7);
    });
  }
  test(protocol+": ProtocolTimeline recovers aliased Input beside a bad Slider",async t=>{
    const {tree}=await mount(t,'$n=2\nalias=$n\nColumn([Input("N",alias),Slider("Bad",$m=0,1,5)])');
    assert.equal(tree.root.findByType("TextInput").props.value,"2");
  });
  for(const disabled of ["NumberInput","Chart"]){
    test(protocol+": ProtocolTimeline blocks "+disabled+" during aliased Input recovery",async t=>{
      // An unmatched bracket forces the disabled-choice check to probe each sibling.
      const source='$n=2; a=$n; b=a; k="bar"; Column([Input("N",b),Plot("T",k,["A"],[1]),Table("Bad",["X"],[[1])])';
      const {tree}=await mount(t,source,disabled);
      assert.match(JSON.stringify(tree.toJSON()),/Component turned off/);
      assert.equal(tree.root.findAllByType("TextInput").length,0);
    });
    test(protocol+": ProtocolTimeline blocks "+disabled+" even when a duplicate declaration requires recovery",async t=>{
      const {tree}=await mount(t,'Column([Plot("T","bar",["A"],[1]),Input("N",$n=2),Slider("Bad",$n=0,1,5)])',disabled);
      assert.match(JSON.stringify(tree.toJSON()),/Component turned off/);
      assert.equal(tree.root.findAllByType("TextInput").length,0);
    });
  }
  test(protocol+": ProtocolTimeline never displays disabled bars after changing the Plot kind",async t=>{
    t.mock.timers.enable({apis:["setTimeout"]});
    const {press,documents,button}=await mount(t,'Column([Input("Kind",$k="line",["line","bar"]),Plot("T",$k,["A"],[["a",[1]],["b",[2]]])])',"Chart");
    assert.match(documents()[0].props.html,/<path /);
    await press("Kind: bar");
    await act(async()=>t.mock.timers.tick(1000));
    assert.match(documents()[0].props.html,/<path /);
    assert.equal(button("Kind: line").props.accessibilityState.checked,true);
  });
  test(protocol+": authored Select moves grouped bar emphasis without seeking the inspector",async t=>{
    const {press,documents,hasText}=await mount(t,'Column([Input("S",$s="a",["a","b"]),Plot("T","bar",["Q"],[["a",[1]],["b",[2]]],"",{focus:$s})])');
    const focused=()=>documents()[0]?.props.html.match(/data-series="(\d+)"[^>]*><rect [^>]*class="focus"/)?.[1];
    assert.equal(focused(),"0");
    await press("S: b");
    assert.equal(focused(),"1");
    assert.ok(hasText("Q, a = 1"));
  });
}

test("rebuilding the same timeline row keeps drafts, tab and table order without seeding an identical reply", async t => {
  t.mock.timers.enable({apis:["setTimeout"]});
  const text = [
    "```openui-lang",
    '$platforms=["Steam","Mobile"]',
    'options=MultiSelect("Platforms",["Steam","Mobile"],$platforms)',
    'choice=GuidedChoice("Scope",[["app","App","Mobile"],["all","All","Desktop too"]])',
    'table=Table("Totals",["Month","Total"],[["May",80],["June",110]])',
    'root=Tabs("Release",["Setup","Results"],[Column([options,choice]),table])',
    "```",
  ].join("\n");
  const { press, button, remount } = await mountInlineTabs(t, text);
  await press("Platforms: Steam");
  await press("All. Desktop too");
  await press("Results");
  await press("Sort by Total");
  await press("Sort by Total, ascending");
  await remount();
  assert.equal(button("Results").props.accessibilityState.selected, true);
  assert.ok(button("Sort by Total, descending"));
  await press("Setup");
  assert.equal(button("Platforms: Steam").props.accessibilityState.checked, false);
  assert.equal(button("All. Desktop too").props.accessibilityState.checked, true);
  // Keep the same choice after the debounced projection replaces the input overlay.
  await act(async () => t.mock.timers.tick(1000));
  await remount();
  assert.equal(button("Platforms: Steam").props.accessibilityState.checked, false);
  assert.equal(button("All. Desktop too").props.accessibilityState.checked, true);

  // A different row can contain the same source and have the same millisecond timestamp.
  await remount(new Date(0));
  assert.equal(button("Platforms: Steam").props.accessibilityState.checked, true);
  assert.equal(button("All. Desktop too").props.accessibilityState.checked, false);
  assert.ok(button("Sort by Total"));
});

test("Android XP keeps a numeric top inset when the previous tab regains its gradient", async t => {
  const { press, button } = await mountInlineTabs(t, simpleTabs, { theme: "winxp" });
  const style = (label: string) => Object.assign({}, ...[button(label).props.style].flat(Infinity));
  for (const [from, to] of [["첫 번째", "두 번째"], ["두 번째", "첫 번째"]]) {
    assert.equal(style(from).borderTopWidth, 3);
    await press(to);
    assert.equal(button(to).props.accessibilityState.selected, true);
    assert.equal(button(from).props.accessibilityState.selected, false);
    const inactive = style(from);
    assert.match(inactive.experimental_backgroundImage, /linear-gradient/);
    assert.equal(inactive.borderTopWidth, 1, "removing the edge width gives Android a NaN gradient inset");
  }
});

test("changing theme keeps the selected tab, live input spelling and copy target", async t => {
  const text = [
    "```openui-lang",
    '$count=3',
    'root=Tabs("Release",["Notes","Edit"],[Text("Ready"),NumberInput("Count",$count)])',
    "```",
  ].join("\n");
  const { tree, press, button, changeTheme } = await mountInlineTabs(t, text, { theme: "editorial" });
  await press("Edit");
  const input = tree.root.findByType("TextInput");
  const target = button("Copy to work pane");
  await act(async () => input.props.onChangeText("3.00"));
  for (const id of ["glass", "fieldwork", "winxp"] as const) {
    await changeTheme(id);
    assert.equal(button("Edit").props.accessibilityState.selected, true);
    assert.equal(tree.root.findByType("TextInput"), input);
    assert.equal(input.props.value, "3.00");
    const copy = button("Copy to work pane");
    if (id !== "winxp") assert.equal(copy, target);
    const face = copy.findByType("Icon").parent.props.style;
    assert.equal(face.borderRadius, { glass: 999, fieldwork: 8, winxp: 4 }[id]);
  }
});

test("the copy button follows an XP tab caption even when the chat theme is different", async t => {
  const { press, button, hasText } = await mountInlineTabs(t, simpleTabs, { componentThemes: { byType: { Tabs: "winxp" } } });
  await press("두 번째");
  const copy = button("Copy to work pane");
  assert.ok(copy);
  assert.equal(copy.findByType("Icon").props.color, "#FFFFFF");
  await act(async () => copy.props.onFocus());
  assert.ok(hasText("Copy to work pane"));
  await act(async () => copy.props.onBlur());
  assert.equal(hasText("Copy to work pane"), false);
});

test("a headed column owns one desktop caption without remounting its nested input", async t => {
  const text = [
    "```openui-lang",
    '$count=3',
    'root=Column([Text("Order"),Card("Details",[NumberInput("Count",$count)])])',
    "```",
  ].join("\n");
  const {tree, buttons, changeTheme} = await mountInlineTabs(t, text, {theme:"win95"});
  const input = tree.root.findByType("TextInput");
  await act(async () => input.props.onChangeText("3.00"));
  for (const theme of ["win95","glass","winxp"] as const) {
    await changeTheme(theme);
    const titles = tree.root.findAllByType("Text").filter(({props}:any) => props.children === "Order");
    assert.equal(titles.length,1);
    const bars = tree.root.findAllByType("View").filter((view:any) => {
      const style = Object.assign({}, ...[view.props.style].flat(Infinity));
      return ["#000080","#3261BB"].includes(style.backgroundColor) && style.experimental_backgroundImage?.includes("linear-gradient") &&
        view.findAllByType("Text").some(({props}:any) => ["Order","Details"].includes(props.children));
    });
    assert.equal(bars.length, theme === "glass" ? 0 : 1, theme);
    const copies = buttons("Copy to work pane");
    assert.equal(copies.length,1);
    if (bars.length) {
      const style = Object.assign({}, ...[bars[0].props.style].flat(Infinity));
      assert.equal(style.backgroundColor, theme === "winxp" ? "#3261BB" : "#000080");
      assert.ok(bars[0].findAllByType("Text").includes(titles[0]));
      assert.ok(bars[0].findAllByType("Pressable").includes(copies[0]));
    }
    assert.equal(tree.root.findByType("TextInput"),input);
    assert.equal(input.props.value,"3.00");
  }
});

for(const version of [1,2,3])test("catalog "+version+" gates old chat calls without changing a stored checklist",async t=>{
  const source='```openui-lang\n$t=[["a","Review"]]\nTodo("Original",$t)\n```';
  const {button,press,hasText}=await mountInlineTabs(t,source,{theme:"paseo"},version);
  if(version===3){
    assert.equal(button("Review"),undefined);
    assert.equal(hasText("Original"),false);
    return;
  }
  assert.equal(button("Review").props.accessibilityState.checked,false);
  await press("Review");
  assert.equal(button("Review").props.accessibilityState.checked,true);
});

test("a version 1 chat keeps lesson navigation, feedback and retry",async t=>{
  const text=[
    "```openui-lang",
    's=Step("Lookup",[["Find","Look up key",[["Value",0,true]]],["Fetch","Call origin",[["Value",1]]]])',
    'q=KnowledgeCheck("Which?",[["hit","Hit","Hit feedback"],["miss","Miss","Miss feedback"]],"hit","Stored value","Hits avoid origin calls.")',
    'Column([s,q])',
    "```",
  ].join("\n");
  const {press,button,hasText}=await mountInlineTabs(t,text,{theme:"paseo"},1);
  assert.equal(button("Previous").props.disabled,true);
  assert.ok(hasText("Look up key"));
  await press("Next");
  assert.ok(hasText("Call origin"));
  assert.equal(button("Next").props.disabled,true);
  await press("Previous");assert.ok(hasText("Look up key"));
  await press("Hint");assert.ok(hasText("Stored value"));
  await press("Miss");await press("Check answer");
  assert.ok(hasText("Miss feedback"));
  await press("Hit");assert.ok(hasText("Miss feedback"));
  await press("Retry");await press("Hit");await press("Check answer");
  assert.ok(hasText("Correct"));assert.ok(hasText("Hits avoid origin calls."));
});

test("native XP and w99 show block separators on progress, not data bars", async t => {
  const text = [
    "```openui-lang",
    'Column([Chart("Balance",["Loss"],[-35]),Chart("Time",["Before"],[100]),Progress("Steps",6,15)])',
    "```",
  ].join("\n");
  const { tree, changeTheme } = await mountInlineTabs(t, text, { theme:"winxp" });
  const segmented = (node: any) => node.findAllByType("View").some(({props}: any) => {
    const style = Object.assign({}, ...[props.style].flat(Infinity));
    return /transparent \d+px \d+px/.test(style.experimental_backgroundImage);
  });
  for (const theme of ["winxp","win95"] as const) {
    await changeTheme(theme);
    const bar=tree.root.findByProps({accessibilityRole:"progressbar"});
    assert.deepEqual(bar.props.accessibilityValue,{min:0,max:100,now:40});
    assert.ok(segmented(bar), theme);
    for (const label of ["Loss: -35","Before: 100"]) {
      const bar = tree.root.findByProps({accessibilityRole:"image",accessibilityLabel:label});
      assert.equal(segmented(bar), false, theme + " " + label);
    }
  }
});

test("a retired image is read-only and does not break neighboring tabs", async t => {
  const text = [
    "```openui-lang",
    'image=AnnotatedVisual("Screenshot","media/card.gif",[["a","Card",0.5,0.5,"A preview"]])',
    'root=Tabs("Files",["Image","Notes"],[image,Text("Ready")])',
    "```",
  ].join("\n");
  const { tree, buttons, changeTheme, press, hasText } = await mountInlineTabs(t, text,
    { theme: "win95", componentThemes: { byType: { Diagram: "winxp" } } });
  assert.ok(hasText("Unsupported view"));
  assert.equal(buttons("Load image").length,0);
  await changeTheme("paseo");
  assert.ok(hasText("Unsupported view"));
  await press("Notes");
  assert.ok(hasText("Ready"));
});

test("the copy control changes theme with its visible slot and returns to the inherited theme", async t => {
  const text = [
    "```openui-lang",
    'choice=GuidedChoice("Scope",[["app","App","Mobile"],["all","All","Desktop too"]])',
    'root=Tabs("Release",["Notes","Scope"],[Text("Ready"),choice])',
    "```",
  ].join("\n");
  const { buttons, press } = await mountInlineTabs(t, text, { theme: "ledger", componentThemes: { byType: { GuidedChoice: "glass" } } });
  const face = () => {
    const copies = buttons("Copy to work pane");
    assert.equal(copies.length, 1);
    return copies[0].findByType("Icon").parent.props.style;
  };
  assert.equal(face().borderRadius, 0);
  await press("Scope");
  assert.match(face().experimental_backgroundImage, /radial-gradient/);
  assert.equal(face().backdropFilter, undefined);
  await press("Notes");
  assert.equal(face().borderRadius, 0);
  assert.equal(face().experimental_backgroundImage, undefined);
});

const groupedChoice = [
  "```openui-lang",
  'choice=GuidedChoice("Scope",[["app","App","Mobile"],["all","All","Desktop too"]])',
  'send=Button("Choose scope",["choice"])',
  'root=Column([choice,send])',
  "```",
].join("\n");

test("copy follows the submit row theme when a decision has an explicit Button", async t => {
  const { button } = await mountInlineTabs(t, groupedChoice, { componentThemes: { byType: { GuidedChoice: "ledger", InputForm: "winxp" } } });
  const copy = button("Copy to work pane");
  assert.ok(button("Choose scope"));
  assert.equal(copy.findByType("Icon").props.color, "#FFFFFF");
  assert.match(copy.findByType("Icon").parent.props.style.experimental_backgroundImage, /linear-gradient/);
});

test("copy follows the visible heading when cross-block submission hides the explicit Button", async t => {
  const text = [groupedChoice, "```openui-lang", 'root=GuidedChoice("When",[["now","Now","Today"],["later","Later","Tomorrow"]])', "```"].join("\n");
  const { button, buttons } = await mountInlineTabs(t, text, { componentThemes: { byType: { GuidedChoice: "ledger", InputForm: "winxp" } } });
  assert.equal(button("Choose scope"), undefined);
  const copies = buttons("Copy to work pane");
  assert.equal(copies.length, 2);
  for (const copy of copies) assert.equal(copy.findByType("Icon").parent.props.style.borderRadius, 0);
});

test("inline tabs keep chart selections and table order but only run the visible document", async t => {
  const { tree, press, button, documents, hasText, diagramRequests } = await mountInlineTabs(t);
  assert.equal(documents().length, 1);
  await press("Next value");
  await press("Details");
  assert.equal(documents().length, 0, "a hidden chart still owns a WebView");
  assert.equal(diagramRequests(), 0, "a hidden, measured diagram must not request an image");
  await press("Sort by Total");
  await press("Explore ▾");
  const search = () => tree.root.findByProps({ accessibilityLabel: "Search all columns" });
  await act(async () => search().props.onChangeText("110"));
  let focused = true;
  const field = { blur() { focused = false; } };
  // React Native bubbles the field's focus event through both levels of tabs.
  for (let node = search().parent; node; node = node.parent) {
    if (node.type === "View") node.props.onFocus?.({ target: field });
  }
  await press("Table");
  assert.equal(focused, true, "tapping the selected tab should not end editing");
  await press("Diagram");
  assert.equal(focused, false, "a hidden field must stop receiving keystrokes");
  assert.equal(documents().length, 1);
  assert.equal(diagramRequests(), 1);
  await press("Start walkthrough");
  const diagram = documents()[0].props;
  await press("Chart");
  assert.equal(documents().length, 1);
  assert.match(documents()[0].props.html, /Traffic/, "the outer tab must also hide the nested diagram");
  assert.ok(hasText("June, Mobile = 110"));
  await act(async () => diagram.onMessage(0));
  await press("Details");
  assert.equal(button("Diagram").props.accessibilityState.selected, true);
  assert.ok(button("Next step"));
  assert.equal(diagramRequests(), 1, "showing the same diagram reuses the existing image");
  await act(async () => diagram.onError({ type: "load", message: "Previous diagram load interrupted" }));
  assert.equal(documents().length, 1);
  await act(async () => documents()[0].props.onMessage(1));
  assert.ok(hasText("2 / 2"));
  await press("Table");
  assert.equal(documents().length, 0);
  assert.ok(button("Sort by Total, ascending"));
  assert.equal(search().props.value, "110");
  assert.ok(button("Select row: June"));
  assert.equal(button("Select row: May"), undefined);
});

test("late Android frame events cannot change a reopened chart or mask a current failure", async t => {
  const { press, documents, hasText, sent } = await mountInlineTabs(t);
  const first = documents()[0].props;
  await act(async () => {
    first.onMessage({ row: 1, series: 0 });
    first.onContentHeight?.({ height: 287 });
  });
  assert.ok(hasText("June, Mobile = 110"));
  await press("Details");
  await act(async () => first.onMessage({ row: 0, series: 0 }));
  await press("Chart");
  assert.ok(hasText("June, Mobile = 110"), "a hidden frame changed the selection");
  // A native load can also finish after the same tab has been opened again.
  await act(async () => {
    first.onMessage("ready");
    first.onContentHeight?.({ height: 910 });
    first.onError({ type: "load", message: "Previous chart load interrupted" });
  });
  assert.equal(documents().length, 1, "a late error replaced the new chart");
  const current = documents()[0].props;
  assert.equal(current.height, 287);
  await act(async () => current.onMessage("ready"));
  assert.deepEqual(sent.at(-1), { row: 1, series: 0 });
  await act(async () => current.onMessage({ row: 0, series: 0 }));
  assert.ok(hasText("May, Mobile = 80"));
  await act(async () => current.onError({ type: "load", message: "Current load failed" }));
  assert.equal(documents().length, 0);
  assert.ok(hasText("Chart unavailable. Use the values below. Current load failed"));
});
