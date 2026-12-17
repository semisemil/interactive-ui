import { useComposer, useSettings, useTranslation, type PluginComposer, type PluginComposerItemProps } from "@getpaseo/plugin/client";
import { Icon } from "@getpaseo/plugin/client/ui";
import { useState } from "react";
import { Platform, Pressable, Text, View } from "react-native";
import { inlineMode, panelMode, modeKey, sessionMode, sessionPreferences } from "../shared/session-mode";
import { pluginMessages } from "./i18n";

const bubble = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 21V6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H7Z"/>';
const chatIcon = {svg: bubble + '<path d="M7 9h10M7 13h6"/></svg>'};
const panelsIcon = {svg: bubble + '<path d="M15 4v14M7 9h4M7 13h3"/></svg>'};

export function SessionMode({theme}: PluginComposerItemProps) {
  const composer = useComposer();
  return composer.context === "agent" ? null : <SessionModeControl theme={theme} composer={composer}/>;
}

function SessionModeControl({theme,composer}: Pick<PluginComposerItemProps, "theme"> & {composer: PluginComposer}) {
  const settings = useSettings(sessionPreferences);
  const {t} = useTranslation(pluginMessages);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");
  const ready = settings.status === "ready";
  const inline = ready && sessionMode({},composer.agent.metadata,settings.values.defaultMode) === inlineMode;
  const label = !ready ? t("modeLoading") : inline ? t("modeChat") : t("modePanels");
  const size = Platform.OS === "web" ? 28 : 44;
  const {colors} = theme;
  return <View>
    <Pressable accessibilityRole="button" accessibilityLabel={label}
      ref={node=>{
        // React Native Web strips the title prop from Pressable.
        if (Platform.OS === "web" && node && "title" in node) node.title = label;
      }}
      disabled={busy || !ready} accessibilityState={{busy,disabled:busy || !ready}}
      style={({pressed})=>({width:size,height:size,alignItems:"center",justifyContent:"center",borderRadius:6,
        backgroundColor:pressed ? colors.surface2 : "transparent",opacity:busy || !ready ? 0.5 : 1})}
      onPress={async()=>{
        setBusy(true);
        setError("");
        try {
          await composer.setMetadata({[modeKey]:inline ? panelMode : inlineMode});
        } catch (e) {
          setError(e instanceof Error ? e.message : String(e));
        } finally {
          setBusy(false);
        }
      }}>
      {ready ? <Icon icon={inline ? chatIcon : panelsIcon} size={18} color={colors.foregroundMuted}/>
        : <Icon name="Ellipsis" size={18} color={colors.foregroundMuted}/>}
    </Pressable>
    {error ? <Text style={{color:colors.statusDanger}}>{error}</Text> : null}
    {settings.status==="error" || settings.status==="invalid" ? <Text style={{color:colors.statusDanger}}>{settings.error}</Text> : null}
  </View>;
}
