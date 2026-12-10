import { Text,View } from "react-native";
import { Markdown } from "@getpaseo/plugin/client/ui";
import type { PluginTimelineItemProps } from "@getpaseo/plugin/client";
import type { z } from "zod";
import { paneProseSchema,paneFailureSchema } from "../shared/pane-fence";

export function PaneProse({item}:PluginTimelineItemProps<z.infer<typeof paneProseSchema>>){
  const {before,after}=item.data;
  if(!before&&!after)return null;
  return <View style={{gap:10}}>{before?<Markdown>{before}</Markdown>:null}{after?<Markdown>{after}</Markdown>:null}</View>;
}
export function PaneFailure({item,theme}:PluginTimelineItemProps<z.infer<typeof paneFailureSchema>>){
  const {message,surfaceId,revision}=item.data;
  const {colors}=theme;
  return <View style={{gap:6,padding:10,borderWidth:1,borderColor:colors.statusWarning,borderRadius:8}}>
    <Text style={{color:colors.foreground,fontWeight:"600"}}>Pane change not applied</Text>
    <Text style={{color:colors.foregroundMuted}}>{message}</Text>
    {surfaceId&&revision!==undefined?<Text style={{color:colors.foregroundMuted}}>Current pane: {surfaceId} (revision {revision}). Your existing edits are preserved. Ask the agent to reread and retry.</Text>:null}
  </View>;
}
