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
export type Colors = PluginTheme["colors"] & { styleId?: StyleId; secondarySoft?: string; primarySoft?: string; highlight?: string; accentInk?: string } & Partial<AccentPalette>;
export function seriesColor(colors: Colors, index: number): string {
  return colors.series?.[index % colors.series.length] ?? colors.accent;
}
export const space = { xs:4, sm:8, md:12, lg:16, xl:24 };
export const radius = { control:6, card:8 };

export const controlRadius = (colors:Colors):number =>
  colors.styleId==="ledger"||colors.styleId==="editorial"?2:colors.styleId==="soft"?14:8;
export const cardRadius = (colors:Colors):number =>
  colors.styleId==="editorial"?0:colors.styleId==="ledger"?3:colors.styleId==="soft"?22:12;
export const stack:ViewStyle = {gap:space.md};
export const row:ViewStyle = {flexDirection:"row",flexWrap:"wrap",alignItems:"center",gap:space.sm};
export const border = (colors:Colors):ViewStyle => ({borderWidth:1,borderColor:colors.border,borderRadius:controlRadius(colors)});
export function section(colors:Colors):ViewStyle {
  switch(colors.styleId) {
    case "editorial": return {borderTopWidth:3,borderTopColor:colors.foreground,paddingVertical:12};
    case "ledger": return {borderWidth:1,borderColor:colors.border,padding:10,gap:10};
    case "soft": return {backgroundColor:colors.surface1,borderRadius:22,padding:16,gap:16};
    case "paseo": return {paddingVertical:6,gap:12};
    default: return {backgroundColor:colors.surface1,borderRadius:14,padding:14,gap:16};
  }
}
export const card = (colors:Colors):ViewStyle =>
  colors.styleId==="editorial"||colors.styleId==="paseo"
    ? {paddingVertical:8}
    : {...section(colors),borderRadius:cardRadius(colors)};
export const heading = (colors:Colors):TextStyle => ({
  color:colors.foreground,
  ...(colors.styleId==="editorial"?{fontSize:19,lineHeight:27,fontWeight:"700"}:
    colors.styleId==="ledger"?{fontSize:13,lineHeight:19,fontWeight:"600",letterSpacing:0.3}:
    colors.styleId==="soft"?{fontSize:16,lineHeight:23,fontWeight:"700"}:{fontWeight:"600",fontSize:15,lineHeight:22}),
});
export function sectionTitle(colors:Colors):TextStyle {
  const base=heading(colors);
  switch(colors.styleId) {
    case "editorial": return {...base,fontSize:25,lineHeight:34,letterSpacing:-0.6};
    case "ledger": return {...base,textTransform:"uppercase",letterSpacing:1.1};
    case "soft": return {...base,fontSize:19,lineHeight:26};
    case "paseo": return {...base,fontSize:16,lineHeight:24};
    default: return {...base,fontSize:18,lineHeight:25,fontWeight:"700",letterSpacing:-0.3};
  }
}
export const body = (colors:Colors):TextStyle => ({color:colors.foreground,fontSize:colors.styleId==="ledger"?13:14,lineHeight:21});
export const caption = (colors:Colors):TextStyle => ({color:colors.foregroundMuted,fontSize:colors.styleId==="ledger"?12:13,lineHeight:18});
export const numeric:TextStyle = {fontVariant:["tabular-nums"]};
export const displayNumber = (colors:Colors):TextStyle => ({
  ...numeric,color:colors.foreground,fontWeight:"700",letterSpacing:-0.7,
  ...(colors.styleId==="editorial"?{fontSize:36,lineHeight:44}:
    colors.styleId==="ledger"?{fontSize:17,lineHeight:24,letterSpacing:0}:
    colors.styleId==="paseo"?{fontSize:22,lineHeight:29,fontWeight:"600",letterSpacing:-0.3}:{fontSize:30,lineHeight:38}),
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
    case "info": return colors.accentInk??seriesColor(colors,0);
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