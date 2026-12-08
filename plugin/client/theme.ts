import { defineSettings } from "@getpaseo/plugin";
import { z } from "zod";
import type { Colors } from "./design";

export const themeIds = ["fieldwork", "ledger", "paseo"] as const;
export type ThemeId = typeof themeIds[number];
export const appearance = defineSettings({id:"appearance",scope:"device",version:1,schema:z.object({theme:z.enum(themeIds).default("fieldwork")})});
export function themeColors(base:Colors, theme:ThemeId):Colors {
  // Preserve host surfaces and readable text; choose an accent for each presentation.
  const dark = /^#[0-9a-f]{6}$/i.test(base.surface0) && [1,3,5].reduce((sum,i)=>sum+parseInt(base.surface0.slice(i,i+2),16),0)<384;
  if(theme==="paseo")return {...base,styleId:theme};
  const accent=theme==="fieldwork"?(dark?"#65C9BA":"#087E75"):(dark?"#9BB7E8":"#365DA8");
  return {...base,styleId:theme,accent,accentForeground:dark?"#101C1D":"#FFFFFF"};
}
