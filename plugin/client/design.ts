import type { PluginTheme } from "@getpaseo/plugin";
import type { TextStyle, ViewStyle } from "react-native";

export type Colors = PluginTheme["colors"] & {styleId?: "fieldwork"|"ledger"|"paseo"};
export const space = { xs:4, sm:8, md:12, lg:16, xl:24 };
export const radius = { control:6, card:8 };
export const controlRadius = (colors:Colors):number => colors.styleId==="ledger"?2:radius.control;
export const cardRadius = (colors:Colors):number => colors.styleId==="ledger"?2:radius.card;
export const stack:ViewStyle = {gap:space.md};
export const row:ViewStyle = {flexDirection:"row",flexWrap:"wrap",alignItems:"center",gap:space.sm};
export const border = (colors:Colors):ViewStyle => ({borderWidth:1,borderColor:colors.border,borderRadius:controlRadius(colors)});
export const card = (colors:Colors):ViewStyle => ({...border(colors),borderRadius:cardRadius(colors),padding:colors.styleId==="ledger"?12:space.lg,backgroundColor:colors.surface1});
export const section = (colors:Colors):ViewStyle => ({borderTopWidth:1,borderTopColor:colors.border,paddingTop:12});
export const heading = (colors:Colors):TextStyle => ({color:colors.foreground,fontWeight:"600",fontSize:15,lineHeight:21});
export const body = (colors:Colors):TextStyle => ({color:colors.foreground,fontSize:13,lineHeight:20});
export const caption = (colors:Colors):TextStyle => ({color:colors.foregroundMuted,fontSize:12,lineHeight:17});
export const numeric:TextStyle = {fontVariant:["tabular-nums"]};
export const displayNumber = (colors:Colors):TextStyle => ({...numeric,color:colors.foreground,fontSize:25,lineHeight:32,fontWeight:"600"});
export const inset = (colors:Colors):ViewStyle => ({backgroundColor:colors.surface2,borderRadius:controlRadius(colors),padding:space.md});
export const input = (colors:Colors):ViewStyle & TextStyle => ({...border(colors),backgroundColor:colors.surface0,color:colors.foreground,minHeight:38,paddingHorizontal:10,paddingVertical:8,fontSize:13});
export const divider = (colors:Colors):ViewStyle => ({borderTopWidth:1,borderTopColor:colors.border});
export function toneColor(colors:Colors,tone:unknown) {
  switch(tone) {
    case "good": return colors.statusSuccess;
    case "warn": return colors.statusWarning;
    case "bad": return colors.statusDanger;
    case "info": return colors.accent;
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