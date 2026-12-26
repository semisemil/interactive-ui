import type { ThemeId } from "../shared/themes.ts";
import type { AccentPalette, Colors } from "./design.ts";

export type Rgb = { r: number; g: number; b: number };
export type AccentSetting = "paseo" | `#${string}`;
export type SecondaryAccentSetting = "auto" | `#${string}`;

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

export function luminance(rgb: Rgb): number {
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
  const distance = ({ r, g, b }: Rgb) => Math.min(...chosen.map(c => Math.hypot(r - c.r, g - c.g, b - c.b)));
  function place(source: Rgb, custom = false) {
    const hsl = rgbToHsl(source);
    let best = readableColor(hsl, score);
    const lightness = rgbToHsl(best).l;
    let separation = distance(best);
    // For a duplicate user swatch try shades of the same hue, including
    // achromatic shades. For derived marks we can also rotate the hue.
    for (const delta of [0.14, -0.14, 0.28, -0.28, 0.5, -0.5]) {
      if (separation >= minimumSeparation) break;
      const shade = hslToRgb({ ...hsl, l: Math.max(0, Math.min(1, lightness + delta)) });
      const d = distance(shade);
      if (d > separation && score(shade) >= 4.5) { best = shade; separation = d; }
    }
    if (!custom) {
      for (let offset = 45; separation < minimumSeparation && offset < 360; offset += 45) {
        const mark = readableColor({ ...hsl, h: hsl.h + offset, s: Math.max(0.5, hsl.s) }, score);
        const d = distance(mark);
        if (d > separation) { best = mark; separation = d; }
      }
    }
    chosen.push(best);
    return rgbToHex(best);
  }
  return [series[0], place(secondary, true), place(hexToRgb(series[2])!), place(hexToRgb(series[3])!), place(hexToRgb(series[4])!)];
}

// A raised surface can leave just a few near-white or near-black shades
// above AA. Reserve all existing distinct marks, replacing only duplicates.
function resolveSeries(generated: AccentPalette["series"], custom: Rgb | null, score: (rgb: Rgb) => number): AccentPalette["series"] {
  const series = custom ? customSeries(generated, custom, score) : generated;
  if (new Set(series).size === series.length) return series;
  const reserved = [...new Set(series)].map(hex => hexToRgb(hex)!);
  function unique(index: number) {
    if (series.indexOf(series[index]) === index) return series[index];
    let best: Rgb | undefined;
    let bestScore = -1, bestDistance = -1;
    function consider(rgb: Rgb) {
      const distance = Math.min(...reserved.map(c => Math.hypot(rgb.r - c.r, rgb.g - c.g, rgb.b - c.b)));
      if (!distance) return;
      const contrast = score(rgb);
      // Prefer separation among AA marks. If no unused shade meets AA
      // on conflicting surfaces, retain the highest minimum contrast.
      if (contrast >= 4.5 ? bestScore < 4.5 || distance > bestDistance : contrast > bestScore) {
        best = rgb;
        bestScore = contrast;
        bestDistance = distance;
      }
    }
    for (let v = 0; v <= 255; v++) consider({ r: v, g: v, b: v });
    const neutral = index === 1 && custom && custom.r === custom.g && custom.g === custom.b;
    if (!neutral || bestScore < 4.5) {
      for (let h = 0; h < 360; h += 30) for (const s of [0.5, 1]) {
        // Half-byte steps also reach colors one channel away from white or black.
        for (const step of [1, 2, 4, 8, 16, 32, 64, 128, 192, 255]) {
          consider(hslToRgb({ h, s, l: step / 510 }));
          consider(hslToRgb({ h, s, l: 1 - step / 510 }));
        }
      }
    }
    // At most four marks are reserved; at least one gray is always unused.
    reserved.push(best!);
    return rgbToHex(best!);
  }
  return [series[0], unique(1), unique(2), unique(3), unique(4)];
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
  const custom = secondary === "auto" ? null : hexToRgb(secondary);
  const series = resolveSeries(generated, custom, score);
  return cacheColorValue(palettes, cacheKey, {
    accentSoft: mix(raised, first, dark ? 0.13 : 0.085),
    accentBorder: mix(raised, first, dark ? 0.42 : 0.36),
    accentSecondary: series[1],
    series,
  });
}

export function chromeColors(base: Colors, saved?: { theme: ThemeId; accent: AccentSetting; secondaryAccent?: SecondaryAccentSetting }, override?: ThemeId, secondary = saved?.secondaryAccent) {
  return themeColors(base, override ?? saved?.theme ?? "fieldwork", saved?.accent, secondary);
}

function washLight(ink: Rgb) {
  const { h, s } = rgbToHsl(ink);
  return hslToRgb({ h: h > 200 ? h - 40 : h + 40, s, l: 0.64 });
}

