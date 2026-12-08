import type { PluginAgentPanelProps, PluginComposerPillItemProps, PluginTimelineItemProps, PluginWorkspaceLayout } from "@getpaseo/plugin/client";
import { useAgent, useRpc, useSubscription, useWorkspaceLayout } from "@getpaseo/plugin/client";
import { ComposerPill } from "@getpaseo/plugin/client/ui";
import type { PluginTheme } from "@getpaseo/plugin";
import { useCallback, useEffect, useRef, useState } from "react";
import { ScrollView, Text, TextInput, View } from "react-native";
import { createPresetRpc, listRpc, timelineSchema, watchRpc, type SurfaceSummary, type PresetId } from "../shared/surface";
import type { z } from "zod";
import { Action, SurfaceContent, type ViewAnchor } from "./surface-content";
import { errorText, operationId, useSurface } from "./surface-controller";
import { canAutoOpen } from "./auto-open";
import { card, caption, heading, row } from "./design";
import { StatusPill } from "./presentation";

export const surfacePanelId = "surface";
export const listPanelId = "surfaces";
const qualifiedPanelId = "interactive-ui/surface";
const handoffs = new Map<string, ViewAnchor>();
const handledOpenRequests = new Set<string>();
const keyFor = (hostId: string, agentId: string, surfaceId: string) => JSON.stringify([hostId,agentId,surfaceId]);

function existingSurface(layout: PluginWorkspaceLayout, agentId: string, surfaceId: string) {
  return layout.get().tabs.find(tab => tab.panelId === qualifiedPanelId && tab.params.agentId === agentId && tab.params.surfaceId === surfaceId);
}

function openSurface(layout: PluginWorkspaceLayout, agentId: string, surfaceId: string, split = false) {
  const existing = existingSurface(layout,agentId,surfaceId);
  const focusedPaneId = layout.get().focusedPaneId;
  const placement = split && focusedPaneId ? {type:"split" as const,paneId:focusedPaneId,side:"right" as const} : {type:"beside" as const};
  if (existing && split && focusedPaneId) {
    layout.move(existing.id,placement);
    layout.focus(existing.id);
  } else {
    layout.open({panelId:surfacePanelId,params:{agentId,surfaceId}},{placement});
  }
}

type ViewerProps = {
  theme: PluginTheme; hostId: string; agentId: string; surfaceId: string;
  retired?: boolean; reference?: boolean; workspaceLayout?: PluginWorkspaceLayout; minimumRevision?:number;
  onModified?: (modified: boolean) => void; onTitle?: (title: string) => void;
  initialAnchor?: ViewAnchor; onMeasure?: (componentId: string,y:number) => void;
};

function Notice({ text, colors }: { text: string; colors: PluginTheme["colors"] }) {
  return <Text style={{color:colors.statusDanger,fontSize:13}} accessibilityRole="alert">{text}</Text>;
}

