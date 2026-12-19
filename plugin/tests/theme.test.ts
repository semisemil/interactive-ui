import assert from "node:assert/strict";
import test from "node:test";
import { body, caption, card, componentSize, componentSizeIds, controlRadius, displayNumber, heading, input, inset, progressStyle, section, sectionTitle, sizeStep, type Colors } from "../client/design.ts";
import { materialFill, materialPanel, metricFinish, sectionFinish } from "../client/materials.ts";
import { desktopBar, desktopPanel, desktopTitle } from "../client/desktop.ts";
import { formStyle, paneCopyStyle, tabStyle } from "../client/form-styles.ts";
import { plotDocument } from "../client/plot-document.ts";
import { dataStyle } from "../client/data-styles.ts";
import { buildPreview, editPreview, type PreviewState } from "../client/appearance-preview.ts";
import { settingsCopy } from "../client/i18n.ts";
import { diagramHeight, diagramRenderInput } from "../shared/diagram.ts";
import { renderDiagram } from "../server/diagram-renderer.ts";
import {
  appearance,
  accentPresets,
  componentGroups,
  componentSizeSetting,
  resolveComponentSize,
  withComponentSize,
  updateComponentSize,
  resetComponentStyles,
  chromeColors,
  hasComponentOverrides,
  componentThemeSetting,
  componentFamily,
  contrastForeground,
  defaultComponentThemes,
  deriveAccentPalette,
  hexToRgb,
  parseColorInput,
  resolveComponentTheme,
  resetComponentThemes,
  resolveUiLanguage,
  styledComponents,
  rgbToHex,
  themeColors,
  themeIds,
} from "../client/theme.ts";

function hostColors(surface0: string, accent: string, accentForeground: string): Colors {
  return {
    surface0,
    surface1: surface0,
    surface2: surface0,
    foreground: "#F0F2F4",
    foregroundMuted: "#9AA4AE",
    border: "#2A3036",
    accent,
    accentForeground,
    statusSuccess: "#34D399",
    statusWarning: "#F59E0B",
    statusDanger: "#EF4444",
  } as Colors;
}

test("theme headings and numbers leave font choice to the host", () => {
  const host = hostColors("#191B1A", "#36A070", "#101418");
  for (const id of themeIds) {
    const colors = themeColors(host, id);
    for (const style of [heading(colors), sectionTitle(colors), displayNumber(colors)]) {
      assert.equal(style.fontFamily, undefined, id);
    }
  }
});

test("XP and w99 retain caption gradients, bevels and button states on native and web", () => {
  for (const copy of [settingsCopy.en,settingsCopy.ko]) {
    assert.equal(copy.themes.winxp.label,"XP");
    assert.match(copy.themes.winxp.summary, /Royale.*Embedded/);
    assert.equal(copy.themes.win95.label,"w99");
  }
  const saved = appearance.schema.parse({theme:"winxp",componentThemes:{byType:{InputForm:"win95"}}});
  assert.equal(resolveComponentTheme("Metric",saved.theme,saved.componentThemes),"winxp");
  assert.equal(resolveComponentTheme("InputForm",saved.theme,saved.componentThemes),"win95");
  for (const surface of ["#FFFFFF","#191B1A"]) {
    const host = hostColors(surface,"#20744A","#FFFFFF");
    for (const id of ["winxp","win95"] as const) {
      const native = themeColors(host,id);
      const web = {...native,webMaterial:true};
      assert.equal(native.dark,surface!=="#FFFFFF");
      assert.equal(desktopBar(native,12).backgroundImage,undefined);
      assert.equal(desktopBar(native,12).experimental_backgroundImage,desktopBar(web,12).backgroundImage);
      assert.equal(formStyle(native).button.experimental_backgroundImage,Reflect.get(formStyle(web).button,"backgroundImage"));
      assert.deepEqual(tabStyle(native).selected.experimental_backgroundImage,[]);
      assert.ok(desktopBar(web,12).backgroundImage?.includes("linear-gradient"));
      assert.doesNotMatch(materialFill(web).backgroundImage ?? "", /repeating-linear-gradient/);
      assert.match(materialFill(web,"track").backgroundImage ?? "", /repeating-linear-gradient/);
      for (const c of [native,web]) {
        const {input,button,doneButton} = formStyle(c);
        assert.match(String(button.boxShadow),/inset/);
        if (id==="win95") {
          assert.equal(button.borderRadius,0);
          assert.notEqual(button.borderTopColor,button.borderBottomColor);
          assert.equal(input.borderBottomColor,button.borderTopColor);
          assert.equal(doneButton.borderBottomColor,button.borderTopColor);
        } else {
          assert.ok(desktopPanel(c,"window").borderTopLeftRadius);
          assert.notEqual(button.backgroundColor,doneButton.backgroundColor);
          assert.notEqual(button.borderColor,input.borderColor);
        }
      }
    }
  }
});

