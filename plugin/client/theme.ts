import { defineSettings } from "@getpaseo/plugin";
import { z } from "zod";
import { componentSizeIds, type ComponentSize, type AccentPalette, type Colors } from "./design.ts";
import { themeIds, type ThemeId } from "../shared/themes.ts";
export { themeIds, type ThemeId };

// Navigation only. Moving a component between groups must never change its saved theme.
export const componentGroups = {
  layout: ["Card", "Tabs"],
  information: ["Metric", "Badge", "Callout", "Progress"],
  visualization: ["Chart", "Comparison", "Diagram"],
  exploration: ["Table", "Timeline"],
  tasks: ["Todo", "Plan", "Board", "Kanban"],
  dates: ["Calendar", "Schedule"],
  input: ["GuidedChoice", "WeightedChoice", "QuickQuestions", "ChoiceForm", "InputForm", "Calculator"],
} as const;
export type ComponentGroup = keyof typeof componentGroups;
export type StyledComponent = typeof componentGroups[ComponentGroup][number];
export type ComponentSizes = Partial<Record<StyledComponent, ComponentSize>>;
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

// Standalone controls share the same style as their embedded form equivalents.
function styleKey(type: string): string {
  switch (type) {
    case "Form": return "ChoiceForm";
    case "Plot": return "Chart";
    case "DataView": return "Table";
    case "TextInput": case "TextArea": case "NumberInput": case "DatePicker":
    case "Checkbox": case "Select": case "MultiSelect": case "Slider": case "Button":
      return "InputForm";
    default: return type;
  }
}

export function componentSizeSetting(type: string, sizes?: ComponentSizes): ComponentSize {
  return sizes?.[styleKey(type) as StyledComponent] ?? "normal";
}

export function resolveComponentSize(type: string, sizes?: ComponentSizes): ComponentSize {
  return componentSizeSetting(type,sizes);
}

export function withComponentSize(colors: Colors, size: ComponentSize): Colors {
  return size==="normal" && !colors.size ? colors : {...colors,size};
}

export function updateComponentSize(sizes: ComponentSizes | undefined, type: StyledComponent, size: ComponentSize): ComponentSizes | undefined {
  const next = {...sizes};
  if (size==="normal") delete next[type];
  else next[type]=size;
  return Object.keys(next).length ? next : undefined;
}

export function componentFamily(type: string): LegacyFamily {
  switch (styleKey(type)) {
    case "Chart":
    case "Comparison":
      return "charts";
    case "Table":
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
    case "InputForm":
    case "QuickQuestions": case "GuidedChoice": case "WeightedChoice":
    case "Tabs":
      return "forms";
    default:
      return "summary";
  }
}

export function componentThemeSetting(type: string, overrides?: Partial<ComponentThemes>): ComponentThemeSetting {
  if (type === "Text" || type === "Column" || type === "Row") return "inherit";
  const family = componentFamily(type);
  return overrides?.byType?.[styleKey(type) as StyledComponent] ?? overrides?.[family]
    ?? (family === "forms" ? overrides?.work : undefined) ?? "inherit";
}

export function resolveComponentTheme(type: string, baseTheme: ThemeId, overrides?: Partial<ComponentThemes>): ThemeId {
  const pick = componentThemeSetting(type, overrides);
  return pick === "inherit" ? baseTheme : pick;
}

export function hasComponentOverrides({byType, ...families}: ComponentThemes, sizes?: ComponentSizes): boolean {
  return [...Object.values(families), ...Object.values(byType ?? {})].some(value => value && value !== "inherit")
    || Object.values(sizes ?? {}).some(value => value && value !== "normal");
}

export function resetComponentThemes(_themes: ComponentThemes): ComponentThemes {
  return {...defaultComponentThemes, byType:{}};
}

export function resetComponentStyles(themes: ComponentThemes) {
  return {componentThemes:resetComponentThemes(themes),componentSizes:undefined};
}

export const paneLocationIds = ["explorer", "workspace"] as const;
export type PaneLocation = typeof paneLocationIds[number];

export const languageIds = ["paseo", "en", "ko"] as const;
export type LanguageId = typeof languageIds[number];
export type UiLanguage = "en" | "ko";

export type Rgb = { r: number; g: number; b: number };
export type AccentSetting = "paseo" | `#${string}`;
export type SecondaryAccentSetting = "auto" | `#${string}`;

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

