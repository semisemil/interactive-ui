import { DisplayText } from "./display-text";
import { useUiPreferences } from "./preferences";
import {
  resolveComponentSize, withComponentSize, type ComponentSizes, resolveComponentTheme, themeColors,
  type AccentSetting, type SecondaryAccentSetting, type ComponentThemes, type ThemeId,
} from "./theme";
import { memo, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { hexToRgb, luminance } from "./palette";
import { Platform, View } from "react-native";
import { borderEdges } from "./finish";
import type { Context } from "./surface-context";
import { values, titleText } from "./component-values";
import type { SurfaceView, Component, Json } from "../shared/surface";
import { Player,type Cursor } from "./play";
import { ReplayPlot } from "./replay-plot";
import { Drawing } from "./drawing";
import { Track } from "./track";
import { isMarkTrack } from "../shared/scene";
import { Scene } from "./scene";
import { sceneSizes } from "./scene-size";
import { MarkedTrack } from "./marked-track";
import { GridWindow } from "./grid-window";
import { Intervals } from "./intervals";
import { ScaledBoard } from "./scaled-board";
import { Sample } from "./sample";
import { collectDisplayInputs, linkedDisplay, type DrawingProjections } from "../shared/links";
import { isDesktop, hasMaterial, body, sizeStep, type Colors } from "./design";
import { Caption, HeaderRow, ProgressTrack, useMobileLayout, WindowCaption } from "./presentation";
import { Visual } from "./visuals";
import { Diagram } from "./diagram";
import { InputForm, StandaloneInput, Tabs, ChoiceForm } from "./form-controls";
import { DecisionControl, useFollowUps } from "./decisions";
import { BatchActionFooter } from "./batch-submit";
import { useSurfaceSubmissions, type BatchOptions } from "./surface-submissions";
import { Analytics } from "./analytics";
import { HistoryBar, RenderDiagnostic } from "./feedback";
import { EditableRecords, Kanban } from "./work-editors";
import { BarChart } from "./bar-chart";
import { actionPath, activeTab, componentFrame, controlledDisplay, hasActionSlot, renderContainer, sceneResult, windowColors, type Placement } from "./surface-layout";

export type SurfaceOverrides = {
  themeOverride?: ThemeId; accentOverride?: AccentSetting; secondaryAccentOverride?: SecondaryAccentSetting;
  componentThemesOverride?: Partial<ComponentThemes>; componentSizesOverride?: ComponentSizes;
};

// Index the immutable declarations once. Scene and Play paint their views
// inside the parent leaf, so it owns their presentation-only reads too.
function displayDependencies(items: Component[]) {
  const controls = new Map(items.map(item=>[item.id,item]));
  const dependencies = new Map<string,Set<string>>();
  const linked = new Set<string>();
  const sizes=sceneSizes(controls);
  if (!items.some(item=>item.editable?.includes("value"))) return {dependencies,linked,sizes};
  const children = new Set(items.flatMap(item=>item.type==="Play"||item.type==="Scene" ? item.children??[] : []));
  for (const item of items) {
    if (children.has(item.id)) continue;
    const reads = new Set<string>();
    collectDisplayInputs(item,controls,reads);
    if (item.children?.length && (item.type==="Scene" || item.type==="Play")) {
      for (const id of item.children) collectDisplayInputs(controls.get(id)!,controls,reads,true);
    }
    if (reads.size) dependencies.set(item.id,reads);
    for (const id of reads) linked.add(id);
  }
  return {dependencies,linked,sizes};
}

// Containers own ordering, layout and the single copy slot. Keep each
// independent editor/display (including Scene and Play) below that boundary.
const SurfaceLeaf = memo(function SurfaceLeaf({paint}: {slice:unknown[];paint:()=>ReactNode}) {
  return paint();
}, (a,b)=>a.slice.length===b.slice.length && a.slice.every((value,i)=>Object.is(value,b.slice[i])));
const layoutNodes = new Set(["Column","Card","Row","Tabs","Reveal"]);
const decisionNodes = new Set(["Button","QuickQuestions","GuidedChoice","WeightedChoice"]);

function SurfaceContent({ surface, context, onMeasure, compact = false, themeOverride, accentOverride, secondaryAccentOverride,
  componentThemesOverride, componentSizesOverride, renderTrailingAction, ...batchOptions }: BatchOptions & SurfaceOverrides & {
    surface: SurfaceView; context: Context; compact?: boolean; renderTrailingAction?: (colors: Colors) => ReactNode;
    onMeasure?: (componentId: string, y: number) => void;
  }) {
  const mobile = useMobileLayout();
  const { preferences, ko } = useUiPreferences();
  const [showHistory, setShowHistory] = useState(false);
  const [tabs, setTabs] = useState<Map<string, string>>(() => context.inlineView?.tabs ?? new Map());
  useEffect(() => {
    if (context.inlineView) context.inlineView.tabs = tabs;
  }, [context.inlineView, tabs]);
  const { externalBatch = false } = batchOptions;
  const submissions = useSurfaceSubmissions(surface, context, ko, batchOptions);
  const { layout, suppressed, footer } = submissions;
  const { components, roots, groups, attached, batch, inputs } = layout;
  const declarations=context.declarations??surface.components;
  const {dependencies,linked,sizes}=useMemo(()=>displayDependencies(declarations),[declarations]);
  const [drafts, setDrafts] = useState(() => new Map<string, Json>());
  const drawings = useMemo<DrawingProjections>(()=>({validated:new WeakMap(),declarations}),[components,drafts,declarations]);
  const [temporary, setTemporary] = useState(() => new Set<string>());
  const previewInput = useCallback((id: string, value?: Json, preview=false) => {
    setTemporary(previous=>{
      if(previous.has(id)===preview)return previous;
      const next=new Set(previous);
      if(preview)next.add(id);else next.delete(id);
      return next;
    });
    setDrafts(previous => {
      if (previous.get(id) === value) return previous;
      const next = new Map(previous);
      if (value === undefined) next.delete(id);
      else next.set(id,value);
      return next;
    });
  }, []);
  const saved = preferences.status === "ready" ? preferences.values : undefined;
  const activeSizes = componentSizesOverride ?? saved?.componentSizes;
  const activeTheme = themeOverride ?? saved?.theme ?? "fieldwork";
  const activeAccent = accentOverride ?? saved?.accent ?? "paseo";
  const activeSecondary = secondaryAccentOverride ?? saved?.secondaryAccent ?? "auto";
  const activeComponentThemes = componentThemesOverride ?? saved?.componentThemes;
  // Most cards use just one theme. Resolve other palettes only when a component requests them.
  const paletteFor = useMemo(() => {
    const palettes = new Map<ThemeId, Colors>();
    return (id: ThemeId) => {
      const existing = palettes.get(id);
      if (existing) return existing;
      const palette = themeColors(context.colors, id, activeAccent, activeSecondary);
      const colors = hasMaterial(palette) || isDesktop(palette)
        ? { ...palette, webMaterial: Platform.OS === "web", narrow: mobile } : palette;
      palettes.set(id, colors);
      return colors;
    };
  }, [context.colors, activeAccent, activeSecondary, mobile]);
  const colorsFor = useMemo(() => {
    const cache = new Map<string, Colors>();
    return (type: string) => {
      const existing = cache.get(type);
      if (existing) return existing;
      const palette = paletteFor(resolveComponentTheme(type, activeTheme, activeComponentThemes));
      const colors = withComponentSize(palette, resolveComponentSize(type, activeSizes));
      cache.set(type, colors);
      return colors;
    };
  }, [paletteFor, activeTheme, activeComponentThemes, activeSizes]);
  const rootRef = useRef<View>(null);
  const componentRefs = useRef(new Map<string, View>());
  const rootOffset = useRef(0);
  const formDestination = preferences.saving ? undefined : saved?.formDestination;
  const baseContext: Context = {
    ...context, ...submissions.selection, colors: paletteFor(activeTheme), colorsFor, ko,
    agentId: context.preview ? undefined : surface.agentId, formDestination,
  };
  const scope = useMemo(()=>({}),[declarations,colorsFor,formDestination,ko,mobile,compact,onMeasure,
    baseContext.agentId,context.pending,context.preview,context.inlineView,context.input,context.change,
    context.declarations ? undefined : context.submit,context.navigate,context.ask,context.anchor,context.dirty,
    context.focusField,context.fitsSceneEdit,context.sceneUndo,context.sceneCopyHint,!!context.dirtyIds]);
  const batchFollowUps = useFollowUps(batch?.questions, baseContext, context.pending, () => { });
  const path = renderTrailingAction && !footer ? actionPath(roots, components, attached, tabs, suppressed) : [];
  // Even a repeated sibling reference must consume this slot only once.
  let remainingAction = renderTrailingAction;
  // Size metric groups from the same live amounts we render, not their formula source.
  const containers = { components, sizes, attached, suppressed, mobile, metric(id: string) {
    const item = components.get(id)!;
    return linkedDisplay(item, components, drafts) ?? item;
  } };
  function renderNode(component: Component, ancestors: string[], insideWindow: boolean, placement: Placement = {}, state?:Record<string,Json>, cursor?:Cursor): ReactNode {
    const { id, type } = component;
    const size=sizes.get(id);
    if (ancestors.includes(id)) return null;
    const next = [...ancestors, id];
    const single=!insideWindow && type==="Column"?controlledDisplay(component,components):undefined;
    const owner=single && isDesktop(colorsFor(single.type))?single:undefined;
    if(owner)component={...component,type:"Card",props:{title:owner.props.title??(ko?"컴포넌트":"Component")}};
    const colors = windowColors(component, colorsFor(owner?.type??type), insideWindow, containers);
    if(type==="Scene" && !ancestors.length && context.navigate && !colors.windowCaption && component.props.title===surface.title)
      component={...component,props:{...component.props,title:""}};
    function render(child: Component, childPlacement: Placement = {}) {
      const joined=owner?.id===child.id;
      if(joined)child={...child,props:{...child.props,title:""}};
      return renderNode(child, next, insideWindow || !!colors.windowCaption, {
        ...childPlacement, joined, hidden: placement.hidden || childPlacement.hidden,
      });
    }
    const group = groups.get(id);
    const isBundled = suppressed.has(id) && type !== "Button";
    // A bundled decision keeps the copy control in its heading, not the shared submit row.
    const actionColors = group?.button && !isBundled ? colorsFor(group.button.type) : colors;
    function takeAction(at:string[],palette:Colors) {
      if(placement.hidden || (!owner && at.length!==path.length) || !at.every((key,i)=>key===path[i]))return;
      const action=remainingAction?.(palette);
      if(action)remainingAction=undefined;
      return action;
    }
    const trailing=takeAction(next,actionColors);
    const highlighted = showHistory && surface.history?.highlight.includes(id);
    if (state || layoutNodes.has(type)) return paint(component);
    const slice:unknown[] = [
      scope, components.get(id), component.props.title, insideWindow, placement.hidden, placement.joined,
      placement.contained, placement.stretch, placement.caption, highlighted, trailing && renderTrailingAction,
      group?.questions, isBundled, submissions.incompleteFormIds.has(id), submissions.selection.dirtyIds?.has(id),
    ];
    for (const input of dependencies.get(id)??[]) {
      slice.push(components.get(input),drafts.get(input),temporary.has(input));
    }
    if (decisionNodes.has(type)) {
      const action=submissions.buttons.get(id);
      slice.push(externalBatch,action?.signature,action?.blocked,action?.notice);
      for (const field of group?.fields ?? component.props.fields as string[] ?? []) {
        slice.push(components.get(field),submissions.selection.dirtyIds?.has(field));
      }
    }
    return <SurfaceLeaf key={id} slice={slice} paint={()=>paint(component)}/>;

    function paint(source:Component) {
      const validated = state && type==="Drawing" ? drawings.validated.get(state)?.get(id) : undefined;
      const display = validated ?? linkedDisplay(source,components,drafts,state,undefined,drawings);
      if (display === null) return null;
      if (!display) return <DisplayText key={id} accessibilityRole="alert" style={{color:context.colors.statusDanger}}>
        {source.props.title?String(source.props.title)+": ":""}
        {type==="Swatch" ? ko?"빨강, 초록, 파랑 값을 0에서 255 사이로 설정하세요.":"Use red, green and blue values from 0 to 255." :
          type==="Sample" ? ko?"입력값과 스타일 값을 확인하세요.":"Check the input and style values." :
          ko ? "입력값과 0으로 나누는 식을 확인하세요." : "Check inputs and division by zero."}
      </DisplayText>;
      const component = display;
      const compContext = {
        ...baseContext, trailingAction: trailing, hidden: placement.hidden, colors,
        focusField: placement.hidden ? undefined : baseContext.focusField,
      };
      let content: ReactNode;
      switch (component.type) {
        case "Unsupported":
          content = <DisplayText style={body(colors)}>{component.props.title === "Unsupported view" ? "Unsupported view" : ko
            ? "이 문서 형식은 지원이 종료되었습니다. 저장한 내용은 그대로 남아 있습니다."
            : "This document format is no longer supported. Your saved content is unchanged."}</DisplayText>;
          break;
        case "RenderError": content = <RenderDiagnostic component={titleText(component.props.failedComponent)} componentId={component.id} context={compContext} />; break;
        case "Todo": case "Plan": case "Schedule": case "Table":
          content = component.props.items ? <EditableRecords component={component} context={compContext} />
            : <Analytics component={component} context={compContext} />;
          break;
        case "Kanban": content = (component.props.quick as {axis?:boolean}|undefined)?.axis
          ? <ScaledBoard component={component} context={compContext}/> : <Kanban component={component} context={compContext}/>; break;
        case "Diagram": content = <Diagram component={component} context={compContext} cursor={cursor}/>; break;
        case "Drawing": content=<Drawing component={component} colors={colors}/>;break;
        case "Track":
          content=isMarkTrack(component.props) ? <MarkedTrack component={component} context={compContext} digits={size?.characters}/> :
            component.props.spans ? <Intervals component={component} context={compContext}/> :
            <Track component={component} context={compContext} state={state} cursor={cursor} digits={size?.characters}/>;
          break;
        case "Chart": content = <BarChart component={component} context={compContext} digits={size?.characters}/>; break;
        case "InputForm":
          content = component.props.selected!==undefined
            ? <ChoiceForm component={component} context={compContext} questions={group?.questions} bundled={isBundled} />
            : <InputForm component={component} context={compContext} questions={group?.questions} bundled={isBundled}
            incomplete={submissions.incompleteFormIds.has(id)} registerSaver={submissions.registerSaver} />;
          break;
        case "TextInput": case "TextArea": case "NumberInput": case "DatePicker":
        case "Checkbox": case "Select": case "MultiSelect": case "Slider": case "Grid":
          content = type==="Grid" && component.props.transforms && !Array.isArray(component.props.transforms)
            ? <GridWindow component={component} context={compContext}/>
            : <StandaloneInput component={component} context={compContext} previewInput={linked.has(id) ? previewInput : undefined} />; break;
        case "Button": case "QuickQuestions": case "GuidedChoice": case "WeightedChoice":
          content = <DecisionControl component={component} context={compContext} components={components} group={group} actionColors={actionColors}
            inputs={inputs.get(id)?.map(child => render(components.get(child)!, { contained: true }))}
            bundled={isBundled} externalBatch={externalBatch} batchAction={submissions.buttons.get(id)} />;
          break;
        case "Plot": case "DataView":
          content = type==="Plot" && cursor && typeof component.props.labels==="string"
            ? <ReplayPlot component={component} context={compContext} cursor={cursor}/>
            : <Analytics component={component} context={compContext} />;
          break;
        case "Tabs": {
          const active = activeTab(component, tabs);
          const labels = values(component.props.labels) as string[];
          const doneLabels = submissions.completedTabs(component, labels);
          content = <Tabs component={component} colors={colors} active={active} trailingAction={trailing} doneLabels={doneLabels} ko={ko}
            onSelect={label => setTabs(prev => new Map(prev).set(component.id, label))}>
            {(component.children ?? []).map((id, i) => render(components.get(id)!, { hidden: labels[i] !== active }))}
          </Tabs>;
          break;
        }
        case "ChoiceForm":
        case "Form":
          content = <ChoiceForm component={component} context={compContext} questions={group?.questions} bundled={isBundled} />;
          break;
        case "Sample": content=<Sample component={component} context={compContext}/>;break;
        case "Scene": case "Play": {
          const renderViews=(fields:Record<string,Json>,position?:Cursor)=>renderContainer(component,
              {...compContext,trailingAction:undefined,colors:{...colors,windowCaption:false}},
              {...containers,metric(id){
                const item=components.get(id)!;
                return linkedDisplay(item,components,drafts,fields)??item;
              }},
              (child,childPlacement)=>renderNode(child,next,true,{...childPlacement,contained:true,hidden:placement.hidden,
                joined:["Drawing","Track","Plot","Diagram"].includes(child.type)},fields,position));
          const {initial,next:changes}=component.props;
          content=type==="Scene"
            ? <Scene component={component} context={compContext} components={components} drafts={drafts} drawings={drawings} renderViews={renderViews}/>
            : <Player key={JSON.stringify([initial,changes])} component={component} context={compContext}
              temporary={(component.props.inputs as string[]).some(input=>temporary.has(input))}
              spatial={!!component.children?.some(child=>["Drawing","Plot","Diagram","Track"].includes(components.get(child)!.type))}
              renderViews={renderViews}/>;
          break;
        }
        case "Swatch":
          content = <Visual component={component} colors={colors} size={size}/>; break;
        case "Metric": case "Text": {
          const result=(item:Component)=>type==="Text"
            ? <DisplayText selectable style={body(colors)}>{titleText(item.props.text)}</DisplayText>
            : <Visual component={item} colors={colors} size={size}/>;
          content = type==="Text" && placement.caption
            ? <WindowCaption colors={placement.caption} title={titleText(component.props.text)} trailing={trailing}/>
            : size ? sceneResult(component,size.samples,result) : result(component);
          const {value,max}=component.props;
          if(type==="Metric" && typeof max==="number" && typeof value==="number")
            content=<View style={{gap:4}}>{content}<ProgressTrack colors={colors} value={value} max={max} tone={value>=max?"good":"info"}/></View>;
          break;
        }
        case "Reveal": case "Card": case "Row": case "Column":
          content = renderContainer(component, compContext, containers, render, child=>takeAction([...next,child.id],colorsFor(child.type)));
          break;
        default: content = <Caption colors={colors}>Unsupported view: {component.type}</Caption>;
      }
      if (trailing && !placement.caption && !hasActionSlot(component, suppressed)) {
        content = <HeaderRow trailing={trailing}><View style={{ flex: 1, minWidth: 0 }}>{content}</View></HeaderRow>;
      }
      const frame = placement.joined?undefined:componentFrame(type, colors, !!placement.contained || compact);
      return <View key={id} collapsable={onMeasure ? false : undefined}
        ref={onMeasure ? node => {
          if (node) componentRefs.current.set(id, node);
          else componentRefs.current.delete(id);
        } : undefined}
        onLayout={onMeasure ? event => {
          const root = rootRef.current, node = componentRefs.current.get(id);
          const fallback = rootOffset.current + event.nativeEvent.layout.y;
          if (root && node) node.measureLayout(root, (_x, y) => onMeasure(id, rootOffset.current + y), () => onMeasure(id, fallback));
          else onMeasure(id, fallback);
        } : undefined}
        style={[
          Platform.OS === "android" && frame && borderEdges(frame.borderWidth),
          frame, placement.stretch ? { flex: 1 } : undefined,
          type==="Grid"&&!placement.stretch ? {width:"100%",alignSelf:"flex-start",
            maxWidth:Math.max(280,Number(component.props.cols)*sizeStep(colors,32,40,46))+(colors.windowCaption?32:0)} : undefined,
          highlighted ? { borderLeftColor: colors.accent, borderLeftWidth: 3, paddingLeft: 10 } : undefined,
        ]}>
        {content}
      </View>;
    }
  }
  // Paseo Markdown uses a translucent selection. The plugin theme exposes only the surface colors.
  const background = Platform.OS === "web" && hexToRgb(context.colors.surface0);
  const selection = background && luminance(background) < 0.18 ? "dark" : "light";
  return <View testID={Platform.OS === "web" ? "iui-" + selection : undefined} ref={onMeasure ? rootRef : undefined} collapsable={onMeasure ? false : undefined}
    onLayout={onMeasure ? event => { rootOffset.current = event.nativeEvent.layout.y; } : undefined} style={{ gap: 24 }}>
    {roots.map(component => renderNode(component, [], false))}
    {externalBatch && batch?.questions ? batchFollowUps.picker : null}
    {footer && <BatchActionFooter {...footer} context={{ ...baseContext, trailingAction: renderTrailingAction?.(colorsFor("Button")) }}
      followUps={batchFollowUps.picker} />}
    <HistoryBar surface={surface} context={baseContext} expanded={showHistory} toggle={() => setShowHistory(value => !value)} />
    {Platform.OS === "web" && <style href="iui-selection" precedence="iui">{`
      [data-testid="iui-light"] ::selection { background-color: rgba(0,0,0,.15) }
      [data-testid="iui-dark"] ::selection { background-color: rgba(255,255,255,.2) }
    `}</style>}
  </View>;
}

const MemoSurfaceContent = memo(SurfaceContent);
export { MemoSurfaceContent as SurfaceContent };
