import { useComposer, type PluginComposerItemProps } from "@getpaseo/plugin/client";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { inlineMode, modeKey } from "../shared/session-mode";

export function SessionMode({theme}:PluginComposerItemProps) {
  const composer=useComposer();
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  if(composer.context==="agent")return null;
  const inline=composer.agent.metadata[modeKey]===inlineMode;
  return <View>
    <Pressable accessibilityRole="button" accessibilityLabel="Toggle Interactive UI session mode" disabled={busy}
      onPress={async()=>{setBusy(true);setError("");try{await composer.setMetadata({[modeKey]:inline?null:inlineMode});}catch(e){setError(e instanceof Error?e.message:String(e));}finally{setBusy(false);}}}>
      <Text style={{color:theme.colors.foregroundMuted,padding:4}}>{inline?"UI: Inline only":"UI: Inline + work"}</Text>
    </Pressable>
    {error?<Text style={{color:theme.colors.foreground}}>{error}</Text>:null}
  </View>;
}
