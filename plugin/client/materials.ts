import { isDesktop, desktopFill } from "./desktop.ts";
import type { ViewStyle } from "react-native";
import type { Colors } from "./design.ts";
import type { StyledComponent } from "./theme.ts";

export function hasMaterial(c: Colors) {
  return c.styleId === "glass" || c.styleId === "aurora";
}

// Paint a component once. Collections with styled items use those instead of
// another enclosing panel. Layout-only nodes (Column/Row) never get painted.
const placement = {
  Card:"section", Tabs:"items", Metric:"items", Badge:"items", Callout:"items", Progress:"section",
  Chart:"section", Comparison:"section", Diagram:"section", Table:"section", Timeline:"section",
  Todo:"section", Plan:"items", Board:"items", Kanban:"items", Calendar:"section", Schedule:"section",
  GuidedChoice:"items", WeightedChoice:"items", QuickQuestions:"items", ChoiceForm:"items",
  InputForm:"section", Calculator:"items",
} satisfies Record<StyledComponent, "section" | "items">;

export function materialSection(type: string) {
  return type==="Plot" || type==="DataView" || placement[type as StyledComponent]==="section";
}

type WebFinish = ViewStyle & { backgroundImage?: string; backdropFilter?: string };

// Glass tuner v1. Its sliders scale the original CSS alpha values, not the
// opacity of the whole element (text and icons must stay fully opaque).
const glassPresets = {
  light: { strength: 85, reflection: 24, edge: 99, border: 100, tint: 90, shadow: 159, opacity: 47, blur: 2, saturation: 125 },
  dark: { strength: 100, reflection: 40, edge: 31, border: 50, tint: 100, shadow: 140, opacity: 50, blur: 14, saturation: 132 },
};

function glassOptics(p: typeof glassPresets.light) {
  const gain = p.strength / 100;
  const alpha = (value: number) => Math.min(255, Math.round(value * 255)).toString(16).padStart(2, "0");
  return {
    fill: alpha(p.opacity / 100),
    resting: alpha(p.opacity / 65),
    filter: `blur(${p.blur}px) saturate(${p.saturation}%)`,
    reflection: (base: number) => alpha(base * gain * p.reflection / 100),
    tint: (base: number) => alpha(base * gain * p.tint / 100),
    edge: (base: number) => alpha(base * gain * p.edge / 100),
    shadow: (base: number) => alpha(base * gain * p.shadow / 100),
    // Keep a visible seam even at minimum strength.
    border: (base: number) => alpha(base * (0.45 + 0.55 * gain) * p.border / 100),
  };
}

const glass = { light: glassOptics(glassPresets.light), dark: glassOptics(glassPresets.dark) };

// Disabled actions and slider thumbs supply their own colors after the panel.
// Preserve the host's original alpha when scaling those outlines.
export function glassBorder(c: Colors, color: string) {
  if (!c.webMaterial || c.styleId !== "glass") return color;
  const g = c.dark ? glass.dark : glass.light;
  const hex = /^(#[0-9a-f]{6})([0-9a-f]{2})?$/i.exec(color);
  if (hex) return hex[1] + g.border(hex[2] ? parseInt(hex[2],16) / 255 : 1);
  return color.replace(/^(rgba\([^)]*,\s*)([\d.]+)\)$/, (_, rgb, a) =>
    rgb + parseInt(g.border(Number(a)),16) / 255 + ")");
}

export function disabledFill(c: Colors) {
  if (c.webMaterial && c.styleId === "glass" && /^#[0-9a-f]{6}$/i.test(c.surface2)) {
    return c.surface2 + (c.dark ? glass.dark : glass.light).resting;
  }
  return c.surface2;
}

// Controls stay quiet even inside a tinted section. Only larger surfaces
// add a bloom; the chat and the work pane keep the host's background.
export function materialPanel(c: Colors, selected = false): WebFinish {
  const fill = selected ? c.accentSoft ?? c.surface1 : c.surface1;
  const panel = { backgroundColor: fill, borderWidth: 1, borderColor: selected ? c.accentBorder : c.border };
  if (!c.webMaterial) return panel;
  if (c.styleId === "aurora") return {
    ...panel,
    backgroundColor: selected ? fill : c.dark ? "#ffffff09" : "#18235005",
    borderColor: selected ? c.accentBorder : c.dark ? "#ffffff17" : "#18235016",
  };

  // A bright upper lip and a weaker return at the bottom, not a full rim.
  const a = c.series![0];
  const b = c.materialLight!;
  const g = c.dark ? glass.dark : glass.light;
  return {
    ...panel,
    backgroundColor: /^#[0-9a-f]{6}$/i.test(fill) ? fill + g.fill : fill,
    borderColor: selected ? a + g.border(0.55) : c.dark ? "#ffffff" + g.border(0.13) : "#243045" + g.border(0.12),
    backdropFilter: g.filter,
    backgroundImage: [
      `radial-gradient(ellipse at 12% 0%, #ffffff${g.reflection(c.dark ? 0.1 : 0.85)}, transparent 57%)`,
      `linear-gradient(150deg, #ffffff${g.reflection(c.dark ? 0.043 : 0.45)}, transparent 55%, ${selected ? a + g.tint(0.11) : b + g.tint(0.082)})`,
    ].join(", "),
    boxShadow: c.dark
      ? `inset 0 1px 0 #ffffff${g.edge(0.125)}, inset 0 -1px 1px #ffffff${g.edge(0.03)}, 0 3px 8px #000000${g.shadow(0.13)}`
      : `inset 0 1px 1px #ffffff${g.edge(1)}, inset 0 -1px 2px #ffffff${g.edge(0.65)}, 0 3px 8px #172339${g.shadow(0.067)}`,
  };
}

