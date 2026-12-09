import assert from "node:assert/strict";
import test from "node:test";
import type { Colors } from "../client/design.ts";
import {
  appearance,
  contrastForeground,
  hexToRgb,
  parseColorInput,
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
    paneLocation: "explorer",
    language: "paseo",
  });
  assert.deepEqual(appearance.schema.parse({ theme: "ledger", accent: "teal" }), {
    theme: "ledger",
    accent: "#65C9BA",
    paneLocation: "explorer",
    language: "paseo",
  });
  assert.deepEqual(appearance.schema.parse({ theme: "paseo", accent: "rgb(101, 201, 186)", paneLocation: "workspace", language: "ko" }), {
    theme: "paseo",
    accent: "#65C9BA",
    paneLocation: "workspace",
    language: "ko",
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

test("all layout themes follow host Paseo accent color by default", () => {
  const host = hostColors("#14171A", "#22C55E", "#052E16");
  for (const theme of themeIds) {
    const resolved = themeColors(host, theme);
    assert.equal(resolved.styleId, theme);
    assert.equal(resolved.accent, "#22C55E");
    assert.equal(resolved.accentForeground, "#052E16");
  }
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
