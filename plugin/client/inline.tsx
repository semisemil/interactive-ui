import type { PluginAgentSnapshot } from "@getpaseo/plugin";
import {writeTarget} from "../shared/model-path";
import { memo, useMemo, useEffect, useRef, useState } from "react";
import { Text, View } from "react-native";
import { PluginPreferencesProvider } from "./appearance-settings";
import { MotionPressable } from "./motion";
import { HoverTip } from "./hover-tip";
import { controlBox } from "./presentation";
import { Icon, Markdown } from "@getpaseo/plugin/client/ui";
import { useAgent, useWorkspaceLayout, useRpc, type PluginTimelineItemProps } from "@getpaseo/plugin/client";
import type { z } from "zod";
import { openSurface } from "./auto-open";
import { isInlineOnly,sessionProtocol } from "../shared/session-mode";
import { inlineViewSchema, inlineProjectRpc, promoteRpc, type PromoteInput } from "../shared/inline";
import type { Json, SurfaceView } from "../shared/surface";
import { submissionMessage } from "../shared/choices";
import { SurfaceContent, useUiPreferences, type Context } from "./surface-content";
import { useMessageBatch, type SegmentBatchState } from "./batch-submit";
import { errorText, operationId, useDirtyFields, useEditQueue } from "./surface-controller";
import { body, border, caption, inset, type Colors } from "./design";
import { useFormDelivery, type Destination } from "./form-delivery";
import { RenderDiagnostic } from "./feedback";
import { chromeColors, type ComponentSizes, type ComponentThemes, type SecondaryAccentSetting, type ThemeId } from "./theme";

type InlineData = z.infer<typeof inlineViewSchema>;
type Projection = z.infer<typeof inlineProjectRpc.output>;

// Cache only initial projections. Each mounted message owns its current input.
const previews = new Map<string, Projection>();
function remember(key: string, value: Projection) {
  previews.delete(key);
  previews.set(key, value);
  if (previews.size > 48) previews.delete(previews.keys().next().value!);
}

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
  const highlighted=(hover||focus)&&!pending&&!blocked;
  const anchor=useRef<View>(null);
  const [below,setBelow]=useState(false);
  useEffect(()=>{
    if(highlighted) anchor.current?.measureInWindow((_x,y)=>setBelow(y<48));
  },[highlighted]);
  return <View ref={anchor} style={{zIndex:highlighted?2:0}}>
    <MotionPressable accessibilityRole="button" accessibilityLabel={label}
      disabled={pending||blocked} accessibilityState={{disabled:pending||blocked}}
      onHoverIn={()=>setHover(true)} onHoverOut={()=>setHover(false)}
      onFocus={()=>setFocus(true)} onBlur={()=>setFocus(false)}
      onPress={()=>save(id=>openSurface(layout,agentId,id,paneLocation))}
      style={{...border(colors),width:controlBox.minHeight,height:controlBox.minHeight,
        alignItems:"center",justifyContent:"center",backgroundColor:highlighted?colors.surface2:colors.surface0}}>
      <View pointerEvents="none" accessible={false}>
        <Icon icon={paneIcon} size={16} color={pending||blocked?colors.foregroundMuted:colors.foreground}/>
      </View>
    </MotionPressable>
    {highlighted?<View pointerEvents="none" style={[{position:"absolute",right:0,width:176,alignItems:"flex-end"},
      below?{top:"100%",paddingTop:6}:{bottom:"100%",paddingBottom:6}]}>
      <HoverTip text={label} colors={colors}/>
    </View>:null}
  </View>;
}

type ProgramProps = {
  source: string; protocol?:"openui"|"a2ui"; colors: Colors; compact?: boolean; agentId?: string; workspaceId?:string; delivery?: ReturnType<typeof useFormDelivery>; segmentId?: number;
  themeOverride?: ThemeId; secondaryAccentOverride?: SecondaryAccentSetting; componentThemesOverride?: Partial<ComponentThemes>; componentSizesOverride?: ComponentSizes;
};

