import type { PluginAgentSnapshot } from "@getpaseo/plugin";
import { memo, useMemo, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Platform, Text, View } from "react-native";
import { usePluginPreferences, useUiPreferences, PluginPreferencesProvider } from "./preferences";
import { MotionPressable } from "./motion";
import { HoldProse } from "./drag-area";
import { HoverTip } from "./hover-tip";
import { captionFaceSize, controlBox } from "./presentation";
import { Icon, Markdown } from "@getpaseo/plugin/client/ui";
import { useAgent, useWorkspaceLayout, type PluginTimelineItemProps } from "@getpaseo/plugin/client";
import type { z } from "zod";
import { openSurface } from "./auto-open";
import { isInlineOnly, sessionProtocol } from "../shared/session-mode";
import { catalogKey,retiredCall } from "../shared/authoring-source";
import { disabledCall, disabledProjection, sessionDisabled, type UsageComponent } from "../shared/component-usage";
import { inlineViewSchema } from "../shared/inline";
import { SurfaceContent, type SurfaceOverrides } from "./surface-content";
import { useMessageBatch } from "./batch-submit";
import type { SegmentBatchState } from "./batch-state";
import { body, caption, inset, isDesktop, type Colors } from "./design";
import { paneCopyStyle } from "./form-styles";
import { useFormDelivery } from "./form-delivery";
import { RenderDiagnostic } from "./feedback";
import { chromeColors } from "./theme";
import { useInlineDraft, useInlineSurface, type InlineProgram } from "./inline-controller";

type InlineData = z.infer<typeof inlineViewSchema>;

const paneIcon = {
  svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M15 4v16M6 12h6m-3-3 3 3-3 3"/></svg>',
};

type TimelineAgent = {catalogVersion?:number; protocol: "openui" | "a2ui"; workspaceId?: string; disabled?:readonly UsageComponent[]; loading?:boolean};
const defaultTimelineAgent: TimelineAgent = {protocol: "openui"};
const loadingAgent: TimelineAgent = {protocol:"openui",loading:true};

export function useTimelineAgent(agentId: string) {
  // One observer per timeline message, regardless of the number of fences.
  // Return the same snapshot when only volatile agent fields changed.
  const select = useMemo(() => {
    let previous = defaultTimelineAgent;
    return (agent: PluginAgentSnapshot) => {
      const protocol = sessionProtocol(agent.labels, agent.metadata);
      const workspaceId = agent.labels["interactive-ui.enabled"] !== "false" && !isInlineOnly(agent.labels, agent.metadata)
        ? agent.workspaceId : undefined;
      const disabled=sessionDisabled(agent.metadata);
      const catalogVersion=Number(agent.metadata[catalogKey]) || undefined;
      if (previous.catalogVersion!==catalogVersion || previous.protocol !== protocol || previous.workspaceId !== workspaceId ||
        (previous.disabled?.length ?? 0)!==disabled.length || disabled.some((id,index)=>previous.disabled?.[index]!==id))
        previous = {protocol, workspaceId, disabled,catalogVersion};
      return previous;
    };
  }, []);
  // Wait for the conversation’s protocol and component selection.
  return useAgent(agentId, select) ?? loadingAgent;
}

export function InlineTimeline({item, theme, agentId, host, timestamp}: PluginTimelineItemProps<InlineData>) {
  const agent = useTimelineAgent(agentId);
  return <PluginPreferencesProvider>
    <InlineSegment {...item.data} colors={theme.colors} hostId={host.id} agentId={agentId} timestamp={timestamp} {...agent}/>
  </PluginPreferencesProvider>;
}

