import { plainText } from "../shared/markdown";
import { DisplayText } from "./display-text";
import type { PluginAgentPanelProps, PluginComposerPillItemProps, PluginTimelineItemProps, PluginWorkspaceLayout } from "@getpaseo/plugin/client";
import { useAgent, useSettings, useSubscription, useWorkspaceLayout } from "@getpaseo/plugin/client";
import { defineSettings, type PluginTheme } from "@getpaseo/plugin";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { timelineSchema, paneWatchRpc, type PaneEvent } from "../shared/surface";
import { z } from "zod";
import { AnswerRenderer } from "./answer-renderer";
import type { Context, ViewAnchor } from "./surface-context";
import { errorText } from "./requests";
import { useDirtyFields } from "./edit-state";
import { useSurface } from "./surface-controller";
import { canAutoOpen, closeDeleted, existingSurface, openSurface, paneDelivery, surfacePanelId } from "./auto-open";
import { body, card, caption, heading, row, sectionTitle, sizeSpace } from "./design";
import { Action, StatusPill } from "./presentation";
import { chromeColors } from "./theme";

import { useUiPreferences, PluginPreferencesProvider } from "./preferences";

export { surfacePanelId };
const handoffs = new Map<string, ViewAnchor>();
const keyFor = (hostId: string, agentId: string, surfaceId: string) => JSON.stringify([hostId,agentId,surfaceId]);

type SurfacePanelProps = PluginAgentPanelProps<{surfaceId:string}>;
type ViewerProps = {
  theme: PluginTheme; hostId: string; agentId: string; surfaceId: string;
  retired?: boolean; reference?: boolean; workspaceLayout?: PluginWorkspaceLayout; minimumRevision?:number;
  tab?: SurfacePanelProps["tab"];
  initialAnchor?: ViewAnchor; onMeasure?: (componentId: string,y:number) => void;
};

function Notice({ text, colors }: { text: string; colors: PluginTheme["colors"] }) {
  return <Text style={[body(colors),{color:colors.statusDanger}]} accessibilityRole="alert">{text}</Text>;
}