function ViewerBody({ theme, hostId, agentId, surfaceId, retired, reference, workspaceLayout, onModified, onTitle, initialAnchor, onMeasure, reconnect,minimumRevision }:
  ViewerProps & { reconnect: () => void }) {
  const {colors} = theme;
  const controller = useSurface(hostId,agentId,surfaceId,minimumRevision);
  const { surface, pending, failure, ready } = controller;
  const [dirtyFields,setDirtyFields] = useState<ReadonlySet<string>>(new Set());
  const [layoutFailure,setLayoutFailure] = useState<string>();
  const lastAnchor = useRef<ViewAnchor | undefined>(initialAnchor);
  const dirty = dirtyFields.size > 0 || pending;
  useEffect(() => { onModified?.(dirty); return () => onModified?.(false); }, [dirty,onModified]);
  useEffect(() => { if (surface) onTitle?.(surface.title); }, [surface?.title,onTitle]);
  const setDirty = useCallback((id:string,value:boolean) => {
    setDirtyFields(previous => {
      if (previous.has(id) === value) return previous;
      const next = new Set(previous);
      if (value) next.add(id); else next.delete(id);
      return next;
    });
  },[]);
  const showPane = () => {
    if (!workspaceLayout || dirty) return;
    try {
      if (!existingSurface(workspaceLayout,agentId,surfaceId) && lastAnchor.current) {
        handoffs.set(keyFor(hostId,agentId,surfaceId),lastAnchor.current);
      }
      openSurface(workspaceLayout,agentId,surfaceId);
      setLayoutFailure(undefined);
    } catch (error) {
      handoffs.delete(keyFor(hostId,agentId,surfaceId));
      setLayoutFailure(errorText(error));
    }
  };
  const disconnected = controller.subscription.status === "error" || controller.subscription.status === "closed";
  if (!surface) return <View style={{gap:8,padding:12}}>
    {failure ? <><Notice text={failure} colors={colors}/><Action colors={colors} label="Retry" onPress={reconnect}/></> :
      <Text style={{color:colors.foregroundMuted}}>Loading work surface…</Text>}
    {disconnected && !failure ? <Action colors={colors} label="Reconnect" onPress={reconnect}/> : null}
  </View>;
  const isReference = retired || reference || surface.deleted;
  return <View style={{...(onTitle?{}:card(colors)),gap:14,backgroundColor:colors.surface0}}>
    <View style={[row,{justifyContent:"space-between"}]}>
      <View style={{flex:1,minWidth:120,gap:2}}>
        <Text style={{...heading(colors),fontSize:18,lineHeight:25}}>{surface.title}</Text>
        <View style={row}>
          <StatusPill colors={colors} label={surface.deleted?"Deleted":pending?"Saving":!ready?"Refreshing":retired?"Updated":reference?"Work pane":disconnected?"Disconnected":"Live"} tone={surface.deleted||disconnected?"warn":pending?"info":retired||reference?"neutral":"good"}/>
          <Text style={caption(colors)}>Revision {surface.revision}</Text>
        </View>
      </View>
      {workspaceLayout && !surface.deleted ? <Action colors={colors} label="Open in work pane" disabled={dirty} onPress={showPane}/> : null}
    </View>
    {layoutFailure ? <Notice text={layoutFailure} colors={colors}/> : null}
    {dirtyFields.size > 0 && workspaceLayout ? <Text style={{color:colors.foregroundMuted,fontSize:12}}>Save or reset the edited fields before opening the pane.</Text> : null}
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
    {!isReference ? <SurfaceContent surface={surface} onMeasure={onMeasure} context={{
      colors,pending:pending||!ready||disconnected,change:controller.change,submit:controller.send,
      dirty:setDirty,anchor:anchor => { lastAnchor.current = anchor; },focusField:initialAnchor?.field,
    }}/> : null}
  </View>;
}

function SurfaceViewer(props:ViewerProps) {
  const [generation,setGeneration] = useState(0);
  return <ViewerBody key={keyFor(props.hostId,props.agentId,props.surfaceId)+":"+generation}
    {...props} reconnect={() => setGeneration(value=>value+1)}/>;
}

type TimelineData = z.infer<typeof timelineSchema>;
function TimelineWithWorkspace(props: PluginTimelineItemProps<TimelineData> & { workspaceId: string }) {
  const workspaceLayout = useWorkspaceLayout(props.workspaceId);
  const { theme,host,agentId,item } = props;
  const [openError,setOpenError] = useState<string>();
  if (item.data.retired) return <View style={{gap:6,marginVertical:6,padding:10,borderColor:theme.colors.border,borderWidth:1,borderRadius:8}}>
    <Text style={{color:theme.colors.foreground,fontWeight:"600"}}>{item.data.title}</Text>
    <Text style={{color:theme.colors.foregroundMuted,fontSize:12}}>Updated later in this conversation</Text>
    <Action colors={theme.colors} label="Open in work pane" onPress={()=>{try{openSurface(workspaceLayout,agentId,item.data.surfaceId);setOpenError(undefined);}catch(error){setOpenError(errorText(error));}}}/>
    {openError?<Notice text={openError} colors={theme.colors}/>:null}
  </View>;
  return <View style={{marginVertical:6}}>
    <SurfaceViewer theme={theme} hostId={host.id} agentId={agentId} surfaceId={item.data.surfaceId}
      minimumRevision={item.data.revision} retired={item.data.retired} reference={item.data.presentation === "pane"} workspaceLayout={workspaceLayout}/>
  </View>;
}