export const InlineSegment = memo(function InlineSegment(props: InlineData & {
  colors: Colors; hostId: string; agentId: string; timestamp: Date; segmentId?: number; streamingSource?: string; continuing?: boolean;
} & TimelineAgent) {
  const {before, after, hostId, agentId, protocol, workspaceId, colors, segmentId, timestamp} = props;
  const delivery = useFormDelivery(agentId);
  const source="source" in props ? props.source : props.streamingSource;
  const retired=useMemo(()=>source && props.catalogVersion && retiredCall(source,props.catalogVersion),[source,props.catalogVersion]);
  const blocked=useMemo(()=>source && props.disabled?.length ? disabledCall(source,props.disabled) : undefined,[source,props.disabled]);
  // Streaming can change the timestamp without changing the mounted card.
  const key = JSON.stringify([hostId, agentId, protocol, segmentId, "source" in props && props.source]);
  // Paseo follows the end of a growing message. Reserve the first line using
  // the host's actual Markdown metrics, and defer further growth during a grab.
  const [held,setHeld]=useState<{key:string;after:string}>();
  const pinned=held?.key===key;
  const prose=pinned?held.after:after;
  const hold=props.continuing ? ()=>{
    setHeld({key,after});
    return ()=>setHeld(undefined);
  } : undefined;
  return <HoldProse.Provider value={hold}><View style={{ gap: 10 }}>
    {before ? <Markdown>{before}</Markdown> : null}
    {props.loading ? <InlineStatus colors={colors}/> : retired ? <InlineStatus colors={colors} incomplete/> : blocked ? <DisabledNotice name={blocked} colors={colors}/> : "source" in props
      ? <ProgramWithPreferences key={key} timestamp={timestamp} cardKey={key} protocol={protocol} source={props.source} disabled={props.disabled}
          colors={colors} agentId={agentId} workspaceId={workspaceId} delivery={delivery} segmentId={segmentId} compact/>
      : props.streamingSource ? <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
          ref={node=>{if(Platform.OS==="web") (node as unknown as {setAttribute?:(name:string,value:string)=>void})?.setAttribute?.("inert","");}}>
          <ProgramWithPreferences key={props.streamingSource} source={props.streamingSource} disabled={props.disabled} streaming colors={colors} protocol={protocol} compact/>
        </View> : <InlineStatus colors={colors} incomplete={props.status==="incomplete"}/>}
    {prose ? <Markdown>{prose}</Markdown> : props.continuing || pinned ?
      <View pointerEvents="none" aria-hidden style={{opacity:0}}><Markdown>…</Markdown></View> : null}
  </View></HoldProse.Provider>;
});

function DisabledNotice({name,colors}:{name:UsageComponent;colors:Colors}) {
  const {copy,uiLang}=usePluginPreferences();
  return <Text style={caption(colors)}>{uiLang==="ko" ? "이 대화에서 꺼진 컴포넌트: " : "Component turned off for this conversation: "}{copy.components[name]}</Text>;
}

function InlineStatus({ colors: host, incomplete }: { colors: Colors; incomplete?: boolean }) {
  const {ko, preferences} = useUiPreferences();
  const colors = host.styleId ? host : chromeColors(host,preferences.status==="ready"?preferences.values:undefined);
  return <Text style={caption(colors)}>{incomplete
    ? ko ? "이 화면을 표시할 수 없습니다." : "This view could not be displayed."
    : ko ? "화면을 준비하고 있습니다…" : "Preparing the view…"}</Text>;
}

function PromoteAction({workspaceId,agentId,colors,blocked,sceneHint,pending,save}:{
  workspaceId:string;agentId:string;colors:Colors;blocked:boolean;sceneHint?:string;pending:boolean;
  save:(open:(id:string)=>void)=>void;
}){
  const layout=useWorkspaceLayout(workspaceId);
  const {ko,paneLocation}=useUiPreferences();
  const [hover,setHover]=useState(false), [focus,setFocus]=useState(false);
  const label=ko?"작업 패널에 복사":"Copy to work pane";
  const disabled=pending||blocked;
  const hint=sceneHint??(blocked?(ko?"입력을 확인하고 편집을 마친 뒤 복사하세요.":"Finish editing and check the inputs before copying."):undefined);
  const showTip=!sceneHint&&(hover||focus)&&!pending;
  const highlighted=showTip&&!blocked;
  const anchor=useRef<View>(null);
  const [below,setBelow]=useState(false);
  useEffect(()=>{
    if(showTip)anchor.current?.measureInWindow((_x,y)=>setBelow(y<(blocked?88:48)));
  },[showTip,blocked]);

  const web = Platform.OS === "web";
  const faceSize = isDesktop(colors) ? captionFaceSize : (web ? 28 : 32);
  const { face, iconColor, pressed } = paneCopyStyle(colors, highlighted);
  return <View ref={anchor} style={{zIndex:showTip?2:0}}
    onPointerEnter={event=>{if(event.nativeEvent.pointerType==="mouse")setHover(true);}} onPointerLeave={()=>setHover(false)}>
    <MotionPressable accessibilityRole="button" accessibilityLabel={label}
      disabled={disabled} accessibilityState={{disabled}} accessibilityHint={hint}
      onFocus={()=>setFocus(true)} onBlur={()=>setFocus(false)}
      onPress={()=>save(id=>openSurface(layout,agentId,id,paneLocation))}
      pressedStyle={pressed}
      style={{width:controlBox.minHeight,height:controlBox.minHeight,alignItems:"center",justifyContent:"center"}}>
      {/* Replace only the painted face: Android can retain the previous theme's edge insets. */}
      <View key={colors.styleId} pointerEvents="none" accessible={false}
        style={{...face,width:faceSize,height:faceSize,alignItems:"center",justifyContent:"center",opacity:disabled?0.55:1}}>
        <Icon icon={paneIcon} size={web?16:18} color={iconColor}/>
      </View>
    </MotionPressable>
    {showTip?<View pointerEvents="none" style={[{position:"absolute",right:0,width:176,alignItems:"flex-end"},
      below?{top:"100%",paddingTop:6}:{bottom:"100%",paddingBottom:6}]}>
      <HoverTip text={hint??label} colors={colors}/>
    </View>:null}
  </View>;
}