const ProgramWithPreferences = memo(function ProgramWithPreferences(props: ProgramProps) {
  return <PluginPreferencesProvider><TransientProgram {...props}/></PluginPreferencesProvider>;
});

export { ProgramWithPreferences as TransientProgram };


function TransientProgram({ source, protocol="openui", colors: hostColors, compact, agentId, workspaceId, delivery, segmentId, themeOverride, secondaryAccentOverride, componentThemesOverride, componentSizesOverride }: ProgramProps) {
  const preview = !delivery;
  const messageBatch = useMessageBatch();
  const reportBatch = messageBatch?.report;
  const onBatchReport = useMemo(() => (reportBatch && segmentId !== undefined)
    ? (state: SegmentBatchState | null) => reportBatch(segmentId, state)
    : undefined, [reportBatch, segmentId]);
  const {ko,preferences} = useUiPreferences();
  const saved = preferences.status==="ready"?preferences.values:undefined;
  const activeSecondary = secondaryAccentOverride ?? saved?.secondaryAccent;
  const colors = chromeColors(hostColors,saved,themeOverride,activeSecondary);
  const { dirtyFields, setDirty } = useDirtyFields();
  const enqueue = useEditQueue();
  const project = useRpc(inlineProjectRpc);
  const promote=useRpc(promoteRpc);
  const selections=useRef<NonNullable<PromoteInput["selections"]>>(Object.create(null));
  const transfer=useRef<{key:string;operationId:string;surfaceId?:string} | undefined>(undefined);
  const cacheKey=protocol+":"+source;
  const [value, setValue] = useState<Projection | undefined>(() => previews.get(cacheKey));
  const current = useRef(value);
  const [inputs, setInputs] = useState(new Map<string, {value: Json; valid: boolean}>());
  const [loadError, setLoadError] = useState<string>();
  const [failure, setFailure] = useState<string>();
  const [message, setMessage] = useState<string>();
  const [retry, setRetry] = useState(0);
  const [pending, setPending] = useState(false);
  const busy = useRef(false);

  useEffect(() => {
    if (current.current) return;
    let active = true;
    setLoadError(undefined);
    void project({ source,protocol }).then(result => {
      if (!active) return;
      remember(cacheKey, result);
      current.current = result;
      setValue(result);
    }, error => { if (active) setLoadError(errorText(error)); });
    return () => { active = false; };
  }, [project, source, protocol, cacheKey, retry]);

  // Only derived content (for example a linked DataView) needs a round trip.
  // A late projection must not replace newer typing or an unrelated edit.
  useEffect(() => {
    if (!value || !inputs.size) return;
    const changes = [...inputs].filter(([,entry]) => entry.valid);
    if (!changes.length) return;
    const dataModel = { ...value.dataModel };
    for (const [binding, entry] of changes) writeTarget(dataModel,binding,entry.value);
    let active = true;
    const timer = setTimeout(() => {
      void enqueue(async () => {
        if (!active || current.current !== value) return false;
        try {
          const next = await project({source, protocol, dataModel});
          if (!active || current.current !== value) return false;
          current.current = next;
          setValue(next);
          setInputs(previous => {
            const remaining = new Map(previous);
            for (const [key, entry] of changes) if (remaining.get(key) === entry) remaining.delete(key);
            return remaining;
          });
          return true;
        } catch (error) {
          if (active) setFailure(errorText(error));
          return false;
        }
      });
    }, 300);
    return () => { active = false; clearTimeout(timer); };
  }, [value, inputs, source, protocol]);

  async function run(work: () => Promise<void>) {
    if (busy.current) return false;
    busy.current = true; setPending(true); setFailure(undefined);
    try { await work(); return true; }
    catch (error) { setFailure(errorText(error)); return false; }
    finally { busy.current = false; setPending(false); }
  }
  const blocked=dirtyFields.size>0||[...inputs.values()].some(entry=>!entry.valid);
  function copyToPane(open:(id:string)=>void){
    if(!agentId||!workspaceId||preview||blocked||busy.current)return;
    const selected={...selections.current};
    void enqueue(()=>run(async()=>{
      // Queue behind checklist edits, but include typing that has not reached the debounce timer.
      const dataModel={...current.current!.dataModel};
      for(const [binding,entry] of inputs)writeTarget(dataModel,binding,entry.value);
      const key=JSON.stringify([dataModel,selected]);
      if(transfer.current?.key!==key)transfer.current={key,operationId:operationId()};
      const request=transfer.current;
      if(!request.surfaceId){
        const result=await promote({agentId,operationId:request.operationId,source,dataModel,...(Object.keys(selected).length?{selections:selected}:{})});
        if(!result.ok||!result.surface||result.surface.deleted)throw Error(result.error??(ko?"패널을 만들 수 없습니다.":"Could not create pane."));
        request.surfaceId=result.surface.surfaceId;
      }
      open(request.surfaceId);
    }));
  }
  function deliver(destination: Destination, prepare: () => string) {
    return run(async () => {
      const text = prepare();
      if (delivery) setFailure(await delivery.deliver(text, destination));
      else setMessage(text);
    });
  }
  const ask: Context["ask"] = (question, destination) => deliver(destination, () => question);
  const change: Context["change"] = edit => enqueue(() => run(async () => {
    const target = current.current!;
    const next = await project({ source, protocol, dataModel: target.dataModel, edit });
    if (JSON.stringify(target.dataModel) === JSON.stringify(next.dataModel)) return;
    current.current = next; setValue(next); setMessage(undefined);
  }));

  const components = useMemo(() => !inputs.size ? value?.components : value?.components.map(component => {
    const input = component.binding && inputs.get(component.binding);
    const prop = component.editable?.[0];
    if (!input || (prop !== "value" && prop !== "answers")) return component;
    return {...component, props: {...component.props, [prop]: input.value}};
  }), [value, inputs]);
  const surface = useMemo<SurfaceView | undefined>(() => components ? {
    agentId: agentId ?? "gallery-preview", surfaceId: "inline-response", title: "Interactive response",
    revision: 1, presentation: "inline", deleted: false, conflicts: [], updatedAt: "", components,
  } : undefined, [components, agentId]);
  const trailingAction=workspaceId&&agentId&&!preview?<PromoteAction workspaceId={workspaceId} agentId={agentId}
    colors={colors} pending={pending} blocked={blocked} save={copyToPane}/>:null;
  return <View style={{ gap: 8 }}>
    {surface ? <SurfaceContent trailingAction={trailingAction} externalBatch={Boolean(messageBatch?.active && segmentId !== undefined)} onBatchReport={onBatchReport} componentSizesOverride={componentSizesOverride} surface={surface} compact={compact} themeOverride={themeOverride} secondaryAccentOverride={activeSecondary} componentThemesOverride={componentThemesOverride} context={{
      colors:hostColors, pending, preview, dirty: setDirty, dirtyIds: dirtyFields, anchor: () => {}, ask, change,
      select:(id,choice)=>{selections.current[id]={...selections.current[id],...choice};},
      input: (binding, value, valid) => {
        setInputs(previous => new Map(previous).set(binding, {value, valid}));
        setMessage(undefined);
        setFailure(undefined);
      },
      submit: (id, selection, destination) => deliver(destination, () => submissionMessage(surface.components, id, selection)),
    }}/> : loadError ? <RenderDiagnostic source={source} error={loadError} retry={() => setRetry(n => n + 1)}
      context={{ colors, ko, pending, ask, preview, formDestination: delivery?.destination }}/>
      : <InlineStatus colors={colors}/>}
    {surface&&trailingAction&&blocked?<Text style={caption(colors)}>{ko?"입력값을 확인하고 편집을 마친 뒤 복사하세요.":"Check the input values and finish editing before copying."}</Text>:null}
    {failure ? <Text selectable accessibilityRole="alert" style={{color:colors.statusDanger}}>{failure}</Text> : null}
    {preview && message ? <View style={{ ...inset(colors), gap: 4 }}>
      <Text selectable style={caption(colors)}>{ko ? "전달 내용 미리보기" : "Preview submission received locally"}</Text>
      <Text selectable style={body(colors)}>{message}</Text>
    </View> : null}
  </View>;
}