export function SurfaceTimeline(props: PluginTimelineItemProps<TimelineData>) {
  const agent = useAgent(props.agentId);
  if (!agent) return <SurfaceViewer theme={props.theme} hostId={props.host.id} agentId={props.agentId} surfaceId={props.item.data.surfaceId}
    minimumRevision={props.item.data.revision} retired={props.item.data.retired} reference={props.item.data.presentation === "pane"} />;
  return <TimelineWithWorkspace {...props} workspaceId={agent.workspaceId}/>;
}

type SurfacePanelProps = PluginAgentPanelProps<{surfaceId:string}>;

function PanelContent({theme,host,params,tab,layout}: SurfacePanelProps) {
  const surfaceKey=keyFor(host.id,params.agentId,params.surfaceId);
  const [initialAnchor] = useState(() => { const anchor=handoffs.get(surfaceKey); handoffs.delete(surfaceKey); return anchor; });
  const scrollRef = useRef<ScrollView>(null);
  const initialOffset = (() => {
    const saved=tab.state;
    return saved && typeof saved==="object" && "scrollOffset" in saved && typeof saved.scrollOffset==="number" ? saved.scrollOffset : 0;
  })();
  const restored = useRef(false);
  const anchorRestored = useRef(false);
  const scrollOffset = useRef(initialOffset);
  const scrollTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const {setModified,setTitle,setState} = tab;
  useEffect(() => () => { if(scrollTimer.current) clearTimeout(scrollTimer.current); },[]);
  const onMeasure = (id:string,y:number) => {
    if (initialAnchor?.componentId !== id || anchorRestored.current || !scrollRef.current) return;
    anchorRestored.current=true;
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
      onTitle={setTitle} onModified={setModified} onMeasure={onMeasure} initialAnchor={initialAnchor}/>
  </ScrollView>;
}

export function SurfacePanel(props:SurfacePanelProps) {
  return <PanelContent key={keyFor(props.host.id,props.params.agentId,props.params.surfaceId)} {...props}/>;
}

function WorkListBody({theme,params,workspaceId,layout,reconnect}:PluginAgentPanelProps & {reconnect:()=>void}) {
  const { colors }=theme;
  const list = useRpc(listRpc);
  const create = useRpc(createPresetRpc);
  const workspaceLayout = useWorkspaceLayout(workspaceId);
  const [items,setItems] = useState<Record<string,SurfaceSummary>>({});
  const [title,setTitle] = useState("");
  const [loading,setLoading] = useState(true);
  const [creating,setCreating] = useState(false);
  const [failure,setFailure] = useState<string>();
  const accept = useCallback((incoming:SurfaceSummary[]) => setItems(previous => {
    const next={...previous};
    for(const surface of incoming) if(surface.agentId===params.agentId && (!next[surface.surfaceId] || next[surface.surfaceId].revision<=surface.revision)) next[surface.surfaceId]=surface;
    return next;
  }),[params.agentId]);
  useEffect(() => {
    let active=true;
    void list({agentId:params.agentId}).then(value=>{
      if(active) {accept(value);setLoading(false);}
    },error=>{if(active){setFailure(errorText(error));setLoading(false);}});
    return ()=>{active=false;};
  },[list,params.agentId,accept]);
  const subscription = useSubscription(watchRpc,{agentId:params.agentId},event=>accept([event.surface]));
  function show(surfaceId:string,split=false) {
    try {openSurface(workspaceLayout,params.agentId,surfaceId,split);setFailure(undefined);}
    catch(error){setFailure(errorText(error));}
  }
  async function newPreset(presetId:PresetId) {
    setCreating(true);setFailure(undefined);
    try {
      const result=await create({agentId:params.agentId,presetId,title:title.trim()||presetId,operationId:operationId()});
      if(!result.ok || !result.surface) throw new Error(result.error??"Could not create work surface");
      accept([result.surface]);setTitle("");show(result.surface.surfaceId);
    } catch(error) {setFailure(errorText(error));}
    finally {setCreating(false);}
  }
  const surfaces=Object.values(items).filter(surface=>!surface.deleted).sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt));
  return <ScrollView style={{flex:1,backgroundColor:colors.surface0}} contentContainerStyle={{gap:16,padding:layout.compact?12:18}}>
    <View style={{gap:4}}>
      <Text style={{color:colors.foreground,fontSize:21,fontWeight:"700"}}>Work surfaces</Text>
      <Text style={{color:colors.foregroundMuted,fontSize:13}}>Persistent work for this agent. Closing a pane does not delete its work.</Text>
    </View>
    <View style={{gap:8,borderColor:colors.border,borderWidth:1,borderRadius:10,padding:12}}>
      <Text style={{color:colors.foreground,fontWeight:"600"}}>Create a work surface</Text>
      <TextInput accessibilityLabel="Work surface title" placeholder="Optional title" placeholderTextColor={colors.foregroundMuted}
        style={{color:colors.foreground,borderColor:colors.border,borderWidth:1,borderRadius:6,padding:9}}
        value={title} onChangeText={setTitle} maxLength={160} editable={!creating}/>
      <View style={{flexDirection:"row",flexWrap:"wrap",gap:8}}>
        <Action colors={colors} primary label="New Todo" disabled={creating} onPress={()=>{void newPreset("Todo");}}/>
        <Action colors={colors} label="New Plan" disabled={creating} onPress={()=>{void newPreset("Plan");}}/>
        <Action colors={colors} label="New Kanban" disabled={creating} onPress={()=>{void newPreset("Kanban");}}/>
        <Action colors={colors} label="New Schedule" disabled={creating} onPress={()=>{void newPreset("Schedule");}}/>
      </View>
    </View>
    {failure?<Notice text={failure} colors={colors}/>:null}
    {subscription.status==="closed"||subscription.status==="error"?<Action colors={colors} label="Reconnect" onPress={reconnect}/>:null}
    {loading?<Text style={{color:colors.foregroundMuted}}>Loading work surfaces…</Text>:
      !surfaces.length?<Text style={{color:colors.foregroundMuted}}>No work surfaces. Create one or ask the agent.</Text>:null}
    {surfaces.map(surface=><View key={surface.surfaceId} style={{gap:8,borderBottomWidth:1,borderColor:colors.border,paddingBottom:12}}>
      <Text style={{color:colors.foreground,fontWeight:"600",fontSize:15}}>{surface.title}</Text>
      <Text style={{color:colors.foregroundMuted,fontSize:12}}>Revision {surface.revision} | {surface.presentation==="pane"?"Work pane":"Inline"}</Text>
      <View style={{flexDirection:"row",flexWrap:"wrap",gap:8}}>
        <Action colors={colors} label="Open" accessibilityLabel={"Open " + surface.title} onPress={()=>show(surface.surfaceId)}/>
        {!layout.compact?<Action colors={colors} label="Separate pane" accessibilityLabel={"Open " + surface.title + " in separate pane"} onPress={()=>show(surface.surfaceId,true)}/>:null}
      </View>
    </View>)}
  </ScrollView>;
}
export function WorkList(props:PluginAgentPanelProps) {
  const [generation,setGeneration]=useState(0);
  return <WorkListBody key={props.params.agentId+":"+generation} {...props} reconnect={()=>setGeneration(n=>n+1)}/>;
}

export function WorkComposerPill({agentId,workspaceId,host}:PluginComposerPillItemProps) {
  const layout=useWorkspaceLayout(workspaceId);
  useSubscription(watchRpc,{agentId,eventsOnly:true},event=>{
    if(event.type!=="open"||!event.requestId||event.surface.deleted) return;
    const requestKey=JSON.stringify([host.id,agentId,event.requestId]);
    if(handledOpenRequests.has(requestKey)) return;
    handledOpenRequests.add(requestKey);
    if(handledOpenRequests.size>1024) {
      const oldest=handledOpenRequests.values().next().value;
      if(oldest) handledOpenRequests.delete(oldest);
    }
    if(!canAutoOpen(layout.get(),agentId)) return;
    try {openSurface(layout,agentId,event.surface.surfaceId);} catch(error) { console.warn("Interactive UI: could not auto-open work pane",errorText(error)); }
  });
  return <ComposerPill icon="PanelsTopLeft" label="Work" title="Open work surfaces"
    onPress={()=>{layout.open({panelId:listPanelId,params:{agentId}},{placement:{type:"beside"}});}}/>;
}

