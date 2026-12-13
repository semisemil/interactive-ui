import { defineSettings } from "@getpaseo/plugin";
import { z } from "zod";
import type { AccentPalette, Colors } from "./design";

export const themeIds = ["fieldwork", "ledger", "paseo", "editorial", "soft"] as const;
export type ThemeId = typeof themeIds[number];

// Navigation only. Moving a component between groups must never change its saved theme.
export const componentGroups = {
  layout: ["Card", "Tabs"],
  information: ["Metric", "Badge", "Callout", "Progress"],
  visualization: ["Chart", "Comparison", "Diagram"],
  exploration: ["Table", "Timeline"],
  tasks: ["Todo", "Plan", "Board", "Kanban"],
  dates: ["Calendar", "Schedule"],
  input: ["ChoiceForm", "InputForm", "Calculator"],
} as const;
export type ComponentGroup = keyof typeof componentGroups;
export type StyledComponent = typeof componentGroups[ComponentGroup][number];
export const styledComponents = Object.values(componentGroups).flat();
export const componentThemeIds = ["inherit", ...themeIds] as const;
export type ComponentThemeSetting = typeof componentThemeIds[number];

// Existing device settings are the fallback until a type is explicitly changed.
type LegacyFamily = "summary" | "charts" | "data" | "work" | "forms";
export type ComponentThemes = Record<LegacyFamily, ComponentThemeSetting> & {
  byType?: Partial<Record<StyledComponent, ComponentThemeSetting>>;
};

export const defaultComponentThemes: ComponentThemes = {
  summary: "inherit",
  charts: "inherit",
  data: "inherit",
  work: "inherit",
  forms: "inherit",
};

export function componentFamily(type: string): LegacyFamily {
  switch (type) {
    case "Chart":
    case "Plot":
    case "Comparison":
      return "charts";
    case "Table":
    case "DataView":
    case "Timeline":
    case "Board":
    case "Calendar":
    case "Diagram":
      return "data";
    case "Todo":
    case "Plan":
    case "Kanban":
    case "Schedule":
    case "Calculator":
      return "work";
    case "ChoiceForm":
    case "Form":
    case "InputForm":
    case "TextInput": case "TextArea": case "NumberInput": case "DatePicker":
    case "Checkbox": case "Select": case "MultiSelect": case "Slider": case "Button":
    case "QuickQuestions": case "GuidedChoice": case "WeightedChoice":
    case "Tabs":
      return "forms";
    default:
      return "summary";
  }
}

export function componentThemeSetting(type: string, overrides?: Partial<ComponentThemes>): ComponentThemeSetting {
  const key = type === "Form" ? "ChoiceForm" : type;
  return overrides?.byType?.[key as StyledComponent] ?? overrides?.[componentFamily(key)] ?? "inherit";
}

export function resolveComponentTheme(type: string, baseTheme: ThemeId, overrides?: Partial<ComponentThemes>): ThemeId {
  const pick = componentThemeSetting(type, overrides);
  return pick === "inherit" ? baseTheme : pick;
}

export function resetComponentThemes(themes: ComponentThemes): ComponentThemes {
  // Legacy choices still apply to controls outside the style picker.
  const byType: NonNullable<ComponentThemes["byType"]> = {};
  for (const type of styledComponents) {
    if (themes[componentFamily(type)] !== "inherit") byType[type] = "inherit";
  }
  return {...themes, byType};
}

export const paneLocationIds = ["explorer", "workspace"] as const;
export type PaneLocation = typeof paneLocationIds[number];

export const languageIds = ["paseo", "en", "ko"] as const;
export type LanguageId = typeof languageIds[number];
export type UiLanguage = "en" | "ko";

export type Rgb = { r: number; g: number; b: number };
export type AccentSetting = "paseo" | `#${string}`;

const HEX_COLOR = /^#[0-9A-F]{6}$/;

const legacyPresets: Record<string, `#${string}`> = {
  teal: "#65C9BA",
  blue: "#60A5FA",
  amber: "#F0B45A",
  rose: "#F28BA8",
};

export const accentPresets = [
  "#65C9BA", "#60A5FA", "#A78BFA", "#F28BA8", "#F0B45A", "#34D399",
] as const;

function clampByte(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)));
}

export function rgbToHex({ r, g, b }: Rgb): `#${string}` {
  const hex = [r, g, b]
    .map(v => clampByte(v).toString(16).padStart(2, "0"))
    .join("")
    .toUpperCase();
  return `#${hex}`;
}

export function hexToRgb(hex: string): Rgb | null {
  const normalized = parseColorInput(hex);
  if (!normalized) return null;
  return {
    r: parseInt(normalized.slice(1, 3), 16),
    g: parseInt(normalized.slice(3, 5), 16),
    b: parseInt(normalized.slice(5, 7), 16),
  };
}

