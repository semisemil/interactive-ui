import type { PluginTheme } from "@getpaseo/plugin";
import type { TextStyle, ViewStyle } from "react-native";
import type { ComponentSize, ThemeId } from "../shared/themes.ts";
export { displayValue, sourceValue } from "../shared/number-format.ts";
import { isDesktop, desktopPanel, w99ActiveTitle, xpPalette } from "./desktop.ts";
export { isDesktop, trackGaps, desktopBar, desktopTitle, desktopPanel, desktopFace, xpPalette } from "./desktop.ts";
import { materialPanel, sectionFinish } from "./materials.ts";
export { disabledFill, glassBorder, hasMaterial, materialAction, choiceFinish, metricFinish, materialPanel, materialSection, materialInset, materialFill } from "./materials.ts";
export type StyleId = ThemeId;
export { componentSizeIds, type ComponentSize } from "../shared/themes.ts";
export type AccentPalette = {
  accentSoft: string;
  accentBorder: string;
  accentSecondary: string;
  series: readonly [string, string, string, string, string];
};
// Host colors enter unchanged; themeColors adds the palette for rendered surfaces.
export type Colors = PluginTheme["colors"] & { styleId?: StyleId; windowCaption?: boolean; narrow?: boolean; dark?: boolean; webMaterial?: boolean; materialLight?: string; actionLights?: readonly [string,string]; size?: ComponentSize; secondarySoft?: string; primarySoft?: string; highlight?: string; accentInk?: string } & Partial<AccentPalette>;
export function componentSize(colors: Pick<Colors,"size">): ComponentSize {
  return colors.size ?? "normal";
}
export function sizeStep(colors: Pick<Colors,"size">, compact:number, normal:number, large:number):number {
  return colors.size==="compact" ? compact : colors.size==="large" ? large : normal;
}

export function sizeSpace(colors: Pick<Colors,"size">, value:number):number {
  return componentSize(colors)==="normal" ? value : Math.round(value*sizeStep(colors,0.88,1,1.14));
}

// Apply once to a finished token. Never scale borders, offsets, flex weights,
// percentages or platform touch targets along with the content.
export function sizedStyle<T extends TextStyle | ViewStyle>(colors:Pick<Colors,"size">, style:T):T {
  if (componentSize(colors)==="normal") return style;
  const result:TextStyle = {...style};
  for(const key of ["padding","paddingVertical","paddingHorizontal","paddingLeft","paddingRight",
    "paddingTop","paddingBottom","margin","gap","rowGap","columnGap","borderRadius"] as const) {
    const n=result[key];
    if(typeof n==="number" && n>0 && n<999) result[key]=sizeSpace(colors,n);
  }
  if(result.fontSize) result.fontSize+=result.fontSize>=17?sizeStep(colors,-2,0,3):sizeStep(colors,-1,0,2);
  if(result.lineHeight) result.lineHeight+=sizeStep(colors,-2,0,3);
  return result as T;
}
export function seriesColor(colors: Colors, index: number): string {
  return colors.series?.[index % colors.series.length] ?? colors.accent;
}
export const space = { xs:4, sm:8, md:12, lg:16, xl:24 };
export const radius = { control:6, card:8 };

export const controlRadius = (colors:Colors):number =>
  isDesktop(colors) ? colors.styleId==="winxp"?sizeStep(colors,3,4,5):sizeStep(colors,0,1,2) :
  colors.styleId==="glass" ? sizeSpace(colors,16) : colors.styleId==="aurora" ? sizeSpace(colors,11) :
  colors.styleId==="ledger"||colors.styleId==="editorial"?sizeStep(colors,1,2,3):sizeSpace(colors,colors.styleId==="soft"?10:colors.styleId==="studio"?6:8);
export const cardRadius = (colors:Colors):number =>
  isDesktop(colors) ? colors.styleId==="winxp"?6:0 :
  colors.styleId==="glass" ? sizeSpace(colors,18) : colors.styleId==="aurora" ? sizeSpace(colors,18) :
  colors.styleId==="editorial"?0:colors.styleId==="ledger"?sizeStep(colors,2,3,4):sizeSpace(colors,colors.styleId==="soft"?14:colors.styleId==="studio"?10:12);