// The primary action has its own emphasis, distinct from selected chips.
export function materialAction(c: Colors): WebFinish {
  if (c.styleId === "glass") {
    const panel = materialPanel(c, true);
    if (!c.webMaterial) return panel;
    const a = c.series![0];
    const g = c.dark ? glass.dark : glass.light;
    return {
      ...panel,
      borderColor: a + g.border(0.6),
      backgroundImage: [
        `radial-gradient(ellipse at 25% -20%, #ffffff${g.reflection(c.dark ? 0.275 : 0.93)}, transparent 67%)`,
        `linear-gradient(155deg, ${a}${g.tint(0.125)}, transparent 53%, ${a}${g.tint(0.25)})`,
      ].join(", "),
      boxShadow: `inset 0 1px 1px #ffffff${g.edge(c.dark ? 0.3 : 1)}, inset 0 -1px 2px ${a}${g.edge(0.19)}, 0 3px 8px ${a}${g.shadow(0.14)}`,
    };
  }
  if (c.styleId !== "aurora" || !c.webMaterial || !c.actionLights) return {};
  const [shine,tint] = c.actionLights;
  const a = c.series![0];
  return {
    backgroundImage: `radial-gradient(ellipse 56% 155% at 103% 120%, ${tint}9c, transparent), linear-gradient(115deg, ${shine}2b, transparent 65%)`,
    borderColor: a+"4d",
    boxShadow: `0 3px 9px ${a}24`,
  };
}

export function sectionFinish(c: Colors, type = "Card"): WebFinish {
  const panel = materialPanel(c);
  if (!c.webMaterial || c.styleId !== "aurora") return panel;
  const a = c.series![0];
  const b = c.materialLight!;
  const base = {...panel, backgroundColor: c.dark ? c.surface2 : c.surface0};
  // Avoid scaling a color field to the height of a long form or table.
  if (type === "Progress") return panel;
  if (type === "Card") return {
    ...base,
    backgroundImage: [
      `radial-gradient(ellipse 54% 170px at 94% -26px, ${b}36, transparent)`,
      `radial-gradient(ellipse 65% 200px at 52% -62px, ${a}2b, transparent)`,
    ].join(", "),
  };
  const chart = type === "Plot" || type === "Chart" || type === "Comparison" || type === "Diagram";
  return {
    ...base,
    backgroundImage: chart
      ? `radial-gradient(ellipse 62% 132px at 100% 0%, ${b}28, transparent), radial-gradient(ellipse 65% 114px at 36% -23px, ${a}1a, transparent)`
      : `radial-gradient(ellipse 72% 102px at 0% -16px, ${a}1a, transparent)`,
  };
}

export function metricFinish(c: Colors, tone?: string): WebFinish {
  const panel = materialPanel(c);
  if (c.styleId !== "aurora" || !c.webMaterial) return panel;
  const hue = tone ?? c.materialLight!;
  return {
    ...panel,
    backgroundColor: c.dark ? c.surface2 : c.surface0,
    backgroundImage: tone
      ? `radial-gradient(ellipse 86% 135% at 100% 0%, ${hue}29, ${hue}0a 58%, transparent)`
      : `radial-gradient(ellipse 76% 135% at 105% 86%, ${hue}3b, transparent), radial-gradient(ellipse 84% 110% at 64% -12%, ${c.series![0]}29, transparent)`,
    borderColor: hue+"29",
  };
}

export function choiceFinish(c: Colors, selected: boolean): WebFinish {
  const panel = materialPanel(c, selected);
  if (!selected || c.styleId !== "aurora" || !c.webMaterial) return panel;
  const a = c.series![0];
  return {
    ...panel,
    backgroundColor: c.dark ? c.surface2 : c.surface0,
    borderColor: a+"94",
    backgroundImage: `radial-gradient(ellipse 42% 180% at 102% 110%, ${c.materialLight}38, transparent), radial-gradient(ellipse 70% 200% at 72% -80%, ${a}33, transparent)`,
    boxShadow: `0 3px 10px ${a}10`,
  };
}

// Repeated rows share their parent's light without extra blur passes.
export function materialInset(c: Colors): ViewStyle {
  if (!c.webMaterial) return {backgroundColor:c.surface0};
  return {backgroundColor:c.dark?"#ffffff0c":"#ffffff94",borderColor:c.dark?"#ffffff14":"#14245212"};
}

export function materialFill(c: Colors): WebFinish {
  if (!c.webMaterial) return {};
  if (isDesktop(c)) return desktopFill(c);
  return c.styleId === "glass"
    ? { backgroundImage:"linear-gradient(#ffffff20, transparent 65%)" }
    : { backgroundImage:"linear-gradient(90deg, transparent, #ffffff38)" };
}
