import type { PluginAgentSnapshot } from "@getpaseo/plugin";
import { memo, useMemo, useEffect, useRef, useState } from "react";
import { Platform, Text, View } from "react-native";
import { useUiPreferences, PluginPreferencesProvider } from "./preferences";
import { MotionPressable } from "./motion";
import { HoverTip } from "./hover-tip";
import { controlBox } from "./presentation";
import { Icon, Markdown } from "@getpaseo/plugin/client/ui";
import { useAgent, useWorkspaceLayout, type PluginTimelineItemProps } from "@getpaseo/plugin/client";
import type { z } from "zod";
import { openSurface } from "./auto-open";
import { isInlineOnly, sessionProtocol } from "../shared/session-mode";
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

type TimelineAgent = {protocol: "openui" | "a2ui"; workspaceId?: string};
const defaultTimelineAgent: TimelineAgent = {protocol: "openui"};

export function useTimelineAgent(agentId: string) {
  // One observer per timeline message, regardless of the number of fences.
  // Return the same snapshot when only volatile agent fields changed.
  const select = useMemo(() => {
    let previous = defaultTimelineAgent;
    return (agent: PluginAgentSnapshot) => {
      const protocol = sessionProtocol(agent.labels, agent.metadata);
      const workspaceId = agent.labels["interactive-ui.enabled"] !== "false" && !isInlineOnly(agent.labels, agent.metadata)
        ? agent.workspaceId : undefined;
      if (previous.protocol !== protocol || previous.workspaceId !== workspaceId) previous = {protocol, workspaceId};
      return previous;
    };
  }, []);
  return useAgent(agentId, select) ?? defaultTimelineAgent;
}

export function InlineTimeline({item, theme, agentId, host, timestamp}: PluginTimelineItemProps<InlineData>) {
  const agent = useTimelineAgent(agentId);
  return <PluginPreferencesProvider>
    <InlineSegment {...item.data} colors={theme.colors} hostId={host.id} agentId={agentId} timestamp={timestamp} {...agent}/>
  </PluginPreferencesProvider>;
}

export const InlineSegment = memo(function InlineSegment(props: InlineData & {
  colors: Colors; hostId: string; agentId: string; timestamp: Date; segmentId?: number; streamingSource?: string;
} & TimelineAgent) {
  const {before, after, hostId, agentId, protocol, workspaceId, colors, segmentId, timestamp} = props;
  const delivery = useFormDelivery(agentId);
  // Streaming can change the timestamp without changing the mounted card.
  const key = JSON.stringify([hostId, agentId, protocol, segmentId, "source" in props && props.source]);
  return <View style={{ gap: 10 }}>
    {before ? <Markdown>{before}</Markdown> : null}
    {"source" in props
      ? <ProgramWithPreferences key={key} timestamp={timestamp} cardKey={key} protocol={protocol} source={props.source}
          colors={colors} agentId={agentId} workspaceId={workspaceId} delivery={delivery} segmentId={segmentId} compact/>
      : props.streamingSource ? <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
          ref={node=>{if(Platform.OS==="web") (node as unknown as {setAttribute?:(name:string,value:string)=>void})?.setAttribute?.("inert","");}}>
          <ProgramWithPreferences key={props.streamingSource} source={props.streamingSource} streaming colors={colors} protocol={protocol} compact/>
        </View> : <InlineStatus colors={colors} incomplete={props.status==="incomplete"}/>}
    {after ? <Markdown>{after}</Markdown> : null}
  </View>;
});

function InlineStatus({ colors: host, incomplete }: { colors: Colors; incomplete?: boolean }) {
  const {ko, preferences} = useUiPreferences();
  const colors = host.styleId ? host : chromeColors(host,preferences.status==="ready"?preferences.values:undefined);
  return <Text style={caption(colors)}>{incomplete
    ? ko ? "이 화면을 표시할 수 없습니다." : "This view could not be displayed."
    : ko ? "화면을 준비하고 있습니다…" : "Preparing the view…"}</Text>;
}

function PromoteAction({workspaceId,agentId,colors,blocked,pending,save}:{
  workspaceId:string;agentId:string;colors:Colors;blocked:boolean;pending:boolean;
  save:(open:(id:string)=>void)=>void;
}){
  const layout=useWorkspaceLayout(workspaceId);
  const {ko,paneLocation}=useUiPreferences();
  const [hover,setHover]=useState(false), [focus,setFocus]=useState(false);
  const label=ko?"작업 패널에 복사":"Copy to work pane";
  const disabled=pending||blocked;
  const highlighted=(hover||focus)&&!disabled;
  const anchor=useRef<View>(null);
  const [below,setBelow]=useState(false);
  useEffect(()=>{
    if(highlighted) anchor.current?.measureInWindow((_x,y)=>setBelow(y<48));
  },[highlighted]);

  const web = Platform.OS === "web";
  const faceSize = isDesktop(colors) ? (web ? 22 : 26) : (web ? 28 : 32);
  const { face, iconColor, pressed } = paneCopyStyle(colors, highlighted);
  return <View ref={anchor} style={{zIndex:highlighted?2:0}}>
    <MotionPressable accessibilityRole="button" accessibilityLabel={label}
      disabled={disabled} accessibilityState={{disabled}}
      onHoverIn={()=>setHover(true)} onHoverOut={()=>setHover(false)}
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
    {highlighted?<View pointerEvents="none" style={[{position:"absolute",right:0,width:176,alignItems:"flex-end"},
      below?{top:"100%",paddingTop:6}:{bottom:"100%",paddingBottom:6}]}>
      <HoverTip text={label} colors={colors}/>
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
  const { surface, context, blocked, copyToPane, loadError, retry, failure, message } = useInlineSurface(props, ko);
  const { preview, pending, ask } = context;
  const renderTrailingAction = workspaceId && agentId && !preview
    ? (palette: Colors) => <PromoteAction workspaceId={workspaceId} agentId={agentId} colors={palette} pending={pending} blocked={blocked} save={copyToPane}/>
    : undefined;
  return <View style={{ gap: 8 }}>
    {surface ? <SurfaceContent surface={surface} context={context} compact={compact} renderTrailingAction={renderTrailingAction}
      externalBatch={Boolean(messageBatch?.active && segmentId !== undefined)} onBatchReport={onBatchReport}
      themeOverride={themeOverride} secondaryAccentOverride={activeSecondary}
      componentThemesOverride={componentThemesOverride} componentSizesOverride={componentSizesOverride}/>
      : loadError && !props.streaming ? <RenderDiagnostic source={source} error={loadError} retry={retry}
        context={{ colors, ko, pending, ask, preview, formDestination: delivery?.destination }}/>
      : <InlineStatus colors={colors}/>}
    {surface && props.streaming ? <InlineStatus colors={colors}/> : null}
    {surface&&renderTrailingAction&&blocked?<Text style={caption(colors)}>{ko?"입력값을 확인하고 편집을 마친 뒤 복사하세요.":"Check the input values and finish editing before copying."}</Text>:null}
    {failure ? <Text selectable accessibilityRole="alert" style={{color:colors.statusDanger}}>{failure}</Text> : null}
    {preview && message ? <View style={{ ...inset(colors), gap: 4 }}>
      <Text selectable style={caption(colors)}>{ko ? "전달 내용 미리보기" : "Preview submission received locally"}</Text>
      <Text selectable style={body(colors)}>{message}</Text>
    </View> : null}
  </View>;
});
