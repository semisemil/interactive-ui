import {useMemo} from "react";
import {type PluginTimelineItemProps} from "@getpaseo/plugin/client";
import {Markdown} from "@getpaseo/plugin/client/ui";
import {View} from "react-native";
import {z} from "zod";
import {openUiTimeline} from "../shared/inline";
import {openUiFences} from "../shared/pane-fence";
import {PluginPreferencesProvider} from "./preferences";
import {InlineSegment, useTimelineAgent} from "./inline";
import {MessageBatchCoordinator} from "./batch-submit";
import {PaneProse} from "./pane-command";
import {streamingPreview} from "./stream-preview";

export const protocolMessage=z.object({text:z.string(),phase:z.enum(["streaming","complete"])});

// Preserve the parsed cards while the common case, plain text following a
// closed fence, grows. Anything ambiguous goes through the full parser.
function useTimelineMessage(text:string, phase:"streaming"|"complete") {
  const marker = text.lastIndexOf("\n```");
  const newline = marker >= 0 && /[`\s]/.test(text[marker+4] ?? "") ? text.indexOf("\n", marker + 4) : -1;
  const tail = newline >= 0 ? text.slice(newline + 1) : "";
  const prefix = newline >= 0 && !/[`~]/.test(tail) ? text.slice(0,newline) : text;
  const parsed = useMemo(() => {
    const message = openUiTimeline(prefix,phase);
    const last = message?.items.at(-1);
    if (!last || !("source" in last.data)) return {message, closed:false};
    const lines = prefix.split(/\r?\n/);
    const block = openUiFences(lines).at(-1);
    const closed = (block?.kind === "inline" || block?.kind === "answer") && block.end === lines.length-1;
    return {message, closed};
  }, [prefix, phase]);
  if (prefix === text) return {message:parsed.message, trailing:""};
  if (parsed.closed) return {message:parsed.message, trailing:tail.replace(/\r\n/g,"\n").trim()};
  return {message:openUiTimeline(text,phase), trailing:""};
}

export function ProtocolTimeline(props:PluginTimelineItemProps<z.infer<typeof protocolMessage>>){
  const agent = useTimelineAgent(props.agentId);
  const {text,phase}=props.item.data;
  const {message,trailing}=useTimelineMessage(text,phase);
  const last=message?.items.at(-1)?.data;
  const pending=last && "status" in last && last.status==="pending" ? text : undefined;
  const previewSource=useMemo(()=>pending ? streamingPreview(pending,phase,agent.protocol) : undefined,[pending,phase,agent.protocol]);
  if(!message)return <Markdown>{text}</Markdown>;
  return <PluginPreferencesProvider><View style={{gap:16}}>
    <MessageBatchCoordinator agentId={props.agentId} colors={props.theme.colors}>
      {message.items.map((item,i)=>{
        if (!("source" in item.data || "status" in item.data)) {
          return <PaneProse {...props} key={i} item={{...item,data:item.data}}/>;
        }
        const prev = i > 0 ? message.items[i - 1].data : undefined;
        const adjacentBlocks = i > 0 && !item.data.before.trim() && Boolean(prev && ("source" in prev || "status" in prev) && !prev.after.trim());
        const segment = <InlineSegment key={i} {...item.data} segmentId={i} after={i===message.items.length-1 && trailing ? trailing : item.data.after}
          provisional={phase==="streaming"}
          continuing={phase==="streaming" && i===message.items.length-1 && "source" in item.data}
          streamingSource={i===message.items.length-1 && "status" in item.data && item.data.status==="pending" ? previewSource : undefined}
          {...agent} hostId={props.host.id} agentId={props.agentId} timestamp={props.timestamp} colors={props.theme.colors}/>;
        return adjacentBlocks
          ? <View key={i} style={{borderTopWidth:1,borderTopColor:props.theme.colors.border,paddingTop:16,marginTop:4}}>{segment}</View>
          : segment;
      })}
    </MessageBatchCoordinator>
  </View></PluginPreferencesProvider>;
}
