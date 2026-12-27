import { componentName, type RenderNode } from "../shared/answer-tree.ts";
import { defineSettings } from "@getpaseo/plugin";
import { z } from "zod";
import type { Colors } from "./design.ts";
import { componentSizeIds, themeIds, type ComponentSize, type ThemeId } from "../shared/themes.ts";
import { parseColorInput } from "./palette.ts";

export { themeIds, type ThemeId };
export {
  accentPresets, chromeColors, contrastForeground, deriveAccentPalette, hexToRgb, hslToRgb, parseColorInput, rgbToHex, rgbToHsl,
  themeColors, type AccentSetting, type SecondaryAccentSetting, type Rgb, type Hsl,
} from "./palette.ts";

// Navigation only. Moving a component between groups must never change its saved theme.
export const componentGroups = {
  layout: ["Card", "Tabs"],
  information: ["Metric"],
  visualization: ["Chart", "Diagram"],
  exploration: ["Table"],
  tasks: ["Kanban"],
  input: ["GuidedChoice", "InputForm"],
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
    case "Sample": case "Details": case "Steps": return "Card";
    case "Image": case "Drawing": case "Swatch": case "Track": case "Scene": case "Play": case "Plot": return "Chart";
    case "DataView": return "Table";
    case "TextInput": case "TextArea": case "NumberInput": case "DatePicker":
    case "Checkbox": case "Select": case "MultiSelect": case "Grid": case "Slider": case "Button":
      return "InputForm";
    default: return type;
  }
}

export function nodeStyleKey(node: RenderNode): string {
  return node.styleRole ?? componentName(node.tag);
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
      return "charts";
    case "Table":
    case "Diagram":
      return "data";
    case "Todo":
    case "Plan":
    case "Kanban":
    case "Schedule":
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

const HEX_COLOR = /^#[0-9A-F]{6}$/;

const legacyPresets: Record<string, `#${string}`> = {
  teal: "#65C9BA",
  blue: "#60A5FA",
  amber: "#F0B45A",
  rose: "#F28BA8",
};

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
// Discard obsolete style keys without dropping other appearance preferences.
function activeStyles(input:unknown){
  if(!input || typeof input!=="object" || Array.isArray(input))return input;
  const {Calculator,Comparison,Badge,Callout,Progress,Timeline,Board,Calendar,Todo,Plan,Schedule,ChoiceForm,Form,QuickQuestions,WeightedChoice,...current}=input as Record<string,unknown>;
  return current;
}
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
  byType: z.preprocess(activeStyles,z.partialRecord(z.enum(styledComponents), themeSetting)).optional(),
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
    componentSizes: z.preprocess(activeStyles,z.partialRecord(z.enum(styledComponents),z.enum(componentSizeIds))).optional(),
  }),
});

export function resolveUiLanguage(setting: LanguageId, hostLocale?: string): UiLanguage {
  if (setting === "en" || setting === "ko") return setting;
  return hostLocale?.toLowerCase().startsWith("ko") ? "ko" : "en";
}