type ProgramProps = InlineProgram & Omit<SurfaceOverrides, "accentOverride"> & { compact?: boolean; segmentId?: number };

function ProgramWithPreferences({timestamp, cardKey, ...props}: ProgramProps & { timestamp?: Date; cardKey?: string }) {
  const draft = useInlineDraft(timestamp, cardKey);
  return <PluginPreferencesProvider><TransientProgram {...props} draft={draft}/></PluginPreferencesProvider>;
}

export { ProgramWithPreferences as TransientProgram };

const TransientProgram = memo(function TransientProgram(props: ProgramProps) {
  const { source, colors: hostColors, compact, agentId, workspaceId, delivery, segmentId, themeOverride, secondaryAccentOverride,
    componentThemesOverride, componentSizesOverride } = props;
  const messageBatch = useMessageBatch();
  const reportBatch = messageBatch?.report;
  const onBatchReport = useMemo(() => (reportBatch && segmentId !== undefined)
    ? (state: SegmentBatchState | null) => reportBatch(segmentId, state)
    : undefined, [reportBatch, segmentId]);
  const {ko,preferences} = useUiPreferences();
  const saved = preferences.status==="ready"?preferences.values:undefined;
  const activeSecondary = secondaryAccentOverride ?? saved?.secondaryAccent;
  const colors = chromeColors(hostColors,saved,themeOverride,activeSecondary);
  const { surface, context, blocked, sceneBlocked, copyToPane, loadError, retry, failure, message } = useInlineSurface(props, ko);
  const blockNumber = (segmentId ?? 0) + 1;
  const { preview, pending, ask } = context;
  if (workspaceId && agentId && !preview && sceneBlocked)
    context.sceneCopyHint=ko?"변경을 적용하거나 취소한 뒤 복사하세요.":"Apply or cancel changes before copying to a pane.";
  // The copy button can live inside a memoized sibling of the active editor.
  const copy = useRef(copyToPane);
  useLayoutEffect(() => { copy.current=copyToPane; },[copyToPane]);
  const renderTrailingAction = useMemo(() => workspaceId && agentId && !preview
    ? (palette: Colors) => <PromoteAction workspaceId={workspaceId} agentId={agentId} colors={palette} pending={pending} blocked={blocked} sceneHint={context.sceneCopyHint} save={open=>copy.current(open)}/>
    : undefined, [workspaceId,agentId,preview,pending,blocked,context.sceneCopyHint]);
  // Includes cached, restored and recovered projections, not just the calls
  // we could classify while the reply was still streaming.
  const disabled=surface && props.disabled && disabledProjection(surface.components,props.disabled);
  if (disabled) return <DisabledNotice name={disabled} colors={colors}/>;
  return <View style={{ gap: 8 }}>
    {surface ? <SurfaceContent surface={surface} context={{...context, blockNumber}} compact={compact} renderTrailingAction={renderTrailingAction}
      externalBatch={Boolean(messageBatch?.active && segmentId !== undefined)} onBatchReport={onBatchReport}
      themeOverride={themeOverride} secondaryAccentOverride={activeSecondary}
      componentThemesOverride={componentThemesOverride} componentSizesOverride={componentSizesOverride}/>
      : loadError && !props.streaming ? <RenderDiagnostic source={source} error={loadError} retry={retry}
        context={{ colors, ko, pending, ask, preview, blockNumber, formDestination: delivery?.destination }}/>
      : <InlineStatus colors={colors}/>}
    {surface && props.streaming ? <InlineStatus colors={colors}/> : null}
    {failure ? <Text selectable accessibilityRole="alert" style={{color:colors.statusDanger}}>{failure}</Text> : null}
    {preview && message ? <View style={{ ...inset(colors), gap: 4 }}>
      <Text selectable style={caption(colors)}>{ko ? "전달 내용 미리보기" : "Preview submission received locally"}</Text>
      <Text selectable style={body(colors)}>{message}</Text>
    </View> : null}
  </View>;
});
