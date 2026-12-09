import type { PluginTheme } from "@getpaseo/plugin";
import type { TextStyle, ViewStyle } from "react-native";

export type StyleId = "fieldwork" | "ledger" | "paseo" | "editorial" | "soft";
export type AccentPalette = {
  accentSoft: string;
  accentBorder: string;
  accentSecondary: string;
  series: readonly [string, string, string, string, string];
};
// Host colors enter unchanged; themeColors adds the palette for rendered surfaces.
export type Colors = PluginTheme["colors"] & { styleId?: StyleId } & Partial<AccentPalette>;
export function seriesColor(colors: Colors, index: number): string {
  return colors.series?.[index % colors.series.length] ?? colors.accent;
}
export const space = { xs:4, sm:8, md:12, lg:16, xl:24 };
export const radius = { control:6, card:8 };
export const controlRadius = (colors:Colors):number =>
  colors.styleId==="ledger"||colors.styleId==="editorial"?2:colors.styleId==="soft"?10:radius.control;
export const cardRadius = (colors:Colors):number =>
  colors.styleId==="editorial"?0:colors.styleId==="ledger"?2:colors.styleId==="soft"?14:radius.card;
export const stack:ViewStyle = {gap:space.md};
export const row:ViewStyle = {flexDirection:"row",flexWrap:"wrap",alignItems:"center",gap:space.sm};
export const border = (colors:Colors):ViewStyle => ({borderWidth:1,borderColor:colors.border,borderRadius:controlRadius(colors)});
export const card = (colors:Colors):ViewStyle =>
  colors.styleId==="editorial"
    ? {borderTopWidth:1,borderTopColor:colors.border,paddingTop:14,paddingBottom:6,backgroundColor:colors.surface0}
    : {...border(colors),borderRadius:cardRadius(colors),padding:colors.styleId==="ledger"?12:colors.styleId==="soft"?18:space.lg,backgroundColor:colors.styleId==="soft"?colors.accentSoft??colors.surface1:colors.surface1};
export const section = (colors:Colors):ViewStyle =>
  colors.styleId==="editorial"
    ? {borderTopWidth:1.5,borderTopColor:colors.border,paddingTop:14}
    : {borderTopWidth:1,borderTopColor:colors.border,paddingTop:12};
export const heading = (colors:Colors):TextStyle => ({
  color:colors.foreground,
  fontWeight:colors.styleId==="editorial"?"700":"600",
  fontSize:colors.styleId==="editorial"?16:15,
  lineHeight:colors.styleId==="editorial"?22:21,
});
export const body = (colors:Colors):TextStyle => ({color:colors.foreground,fontSize:13,lineHeight:20});
export const caption = (colors:Colors):TextStyle => ({color:colors.foregroundMuted,fontSize:12,lineHeight:17});
export const numeric:TextStyle = {fontVariant:["tabular-nums"]};
export const displayNumber = (colors:Colors):TextStyle => ({
  ...numeric,
  color:colors.foreground,
  fontSize:colors.styleId==="editorial"?28:colors.styleId==="ledger"?24:25,
  lineHeight:colors.styleId==="editorial"?34:32,
  fontWeight:colors.styleId==="editorial"?"700":"600",
});
export const inset = (colors:Colors):ViewStyle =>
  colors.styleId==="editorial"
    ? {borderLeftWidth:2,borderLeftColor:colors.border,paddingLeft:12,paddingVertical:6}
    : {backgroundColor:colors.styleId==="soft"?colors.accentSoft??colors.surface2:colors.surface2,borderRadius:colors.styleId==="soft"?12:controlRadius(colors),padding:space.md};
export const input = (colors:Colors):ViewStyle & TextStyle => ({...border(colors),backgroundColor:colors.surface0,color:colors.foreground,minHeight:38,paddingHorizontal:10,paddingVertical:8,fontSize:13});
export const divider = (colors:Colors):ViewStyle => ({borderTopWidth:1,borderTopColor:colors.border});
export function toneColor(colors:Colors,tone:unknown) {
  switch(tone) {
    case "good": return colors.statusSuccess;
    case "warn": return colors.statusWarning;
    case "bad": return colors.statusDanger;
    case "info": return seriesColor(colors,0);
    default: return colors.foregroundMuted;
  }
}

export function displayValue(value:unknown):string {
  if(value===null||value===undefined)return "—";
  if(typeof value!=="number"||!Number.isFinite(value))return String(value);
  const raw=String(value);
  if(raw.includes("e"))return raw;
  const [whole,fraction]=raw.split(".");
  return whole.replace(/\B(?=(\d{3})+(?!\d))/g,",")+(fraction===undefined?"":"."+fraction);
}