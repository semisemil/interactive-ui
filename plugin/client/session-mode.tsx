import { useComposer,useSettings,useTranslation, type PluginComposer, type PluginComposerItemProps } from "@getpaseo/plugin/client";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { inlineMode, panelMode,modeKey,sessionMode,sessionPreferences,protocolKey,openuiProtocol,a2uiProtocol,sessionProtocol } from "../shared/session-mode";
import { pluginMessages } from "./i18n";

type CreationControlProps = Pick<PluginComposerItemProps, "theme"> & {composer: PluginComposer};

export function SessionMode({theme}:PluginComposerItemProps) {
  const composer=useComposer();
  return composer.context==="agent" ? null : <SessionModeControl theme={theme} composer={composer}/>;
}

function SessionModeControl({theme,composer}: CreationControlProps) {
  const settings=useSettings(sessionPreferences);
  const {t}=useTranslation(pluginMessages);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const inline=sessionMode({},composer.agent.metadata,settings.status==="ready"?settings.values.defaultMode:panelMode)===inlineMode;
  const ready=settings.status==="ready";
  return <View>
    <Pressable accessibilityRole="button" accessibilityLabel={t("toggleMode")} disabled={busy||!ready}
      onPress={async()=>{setBusy(true);setError("");try{await composer.setMetadata({[modeKey]:inline?panelMode:inlineMode});}catch(e){setError(e instanceof Error?e.message:String(e));}finally{setBusy(false);}}}>
      <Text style={{color:theme.colors.foregroundMuted,padding:4}}>{!ready?t("modeLoading"):inline?t("modeChat"):t("modePanels")}</Text>
    </Pressable>
    {error?<Text style={{color:theme.colors.foreground}}>{error}</Text>:null}
    {settings.status==="error"||settings.status==="invalid"?<Text style={{color:theme.colors.statusDanger}}>{settings.error}</Text>:null}
  </View>;
}

export function SessionProtocol({theme}:PluginComposerItemProps) {
  const composer=useComposer();
  return composer.context==="agent" ? null : <SessionProtocolControl theme={theme} composer={composer}/>;
}

function SessionProtocolControl({theme,composer}: CreationControlProps) {
  const settings=useSettings(sessionPreferences);
  const {t}=useTranslation(pluginMessages);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const a2ui=sessionProtocol({},composer.agent.metadata,settings.status==="ready"?settings.values.defaultProtocol:openuiProtocol)===a2uiProtocol;
  const ready=settings.status==="ready";
  return <View>
    <Pressable accessibilityRole="button" accessibilityLabel={t("toggleProtocol")} disabled={busy||!ready}
      onPress={async()=>{setBusy(true);setError("");try{await composer.setMetadata({[protocolKey]:a2ui?openuiProtocol:a2uiProtocol});}catch(e){setError(e instanceof Error?e.message:String(e));}finally{setBusy(false);}}}>
      <Text style={{color:theme.colors.foregroundMuted,padding:4}}>{!ready?t("protocolLoading"):a2ui?t("protocolA2ui"):t("protocolOpenui")}</Text>
    </Pressable>
    {error?<Text style={{color:theme.colors.foreground}}>{error}</Text>:null}
    {settings.status==="error"||settings.status==="invalid"?<Text style={{color:theme.colors.statusDanger}}>{settings.error}</Text>:null}
  </View>;
}