function ViewerBody({ theme, hostId, agentId, surfaceId, retired, reference, workspaceLayout, tab, initialAnchor, onMeasure, reconnect,minimumRevision }:
  ViewerProps & { reconnect: () => void }) {
  const {ko,paneLocation,preferences} = useUiPreferences();
  const colors = chromeColors(theme.colors,preferences.status==="ready"?preferences.values:undefined);
  const controller = useSurface(hostId,agentId,surfaceId,minimumRevision,retired || reference);
  const { surface, pending, failure, ready } = controller;
  const {dirtyFields,setDirty} = useDirtyFields();
  const [layoutFailure,setLayoutFailure] = useState<string>();
  const lastAnchor = useRef<ViewAnchor | undefined>(initialAnchor);
  const dirty = dirtyFields.size > 0 || pending;
  const {setModified,setTitle} = tab ?? {};
  useEffect(() => { setModified?.(dirty); return () => setModified?.(false); }, [dirty,setModified]);
  useEffect(() => { if (surface) setTitle?.(plainText(surface.title)); }, [surface?.title,setTitle]);
  // The Explorer can outlive the conversation's composer (and its pane watch).
  useEffect(()=>{
    if(surface?.deleted && tab && workspaceLayout && workspaceLayout.get().tabs.some(item=>item.id===tab.id))
      workspaceLayout.close(tab.id);
  },[surface?.deleted,tab?.id,workspaceLayout]);
  const showPane = () => {
    if (!workspaceLayout || dirty) return;
    try {
      if (!existingSurface(workspaceLayout,agentId,surfaceId) && lastAnchor.current) {
        handoffs.set(keyFor(hostId,agentId,surfaceId),lastAnchor.current);
      }
      openSurface(workspaceLayout,agentId,surfaceId,paneLocation);
      setLayoutFailure(undefined);
    } catch (error) {
      handoffs.delete(keyFor(hostId,agentId,surfaceId));
      setLayoutFailure(errorText(error));
    }
  };
  const disconnected = controller.subscription.status === "error" || controller.subscription.status === "closed";
  const live = useRef(controller);
  useLayoutEffect(() => { live.current = controller; });
  const hasTab = Boolean(tab);
  const contentContext = useMemo<Context>(() => ({
    colors:theme.colors, pending:pending||!ready||disconnected, events:controller.events,
    change:(...args)=>live.current.change(...args), submit:(...args)=>live.current.send(...args),
    ask:(...args)=>live.current.ask(...args), inPane:hasTab,
    dirty:setDirty, dirtyIds:dirtyFields, focusField:initialAnchor?.field,
    anchor:anchor=>{ lastAnchor.current = anchor; },
  }), [theme.colors,pending,ready,disconnected,hasTab,setDirty,dirtyFields,initialAnchor?.field,controller.events]);
  if (!surface) return <View style={{gap:8,padding:12}}>
    {failure ? <><Notice text={failure} colors={colors}/><Action colors={colors} label="Retry" onPress={reconnect}/></> :
      <Text style={caption(colors)}>Loading work surface…</Text>}
    {disconnected && !failure ? <Action colors={colors} label="Reconnect" onPress={reconnect}/> : null}
  </View>;
  const isReference = retired || reference || surface.deleted;
  const editable=!isReference && ready && !disconnected;
  const status=surface.deleted?"Deleted":pending?"Saving":!ready?"Refreshing":disconnected?"Disconnected":undefined;
  const indicator=status && <StatusPill colors={colors} label={status} tone={surface.deleted||disconnected?"warn":"info"}/>;
  const frame = tab ? undefined : card(colors);
  if (reference && frame) {
    frame.paddingVertical = sizeSpace(colors,4);
    if (frame.padding != null) frame.paddingHorizontal = sizeSpace(colors,8);
  }
  return <View style={{backgroundColor:colors.surface0,...frame,gap:14}}>
    <View style={[row,{justifyContent:"space-between"}]}>
      <View style={[{flex:1,minWidth:120,gap:2},editable&&{flexDirection:"row",alignItems:"center",minHeight:32}]}>
        <DisplayText style={[sectionTitle(colors),editable&&{flex:1,minWidth:0}]}>{surface.title}</DisplayText>
        {/* Preserve the width of a wrapped title and the row height across saves. */}
        {editable?<View style={{width:80,alignItems:"flex-end"}}>{indicator}</View>:indicator}
      </View>
      {!tab && workspaceLayout && !surface.deleted ? <Action colors={colors} label={ko?"패널 열기":"Open pane"} disabled={dirty} onPress={showPane}/> : null}
    </View>
    {layoutFailure ? <Notice text={layoutFailure} colors={colors}/> : null}
    {!tab && dirtyFields.size > 0 && workspaceLayout ? <Text style={{color:colors.foregroundMuted,fontSize:12}}>Save or reset the edited fields before opening the pane.</Text> : null}
    {failure ? <><Notice text={failure} colors={colors}/><Action colors={colors} label="Refresh" onPress={() => { void controller.refresh(); }}/></> : null}
    {disconnected ? <><Notice text={controller.subscription.status === "error" ? controller.subscription.error.message : "Live updates disconnected"} colors={colors}/>
      <Action colors={colors} label="Reconnect" disabled={dirty} onPress={reconnect}/></> : null}
    {!isReference && surface.conflicts.length ? <View style={{gap:8}}>
      {surface.conflicts.map(conflict => <View key={conflict.componentId + ":" + conflict.prop} style={{gap:6,padding:10,borderWidth:1,borderColor:colors.statusWarning,borderRadius:8}}>
        <Text style={{color:colors.foreground,fontWeight:"600"}}>Input changed while you were editing</Text>
        <Text style={{color:colors.foregroundMuted}}>Your input: {JSON.stringify(conflict.value)}. Latest: {JSON.stringify(conflict.serverValue)}.</Text>
        <View style={{flexDirection:"row",flexWrap:"wrap",gap:8}}>
          <Action colors={colors} label="Keep my input" disabled={pending} onPress={() => { void controller.change({componentId:conflict.componentId,prop:conflict.prop,value:conflict.value,resolve:"user"}); }}/>
          <Action colors={colors} label="Use latest" disabled={pending} onPress={() => { void controller.change({componentId:conflict.componentId,prop:conflict.prop,value:conflict.value,resolve:"server"}); }}/>
        </View>
      </View>)}
    </View> : null}
    {!isReference && surface.root ? <AnswerRenderer surface={{...surface,root:surface.root}} onMeasure={onMeasure}
      secondaryAccentOverride={preferences.status==="ready"?preferences.values.secondaryAccent:undefined} context={{...contentContext,hostId}}/> : null}
  </View>;
}

function SurfaceViewer(props:ViewerProps) {
  const [generation,setGeneration] = useState(0);
  return <ViewerBody key={keyFor(props.hostId,props.agentId,props.surfaceId)+":"+generation}
    {...props} reconnect={() => setGeneration(value=>value+1)}/>;
}