export function parseColorInput(input: string): `#${string}` | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  const hexMatch = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(trimmed);
  if (hexMatch) {
    const digits = hexMatch[1];
    const full = digits.length === 3
      ? digits.split("").map(ch => ch + ch).join("")
      : digits;
    return `#${full.toUpperCase()}`;
  }

  const rgbMatch = /^(?:rgb\s*\(\s*)?(\d{1,3})\s*[\s,]\s*(\d{1,3})\s*[\s,]\s*(\d{1,3})\s*\)?$/i.exec(trimmed);
  if (rgbMatch) {
    const r = Number(rgbMatch[1]);
    const g = Number(rgbMatch[2]);
    const b = Number(rgbMatch[3]);
    if (r <= 255 && g <= 255 && b <= 255) return rgbToHex({ r, g, b });
  }

  return null;
}

function normalizeAccentSetting(value: unknown): unknown {
  if (typeof value !== "string") return value;
  const trimmed = value.trim();
  if (trimmed.toLowerCase() === "paseo") return "paseo";
  const legacy = legacyPresets[trimmed.toLowerCase()];
  if (legacy) return legacy;
  return parseColorInput(trimmed) ?? value;
}

const accentSchema = z.preprocess(
  normalizeAccentSetting,
  z.union([
    z.literal("paseo"),
    z.string().regex(HEX_COLOR) as z.ZodType<`#${string}`>,
  ]),
).default("paseo");

const themeSetting = z.enum(componentThemeIds);
const familyThemeSchema = themeSetting.default("inherit");
const componentThemesSchema = z.preprocess(value => {
  if(value && typeof value==="object" && !Array.isArray(value) && !("forms" in value)) {
    return {...value,forms:"work" in value?value.work:"inherit"};
  }
  return value;
},z.object({
  summary: familyThemeSchema,
  charts: familyThemeSchema,
  data: familyThemeSchema,
  work: familyThemeSchema,
  forms: familyThemeSchema,
  byType: z.partialRecord(z.enum(styledComponents), themeSetting).optional(),
})).default(defaultComponentThemes);

export const appearance = defineSettings({
  id: "appearance",
  scope: "device",
  version: 1,
  schema: z.object({
    theme: z.enum(themeIds).default("fieldwork"),
    accent: accentSchema,
    paneLocation: z.enum(paneLocationIds).default("explorer"),
    language: z.enum(languageIds).default("paseo"),
    formDestination: z.enum(["send", "composer"]).default("send"),
    componentThemes: componentThemesSchema,
  }),
});

export function resolveUiLanguage(setting: LanguageId, hostLocale?: string): UiLanguage {
  if (setting === "en" || setting === "ko") return setting;
  return hostLocale?.toLowerCase().startsWith("ko") ? "ko" : "en";
}

