import {useAgent,type PluginTimelineItemProps} from "@getpaseo/plugin/client";
import {Markdown} from "@getpaseo/plugin/client/ui";
import {View} from "react-native";
import {z} from "zod";
import {openUiTimeline} from "../shared/inline";
import {sessionProtocol} from "../shared/session-mode";
import {InlineTimeline} from "./inline";
import {PaneProse} from "./pane-command";

export const protocolMessage=z.object({text:z.string(),phase:z.enum(["streaming","complete"])});

// The transform hook has no agent context. Resolve the pinned protocol here so
// historical A2UI code samples do not turn into controls or disappear as commands.
export function ProtocolTimeline(props:PluginTimelineItemProps<z.infer<typeof protocolMessage>>){
  const agent=useAgent(props.agentId);
  const {text,phase}=props.item.data;
  const protocol=agent?sessionProtocol(agent.labels,agent.metadata):"openui";
  const message=openUiTimeline(text,phase,protocol);
  if(!message)return <Markdown>{text}</Markdown>;
  return <View style={{gap:10}}>{message.items.map((item,i)=>
    "source" in item.data||"status" in item.data
      ? <InlineTimeline {...props} key={i} item={{...item,data:item.data}}/>
      : <PaneProse {...props} key={i} item={{...item,data:item.data}}/>
  )}</View>;
}