export const stack:ViewStyle = {gap:space.md};
export const row:ViewStyle = {flexDirection:"row",flexWrap:"wrap",alignItems:"center",gap:space.sm};
export const border = (colors:Colors):ViewStyle => ({borderWidth:1,borderColor:colors.border,borderRadius:controlRadius(colors)});
export const desktopPadding = (colors:Colors) => sizeSpace(colors,colors.narrow?9:12);
export function section(colors:Colors, type?:string):ViewStyle {
  const pad=(value:number)=>sizeSpace(colors,value);
  switch(colors.styleId) {
    case "win95": case "winxp": return {...desktopPanel(colors,colors.windowCaption?"window":"group"),padding:desktopPadding(colors),gap:pad(10)};
    case "glass": case "aurora": return {...sectionFinish(colors,type),borderRadius:cardRadius(colors),padding:pad(colors.narrow?10:14),gap:pad(colors.narrow?10:14)};
    case "studio": return {...border(colors),borderRadius:cardRadius(colors),backgroundColor:colors.surface1,padding:pad(12),gap:pad(12)};
    case "editorial": return {borderTopWidth:3,borderTopColor:colors.foreground,paddingVertical:pad(12)};
    case "ledger": return {borderWidth:1,borderColor:colors.border,padding:pad(10),gap:pad(10)};
    case "soft": return {backgroundColor:colors.surface1,borderRadius:cardRadius(colors),padding:pad(16),gap:pad(16)};
    case "paseo": return {paddingVertical:pad(6),gap:pad(12)};
    default: return {backgroundColor:colors.surface1,borderRadius:pad(14),padding:pad(14),gap:pad(16)};
  }
}
export const card = (colors:Colors):ViewStyle =>
  colors.styleId==="editorial"||colors.styleId==="paseo"
    ? {paddingVertical:sizeSpace(colors,8)}
    : {...section(colors),borderRadius:cardRadius(colors)};
const baseHeading = (colors:Colors):TextStyle => ({
  color:colors.foreground,
  ...(isDesktop(colors)?{fontSize:14,lineHeight:20,fontWeight:"700"}:
    colors.styleId==="glass"?{fontSize:17,lineHeight:23,fontWeight:"600",letterSpacing:-0.45}:
    colors.styleId==="aurora"?{fontSize:16,lineHeight:23,fontWeight:"700",letterSpacing:-0.35}:
    colors.styleId==="editorial"?{fontSize:16,lineHeight:23,fontWeight:"700"}:
    colors.styleId==="ledger"?{fontSize:13,lineHeight:19,fontWeight:"600",letterSpacing:0.3}:
    colors.styleId==="studio"?{fontSize:14,lineHeight:20,fontWeight:"600",letterSpacing:-0.2}:
    colors.styleId==="soft"?{fontSize:15,lineHeight:21,fontWeight:"700"}:{fontWeight:"600",fontSize:15,lineHeight:22}),
});
export const heading = (colors:Colors):TextStyle => sizedStyle(colors,baseHeading(colors));
export const sectionTitle = (colors:Colors):TextStyle => sizedStyle(colors,baseTitle(colors));
function baseTitle(colors:Colors):TextStyle {
  const base=baseHeading(colors);
  switch(colors.styleId) {
    case "editorial": return {...base,fontSize:20,lineHeight:27,letterSpacing:-0.6};
    case "ledger": return {...base,textTransform:"uppercase",letterSpacing:1.1};
    case "studio": return {...base,fontSize:17,lineHeight:24,letterSpacing:-0.45};
    case "soft": return {...base,fontSize:17,lineHeight:24};
    case "paseo": return {...base,fontSize:16,lineHeight:24};
    default: return {...base,fontSize:18,lineHeight:25,fontWeight:"700",letterSpacing:-0.3};
  }
}
// A shared rule separates headers from data even when adjacent dark surfaces are close.
export function headerBand(colors: Colors): ViewStyle {
  if (isDesktop(colors)) return {
    backgroundColor: colors.styleId==="winxp" ? colors.dark ? "#2B3640" : "#DDE6F1" : colors.dark ? "#404040" : "#E4E1DB",
    borderBottomWidth:1, borderBottomColor:colors.styleId==="winxp" ? xpPalette(colors).line : colors.dark ? "#777" : "#808080",
  };
  if (colors.styleId !== "ledger" && colors.styleId !== "paseo") return {};
  return {
    borderBottomWidth: 1, borderBottomColor: colors.border,
    ...(colors.size==="large"?{paddingVertical:2}:{}),
    ...(colors.styleId === "ledger" ? { backgroundColor: colors.surface2 } : {}),
  };
}