// Keep both ends of a luminous action at least as legible as its solid accent.
function actionLights(accent: Rgb, label: Rgb, light: Rgb): [string, string] {
  const darkText = luminance(label) < luminance(accent);
  const channel = darkText ? Math.max : Math.min;
  return [darkText ? "#FFFFFF" : "#000000", rgbToHex({
    r: channel(accent.r, light.r), g: channel(accent.g, light.g), b: channel(accent.b, light.b),
  })];
}

// Let the backdrop through only if even its worst extreme keeps the label legible.
export function glassActionFill(c: Colors) {
  const accent=hexToRgb(c.accent), ink=hexToRgb(c.accentForeground);
  if (!c.webMaterial || !accent || !ink) return c.accent;
  const worst=luminance(ink)>luminance(accent) ? 255 : 0;
  const blended=mix(accent,{r:worst,g:worst,b:worst},25/255);
  return contrast(ink,hexToRgb(blended)!)>=4.5 ? rgbToHex(accent)+"E6" : c.accent;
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
  const highlight = text ? mix(ink, text, 0.32) : palette.series[0];
  const custom = secondary === "auto" ? null : hexToRgb(secondary);
  const wash = (offset: number, source?: Rgb) => {
    if (!background) return base.surface2;
    const hsl = rgbToHsl(source ?? ink);
    const tint = hslToRgb({ h: hsl.h + offset, s: source ? hsl.s : Math.max(0.48, hsl.s), l: 0.65 });
    return mix(background, tint, luminance(background) < 0.18 ? 0.20 : 0.18);
  };
  // Mixed component styles can put a Paseo label on a Soft parent. Use one
  // contrast envelope so series and semantic colors stay stable across styles.
  const primary = wash(-50);
  let secondaryWash = wash(105);
  const surfaces = [base.surface0, base.surface1, base.surface2, primary, secondaryWash, palette.accentSoft]
    .map(color => color ? hexToRgb(color) : null).filter((color): color is Rgb => color !== null);
  if (custom && background) {
    // A different secondary must not recolor primary labels or chart marks.
    // Reduce the new panel's tint instead, retaining the original AA floor.
    const primaryInk = readableColor(rgbToHsl(ink), contrastAgainst(surfaces));
    const tinted = hexToRgb(wash(0, custom))!;
    let panel = tinted;
    for (let step = 9; step >= 0 && contrast(panel, primaryInk) < 4.5; step--) {
      panel = hexToRgb(mix(background, tinted, step / 10))!;
    }
    secondaryWash = rgbToHex(panel);
    surfaces.push(panel);
  }
  const score = contrastAgainst(surfaces);
  const readable = (color: string) => {
    const rgb = hexToRgb(color);
    if (!rgb || score(rgb) >= 4.5) return color;
    return rgbToHex(readableColor(rgbToHsl(rgb), score));
  };
  const material = theme === "glass" || theme === "aurora";
  const desktop = theme === "win95" || theme === "winxp";
  const muted = theme !== "paseo" && background && text ? mix(background, text, material || desktop ? 0.87 : 0.72) : base.foregroundMuted;
  const [first, second, third, fourth, fifth] = palette.series.map(readable);
  const adjusted: AccentPalette["series"] = [first, second, third, fourth, fifth];
  const series = resolveSeries(adjusted, custom, score);
  const keyRgb = hexToRgb(key), hostInk = hexToRgb(base.accentForeground);
  const accentForeground = normalized || (keyRgb && hostInk && contrast(keyRgb, hostInk) < 4.5)
    ? contrastForeground(key) : base.accentForeground;
  const light = material ? custom ?? washLight(ink) : undefined;
  return cacheColorValue(cache, cacheKey, {
    ...base,
    styleId: theme,
    ...(material || desktop ? { dark: !!background && luminance(background) < 0.18 } : {}),
    // Decorative light uses an adjacent hue, not the contrasting second data series.
    ...(light ? { materialLight: rgbToHex(light) } : {}),
    ...(material && keyRgb && light ? {
      actionLights: actionLights(keyRgb, hexToRgb(accentForeground) ?? text ?? ink, light),
    } : {}),
    accent: key,
    accentForeground,
    ...palette,
    highlight,
    primarySoft: theme === "soft" || material ? primary : undefined,
    secondarySoft: theme === "soft" || material ? secondaryWash : undefined,
    border: theme === "studio" && background && text ? mix(background, text, 0.13) : base.border,
    series, accentInk: series[0], accentSecondary: series[1],
    foreground: readable(base.foreground),
    foregroundMuted: readable(muted),
    statusSuccess: readable(base.statusSuccess),
    statusWarning: readable(base.statusWarning),
    statusDanger: readable(base.statusDanger),
  });
}
