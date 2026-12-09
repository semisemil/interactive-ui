import { defineSettings } from "@getpaseo/plugin";
import { z } from "zod";
import type { Colors } from "./design";

export const themeIds = ["fieldwork", "ledger", "paseo"] as const;
export type ThemeId = typeof themeIds[number];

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

export const appearance = defineSettings({
  id: "appearance",
  scope: "device",
  version: 1,
  schema: z.object({
    theme: z.enum(themeIds).default("fieldwork"),
    accent: accentSchema,
    paneLocation: z.enum(paneLocationIds).default("explorer"),
    language: z.enum(languageIds).default("paseo"),
  }),
});

export function resolveUiLanguage(setting: LanguageId, hostLocale?: string): UiLanguage {
  if (setting === "en" || setting === "ko") return setting;
  return hostLocale?.toLowerCase().startsWith("ko") ? "ko" : "en";
}

export function contrastForeground(hex: string): string {
  const rgb = hexToRgb(hex);
  if (!rgb) return "#FFFFFF";
  const linear = [rgb.r, rgb.g, rgb.b].map(channel => {
    const s = channel / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  const luminance = 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
  return luminance > 0.36 ? "#101418" : "#FFFFFF";
}

export function themeColors(base: Colors, theme: ThemeId, accent: AccentSetting = "paseo"): Colors {
  // Preserve host surfaces and readable text; follow host Paseo accent unless a custom color is chosen.
  if (accent === "paseo") return { ...base, styleId: theme };
  const normalized = parseColorInput(accent);
  if (!normalized) return { ...base, styleId: theme };
  return {
    ...base,
    styleId: theme,
    accent: normalized,
    accentForeground: contrastForeground(normalized),
  };
}
