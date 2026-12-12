import assert from "node:assert/strict";
import test from "node:test";
import { displayNumber, heading, sectionTitle, type Colors } from "../client/design.ts";
import { buildPreview, editPreview, type PreviewState } from "../client/appearance-preview.ts";
import { settingsCopy } from "../client/i18n.ts";
import {
  appearance,
  componentGroups,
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

test("appearance settings default cleanly and migrate legacy preset values", () => {
  assert.deepEqual(appearance.schema.parse({}), {
    theme: "fieldwork",
    accent: "paseo",
    formDestination: "send",
    paneLocation: "explorer",
    language: "paseo",
    componentThemes: defaultComponentThemes,
  });
  assert.deepEqual(appearance.schema.parse({ theme: "ledger", accent: "teal" }), {
    theme: "ledger",
    accent: "#65C9BA",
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
    formDestination: "send",
    paneLocation: "workspace",
    language: "ko",
    componentThemes: { summary: "inherit", charts: "ledger", data: "inherit", work: "soft", forms:"soft" },
  });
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

test("all 5 layout themes follow host Paseo accent color by default", () => {
  assert.deepEqual(themeIds, ["fieldwork", "ledger", "paseo", "editorial", "soft"]);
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
  assert.equal(resolve("DataView"),"ledger");
  assert.equal(resolve("Slider"),"editorial");
});

test("style navigation groups match the visible components, without layout primitives or aliases", () => {
  assert.deepEqual(componentGroups.layout,["Card","Tabs"]);
  assert.deepEqual(componentGroups.information,["Metric","Badge","Callout","Progress"]);
  assert.deepEqual(componentGroups.visualization,["Chart","Comparison","Diagram"]);
  assert.deepEqual(componentGroups.exploration,["Table","Timeline"]);
  assert.deepEqual(componentGroups.tasks,["Todo","Plan","Board","Kanban"]);
  assert.deepEqual(componentGroups.dates,["Calendar","Schedule"]);
  assert.deepEqual(componentGroups.input,["ChoiceForm","InputForm","Calculator"]);
  assert.equal(styledComponents.length,20);
  assert.equal(new Set(styledComponents).size,styledComponents.length);
});

test("resetting the 20 visible styles preserves legacy choices for the separate controls and data views", () => {
  const {componentThemes} = appearance.schema.parse({componentThemes:{
    summary:"soft", charts:"editorial", data:"ledger", work:"paseo", forms:"soft",
    byType:{Card:"ledger", Chart:"paseo", Table:"soft", Tabs:"editorial"},
  }});
  const reset = appearance.schema.parse({componentThemes:resetComponentThemes(componentThemes)}).componentThemes;
  for (const type of styledComponents) assert.equal(resolveComponentTheme(type,"fieldwork",reset),"fieldwork",type);
  assert.equal(resolveComponentTheme("Form","fieldwork",reset),"fieldwork");
  assert.equal(resolveComponentTheme("Plot","fieldwork",reset),"editorial");
  assert.equal(resolveComponentTheme("DataView","fieldwork",reset),"ledger");
  for (const type of ["TextInput","TextArea","NumberInput","DatePicker","Checkbox","Select","MultiSelect",
    "Slider","Button","QuickQuestions","GuidedChoice","WeightedChoice"]) {
    assert.equal(resolveComponentTheme(type,"fieldwork",reset),"soft",type);
  }
});

test("each component has a localized, self-contained preview with only that type at the top level", () => {
  for (const copy of [settingsCopy.en,settingsCopy.ko]) {
    const initial = {revision:1,changes:{}};
    for (const type of styledComponents) {
      assert.ok(copy.components[type]);
      const surface = buildPreview(copy,"preview",initial,type);
      const byId = new Map(surface.components.map(item=>[item.id,item]));
      const roots = byId.get("root")!.children!;
      assert.ok(roots.length>0,type);
      for (const id of roots) assert.equal(byId.get(id)?.type,type);
      for (const item of surface.components) {
        for (const id of item.children??[]) assert.ok(byId.has(id),type+" lacks "+id);
      }
    }
    const full = buildPreview(copy,"preview",initial);
    assert.ok(full.components.some(item=>item.type==="Tabs"));
    assert.ok(full.components.some(item=>item.type==="Table"));
    assert.ok(full.components.some(item=>item.type==="Metric"));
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