export function headerText(colors: Colors): TextStyle {
  return { color: colors.foreground, fontWeight: "600",
    ...(colors.styleId === "ledger" ? { textTransform: "uppercase", letterSpacing: 0.4 } : {}) };
}

export const body = (colors:Colors):TextStyle => sizedStyle<TextStyle>(colors,{
  color:colors.foreground,fontSize:colors.styleId==="ledger"?13:14,lineHeight:21,
  ...(colors.styleId==="studio"?{lineHeight:20,letterSpacing:-0.12}:{}),
});
export const caption = (colors:Colors):TextStyle => sizedStyle<TextStyle>(colors,{
  color:colors.foregroundMuted,fontSize:colors.styleId==="ledger"?12:13,lineHeight:18,
  ...(colors.styleId==="studio"?{fontSize:12,fontWeight:"500",letterSpacing:0.1}:{}),
});
export const numeric:TextStyle = {fontVariant:["tabular-nums"]};
export const displayNumber = (colors:Colors):TextStyle => sizedStyle<TextStyle>(colors,{
  ...numeric,color:colors.foreground,fontWeight:"700",letterSpacing:-0.7,
  ...(colors.styleId==="editorial"?{fontSize:28,lineHeight:35}:
    colors.styleId==="ledger"?{fontSize:17,lineHeight:24,letterSpacing:0}:
    colors.styleId==="studio"?{fontSize:28,lineHeight:34,fontWeight:"600",letterSpacing:-1}:
    colors.styleId==="soft"?{fontSize:25,lineHeight:32}:
    colors.styleId==="paseo"?{fontSize:22,lineHeight:29,fontWeight:"600",letterSpacing:-0.3}:{fontSize:30,lineHeight:38}),
});
export const inset = (colors:Colors):ViewStyle =>
  isDesktop(colors) ? {...desktopPanel(colors,"well"),padding:sizeSpace(colors,10)} :
  colors.styleId==="glass" || colors.styleId==="aurora" ? {...materialPanel(colors),borderRadius:controlRadius(colors),padding:sizeSpace(colors,12)} :
  colors.styleId==="studio" ? {...border(colors),backgroundColor:colors.surface0,padding:sizeSpace(colors,space.md)} :
  colors.styleId==="editorial"
    ? {borderLeftWidth:2,borderLeftColor:colors.border,paddingLeft:sizeSpace(colors,12),paddingVertical:sizeSpace(colors,6)}
    : {backgroundColor:colors.styleId==="soft"?colors.accentSoft??colors.surface2:colors.surface2,borderRadius:controlRadius(colors),padding:sizeSpace(colors,space.md)};
export const input = (colors:Colors):ViewStyle & TextStyle => ({...border(colors),backgroundColor:colors.surface0,color:colors.foreground,...(isDesktop(colors)?desktopPanel(colors,"well"):{}),
  minHeight:sizeStep(colors,34,38,44),paddingHorizontal:sizeSpace(colors,10),paddingVertical:sizeSpace(colors,8),fontSize:sizeStep(colors,12,13,15)});
export const divider = (colors:Colors):ViewStyle => ({borderTopWidth:1,borderTopColor:colors.border});
export function toneColor(colors:Colors,tone:unknown) {
  switch(tone) {
    case "good": return colors.statusSuccess;
    case "warn": return colors.statusWarning;
    case "bad": return colors.statusDanger;
    case "info": return colors.accentInk??seriesColor(colors,0);
    default: return colors.foregroundMuted;
  }
}

export function progressStyle(colors: Colors, tone: unknown) {
  const { styleId } = colors;
  const height = isDesktop(colors) ? 15 : styleId==="glass" ? 9 : styleId==="aurora" ? 7 : styleId==="editorial" ? 2 : styleId==="soft" ? 14 : styleId==="fieldwork" ? 10
    : styleId==="ledger" ? 8 : styleId==="studio" ? 5 : 4;
  const borderRadius = isDesktop(colors) ? styleId==="winxp"?3:0 : styleId==="glass" || styleId==="aurora" ? height/2 : styleId==="editorial" ? 0 : styleId==="ledger" || styleId==="studio" ? 1 : 4;
  const fill = tone !== "info" || !isDesktop(colors) ? toneColor(colors, tone)
    : styleId === "winxp" ? xpPalette(colors).progress
    : colors.dark ? "#588BDE" : w99ActiveTitle;
  return { height, borderRadius, fill };
}
