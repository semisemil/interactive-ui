import { defineSettings } from "@getpaseo/plugin";
import { z } from "zod";

export const modeKey="interactive-ui.mode";
export const inlineMode="inline";
export const panelMode="panels";
export const sessionPreferences=defineSettings({id:"session",scope:"host",version:1,schema:z.object({defaultMode:z.enum([inlineMode,panelMode]).default(panelMode)})});

export function sessionMode(labels:Readonly<Record<string,string>>,metadata:Readonly<Record<string,unknown>>,fallback:"inline"|"panels"=panelMode):"inline"|"panels" {
  const mode=labels[modeKey]??metadata[modeKey];
  return mode===inlineMode?inlineMode:mode===panelMode||mode==="work"?panelMode:fallback;
}

export function withDefaultMode<T extends {metadata?:Record<string,unknown>}>(request:T,defaultMode:"inline"|"panels"):T {
  if(request.metadata?.[modeKey]!==undefined)return request;
  return {...request,metadata:{...request.metadata,[modeKey]:defaultMode}};
}

export function isInlineOnly(labels:Readonly<Record<string,string>>,metadata:Readonly<Record<string,unknown>>) {
  return sessionMode(labels,metadata)===inlineMode;
}