test("XP follows the host from Royale to Embedded without replacing the user's accent", () => {
  const light = themeColors({ ...hostColors("#FFFFFF", "#20744A", "#FFFFFF"), foreground: "#15191D" }, "winxp", "#BC356F");
  const dark = themeColors(hostColors("#191B1A", "#20744A", "#FFFFFF"), "winxp", "#BC356F");
  // Active title bars in the XP Display Properties reference screens, top to bottom.
  for (const [colors, stops] of [[light, /#83c2ed.*#3980d2.*#2c55b1/i], [dark, /#013158.*#014880.*#145b93/i]] as const) {
    const bar = desktopBar(colors, 12);
    assert.match(String(bar.experimental_backgroundImage), stops);
    assert.match(String(desktopBar({ ...colors, webMaterial: true }, 12).backgroundImage), stops);
    assert.ok(wcagContrast(String(desktopTitle(colors).color), String(bar.backgroundColor)) >= 4.5);
    assert.ok(wcagContrast(colors.foreground, String(desktopPanel(colors, "window").backgroundColor)) >= 4.5);
    assert.ok(wcagContrast(colors.foreground, String(formStyle(colors).button.backgroundColor)) >= 4.5);
    assert.equal(colors.accent, "#BC356F");
    assert.equal(formStyle(colors).choice(true).borderColor, colors.accentInk);
    assert.equal(progressStyle(colors, "good").fill, colors.statusSuccess);
  }
  assert.equal(desktopPanel(light, "window").backgroundColor, "#EBE9ED");
  assert.notEqual(progressStyle(light, "info").fill, progressStyle(dark, "info").fill);
  for (const highlighted of [false, true]) {
    const copy = (colors: Colors) => paneCopyStyle(colors, highlighted).face.experimental_backgroundImage;
    assert.notEqual(copy(light), copy(dark));
  }
});

test("native gradients replace individual border widths when the mounted component changes theme", () => {
  const host = hostColors("#191B1A", "#20744A", "#FFFFFF");
  const editorial = themeColors(host, "editorial");
  const ledger = themeColors(host, "ledger");
  const xp = themeColors(host, "winxp");
  assert.equal(section(editorial).borderTopWidth, 3);
  assert.equal(formStyle(ledger).choice(true, 1).borderLeftWidth, 3);
  assert.equal(tabStyle(editorial).item.borderBottomWidth, 2);

  for (const id of ["glass", "aurora"] as const) {
    const colors = themeColors(host, id);
    const panel = section(colors);
    assert.match(String(panel.experimental_backgroundImage), /gradient/);
    assert.equal(panel.borderTopWidth, 1, `Editorial to ${id}: top inset`);
    assert.equal(formStyle(colors).choice(true, 1).borderLeftWidth, 1);
    assert.equal(materialFill(colors).borderLeftWidth ?? 0, 0);
    assert.equal(section({...colors, webMaterial: true}).borderTopWidth, undefined);
  }
  assert.equal(tabStyle(xp).item.borderBottomWidth, 1);
  assert.equal(tabStyle(themeColors(host, "glass")).selected.borderBottomWidth, 1);
  assert.equal(desktopBar(xp, 12).borderTopWidth ?? 0, 0);
  assert.equal(materialFill(xp).borderTopWidth ?? 0, 0);
});

test("leaving Glass restores flat control borders without filling Editorial rules", () => {
  const host = hostColors("#191B1A", "#20744A", "#FFFFFF");
  const glass = formStyle(themeColors(host, "glass"));
  const studio = formStyle(themeColors(host, "studio"));
  for (const style of [glass, studio]) {
    for (const frame of [style.input, style.button, style.chip(false), style.panel, style.choice(true)]) {
      assert.equal(frame.borderTopWidth, 1);
      assert.equal(frame.borderLeftWidth, 1);
      assert.equal(frame.borderBottomWidth, 1);
      assert.equal(frame.borderRightWidth, 1);
    }
  }
  const editorial = formStyle(themeColors(host, "editorial"));
  assert.equal(editorial.input.borderLeftWidth, 0);
  assert.equal(editorial.input.borderBottomWidth, 1);
  assert.equal(editorial.button.borderLeftWidth, 0);
  assert.equal(editorial.button.borderBottomWidth, 2);
  assert.equal(editorial.choice(true).borderLeftWidth, 3);
  assert.equal(editorial.choice(false).borderLeftWidth, 0);
});

test("Aurora and Glass keep gradient layers on native controls without CSS blur or negative offsets", () => {
  for (const surface of ["#FFFFFF","#191B1A"]) {
    const host = {...hostColors(surface,"#20744A","#FFFFFF"),foreground:surface==="#FFFFFF"?"#151519":"#F0F2F4"};
    const saved = appearance.schema.parse({theme:"aurora",componentThemes:{byType:{GuidedChoice:"glass"}}});
    assert.equal(resolveComponentTheme("Metric",saved.theme,saved.componentThemes),"aurora");
    assert.equal(resolveComponentTheme("GuidedChoice",saved.theme,saved.componentThemes),"glass");
    for (const id of ["aurora","glass"] as const) {
      const native = themeColors(host,id);
      assert.equal(native.dark,surface!=="#FFFFFF");
      assert.equal(materialPanel(native).backgroundImage,undefined);
      assert.equal(materialPanel(native).backdropFilter,undefined);
      assert.ok(hexToRgb(String(formStyle(native).choice(false).backgroundColor)));
      const web = {...native,webMaterial:true};
      for (const paint of [sectionFinish, metricFinish, (c:Colors)=>formStyle(c).choice(true), (c:Colors)=>formStyle(c).button]) {
        const nativePanel = paint(native);
        assert.match(String(nativePanel.experimental_backgroundImage),/gradient/);
        assert.doesNotMatch(String(nativePanel.experimental_backgroundImage),/ -[0-9]/);
        assert.deepEqual(String(nativePanel.experimental_backgroundImage).match(/\w+-gradient/g),
          String(Reflect.get(paint(web),"backgroundImage")).match(/\w+-gradient/g));
        assert.equal("backdropFilter" in nativePanel,false);
      }
      assert.deepEqual(formStyle(native).disabledButton.experimental_backgroundImage,[]);
      assert.deepEqual(formStyle(native).doneButton.experimental_backgroundImage,[]);
      assert.match(sectionFinish(web).backgroundImage!,/gradient/);
      const panel = materialPanel(web);
      assert.notEqual(panel.borderColor,materialPanel(web,true).borderColor);
      const actions = formStyle(web);
      assert.match(Reflect.get(actions.button,"backgroundImage"),/gradient/);
      assert.notEqual(Reflect.get(actions.button,"backgroundImage"),panel.backgroundImage);
      for (const state of [actions.disabledButton,actions.doneButton]) {
        assert.equal(Reflect.get(state,"backgroundImage"),"none");
        assert.equal(state.boxShadow,"none");
      }
      assert.equal("backgroundImage" in formStyle(native).button,false);
      if (id==="glass") {
        const filter = native.dark ? "blur(14px) saturate(132%)" : "blur(2px) saturate(125%)";
        assert.equal(panel.backdropFilter, filter);
        assert.equal(Reflect.get(actions.button,"backdropFilter"), filter);
        const opacity = native.dark ? "80" : "78";
        assert.equal(panel.backgroundColor, native.surface1 + opacity);
        assert.equal(actions.button.backgroundColor, native.accentSoft + opacity);
        assert.equal(panel.borderColor, native.dark ? "#ffffff11" : "#2430451c");
        assert.ok(panel.backgroundImage?.includes(native.dark ? "#ffffff0a" : "#ffffff2c"));
        assert.ok(String(Reflect.get(actions.button,"backgroundImage")).includes(native.dark ? "#ffffff1c" : "#ffffff30"));
        assert.match(panel.backgroundImage!,/gradient/);
        assert.match(String(tabStyle(web).selected.boxShadow),/inset/);
      } else {
        assert.equal(panel.backdropFilter,undefined);
        const controls = formStyle(web);
        for (const style of [panel, controls.choice(false), controls.chip(false), controls.chip(true), tabStyle(web).list, controls.input, inset(web)]) {
          assert.equal("backgroundImage" in style, false);
        }
        assert.match(String(Reflect.get(controls.choice(true),"backgroundImage")), /radial-gradient/);
        const metric = metricFinish(web,web.statusSuccess);
        assert.ok(metric.backgroundImage?.includes(web.statusSuccess));
        assert.equal(sectionFinish(web,"Progress").backgroundImage, undefined);
        const finishes = ["Card","Plot","Table"].map(type=>sectionFinish(web,type).backgroundImage);
        assert.equal(new Set([...finishes,metric.backgroundImage]).size,4);
      }
    }
  }
});

test("each theme has distinct primary action styling, including Soft and Fieldwork", () => {
  const host = hostColors("#191B1A","#36A070","#101418");
  const buttons = themeIds.map(id=>formStyle(themeColors(host,id)).button);
  assert.equal(new Set(buttons.map(button=>JSON.stringify(button))).size,themeIds.length);
});

test("Studio uses neutral framed cards, inset controls and distinct data marks", () => {
  const colors = themeColors(hostColors("#191B1A","#36A070","#101418"),"studio");
  assert.equal(card(colors).borderWidth,1);
  assert.equal(card(colors).borderRadius,10);
  assert.equal(card(colors).backgroundColor,colors.surface1);
  assert.equal(inset(colors).backgroundColor,colors.surface0);
  assert.equal(controlRadius(colors),6);
  assert.equal(dataStyle(colors.styleId).table,"framed");
  assert.equal(dataStyle(colors.styleId).timeline,"square");
});

test("appearance settings default cleanly and migrate legacy preset values", () => {
  assert.deepEqual(appearance.schema.parse({}), {
    theme: "fieldwork",
    accent: "paseo",
    secondaryAccent: "auto",
    formDestination: "send",
    paneLocation: "explorer",
    language: "paseo",
    componentThemes: defaultComponentThemes,
  });
  assert.deepEqual(appearance.schema.parse({ theme: "ledger", accent: "teal" }), {
    theme: "ledger",
    accent: "#65C9BA",
    secondaryAccent: "auto",
    formDestination: "send",
    paneLocation: "explorer",
    language: "paseo",
    componentThemes: defaultComponentThemes,
  });
  assert.deepEqual(appearance.schema.parse({
    theme: "editorial",
    accent: "rgb(101, 201, 186)",
    paneLocation: "workspace",
    language: "ko",
    componentThemes: { charts: "ledger", work: "soft" },
  }), {
    theme: "editorial",
    accent: "#65C9BA",
    secondaryAccent: "auto",
    formDestination: "send",
    paneLocation: "workspace",
    language: "ko",
    componentThemes: { summary: "inherit", charts: "ledger", data: "inherit", work: "soft", forms:"soft" },
  });
});

test("secondary accent normalizes separately from primary, including legacy appearance records", () => {
  for(const [value,expected] of [[" AuTo ","auto"],["3af","#33AAFF"],["#de5c93","#DE5C93"],["rgb(10, 20, 30)","#0A141E"]]) {
    const saved=appearance.schema.parse({accent:"paseo",secondaryAccent:value});
    assert.equal(saved.secondaryAccent,expected);
    assert.deepEqual(appearance.schema.parse(JSON.parse(JSON.stringify(saved))),saved);
  }
  for(const value of ["paseo","teal","rgb(500, 0, 0)","#aabb","",null]) {
    assert.equal(appearance.schema.safeParse({secondaryAccent:value}).success,false);
  }
});

test("auto secondary preserves existing chart hues and Soft washes", () => {
  const host={...hostColors("#14171A","#36A070","#FFFFFF"),surface1:"#24282D",surface2:"#34393D"};
  const key="#65C9BA";
  const palette=deriveAccentPalette(key,host.surface0,host.surface1,"auto");
  assert.deepEqual(palette,deriveAccentPalette(key,host.surface0,host.surface1));
  assert.deepEqual(palette.series,["#65C9BA","#A984CB","#9EBE64","#C77998","#7595C5"]);
  const soft=themeColors(host,"soft",key,"auto");
  assert.deepEqual(soft,themeColors(host,"soft",key));
  assert.deepEqual(soft.series,["#65C9BA","#C2A8DA","#9EBE64","#DAA6BB","#A2B7D8"]);
  assert.deepEqual([soft.primarySoft,soft.secondarySoft],["#354A3D","#40394E"]);
  const custom=themeColors(host,"soft",key,"#FFBB22");
  assert.equal(custom.accentSecondary,"#FFBB22");
  assert.notEqual(custom.secondarySoft,soft.secondarySoft);
  assert.equal(custom.primarySoft,soft.primarySoft);
  assert.deepEqual(chromeColors(host,{theme:"soft",accent:key,secondaryAccent:"#FFBB22"}),custom);
});

test("diagram neighbors use a validated secondary with a primary fallback",()=>{
  const colors=hostColors("#14171A","#36A070","#FFFFFF");
  const graph={width:320,nodes:[{id:"start",text:"Start"}],edges:[]};
  const render=(secondary?:string)=>renderDiagram(diagramRenderInput.parse({...graph,colors:{...colors,secondary}}));
  assert.match(render().theme,/--pele-secondary:#36A070;/);
  assert.match(render("#EE8822").theme,/--pele-secondary:#EE8822;/);
  assert.throws(()=>render("#123456;display:none"));
});

test("parseColorInput accepts hex and RGB forms and rejects out-of-range values", () => {
  assert.equal(parseColorInput("#65c9ba"), "#65C9BA");
  assert.equal(parseColorInput("3af"), "#33AAFF");
  assert.equal(parseColorInput("rgb(59, 130, 246)"), "#3B82F6");
  assert.equal(parseColorInput("255, 128, 0"), "#FF8000");
  assert.deepEqual(hexToRgb("#3B82F6"), { r: 59, g: 130, b: 246 });
  assert.equal(rgbToHex({ r: 59, g: 130, b: 246 }), "#3B82F6");
  assert.equal(parseColorInput("rgb(300, 0, 0)"), null);
  assert.equal(parseColorInput("not-a-color"), null);
});

test("all layout themes follow host Paseo accent color by default", () => {
  assert.deepEqual(themeIds, ["fieldwork", "ledger", "paseo", "editorial", "soft", "studio", "aurora", "glass", "winxp", "win95"]);
  const host = hostColors("#14171A", "#22C55E", "#052E16");
  for (const theme of themeIds) {
    const resolved = themeColors(host, theme);
    assert.equal(resolved.styleId, theme);
    assert.equal(resolved.accent, "#22C55E");
    assert.equal(resolved.accentForeground, "#052E16");
  }
});

test("component family overrides resolve per family and fall back to base theme", () => {
  assert.equal(componentFamily("InputForm"),"forms");
  assert.equal(componentFamily("ChoiceForm"),"forms");
  assert.equal(componentFamily("Tabs"),"forms");
  const migrated=appearance.schema.parse({componentThemes:{work:"soft"}}).componentThemes;
  assert.equal(migrated.forms,"soft");
  const separate=appearance.schema.parse({componentThemes:{work:"soft",forms:"ledger"}}).componentThemes;
  assert.equal(resolveComponentTheme("InputForm","fieldwork",separate),"ledger");
  assert.equal(resolveComponentTheme("Todo","fieldwork",separate),"soft");
  assert.equal(componentFamily("Metric"), "summary");
  assert.equal(componentFamily("Callout"), "summary");
  assert.equal(componentFamily("Chart"), "charts");
  assert.equal(componentFamily("Comparison"), "charts");
  assert.equal(componentFamily("Table"), "data");
  assert.equal(componentFamily("Calendar"), "data");
  assert.equal(componentFamily("Todo"), "work");
  assert.equal(componentFamily("Plan"), "work");
  assert.equal(componentFamily("Calculator"), "work");

  const overrides = { summary: "inherit" as const, charts: "ledger" as const, data: "editorial" as const, work: "soft" as const };
  assert.equal(resolveComponentTheme("Metric", "paseo", overrides), "paseo");
  assert.equal(resolveComponentTheme("Chart", "paseo", overrides), "ledger");
  assert.equal(resolveComponentTheme("Table", "paseo", overrides), "editorial");
  assert.equal(resolveComponentTheme("Todo", "paseo", overrides), "soft");
  assert.equal(resolveComponentTheme("Chart", "editorial"), "editorial");
});

test("component choices round-trip separately from their navigation groups", () => {
  const stored = appearance.schema.parse({theme:"paseo",componentThemes:{byType:{
    Card:"soft", Tabs:"fieldwork", Chart:"ledger", Table:"editorial", Timeline:"ledger",
    ChoiceForm:"soft", Calendar:"ledger", Board:"paseo", Calculator:"editorial",
  }}});
  const settings = appearance.schema.parse(JSON.parse(JSON.stringify(stored)));
  const resolve = (type:string) => resolveComponentTheme(type,settings.theme,settings.componentThemes);
  assert.equal(resolve("Tabs"),"fieldwork");
  assert.equal(resolve("Card"),"soft");
  assert.equal(resolve("Table"),"editorial");
  assert.equal(resolve("Timeline"),"ledger");
  assert.equal(resolve("Chart"),"ledger");
  assert.equal(resolve("Comparison"),"paseo");
  assert.equal(resolve("ChoiceForm"),"soft");
  assert.equal(resolve("Form"),"soft");
  assert.equal(resolve("InputForm"),"paseo");
  assert.equal(resolve("Calendar"),"ledger");
  assert.equal(resolve("Schedule"),"paseo");
  assert.equal(resolve("Calculator"),"editorial");
  assert.equal(resolve("Todo"),"paseo");
  assert.equal(resolveComponentTheme("Board","soft",settings.componentThemes),"paseo");
  assert.equal(resolveComponentTheme("Kanban","soft",settings.componentThemes),"soft");
  assert.equal(componentThemeSetting("Card",defaultComponentThemes),"inherit");
  assert.equal(appearance.schema.safeParse({componentThemes:{byType:{Table:"unknown"}}}).success,false);
});

test("a single component can follow the base theme without dropping older group choices", () => {
  const {componentThemes} = appearance.schema.parse({componentThemes:{
    summary:"soft",data:"ledger",work:"editorial",byType:{Metric:"ledger",Diagram:"soft",Table:"inherit",Tabs:"paseo"},
  }});
  const resolve = (type:string) => resolveComponentTheme(type,"fieldwork",componentThemes);
  assert.equal(resolve("Metric"),"ledger");
  assert.equal(resolve("Card"),"soft");
  assert.equal(resolve("Diagram"),"soft");
  assert.equal(resolve("Table"),"fieldwork");
  assert.equal(resolveComponentTheme("Table","soft",componentThemes),"soft");
  assert.equal(resolve("Timeline"),"ledger");
  assert.equal(resolve("Tabs"),"paseo");
  assert.equal(resolve("InputForm"),"editorial");
  assert.equal(resolve("Plot"),"fieldwork");
  assert.equal(resolve("DataView"),"fieldwork");
  assert.equal(resolve("Slider"),"editorial");
});

test("style navigation groups match the visible components, without layout primitives or aliases", () => {
  assert.deepEqual(componentGroups.layout,["Card","Tabs"]);
  assert.deepEqual(componentGroups.information,["Metric","Badge","Callout","Progress"]);
  assert.deepEqual(componentGroups.visualization,["Chart","Comparison","Diagram"]);
  assert.deepEqual(componentGroups.exploration,["Table","Timeline"]);
  assert.deepEqual(componentGroups.tasks,["Todo","Plan","Board","Kanban"]);
  assert.deepEqual(componentGroups.dates,["Calendar","Schedule"]);
  assert.deepEqual(componentGroups.input,["GuidedChoice","WeightedChoice","QuickQuestions","ChoiceForm","InputForm","Calculator"]);
  assert.equal(styledComponents.length,23);
  assert.equal(new Set(styledComponents).size,styledComponents.length);
});

const standalone = ["TextInput","TextArea","NumberInput","DatePicker","Checkbox","Select","MultiSelect","Slider","Button"];

test("component sizes are optional, sparse, independent of themes, and reset with all styles",()=>{
  const defaults=appearance.schema.parse({});
  assert.equal(Object.hasOwn(defaults,"componentSizes"),false);
  assert.equal(hasComponentOverrides(defaults.componentThemes,{}),false);
  assert.equal(hasComponentOverrides(defaults.componentThemes,{Card:"normal"}),false);
  assert.equal(hasComponentOverrides(defaults.componentThemes,{Card:"large"}),true);
  assert.equal(appearance.schema.safeParse({componentSizes:{Chart:"huge"}}).success,false);
  assert.equal(appearance.schema.safeParse({componentSizes:{Plot:"large"}}).success,false);
  assert.deepEqual(componentSizeIds,["compact","normal","large"]);
  for(const type of styledComponents) {
    assert.equal(componentSizeSetting(type),"normal");
    const sizes=updateComponentSize(undefined,type,"compact");
    const values=appearance.schema.parse({theme:"ledger",componentThemes:{byType:{[type]:"studio"}},componentSizes:sizes});
    assert.deepEqual(values.componentSizes,{[type]:"compact"});
    const changedTheme=appearance.schema.parse({...values,theme:"soft",componentThemes:{byType:{[type]:"paseo"}}});
    assert.equal(resolveComponentSize(type,changedTheme.componentSizes),"compact");
    const large=updateComponentSize(values.componentSizes,type,"large");
    assert.equal(resolveComponentSize(type,large),"large");
    assert.equal(resolveComponentTheme(type,values.theme,values.componentThemes),"studio");
    assert.equal(resolveComponentSize(type,values.componentSizes),"compact");
    assert.equal(updateComponentSize(large,type,"normal"),undefined);
    const reset={...values,...resetComponentStyles(values.componentThemes)};
    assert.equal(hasComponentOverrides(reset.componentThemes,reset.componentSizes),false);
    assert.equal(resolveComponentSize(type,reset.componentSizes),"normal");
    assert.equal(resolveComponentTheme(type,reset.theme,reset.componentThemes),"ledger");
  }
  const sizes={ChoiceForm:"large",Chart:"compact",Table:"large",InputForm:"compact"} as const;
  assert.equal(resolveComponentSize("Form",sizes),"large");
  assert.equal(resolveComponentSize("Plot",sizes),"compact");
  assert.equal(resolveComponentSize("DataView",sizes),"large");
  for(const name of standalone) assert.equal(resolveComponentSize(name,sizes),"compact",name);
  assert.deepEqual(updateComponentSize(sizes,"Table","normal"),{ChoiceForm:"large",Chart:"compact",InputForm:"compact"});
});

test("size steps scale typography, controls, cards and data density without mutating the shared palette",()=>{
  const host=hostColors("#191B1A","#36A070","#101418");
  for(const theme of themeIds) {
    const original=Object.freeze(themeColors(host,theme));
    assert.equal(componentSize(original),"normal");
    assert.equal(withComponentSize(original,"normal"),original);
    assert.equal(componentSize(withComponentSize(withComponentSize(original,"compact"),"normal")),"normal");
    function tokens(colors:Colors) {
      const form=formStyle(colors);
      assert.equal(form.pressed.opacity,undefined);
      assert.equal(form.pressed.backgroundColor,undefined);
      for(const style of [heading(colors),sectionTitle(colors),displayNumber(colors)]) assert.equal(style.fontFamily,undefined);
      return [sizeStep(colors,0,1,2),heading(colors).fontSize,sectionTitle(colors).fontSize,displayNumber(colors).fontSize,
        body(colors).fontSize,caption(colors).fontSize,controlRadius(colors),input(colors).minHeight,
        card(colors).padding??card(colors).paddingVertical,inset(colors).padding??inset(colors).paddingVertical,
        form.label.fontSize,form.input.fontSize,form.button.paddingVertical,form.chip(true).paddingVertical,
        form.choice(true).paddingVertical,form.choiceText(true).fontSize,form.detailText.fontSize,
        form.indicator(true,false).ring.width,form.badgeText.fontSize,tabStyle(colors).item.paddingHorizontal,
        dataStyle(theme,colors.size).rowPadding];
    }
    const [compact,normal,large]=componentSizeIds.map(size=>tokens(withComponentSize(original,size)));
    assert.deepEqual(tokens({...original,size:"normal"}),normal);
    normal.forEach((value,i)=>assert.ok(Number(compact[i])<Number(value)&&Number(value)<Number(large[i]),
      `${theme} token ${i}: ${compact[i]} / ${value} / ${large[i]}`));
    assert.equal(original.size,undefined);
    assert.equal(formStyle(original).input.fontSize,14);
    assert.equal(input(original).minHeight,38);
  }
});

test("Diagram and Plot scale their marks and view boxes, preserving default geometry",()=>{
  const colors=themeColors(hostColors("#14171A","#36A070","#FFFFFF"),"studio");
  const input={width:360,nodes:[{id:"one",text:"Review"}],edges:[],colors};
  const diagrams=componentSizeIds.map(size=>renderDiagram(diagramRenderInput.parse({...input,size})));
  assert.deepEqual(renderDiagram(input),diagrams[1]);
  assert.ok(diagrams[0].height<diagrams[1].height && diagrams[1].height<diagrams[2].height);
  const data={kind:"line" as const,title:"History",labels:["A","B"],series:[{name:"Visits",values:[1,2]}]};
  const plots=componentSizeIds.map(size=>plotDocument(data,withComponentSize(colors,size),360));
  assert.equal(plots[1],plotDocument(data,colors,360));
  for(const [i,font] of [12,14,16].entries()) {
    assert.ok(diagrams[i].svg.includes(`font:${font}px`));
    assert.ok(plots[i].includes(`font:${[11,12,14][i]}px`));
    assert.ok(plots[i].includes(`r="${i+3}"`));
  }
});

test("decisions resolve independently and standalone controls track InputForm including explicit inheritance", () => {
  const byType = {GuidedChoice:"ledger",WeightedChoice:"soft",QuickQuestions:"paseo",ChoiceForm:"editorial",InputForm:"studio"} as const;
  const {componentThemes} = appearance.schema.parse({theme:"studio",componentThemes:{forms:"soft",byType}});
  for (const [type,style] of Object.entries(byType)) {
    assert.equal(componentThemeSetting(type,componentThemes),style);
  }
  assert.equal(componentThemeSetting("Form",componentThemes),"editorial");
  for (const type of standalone) {
    assert.equal(componentThemeSetting(type,componentThemes),"studio",type);
    assert.equal(componentThemeSetting(type,{forms:"ledger",byType:{InputForm:"inherit"}}),"inherit",type);
  }
  for (const type of [...standalone,"Form",...componentGroups.input.filter(id=>id!=="Calculator")]) {
    assert.equal(componentThemeSetting(type,{work:"soft"}),"soft",type);
    assert.equal(componentThemeSetting(type,{work:"soft",forms:"ledger"}),"ledger",type);
  }
});

test("data aliases follow their visible style controls and layout primitives always follow the base", () => {
  const overrides = {summary:"ledger",charts:"soft",data:"paseo",byType:{Chart:"editorial",Table:"studio"}} as const;
  for (const base of themeIds) {
    assert.equal(resolveComponentTheme("Plot",base,overrides),"editorial");
    assert.equal(resolveComponentTheme("DataView",base,overrides),"studio");
    for (const type of ["Text","Column","Row"]) assert.equal(resolveComponentTheme(type,base,overrides),base);
  }
  const host = hostColors("#14171A","#36A070","#FFFFFF");
  const saved = {theme:"studio",accent:"#F28BA8"} as const;
  assert.equal(chromeColors(host,saved).styleId,"studio");
  assert.equal(chromeColors(host,saved,"soft").styleId,"soft");
  assert.equal(chromeColors(host,saved,"soft").accent,saved.accent);
});

test("reset clears even hidden family overrides and all component and alias styles", () => {
  const {componentThemes} = appearance.schema.parse({componentThemes:{
    summary:"soft", charts:"editorial", data:"ledger", work:"paseo", forms:"soft",
    byType:{Card:"ledger", Chart:"paseo", Table:"soft", Tabs:"editorial"},
  }});
  const reset = appearance.schema.parse({componentThemes:resetComponentThemes(componentThemes)}).componentThemes;
  for (const type of styledComponents) assert.equal(resolveComponentTheme(type,"fieldwork",reset),"fieldwork",type);
  assert.equal(resolveComponentTheme("Form","fieldwork",reset),"fieldwork");
  assert.deepEqual(reset,{...defaultComponentThemes,byType:{}});
  assert.equal(hasComponentOverrides(reset),false);
  assert.equal(hasComponentOverrides({...defaultComponentThemes,byType:{Table:"studio"}}),true);
  assert.equal(hasComponentOverrides({...defaultComponentThemes,summary:"soft",byType:{Card:"inherit",Metric:"inherit",Badge:"inherit",Progress:"inherit",Callout:"inherit"}}),true);
  for(const type of ["Plot","DataView","Text","Column","Row"]) assert.equal(resolveComponentTheme(type,"fieldwork",reset),"fieldwork",type);
  for (const type of standalone) assert.equal(resolveComponentTheme(type,"fieldwork",reset),"fieldwork",type);
});

test("each component has a localized, self-contained preview with only that type at the top level", () => {
  for (const copy of [settingsCopy.en,settingsCopy.ko]) {
    const initial = {revision:1,changes:{}};
    for (const type of styledComponents) {
      assert.ok(copy.components[type]);
      const surface = buildPreview(copy,"preview",initial,type);
      const byId = new Map(surface.components.map(item=>[item.id,item]));
      assert.equal(byId.size,surface.components.length,type);
      const roots = byId.get("root")!.children!;
      assert.ok(roots.length>0,type);
      for (const id of roots) assert.equal(byId.get(id)?.type,type);
      for (const item of surface.components) {
        for (const id of item.children??[]) assert.ok(byId.has(id),type+" lacks "+id);
      }
    }
    const full = buildPreview(copy,"preview",initial);
    const first = full.components.find(item=>item.id===full.components[0].children![0])!;
    assert.equal(first.type,"GuidedChoice");
    assert.equal(first.props.topic,copy.preview.release.topic);
    const options = first.props.options as {id:string;title:string;detail:string}[];
    assert.equal(options.length,3);
    assert.ok(options.some(option=>option.id===first.props.recommendedId));
    const weighted = buildPreview(copy,"preview",initial,"WeightedChoice").components[1].props;
    assert.ok(weighted.basis);
    const criteria = weighted.criteria as {id:string}[];
    assert.equal(criteria.length,2);
    for (const option of weighted.options as {scores:Record<string,number>}[]) {
      for (const {id} of criteria) assert.ok(option.scores[id]>=1 && option.scores[id]<=5);
    }
    const questions = buildPreview(copy,"preview",initial,"QuickQuestions").components[1];
    assert.equal(new Set(questions.props.prompts as string[]).size,3);
    assert.ok(full.components.some(item=>item.type==="Tabs"));
    assert.ok(full.components.some(item=>item.type==="Table"));
    assert.ok(full.components.some(item=>item.type==="Metric"));
  }
});

test("diagram previews size to the SVG, keep localized details and use distinct node styles", () => {
  const host={...hostColors("#14171A","#36A070","#FFFFFF"),surface1:"#24282D",surface2:"#34393D"};
  for (const copy of [settingsCopy.en,settingsCopy.ko]) {
    const preview=buildPreview(copy,"preview",{revision:1,changes:{}},"Diagram");
    const graph=preview.components.find(item=>item.type==="Diagram")!.props;
    for (const width of [240,360,900]) {
      const styles=new Set<string>();
      for (const styleId of themeIds) {
        const colors=themeColors(host,styleId);
        const input=diagramRenderInput.parse({...graph,width,styleId,colors});
        assert.equal(input.styleId,styleId);
        assert.ok(input.nodes.every(node=>node.detail));
        const image=renderDiagram(input);
        assert.ok(image.svg.includes(`viewBox="0 0 ${image.width} ${image.height}"`));
        assert.ok(image.svg.includes(`width="${image.width}" height="${image.height}"`));
        assert.equal(diagramHeight(image,image.width*2),Math.ceil(image.height));
        assert.equal(diagramHeight(image,image.width/2),Math.ceil(image.height/2));
        assert.ok(diagramHeight(image,width)<=420);
        assert.match(image.theme,/--pele-node-stroke:[\d.]+px/);
        styles.add(image.theme);
      }
      assert.equal(styles.size,themeIds.length);
    }
  }
});

test("local form changes carry over to Tabs and unrelated previews do not discard list edits", () => {
  let state:PreviewState = {revision:1,changes:{}};
  const sample = (type:typeof styledComponents[number]) => buildPreview(settingsCopy.ko,"preview",state,type);
  const input = sample("InputForm");
  const form = input.components.find(item=>item.type==="InputForm")!;
  state = editPreview(state,input,{componentId:form.id,prop:"answers",value:{name:"검토팀"}});
  const kanban = sample("Kanban");
  const board = kanban.components.find(item=>item.type==="Kanban")!;
  const added = {id:"new",text:"릴리스 점검",status:"진행 중"};
  state = editPreview(state,kanban,{componentId:board.id,prop:"items",value:[added]});
  state = editPreview(state,kanban,{componentId:board.id,prop:"items",itemId:"new",field:"status",value:"완료"});
  assert.deepEqual(sample("Kanban").components.find(item=>item.id===board.id)?.props.items,[{...added,status:"완료"}]);
  assert.deepEqual(sample("Tabs").components.find(item=>item.id===form.id)?.props.answers,{name:"검토팀"});
  assert.deepEqual(form.props.answers,{});
  assert.equal(editPreview(state,input,{componentId:form.id,prop:"title",value:"changed"}),state);
});

test("custom hex accent applies independently of layout theme with accessible foreground contrast", () => {
  const host = hostColors("#14171A", "#22C55E", "#052E16");
  const lightAccent = themeColors(host, "ledger", "#FACC15");
  const darkAccent = themeColors(host, "fieldwork", "#1D4ED8");
  assert.equal(lightAccent.styleId, "ledger");
  assert.equal(lightAccent.accent, "#FACC15");
  assert.equal(lightAccent.accentForeground, "#101418");
  assert.equal(darkAccent.styleId, "fieldwork");
  assert.equal(darkAccent.accent, "#1D4ED8");
  assert.equal(darkAccent.accentForeground, "#FFFFFF");
  assert.equal(contrastForeground("#FFFFFF"), "#101418");
  assert.equal(contrastForeground("#000000"), "#FFFFFF");
});

test("resolveUiLanguage follows host locale by default and respects explicit override", () => {
  assert.equal(resolveUiLanguage("paseo", "ko-KR"), "ko");
  assert.equal(resolveUiLanguage("paseo", "en-US"), "en");
  assert.equal(resolveUiLanguage("ko", "en-US"), "ko");
  assert.equal(resolveUiLanguage("en", "ko-KR"), "en");
});

// Independent contrast calculation checks rendered colors against both host surfaces.
function wcagContrast(a: string, b: string): number {
  const lum = (hex: string) => {
    const rgb = hexToRgb(hex)!;
    const [r, g, b] = [rgb.r, rgb.g, rgb.b].map(value => {
      const c = value / 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const x = lum(a), y = lum(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

test("derived palette is distinct, valid hex and readable on light and dark surfaces", () => {
  for (const [background, raised] of [["#FFFFFF", "#F5F5F5"], ["#14171A", "#24282D"]]) {
    for (const key of ["#65C9BA", "#60A5FA", "#A78BFA", "#F28BA8", "#F0B45A", "#34D399", "#000000", "#FFFFFF", "#808080"]) {
      const palette = deriveAccentPalette(key, background, raised);
      const { accentSoft, accentBorder, accentSecondary, series } = palette;
      assert.equal(series.length, 5);
      assert.equal(new Set(series).size, 5, key);
      for (const color of [accentSoft, accentBorder, accentSecondary, ...series]) {
        assert.match(color, /^#[0-9A-F]{6}$/);
      }
      for (const color of series) {
        assert.ok(wcagContrast(color, background) >= 4.5, `${color} on ${background}, key ${key}`);
        assert.ok(wcagContrast(color, raised) >= 4.5, `${color} on ${raised}, key ${key}`);
        assert.ok(wcagContrast(color, accentSoft) >= 3, `${color} on ${accentSoft}, key ${key}`);
      }
      assert.ok(wcagContrast(accentSoft, raised) < wcagContrast(accentBorder, raised));
      assert.equal(accentSecondary, series[1]);
    }
  }
});

test("derived palette follows the selected key and background without changing the host tokens", () => {
  const host = hostColors("#14171A", "#22C55E", "#052E16");
  const paseo = themeColors(host, "fieldwork");
  const custom = themeColors(host, "soft", "#F28BA8");
  assert.equal(paseo.accent, host.accent);
  assert.equal(paseo.accentForeground, host.accentForeground);
  assert.equal(custom.accent, "#F28BA8");
  assert.equal(custom.surface0, host.surface0);
  assert.equal(custom.statusSuccess, host.statusSuccess);
  assert.notDeepEqual(paseo.series, custom.series);
  assert.notEqual(paseo.accentSoft, custom.accentSoft);
  assert.equal(custom.series[0], "#F28BA8");
  const light = themeColors(hostColors("#FFFFFF", "#22C55E", "#052E16"), "soft", "#F28BA8");
  assert.notDeepEqual(light.series, custom.series);
  assert.notEqual(light.accentSoft, custom.accentSoft);
  for (const style of themeIds) {
    const resolved = themeColors(host, style, "#F28BA8");
    assert.deepEqual(resolved.series, custom.series);
    assert.equal(resolved.accentSoft, custom.accentSoft);
  }
});

test("metric labels stay legible on highlighted and pastel panels", () => {
  for (const [surface,foreground] of [["#FFFFFF","#18181B"],["#191B1B","#F4F4F5"]]) {
    for (const accent of ["#299967","#FFFF00","#FFFFFF","#000000","#808080","#7C3AED"]) {
      const host = {...hostColors(surface,accent,"#FFFFFF"),foreground};
      const field = themeColors(host,"fieldwork");
      const soft = themeColors(host,"soft");
      assert.ok(wcagContrast(field.highlight!,contrastForeground(field.highlight!)) >= 4.5);
      assert.notEqual(soft.primarySoft,soft.secondarySoft);
      for (const theme of themeIds) {
        const colors = themeColors(host,theme);
        assert.ok(wcagContrast(colors.accentInk!,colors.accentSoft) >= 4.5);
      }
      for (const panel of [soft.primarySoft!,soft.secondarySoft!]) {
        assert.ok(wcagContrast(panel,soft.foregroundMuted) >= 4.5);
        assert.ok(wcagContrast(panel,soft.foreground) >= 4.5);
      }
    }
  }
});

test("Studio uses a subtle neutral hairline in both host modes", () => {
  for(const [surface,foreground] of [["#14171A","#F0F2F4"],["#F5F5F5","#18181B"]]) {
    const studio = themeColors({...hostColors(surface,"#36A070","#FFFFFF"),foreground},"studio");
    const ratio = wcagContrast(studio.border,surface);
    assert.ok(ratio>1.15 && ratio<1.6,`${ratio} on ${surface}`);
  }
});

test("all themes meet AA on host surfaces, accent washes and pastel panels", () => {
  const hosts = [
    {...hostColors("#FFFFFF","#777777","#FFFFFF"),surface1:"#F5F5F5",surface2:"#E9EAEB",foreground:"#18181B"},
    {...hostColors("#14171A","#777777","#101418"),surface1:"#24282D",surface2:"#34393D"},
  ];
  for (const host of hosts) {
    for (const accent of ["paseo",...accentPresets,"#000000","#FFFFFF","#777777","#FFFF00","#0000FF","#FF00FF"] as const) {
      for (const theme of themeIds) {
        const c = themeColors(host,theme,accent);
        assert.ok(wcagContrast(c.accent,c.accentForeground)>=4.5,`${theme} ${accent} action`);
        for (const surface of [c.surface0,c.surface1,c.surface2,c.accentSoft,c.primarySoft,c.secondarySoft]) {
          if (!surface) continue;
          for (const ink of [c.foreground,c.foregroundMuted,c.accentInk!,c.statusSuccess,c.statusWarning,c.statusDanger,...c.series]) {
            assert.ok(wcagContrast(ink,surface)>=4.5,`${theme} ${accent}: ${ink} on ${surface}`);
          }
        }
      }
    }
  }
});

test("elevated gray surfaces retain five unique AA marks for Auto and custom white",()=>{
  const host={...hostColors("#14171A","#60A5FA","#101418"),surface1:"#202427",surface2:"#737373",foreground:"#FFFFFF"};
  for(const secondary of ["auto","#FFFFFF"] as const) for(const style of themeIds) {
    const c=themeColors(host,style,"#60A5FA",secondary);
    assert.equal(new Set(c.series).size,5,`${style} ${secondary}: ${c.series}`);
    assert.equal(c.series[0],c.accentInk);
    assert.equal(c.series[1],c.accentSecondary);
    for(const ink of c.series) {
      assert.match(ink,/^#[0-9A-F]{6}$/);
      for(const surface of [host.surface0,host.surface1,host.surface2,c.accentSoft,c.primarySoft,c.secondarySoft]) {
        if(surface) assert.ok(wcagContrast(ink,surface)>=4.5,`${ink} on ${surface}`);
      }
    }
  }
});

test("a contradictory surface envelope never reuses a chart color",()=>{
  const host={...hostColors("#14171A","#60A5FA","#101418"),surface1:"#202427",surface2:"#777777"};
  for(const secondary of ["auto","#FFFFFF"] as const) {
    const c=themeColors(host,"studio","#60A5FA",secondary);
    assert.equal(new Set(c.series).size,5);
    assert.equal(c.accentSecondary,c.series[1]);
    for(const ink of c.series) assert.ok(wcagContrast(ink,host.surface2)>4.4);
  }
});

test("custom secondaries stay distinct, neutral when requested, and AA across the full surface envelope",()=>{
  const hosts=[
    {...hostColors("#FFFFFF","#777777","#FFFFFF"),surface1:"#F5F5F5",surface2:"#E9EAEB",foreground:"#18181B"},
    {...hostColors("#14171A","#777777","#101418"),surface1:"#24282D",surface2:"#34393D"},
  ];
  const swatches=[...accentPresets,"#000000","#FFFFFF","#777777","#FFFF00","#0000FF","#FF00FF"] as const;
  for(const host of hosts) for(const accent of swatches) for(const secondary of swatches) {
    const palette=deriveAccentPalette(accent,host.surface0,host.surface1,secondary);
    const primary=themeColors(host,"soft",accent).series[0];
    assert.equal(new Set(palette.series).size,5);
    assert.equal(palette.accentSecondary,palette.series[1]);
    for(const theme of themeIds) {
      const c=themeColors(host,theme,accent,secondary);
      assert.equal(c.accent,accent);
      assert.equal(c.series[0],primary);
      assert.equal(c.accentSecondary,c.series[1]);
      assert.equal(c.accentInk,c.series[0]);
      assert.equal(new Set(c.series).size,5,`${accent} / ${secondary}: ${c.series}`);
      if(["#000000","#FFFFFF","#777777"].includes(secondary)) {
        const {r,g,b}=hexToRgb(c.accentSecondary)!;
        assert.equal(r,g);
        assert.equal(g,b);
      }
      for (const surface of [c.surface0,c.surface1,c.surface2,c.accentSoft,c.primarySoft,c.secondarySoft]) {
        if (!surface) continue;
        for (const ink of [c.foreground,c.foregroundMuted,...c.series]) {
          assert.ok(wcagContrast(ink,surface)>=4.5,`${theme} ${accent}/${secondary}: ${ink} on ${surface}`);
        }
      }
    }
  }
});