const secondaryAccentSchema = z.preprocess(value => {
  if (typeof value !== "string") return value;
  const trimmed = value.trim();
  return trimmed.toLowerCase() === "auto" ? "auto" : parseColorInput(trimmed) ?? value;
}, z.union([z.literal("auto"), z.string().regex(HEX_COLOR) as z.ZodType<`#${string}`>])).default("auto");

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
    secondaryAccent: secondaryAccentSchema,
    paneLocation: z.enum(paneLocationIds).default("explorer"),
    language: z.enum(languageIds).default("paseo"),
    formDestination: z.enum(["send", "composer"]).default("send"),
    componentThemes: componentThemesSchema,
    componentSizes: z.partialRecord(z.enum(styledComponents),z.enum(componentSizeIds)).optional(),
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

function contrastRatio(x: number, y: number): number {
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

function contrast(a: Rgb, b: Rgb): number {
  return contrastRatio(luminance(a), luminance(b));
}

// Reuse surface luminance while trying multiple shades of each palette color.
function contrastAgainst(surfaces: Rgb[]) {
  const levels = surfaces.map(luminance);
  return (rgb: Rgb) => {
    const value = luminance(rgb);
    return Math.min(...levels.map(level => contrastRatio(value, level)));
  };
}

export function contrastForeground(hex: string): string {
  const rgb = hexToRgb(hex);
  if (!rgb) return "#FFFFFF";
  const dark = { r: 16, g: 20, b: 24 }, light = { r: 255, g: 255, b: 255 };
  if (contrast(rgb, dark) >= 4.5) return "#101418";
  return contrast(rgb, light) >= 4.5 ? "#FFFFFF" : "#000000";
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
function readableColor(hsl: Hsl, score: (color: Rgb) => number): Rgb {
  let best = hslToRgb(hsl);
  let bestScore = score(best);
  if (bestScore >= 4.5) return best;
  const black = { r: 0, g: 0, b: 0 }, white = { r: 255, g: 255, b: 255 };
  const direction = score(white) >= score(black) ? 1 : -1;
  let l = hsl.l;
  while (bestScore < 4.5 && l !== (direction === 1 ? 1 : 0)) {
    l = Math.max(0, Math.min(1, l + direction * 0.025));
    const candidate = hslToRgb({ ...hsl, l });
    const candidateScore = score(candidate);
    if (candidateScore >= bestScore) {
      best = candidate;
      bestScore = candidateScore;
    }
  }
  return best;
}

// Resolve collisions *after* contrast correction. Reserve the primary, then
// the user's secondary, before fitting the three generated chart colors.
function customSeries(series: AccentPalette["series"], secondary: Rgb, score: (rgb: Rgb) => number): AccentPalette["series"] {
  const chosen = [hexToRgb(series[0])!];
  const minimumSeparation = 55;
  const distance = ({r,g,b}:Rgb) => Math.min(...chosen.map(c => Math.hypot(r-c.r,g-c.g,b-c.b)));
  function place(source:Rgb, custom=false) {
    const hsl = rgbToHsl(source);
    let best = readableColor(hsl,score);
    const lightness = rgbToHsl(best).l;
    let separation = distance(best);
    // For a duplicate user swatch try shades of the same hue, including
    // achromatic shades. For derived marks we can also rotate the hue.
    for (const delta of [0.14,-0.14,0.28,-0.28,0.5,-0.5]) {
      if (separation >= minimumSeparation) break;
      const shade = hslToRgb({...hsl,l:Math.max(0,Math.min(1,lightness+delta))});
      const d = distance(shade);
      if (d > separation && score(shade)>=4.5) { best=shade; separation=d; }
    }
    if (!custom) {
      for (let offset=45; separation<minimumSeparation && offset<360; offset+=45) {
        const mark = readableColor({...hsl,h:hsl.h+offset,s:Math.max(0.5,hsl.s)},score);
        const d = distance(mark);
        if (d > separation) { best=mark; separation=d; }
      }
    }
    chosen.push(best);
    return rgbToHex(best);
  }
  return [series[0],place(secondary,true),place(hexToRgb(series[2])!),place(hexToRgb(series[3])!),place(hexToRgb(series[4])!)];
}

// A raised surface can leave just a few near-white or near-black shades
// above AA. Reserve all existing distinct marks, replacing only duplicates.
function resolveSeries(generated: AccentPalette["series"], custom: Rgb|null, score: (rgb: Rgb) => number): AccentPalette["series"] {
  const series = custom ? customSeries(generated,custom,score) : generated;
  if (new Set(series).size === series.length) return series;
  const reserved = [...new Set(series)].map(hex=>hexToRgb(hex)!);
  function unique(index:number) {
    if (series.indexOf(series[index])===index) return series[index];
    let best: Rgb | undefined;
    let bestScore = -1, bestDistance = -1;
    function consider(rgb:Rgb) {
      const distance = Math.min(...reserved.map(c=>Math.hypot(rgb.r-c.r,rgb.g-c.g,rgb.b-c.b)));
      if (!distance) return;
      const contrast = score(rgb);
      // Prefer separation among AA marks. If no unused shade meets AA
      // on conflicting surfaces, retain the highest minimum contrast.
      if (contrast>=4.5 ? bestScore<4.5 || distance>bestDistance : contrast>bestScore) {
        best = rgb;
        bestScore = contrast;
        bestDistance = distance;
      }
    }
    for (let v=0;v<=255;v++) consider({r:v,g:v,b:v});
    const neutral = index===1 && custom && custom.r===custom.g && custom.g===custom.b;
    if (!neutral || bestScore<4.5) {
      for (let h=0;h<360;h+=30) for (const s of [0.5,1]) {
        // Half-byte steps also reach colors one channel away from white or black.
        for (const step of [1,2,4,8,16,32,64,128,192,255]) {
          consider(hslToRgb({h,s,l:step/510}));
          consider(hslToRgb({h,s,l:1-step/510}));
        }
      }
    }
    // At most four marks are reserved; at least one gray is always unused.
    reserved.push(best!);
    return rgbToHex(best!);
  }
  return [series[0],unique(1),unique(2),unique(3),unique(4)];
}

const palettes = new Map<string, AccentPalette>();
const themeCache = new WeakMap<Colors, Map<string, Colors & AccentPalette>>();

function cacheColorValue<T>(cache: Map<string, T>, key: string, value: T): T {
  if (cache.size >= 32) cache.delete(cache.keys().next().value!);
  cache.set(key, value);
  return value;
}

export function deriveAccentPalette(key: string, surface0: string, surface1: string, secondary: SecondaryAccentSetting = "auto"): AccentPalette {
  const cacheKey = JSON.stringify([key, surface0, surface1, secondary]);
  const cached = palettes.get(cacheKey);
  if (cached) return cached;
  const accent = hexToRgb(key) ?? { r: 101, g: 201, b: 186 };
  const background = hexToRgb(surface0) ?? hexToRgb(surface1) ?? { r: 20, g: 23, b: 26 };
  const raised = hexToRgb(surface1) ?? background;
  const hsl = rgbToHsl(accent);
  const dark = luminance(background) < 0.18;
  const score = contrastAgainst([background, raised]);
  const neutral = hsl.s < 0.04;
  const hue = neutral ? 210 : hsl.h;
  const saturation = neutral ? 0.13 : Math.max(0.28, Math.min(0.68, hsl.s * 0.85));
  const lightness = dark ? Math.max(0.53, Math.min(0.68, hsl.l)) : Math.max(0.32, Math.min(0.46, hsl.l));
  const first = readableColor(hsl, score);
  const related = (offset: number, shift: number) => rgbToHex(readableColor({
    h: hue + offset, s: saturation, l: Math.max(0.12, Math.min(0.86, lightness + shift)),
  }, score));
  const generated: AccentPalette["series"] = [
    rgbToHex(first), related(100, 0.04), related(-90, -0.025), related(165, -0.04), related(45, 0.025),
  ];
  const custom = secondary==="auto" ? null : hexToRgb(secondary);
  const series = resolveSeries(generated,custom,score);
  return cacheColorValue(palettes, cacheKey, {
    accentSoft: mix(raised, first, dark ? 0.13 : 0.085),
    accentBorder: mix(raised, first, dark ? 0.42 : 0.36),
    accentSecondary: series[1],
    series,
  });
}

export function chromeColors(base: Colors, saved?: {theme: ThemeId; accent: AccentSetting; secondaryAccent?: SecondaryAccentSetting}, override?: ThemeId, secondary = saved?.secondaryAccent) {
  return themeColors(base, override ?? saved?.theme ?? "fieldwork", saved?.accent, secondary);
}

function washLight(ink: Rgb) {
  const {h,s} = rgbToHsl(ink);
  return hslToRgb({h: h > 200 ? h - 40 : h + 40, s, l: 0.64});
}

// Keep both ends of the Aurora action at least as legible as its solid accent.
function actionLights(accent: Rgb, label: Rgb, light: Rgb): [string,string] {
  const darkText = luminance(label) < luminance(accent);
  const channel = darkText ? Math.max : Math.min;
  return [darkText ? "#FFFFFF" : "#000000", rgbToHex({
    r: channel(accent.r,light.r), g: channel(accent.g,light.g), b: channel(accent.b,light.b),
  })];
}

export function themeColors(base: Colors, theme: ThemeId, accent: AccentSetting = "paseo", secondary: SecondaryAccentSetting = "auto"): Colors & AccentPalette {
  let cache = themeCache.get(base);
  if (!cache) {
    cache = new Map();
    themeCache.set(base, cache);
  }
  const cacheKey = JSON.stringify([theme, accent, secondary]);
  const cached = cache.get(cacheKey);
  if (cached) return cached;
  // Keep the chosen key intact. Adjust text and marks, never the user's swatch.
  const normalized = accent === "paseo" ? null : parseColorInput(accent);
  const key = normalized ?? base.accent;
  const palette = deriveAccentPalette(key, base.surface0, base.surface1);
  const background = hexToRgb(base.surface1);
  const text = hexToRgb(base.foreground);
  const ink = hexToRgb(palette.series[0])!;
  const highlight = text ? mix(ink,text,0.32) : palette.series[0];
  const custom = secondary==="auto" ? null : hexToRgb(secondary);
  const wash = (offset:number, source?:Rgb) => {
    if (!background) return base.surface2;
    const hsl = rgbToHsl(source??ink);
    const tint = hslToRgb({h:hsl.h+offset,s:source?hsl.s:Math.max(0.48,hsl.s),l:0.65});
    return mix(background,tint,luminance(background)<0.18?0.20:0.18);
  };
  // Mixed component styles can put a Paseo label on a Soft parent. Use one
  // contrast envelope so series and semantic colors stay stable across styles.
  const primary = wash(-50);
  let secondaryWash = wash(105);
  const surfaces = [base.surface0,base.surface1,base.surface2,primary,secondaryWash,palette.accentSoft]
    .map(color=>color ? hexToRgb(color) : null).filter((color): color is Rgb => color !== null);
  if (custom && background) {
    // A different secondary must not recolor primary labels or chart marks.
    // Reduce the new panel's tint instead, retaining the original AA floor.
    const primaryInk = readableColor(rgbToHsl(ink),contrastAgainst(surfaces));
    const tinted = hexToRgb(wash(0,custom))!;
    let panel = tinted;
    for (let step=9; step>=0 && contrast(panel,primaryInk)<4.5; step--) {
      panel = hexToRgb(mix(background,tinted,step/10))!;
    }
    secondaryWash = rgbToHex(panel);
    surfaces.push(panel);
  }
  const score = contrastAgainst(surfaces);
  const readable = (color:string) => {
    const rgb = hexToRgb(color);
    if (!rgb || score(rgb)>=4.5) return color;
    return rgbToHex(readableColor(rgbToHsl(rgb),score));
  };
  const material = theme==="glass" || theme==="aurora";
  const desktop = theme==="win95" || theme==="winxp";
  const muted = theme!=="paseo" && background && text ? mix(background,text,material || desktop ? 0.87 : 0.72) : base.foregroundMuted;
  const [first, second, third, fourth, fifth] = palette.series.map(readable);
  const adjusted: AccentPalette["series"] = [first, second, third, fourth, fifth];
  const series = resolveSeries(adjusted,custom,score);
  const keyRgb = hexToRgb(key), hostInk = hexToRgb(base.accentForeground);
  const accentForeground = normalized || (keyRgb && hostInk && contrast(keyRgb,hostInk)<4.5)
    ? contrastForeground(key) : base.accentForeground;
  const light = material ? custom ?? washLight(ink) : undefined;
  return cacheColorValue(cache, cacheKey, {
    ...base,
    styleId: theme,
    ...(material || desktop ? { dark: !!background && luminance(background)<0.18 } : {}),
    // Decorative light uses an adjacent hue, not the contrasting second data series.
    ...(light ? { materialLight: rgbToHex(light) } : {}),
    ...(theme==="aurora" && keyRgb && light ? {
      actionLights: actionLights(keyRgb,hexToRgb(accentForeground) ?? text ?? ink,light),
    } : {}),
    accent: key,
    accentForeground,
    ...palette,
    highlight,
    primarySoft: theme==="soft" || material ? primary : undefined,
    secondarySoft: theme==="soft" || material ? secondaryWash : undefined,
    border: theme==="studio" && background && text ? mix(background,text,0.13) : base.border,
    series, accentInk: series[0], accentSecondary: series[1],
    foreground: readable(base.foreground),
    foregroundMuted: readable(muted),
    statusSuccess: readable(base.statusSuccess),
    statusWarning: readable(base.statusWarning),
    statusDanger: readable(base.statusDanger),
  });
}
