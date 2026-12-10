import assert from "node:assert/strict";
import test from "node:test";
import type { Colors } from "../client/design.ts";
import {
  appearance,
  componentFamily,
  contrastForeground,
  defaultComponentThemes,
  deriveAccentPalette,
  hexToRgb,
  parseColorInput,
  resolveComponentTheme,
  resolveUiLanguage,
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
