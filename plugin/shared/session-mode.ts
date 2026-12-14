import { defineSettings } from "@getpaseo/plugin";
import { z } from "zod";

export const modeKey="interactive-ui.mode";
export const inlineMode="inline";
export const panelMode="panels";
export const protocolKey="interactive-ui.protocol";
export const openuiProtocol="openui";
export const a2uiProtocol="a2ui";
export const sessionPreferences=defineSettings({id:"session",scope:"host",version:1,schema:z.object({
  defaultMode:z.enum([inlineMode,panelMode]).default(panelMode),
  defaultProtocol:z.enum([openuiProtocol,a2uiProtocol]).default(openuiProtocol),
})});

export function sessionMode(labels:Readonly<Record<string,string>>,metadata:Readonly<Record<string,unknown>>,fallback:"inline"|"panels"=panelMode):"inline"|"panels" {
  const mode=labels[modeKey]??metadata[modeKey];
  return mode===inlineMode?inlineMode:mode===panelMode||mode==="work"?panelMode:fallback;
}

export function withDefaultMode<T extends {metadata?:Record<string,unknown>}>(request:T,defaultMode:"inline"|"panels"):T {
  if(request.metadata?.[modeKey]!==undefined)return request;
  return {...request,metadata:{...request.metadata,[modeKey]:defaultMode}};
}

export function sessionProtocol(labels:Readonly<Record<string,string>>,metadata:Readonly<Record<string,unknown>>,fallback:"openui"|"a2ui"=openuiProtocol):"openui"|"a2ui" {
  const protocol=labels[protocolKey]??metadata[protocolKey];
  return protocol===a2uiProtocol?a2uiProtocol:protocol===openuiProtocol?openuiProtocol:fallback;
}

export function withDefaultProtocol<T extends {metadata?:Record<string,unknown>}>(request:T,defaultProtocol:"openui"|"a2ui"):T {
  if(request.metadata?.[protocolKey]!==undefined)return request;
  return {...request,metadata:{...request.metadata,[protocolKey]:defaultProtocol}};
}

export function isInlineOnly(labels:Readonly<Record<string,string>>,metadata:Readonly<Record<string,unknown>>) {
  return sessionMode(labels,metadata)===inlineMode;
}