type TimelineData = z.infer<typeof timelineSchema>;
function TimelineWithWorkspace(props: PluginTimelineItemProps<TimelineData> & { workspaceId: string }) {
  const {ko,paneLocation,preferences} = useUiPreferences();
  const workspaceLayout = useWorkspaceLayout(props.workspaceId);
  const { theme,host,agentId,item } = props;
  const [openError,setOpenError] = useState<string>();
  const colors = chromeColors(theme.colors,preferences.status==="ready"?preferences.values:undefined);
  if (item.data.retired) return <View style={{...card(colors),gap:6,marginVertical:6,padding:10}}>
    <DisplayText style={heading(colors)}>{item.data.title}</DisplayText>
    <Text style={caption(colors)}>Updated later in this conversation</Text>
    <Action colors={colors} label={ko?"패널 열기":"Open pane"} onPress={()=>{try{openSurface(workspaceLayout,agentId,item.data.surfaceId,paneLocation);setOpenError(undefined);}catch(error){setOpenError(errorText(error));}}}/>
    {openError?<Notice text={openError} colors={colors}/>:null}
  </View>;
  return <View style={{marginVertical:item.data.presentation==="pane"?0:6}}>
    <SurfaceViewer theme={theme} hostId={host.id} agentId={agentId} surfaceId={item.data.surfaceId}
      minimumRevision={item.data.revision} retired={item.data.retired} reference={item.data.presentation === "pane"} workspaceLayout={workspaceLayout}/>
  </View>;
}

function TimelineBody(props: PluginTimelineItemProps<TimelineData>) {
  const workspaceId = useAgent(props.agentId,agent=>agent.workspaceId);
  if (!workspaceId) return <SurfaceViewer theme={props.theme} hostId={props.host.id} agentId={props.agentId} surfaceId={props.item.data.surfaceId}
    minimumRevision={props.item.data.revision} retired={props.item.data.retired} reference={props.item.data.presentation === "pane"} />;
  return <TimelineWithWorkspace {...props} workspaceId={workspaceId}/>;
}

export function SurfaceTimeline(props: PluginTimelineItemProps<TimelineData>) {
  return <PluginPreferencesProvider><TimelineBody {...props}/></PluginPreferencesProvider>;
}

function PanelContent({theme,host,params,tab,layout,workspaceId}: SurfacePanelProps) {
  const workspaceLayout=useWorkspaceLayout(workspaceId);
  const surfaceKey=keyFor(host.id,params.agentId,params.surfaceId);
  const [initialAnchor] = useState(() => { const anchor=handoffs.get(surfaceKey); handoffs.delete(surfaceKey); return anchor; });
  const scrollRef = useRef<ScrollView>(null);
  const initialOffset = (() => {
    const saved=tab.state;
    return saved && typeof saved==="object" && "scrollOffset" in saved && typeof saved.scrollOffset==="number" ? saved.scrollOffset : 0;
  })();
  const restored = useRef(false);
  const [anchorRestored,setAnchorRestored] = useState(false);
  const restoring = useRef(false);
  const scrollOffset = useRef(initialOffset);
  const scrollTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const {setState} = tab;
  useEffect(() => () => { if(scrollTimer.current) clearTimeout(scrollTimer.current); },[]);
  const onMeasure = (id:string,y:number) => {
    if (initialAnchor?.componentId !== id || restoring.current || !scrollRef.current) return;
    restoring.current=true;
    setAnchorRestored(true);
    requestAnimationFrame(()=>scrollRef.current?.scrollTo({y:Math.max(0,y),animated:false}));
  };
  return <ScrollView ref={scrollRef} style={{flex:1,backgroundColor:theme.colors.surface0}}
    contentContainerStyle={{padding:layout.compact?8:14}}
    onContentSizeChange={(_,height) => {
      if (!restored.current && height > 80) {
        restored.current=true;
        if (!initialAnchor) scrollRef.current?.scrollTo({y:initialOffset,animated:false});
      }
    }}
    onScroll={event => {
      scrollOffset.current=event.nativeEvent.contentOffset.y;
      if(scrollTimer.current) clearTimeout(scrollTimer.current);
      scrollTimer.current=setTimeout(()=>setState({scrollOffset:scrollOffset.current}),180);
    }} scrollEventThrottle={60}>
    <SurfaceViewer theme={theme} hostId={host.id} agentId={params.agentId} surfaceId={params.surfaceId}
      tab={tab} workspaceLayout={workspaceLayout} onMeasure={initialAnchor&&!anchorRestored?onMeasure:undefined} initialAnchor={initialAnchor}/>
  </ScrollView>;
}

