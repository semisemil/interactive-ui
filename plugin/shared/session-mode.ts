import { defineSettings } from "@getpaseo/plugin";
import { z } from "zod";

export const modeKey="interactive-ui.mode";
export const inlineMode="inline";
export const panelMode="panels";
export const protocolKey="interactive-ui.protocol";
export const openuiProtocol="openui";
export const a2uiProtocol="a2ui";
export const proactiveKey="interactive-ui.proactive";
export const proactiveLevels=["max","proactive","conservative"] as const;
export type ProactiveLevel=(typeof proactiveLevels)[number];
export const defaultProactiveUi:ProactiveLevel="max";
export const defaultAutoRepair=true;

export function parseProactive(value:unknown):ProactiveLevel|undefined {
  if(value==="max"||value==="proactive"||value==="conservative")return value;
  if(value===true||value==="true")return "max";
  if(value===false||value==="false")return "conservative";
  return undefined;
}

export const sessionPreferences=defineSettings({id:"session",scope:"host",version:1,schema:z.object({
  defaultMode:z.enum([inlineMode,panelMode]).default(panelMode),
  proactiveUi:z.preprocess(value=>parseProactive(value)??value,z.enum(proactiveLevels)).default(defaultProactiveUi),
  autoRepair:z.boolean().default(defaultAutoRepair),
})});

export function sessionProactive(labels:Readonly<Record<string,string>>,metadata:Readonly<Record<string,unknown>>,fallback:unknown=defaultProactiveUi):ProactiveLevel {
  return parseProactive(labels[proactiveKey])??parseProactive(metadata[proactiveKey])??
    parseProactive(fallback)??defaultProactiveUi;
}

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

export function isInlineOnly(labels:Readonly<Record<string,string>>,metadata:Readonly<Record<string,unknown>>) {
  return sessionMode(labels,metadata)===inlineMode;
}
