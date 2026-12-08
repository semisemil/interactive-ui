import type { PluginClientContext } from "@getpaseo/plugin/client";
import { z } from "zod";
import { timelineSchema } from "./shared/surface";
import { listPanelId, surfacePanelId, SurfacePanel, SurfaceTimeline, WorkComposerPill, WorkList } from "./client/surfaces";
import { inlineMessage,inlineSchema } from "./shared/inline";
import { InlineTimeline } from "./client/inline";
import { GalleryScreen } from "./client/gallery";

export default function contribute(client: PluginClientContext) {
  const cleanup = [
    client.addTimelineTransformer({id:"inline-openui",query:{itemType:"assistant_message"},transform({item,phase}){
      if(phase!=="complete")return;
      const data=inlineMessage(item.text);
      if(data)return {items:[{type:"plugin",kind:"inline-openui",version:1,data}]};
    }}),
    client.addTimelineRenderer({kind:"inline-openui",version:1,schema:inlineSchema,Component:InlineTimeline}),
    client.addScreen({id:"gallery",title:"Interactive UI gallery",Component:GalleryScreen}),
    client.addCommandCenterItem({id:"open-gallery",title:"Interactive UI: Component gallery",icon:"Layers",context:"global",onSelect({openScreen}){openScreen({screenId:"gallery"});}}),
    client.addAgentPanel({
      id: surfacePanelId, title: "Work surface", icon: "PanelsTopLeft",
      params: z.object({ surfaceId: z.string().min(1) }),
      identity: ({ agentId,surfaceId }) => JSON.stringify([agentId,surfaceId]),
      Component: SurfacePanel,
    }),
    client.addAgentPanel({ id:listPanelId,title:"Work surfaces",icon:"ListTodo",Component:WorkList }),
    client.addTimelineRenderer({kind:"surface",version:1,schema:timelineSchema,Component:SurfaceTimeline}),
    client.addComposerPillItem({id:"work-surfaces",title:"Work surfaces",Component:WorkComposerPill}),
    client.addCommandCenterItem({
      id:"open-work-surfaces",title:"Open work surfaces",icon:"ListTodo",context:"agent",
      onSelect({ agent, workspaceLayout }) {
        workspaceLayout.open({panelId:listPanelId,params:{agentId:agent.id}},{placement:{type:"beside"}});
      },
    }),
  ];
  return () => { for(const dispose of cleanup.reverse()) dispose(); };
}
