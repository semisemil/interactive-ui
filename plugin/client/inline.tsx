import type { PluginAgentSnapshot } from "@getpaseo/plugin";
import { memo, useMemo, useEffect, useRef, useState } from "react";
import { Text, View, type ViewStyle } from "react-native";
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
import { body, border, caption, inset, desktopPanel, isDesktop, type Colors } from "./design";
import { gradient } from "./finish";
import { useFormDelivery } from "./form-delivery";
import { RenderDiagnostic } from "./feedback";
import { chromeColors } from "./theme";
import { useInlineSurface, type InlineProgram } from "./inline-controller";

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

export function InlineTimeline({item, theme, agentId, host}: PluginTimelineItemProps<InlineData>) {
  const agent = useTimelineAgent(agentId);
  return <PluginPreferencesProvider>
    <InlineSegment {...item.data} colors={theme.colors} hostId={host.id} agentId={agentId} {...agent}/>
  </PluginPreferencesProvider>;
}

export const InlineSegment = memo(function InlineSegment(props: InlineData & {
  colors: Colors; hostId: string; agentId: string; segmentId?: number;
} & TimelineAgent) {
  const {before, after, hostId, agentId, protocol, workspaceId, colors, segmentId} = props;
  const delivery = useFormDelivery(agentId);
  // Paseo owns row identity. Its timestamp can change as more prose arrives.
  return <View style={{ gap: 10 }}>
    {before ? <Markdown>{before}</Markdown> : null}
    {"source" in props
      ? <ProgramWithPreferences key={JSON.stringify([hostId, agentId, protocol, props.source])} protocol={protocol} source={props.source}
          colors={colors} agentId={agentId} workspaceId={workspaceId} delivery={delivery} segmentId={segmentId} compact/>
      : <InlineStatus colors={colors} incomplete={props.status==="incomplete"}/>}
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

  // Only the XP face is smaller. The full press target also anchors the tooltip.
  const xp = colors.styleId === "winxp";
  const frame = xp ? undefined : isDesktop(colors)
    ? desktopPanel(colors, highlighted ? "default" : "button")
    : { ...border(colors), backgroundColor: highlighted ? colors.surface2 : colors.surface0 };
  const faceSize = colors.webMaterial ? 22 : 26;
  const captionFace: ViewStyle | undefined = xp ? {
    width: faceSize, height: faceSize, alignItems: "center", justifyContent: "center", opacity: disabled ? 0.55 : 1,
    borderWidth: 1, borderColor: "#FFFFFF", borderRadius: 4, backgroundColor: "#1D64DC",
    ...gradient(colors, highlighted
      ? "linear-gradient(135deg, #B9DFFF, #539FFF 23%, #1769EA 68%, #69B1FF)"
      : "linear-gradient(135deg, #96C5FF, #347FF3 23%, #1357CF 68%, #398BFF)"),
    boxShadow: "inset 1px 1px 1px #ffffff66, inset -1px -1px 1px #00339499, 0 1px 2px #002A8B99",
  } : undefined;
  const iconColor = xp ? "#FFFFFF" : disabled ? colors.foregroundMuted : colors.foreground;
  return <View ref={anchor} style={{zIndex:highlighted?2:0}}>
    <MotionPressable accessibilityRole="button" accessibilityLabel={label}
      disabled={disabled} accessibilityState={{disabled}}
      onHoverIn={()=>setHover(true)} onHoverOut={()=>setHover(false)}
      onFocus={()=>setFocus(true)} onBlur={()=>setFocus(false)}
      onPress={()=>save(id=>openSurface(layout,agentId,id,paneLocation))}
      pressedStyle={xp?{opacity:0.8,transform:[{translateY:1}]}:undefined}
      style={{...frame,width:controlBox.minHeight,height:controlBox.minHeight,alignItems:"center",justifyContent:"center"}}>
      <View pointerEvents="none" accessible={false} style={captionFace}>
        <Icon icon={paneIcon} size={xp && !colors.webMaterial ? 18 : 16} color={iconColor}/>
      </View>
    </MotionPressable>
    {highlighted?<View pointerEvents="none" style={[{position:"absolute",right:0,width:176,alignItems:"flex-end"},
      below?{top:"100%",paddingTop:6}:{bottom:"100%",paddingBottom:6}]}>
      <HoverTip text={label} colors={colors}/>
    </View>:null}
  </View>;
}

type ProgramProps = InlineProgram & Omit<SurfaceOverrides, "accentOverride"> & { compact?: boolean; segmentId?: number };

const ProgramWithPreferences = memo(function ProgramWithPreferences(props: ProgramProps) {
  return <PluginPreferencesProvider><TransientProgram {...props}/></PluginPreferencesProvider>;
});

export { ProgramWithPreferences as TransientProgram };

function TransientProgram(props: ProgramProps) {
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
      : loadError ? <RenderDiagnostic source={source} error={loadError} retry={retry}
        context={{ colors, ko, pending, ask, preview, formDestination: delivery?.destination }}/>
      : <InlineStatus colors={colors}/>}
    {surface&&renderTrailingAction&&blocked?<Text style={caption(colors)}>{ko?"입력값을 확인하고 편집을 마친 뒤 복사하세요.":"Check the input values and finish editing before copying."}</Text>:null}
    {failure ? <Text selectable accessibilityRole="alert" style={{color:colors.statusDanger}}>{failure}</Text> : null}
    {preview && message ? <View style={{ ...inset(colors), gap: 4 }}>
      <Text selectable style={caption(colors)}>{ko ? "전달 내용 미리보기" : "Preview submission received locally"}</Text>
      <Text selectable style={body(colors)}>{message}</Text>
    </View> : null}
  </View>;
}
