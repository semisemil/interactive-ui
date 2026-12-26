import type { ComponentType } from "react";
import { ComposerLookup } from "./client/form-delivery";
import type { PluginClientContext } from "@getpaseo/plugin/client";
import { z } from "zod";
import { timelineSchema } from "./shared/surface";
import { surfacePanelId, SurfacePanel, SurfaceTimeline, PaneAutoOpen } from "./client/surfaces";
import { inlineViewSchema } from "./shared/inline";
import { paneProseSchema,paneFailureSchema } from "./shared/pane-fence";
import { PaneProse,PaneFailure } from "./client/pane-command";
import { ProtocolTimeline,protocolMessage } from "./client/protocol-timeline";
import { InlineTimeline } from "./client/inline";
import { GalleryScreen } from "./client/gallery";
import { ComponentThemeSettings, ThemeSettings } from "./client/appearance-settings";
import { GeneralSettings } from "./client/general-settings";
import { SessionMode } from "./client/session-mode";
import { buildSlashIuiMessage } from "./client/slash-command";
import { pluginMessages } from "./client/i18n";

export default function contribute(client: PluginClientContext) {
  const lookup = client.composers.bind(client);
  function withComposerLookup<Props extends object>(Component: ComponentType<Props>) {
    return function DeliverySurface(props: Props) {
      return <ComposerLookup.Provider value={lookup}><Component {...props}/></ComposerLookup.Provider>;
    };
  }

  const cleanup = [
    client.addSettingsScreen({id:"general",title:pluginMessages.message("tabGeneral"),icon:"SlidersHorizontal",Component:GeneralSettings}),
    client.addSettingsScreen({id:"appearance",title:pluginMessages.message("tabTheme"),icon:"Palette",Component:ThemeSettings}),
    client.addSettingsScreen({id:"components",title:pluginMessages.message("tabComponents"),icon:"LayoutGrid",Component:ComponentThemeSettings}),
    client.addSlashCommand({
      name:"iui",
      description:pluginMessages.message("slashIuiDescription"),
      argumentHint:pluginMessages.message("slashIuiHint"),
      context:"agent",
      async onSubmit({agent,args,paseo}) {
        const message = buildSlashIuiMessage(agent, args);
        if (message) await paseo.agents.ref(agent.id).send(message);
      },
    }),
    client.addTimelineTransformer({id:"inline-openui",query:{itemType:"assistant_message"},transform({item,phase}){
      if(/^ {0,3}```(?:openui-(?:lang|pane)|answer)(?:\s|$)/m.test(item.text))return {items:[{type:"plugin",kind:"protocol-message",version:1,data:{text:item.text,phase}}]};
    }}),
    client.addTimelineRenderer({kind:"protocol-message",version:1,schema:protocolMessage,Component:withComposerLookup(ProtocolTimeline)}),
    client.addTimelineRenderer({kind:"pane-prose",version:1,schema:paneProseSchema,Component:PaneProse}),
    client.addTimelineRenderer({kind:"pane-failure",version:1,schema:paneFailureSchema,Component:PaneFailure}),
    client.addTimelineRenderer({kind:"inline-openui",version:1,schema:inlineViewSchema,Component:withComposerLookup(InlineTimeline)}),
    client.addScreen({id:"gallery",title:pluginMessages.message("galleryTitle"),Component:GalleryScreen}),
    client.addCommandCenterItem({id:"open-gallery",title:pluginMessages.message("openGallery"),icon:"Layers",context:"global",onSelect({openScreen}){openScreen({screenId:"gallery"});}}),
    client.addAgentPanel({
      id: surfacePanelId, title: "Interactive UI", icon: "PanelsTopLeft",
      locations: ["explorer", "workspace"],
      minWidth: 420,
      params: z.object({ surfaceId: z.string().min(1) }),
      identity: ({ agentId,surfaceId }) => JSON.stringify([agentId,surfaceId]),
      Component: withComposerLookup(SurfacePanel),
    }),
    client.addTimelineRenderer({kind:"surface",version:1,schema:timelineSchema,Component:withComposerLookup(SurfaceTimeline)}),
    client.addComposerPillItem({id:"pane-auto-open",title:"Interactive UI",Component:PaneAutoOpen}),
    client.addComposerItem({id:"session-mode",Component:SessionMode}),
  ];
  return () => { for(const dispose of cleanup.reverse()) dispose(); };
}