function luminance(rgb: Rgb): number {
  const [r, g, b] = [rgb.r, rgb.g, rgb.b].map(channel => {
    const s = channel / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: Rgb, b: Rgb): number {
  const x = luminance(a), y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

export function contrastForeground(hex: string): string {
  const rgb = hexToRgb(hex);
  if (!rgb) return "#FFFFFF";
  const dark = { r: 16, g: 20, b: 24 }, light = { r: 255, g: 255, b: 255 };
  return contrast(rgb, dark) >= contrast(rgb, light) ? "#101418" : "#FFFFFF";
}

export type Hsl = { h: number; s: number; l: number };

export function rgbToHsl({ r, g, b }: Rgb): Hsl {
  const [red, green, blue] = [r / 255, g / 255, b / 255];
  const max = Math.max(red, green, blue), min = Math.min(red, green, blue);
  const d = max - min, l = (max + min) / 2;
  if (d === 0) return { h: 0, s: 0, l };
  const s = d / (1 - Math.abs(2 * l - 1));
  const sector = max === red ? (green - blue) / d : max === green ? (blue - red) / d + 2 : (red - green) / d + 4;
  return { h: (sector * 60 + 360) % 360, s, l };
}

export function hslToRgb({ h, s, l }: Hsl): Rgb {
  const hue = ((h % 360) + 360) % 360 / 60;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(hue % 2 - 1));
  const m = l - c / 2;
  const [r, g, b] = hue < 1 ? [c, x, 0] : hue < 2 ? [x, c, 0] :
    hue < 3 ? [0, c, x] : hue < 4 ? [0, x, c] : hue < 5 ? [x, 0, c] : [c, 0, x];
  return { r: clampByte((r + m) * 255), g: clampByte((g + m) * 255), b: clampByte((b + m) * 255) };
}

function mix(base: Rgb, accent: Rgb, amount: number): string {
  return rgbToHex({
    r: base.r + (accent.r - base.r) * amount,
    g: base.g + (accent.g - base.g) * amount,
    b: base.b + (accent.b - base.b) * amount,
  });
}

/** Keep the chosen hue, adjusting lightness only until chart marks are readable. */
function readableColor(hsl: Hsl, surfaces: Rgb[]): Rgb {
  const score = (rgb: Rgb) => Math.min(...surfaces.map(surface => contrast(rgb, surface)));
  const black = { r: 0, g: 0, b: 0 }, white = { r: 255, g: 255, b: 255 };
  const direction = score(white) >= score(black) ? 1 : -1;
  let l = hsl.l;
  let best = hslToRgb(hsl);
  while (score(best) < 4.5 && l !== (direction === 1 ? 1 : 0)) {
    l = Math.max(0, Math.min(1, l + direction * 0.025));
    const candidate = hslToRgb({ ...hsl, l });
    if (score(candidate) >= score(best)) best = candidate;
  }
  // If two unusual host surfaces have different polarity, use the better endpoint.
  if (score(best) < 4.5) {
    const endpoint = direction === 1 ? white : black;
    if (score(endpoint) > score(best)) best = endpoint;
  }
  return best;
}

export function deriveAccentPalette(key: string, surface0: string, surface1: string): AccentPalette {
  const accent = hexToRgb(key) ?? { r: 101, g: 201, b: 186 };
  const background = hexToRgb(surface0) ?? hexToRgb(surface1) ?? { r: 20, g: 23, b: 26 };
  const raised = hexToRgb(surface1) ?? background;
  const hsl = rgbToHsl(accent);
  const dark = luminance(background) < 0.18;
  const surfaces = [background, raised];
  const neutral = hsl.s < 0.04;
  const hue = neutral ? 210 : hsl.h;
  const saturation = neutral ? 0.13 : Math.max(0.28, Math.min(0.68, hsl.s * 0.85));
  const lightness = dark ? Math.max(0.53, Math.min(0.68, hsl.l)) : Math.max(0.32, Math.min(0.46, hsl.l));
  const first = readableColor(hsl, surfaces);
  const related = (offset: number, shift: number) => rgbToHex(readableColor({
    h: hue + offset, s: saturation, l: Math.max(0.12, Math.min(0.86, lightness + shift)),
  }, surfaces));
  const series: AccentPalette["series"] = [
    rgbToHex(first), related(100, 0.04), related(-90, -0.025), related(165, -0.04), related(45, 0.025),
  ];
  return {
    accentSoft: mix(raised, first, dark ? 0.13 : 0.085),
    accentBorder: mix(raised, first, dark ? 0.42 : 0.36),
    accentSecondary: series[1],
    series,
  };
}

export function themeColors(base: Colors, theme: ThemeId, accent: AccentSetting = "paseo"): Colors & AccentPalette {
  // Preserve the original host/user key color and its foreground. Only derived marks are contrast-adjusted.
  const normalized = accent === "paseo" ? null : parseColorInput(accent);
  const key = normalized ?? base.accent;
  const palette = deriveAccentPalette(key, base.surface0, base.surface1);
  const background = hexToRgb(base.surface1);
  const text = hexToRgb(base.foreground);
  const ink = hexToRgb(palette.series[0])!;
  const highlight = text ? mix(ink,text,0.32) : palette.series[0];
  const wash = (offset:number) => {
    if (!background) return base.surface2;
    const hsl = rgbToHsl(ink);
    return mix(background, hslToRgb({h:hsl.h+offset,s:Math.max(0.48,hsl.s),l:0.65}),luminance(background)<0.18?0.24:0.18);
  };
  const primarySoft = theme==="soft" ? wash(-50) : undefined;
  const secondarySoft = theme==="soft" ? wash(105) : undefined;
  const surfaces = [base.surface0,base.surface1,primarySoft,secondarySoft,palette.accentSoft]
    .map(color=>color ? hexToRgb(color) : null).filter((color): color is Rgb => color !== null);
  const muted = background && text ? mix(background,text,0.72) : base.foregroundMuted;
  const mutedRgb = hexToRgb(muted);
  return {
    ...base,
    styleId: theme,
    accent: key,
    accentForeground: normalized ? contrastForeground(normalized) : base.accentForeground,
    ...palette,
    highlight, primarySoft, secondarySoft,
    accentInk: surfaces.length ? rgbToHex(readableColor(rgbToHsl(ink),surfaces)) : palette.series[0],
    foregroundMuted: theme==="paseo" || !mutedRgb || !surfaces.length ? base.foregroundMuted
      : rgbToHex(readableColor(rgbToHsl(mutedRgb),surfaces)),
  };
}