export function SurfacePanel(props:SurfacePanelProps) {
  return <PluginPreferencesProvider><PanelContent key={keyFor(props.host.id,props.params.agentId,props.params.surfaceId)} {...props}/></PluginPreferencesProvider>;
}

export function PaneAutoOpen(props:PluginComposerPillItemProps) {
  return <PaneFollower key={keyFor(props.host.id,props.agentId,props.workspaceId)} {...props}/>;
}

type PaneRequest=NonNullable<PaneEvent["open"]>;

function PaneFollower({agentId,workspaceId,host}:PluginComposerPillItemProps) {
  const layout=useWorkspaceLayout(workspaceId);
  const [pending,setPending]=useState<PaneRequest[]>();
  useSubscription(paneWatchRpc,{agentId},({open,deleted})=>{
    // The server already limits recovery to the newest pane. Do not coalesce
    // individual live opens while React batches callbacks or preferences load.
    setPending(previous=>{
      const queue=deleted.length ? previous?.filter(item=>!deleted.includes(item.surfaceId)) : previous;
      if(!open || queue?.some(item=>item.position===open.position))return queue;
      return [...(queue??[]),open];
    });
    closeDeleted(layout,agentId,deleted);
  });
  return pending ? <OpenPending hostId={host.id} layout={layout} agentId={agentId} pending={pending} setPending={setPending}/> : null;
}

// Device settings are shared across hosts. Keep independent cursors so simultaneous
// workspace restores cannot overwrite another conversation's acknowledgement.
function OpenPending({hostId,layout,agentId,pending,setPending}:{
  hostId:string;layout:PluginWorkspaceLayout;agentId:string;pending:PaneRequest[];
  setPending:(update:(queue:PaneRequest[]|undefined)=>PaneRequest[]|undefined)=>void;
}) {
  const [cursor]=useState(()=>defineSettings({
    id:"pane_"+Array.from(JSON.stringify([hostId,agentId]),c=>c.codePointAt(0)!.toString(36)).join("_"),
    scope:"device",version:1,schema:z.object({position:z.number().int().nonnegative().default(0)}),
  }));
  const seen=useSettings(cursor);
  const {preferences,paneLocation}=useUiPreferences();
  const focused=useWorkspaceLayout(layout.workspaceId,state=>canAutoOpen(state,agentId));
  const delivery=paneDelivery(layout,agentId);
  useEffect(()=>{
    if(!pending.length || seen.status==="loading" || preferences.status==="loading")return;
    if(seen.status==="ready")delivery.handled=Math.max(delivery.handled,seen.values.position);
    for(const {position,surfaceId} of pending){
      const copied=delivery.earlyCopies.delete(surfaceId);
      if(position<=delivery.handled)continue;
      if(!copied && !existingSurface(layout,agentId,surfaceId)){
        if(!focused || !canAutoOpen(layout.get(),agentId))break;
        try { openSurface(layout,agentId,surfaceId,paneLocation); }
        catch(error){ console.warn("Interactive UI: could not auto-open work pane",errorText(error)); break; }
      }
      delivery.handled=position;
    }
    const through=delivery.handled;
    if(pending[0].position<=through)setPending(queue=>queue?.filter(item=>item.position>through));
  },[pending,focused,delivery,seen.status,seen.status==="ready" && seen.values.position,preferences.status,paneLocation,layout,agentId,setPending]);

  // Persist only the highest delivered position. A failed write must not reset
  // local delivery, and waiting for storage must not delay the next live pane.
  const saving=useRef(false);
  const retried=useRef(0);
  const settled=useRef(0);
  const [,wake]=useState(0);
  useEffect(()=>{
    const position=delivery.handled;
    if(seen.status!=="ready" || seen.saving || saving.current || position<=seen.values.position ||
       position<=settled.current)return;
    saving.current=true;
    void seen.save({position},seen.revision).then(async saved=>{
      if(saved || retried.current===position){
        settled.current=position;
        if(!saved)console.warn("Interactive UI: pane position was not saved on this device");
      } else {
        retried.current=position;
        await seen.reload();
      }
    }).catch(error=>console.warn("Interactive UI: pane settings unavailable",errorText(error))).finally(()=>{
      saving.current=false;
      if(delivery.handled>settled.current)wake(n=>n+1);
    });
  });
  return null;
}
