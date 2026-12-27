import {useMetricGroups} from "./display-cache";
import { RichText, ValueBar } from "./answer-view";
import { Markdown } from "@getpaseo/plugin/client/ui";
import { AnswerMath } from "./answer-math";
import { DisplayText } from "./display-text";
import { useUiPreferences } from "./preferences";
import {
  nodeStyleKey, resolveComponentSize, withComponentSize, type ComponentSizes, resolveComponentTheme, themeColors,
  type AccentSetting, type SecondaryAccentSetting, type ComponentThemes, type ThemeId,
} from "./theme";
import { memo, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { hexToRgb, luminance } from "./palette";
import { Platform, View } from "react-native";
import { borderEdges } from "./finish";
import type { Context, ControlBinding } from "./surface-context";
import { values, titleText } from "./component-values";
import { type RenderNode, childrenOf, componentName } from "../shared/answer-tree";
import type { AnswerSurface } from "./surface-context";
import { FrameSnapshot,frameBinding,cursorFor,type Cursor } from "./play";
import { ReplayPlot } from "./replay-plot";
import { Drawing } from "./drawing";
import { Track } from "./track";
import { isMarkTrack } from "../shared/scene";
import { GestureBindings, usePlacementBindings } from "./scene";
import { sceneSizes } from "./scene-size";
import { MarkedTrack } from "./marked-track";
import { GridWindow } from "./grid-window";
import { Intervals } from "./intervals";
import { ScaledBoard } from "./scaled-board";
import { Sample } from "./sample";
import { isDesktop, hasMaterial, body, sizeStep, type Colors } from "./design";
import { Action, Caption, HeaderRow, ProgressTrack, useMobileLayout, WindowCaption } from "./presentation";
import { Visual } from "./visuals";
import { Diagram } from "./diagram";
import { InputForm, StandaloneInput, Tabs, ChoiceForm } from "./form-controls";
import { DecisionControl, useFollowUps } from "./decisions";
import { BatchActionFooter } from "./batch-submit";
import { useSurfaceSubmissions, type BatchOptions } from "./surface-submissions";
import { Analytics } from "./analytics";
import { RenderDiagnostic } from "./feedback";
import { EditableRecords, Kanban } from "./work-editors";
import { BarChart } from "./bar-chart";
import { DetailsView, StepsView } from "./structured-views";
import { actionPath, activeTab, componentFrame, controlledDisplay, hasActionSlot, isDetailsOpen, renderContainer, sceneResult, windowColors, type Placement } from "./answer-layout";

function AnswerProse({node,colors}:{node:RenderNode;colors:Colors}) {
  const text=titleText(node.props.text);
  if(!node.props.unavailable && /\]\(|^\s*(?:[-*+>]|#{1,6}|\d+[.)])\s|^```/m.test(text))
    return <Markdown>{text}</Markdown>;
  return <DisplayText selectable literal={!!node.props.unavailable} style={body(colors)}>{text}</DisplayText>;
}

export type SurfaceOverrides = {
  themeOverride?: ThemeId; accentOverride?: AccentSetting; secondaryAccentOverride?: SecondaryAccentSetting;
  componentThemesOverride?: Partial<ComponentThemes>; componentSizesOverride?: ComponentSizes;
};

type ResolveControl = (node:RenderNode)=>ControlBinding|undefined;

function PlacedItem({node,paint}:{node:RenderNode;paint:(child:RenderNode,resolve?:ResolveControl)=>ReactNode}) {
  const placement=usePlacementBindings();
  return paint(placement?.views.find(view=>view.id===node.id)??node, placement?.action);
}

function AnswerRenderer({ surface, context, onMeasure, compact = false, themeOverride, accentOverride, secondaryAccentOverride,
  componentThemesOverride, componentSizesOverride, renderTrailingAction, ...batchOptions }: BatchOptions & SurfaceOverrides & {
    surface: AnswerSurface; context: Context; compact?: boolean; renderTrailingAction?: (colors: Colors) => ReactNode;
    onMeasure?: (componentId: string, y: number) => void;
  }) {
  const mobile = useMobileLayout();
  const { preferences, ko } = useUiPreferences();
  const [tabs, setTabs] = useState<Map<string, string>>(() => context.inlineView?.tabs ?? new Map());
  const [details, setDetails] = useState<Map<string, boolean>>(() => context.inlineView?.details ?? new Map());
  const [steps, setSteps] = useState<Map<string, number>>(() => context.inlineView?.steps ?? new Map());
  useEffect(() => {
    if (context.inlineView) {
      context.inlineView.tabs = tabs;
      context.inlineView.details = details;
      context.inlineView.steps = steps;
    }
  }, [context.inlineView, tabs, details, steps]);
  const { externalBatch = false } = batchOptions;
  const submissions = useSurfaceSubmissions(surface, context, ko, batchOptions);
  const { layout, suppressed, footer } = submissions;
  const { components, groups, attached, batch, inputs } = layout;
  const sizes=useMemo(()=>sceneSizes(components),[components]);
  const saved = preferences.status === "ready" ? preferences.values : undefined;
  const activeSizes = componentSizesOverride ?? saved?.componentSizes;
  const activeTheme = themeOverride ?? saved?.theme ?? "fieldwork";
  const activeAccent = accentOverride ?? saved?.accent ?? "paseo";
  const activeSecondary = secondaryAccentOverride ?? saved?.secondaryAccent ?? "auto";
  const activeComponentThemes = componentThemesOverride ?? saved?.componentThemes;
  // Most cards use just one theme. Resolve other palettes only when a node requests them.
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
    return (tag: string) => {
      const type=componentName(tag);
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
  const batchFollowUps = useFollowUps(batch?.questions, baseContext, context.pending, () => { });
  const path = renderTrailingAction && !footer ? actionPath(surface.root, attached, tabs, suppressed, details) : [];
  // Even a repeated sibling reference must consume this slot only once.
  let remainingAction = renderTrailingAction;
  // Inactive tabs stay mounted so draft fields survive. Stop their active
  // timelines after React commits, not while computing a speculative render.
  const hiddenPlayers:string[]=[];
  useEffect(()=>{
    for(const id of hiddenPlayers)context.events?.play(id,false);
  });
  const metrics=useMetricGroups(sizes,path.at(-1),!!onMeasure);
  const containers={sizes,attached,suppressed,mobile,metrics};
  function renderNode(node: RenderNode, ancestors: string[], insideWindow: boolean, placement: Placement = {}, cursor?:Cursor, resolve?:ResolveControl): ReactNode {
    const binding=node.props.command ? resolve?.(node) : undefined;
    if(node.props.command && !binding)return null;
    if(binding)node={...node,props:{...node.props,...binding.props}};
    const { id, tag:type } = node;
    const size=sizes.get(id);
    if ((placement.hidden || node.props.hidden) && context.events?.playing(id)) hiddenPlayers.push(id);
    if (node.props.hidden===true) return null;
    const next = [...ancestors, id];
    const single=!node.props.title && !insideWindow && type==="box"?controlledDisplay(node):undefined;
    const owner=single && isDesktop(colorsFor(nodeStyleKey(single)))?single:undefined;
    if(owner)node={...node,tag:"card",props:{title:owner.props.title??(ko?"컴포넌트":"Component")}};
    const colors = windowColors(node, colorsFor(nodeStyleKey(owner??node)), insideWindow, containers);
    if(node.preview && !ancestors.length && context.inPane && !colors.windowCaption && node.props.title===surface.title)
      node={...node,props:{...node.props,title:""}};
    function render(child: RenderNode, childPlacement: Placement = {}) {
      const joined=owner?.id===child.id;
      if(joined)child={...child,props:{...child.props,title:""}};
      const scoped=!!(node.preview || node.frames || node.playError);
      function paint(item:RenderNode, bindingFor?:ResolveControl) {
        return renderNode(item, next, insideWindow || !!colors.windowCaption || scoped, {
          ...childPlacement,
          joined: joined || scoped && ["drawing","track","plot","diagram","snapshot"].includes(item.tag),
          contained: scoped || childPlacement.contained,
          hidden: placement.hidden || childPlacement.hidden,
        },cursorFor(node,compContext)??cursor,bindingFor??controlResolver);
      }
      return node.preview ? <PlacedItem key={child.id} node={child} paint={paint}/> : paint(child);
    }
    const group = groups.get(id);
    const isBundled = suppressed.has(id) && type !== "button";
    // A bundled decision keeps the copy control in its heading, not the shared submit row.
    const actionColors = group?.button && !isBundled ? colorsFor(group.button.tag) : colors;
    function takeAction(at:string[],palette:Colors) {
      if(placement.hidden || (!owner && at.length!==path.length) || !at.every((key,i)=>key===path[i]))return;
      const action=remainingAction?.(palette);
      if(action)remainingAction=undefined;
      return action;
    }
    const trailing=takeAction(next,actionColors);
    const besideContent = trailing && !placement.caption && !hasActionSlot(node, suppressed);
    const compContext = {
      ...baseContext, trailingAction: besideContent ? undefined : trailing, hidden: placement.hidden, colors,
      focusField: placement.hidden ? undefined : baseContext.focusField,
    };
    const controlResolver:ResolveControl|undefined = node.frames || node.playError
      ? control=>frameBinding(control,node,compContext) : resolve;
    let content: ReactNode;
    switch (node.tag) {
      case "unsupported":
        content = <DisplayText style={body(colors)}>{node.props.title === "Unsupported view" ? "Unsupported view" : ko
          ? "이 문서 형식은 지원이 종료되었습니다. 저장한 내용은 그대로 남아 있습니다."
          : "This document format is no longer supported. Your saved content is unchanged."}</DisplayText>;
        break;
      case "rendererror": content = <RenderDiagnostic component={titleText(node.props.failedComponent)} componentId={node.id} context={compContext} />; break;
      case "table":
        content = node.props.items ? <EditableRecords component={node} context={compContext} />
          : <Analytics component={node} context={compContext} />;
        break;
      case "kanban": content = (node.props.quick as {axis?:boolean}|undefined)?.axis
        ? <ScaledBoard component={node} context={compContext}/> : <Kanban component={node} context={compContext}/>; break;
      case "diagram": content = <Diagram component={node} context={compContext} cursor={cursor}/>; break;
      case "drawing": content=<Drawing component={node} colors={colors} events={context.events}/>;break;
      case "math": content=<AnswerMath tex={titleText(node.props.tex)} colors={colors}/>;break;
      case "bar": content=<ValueBar props={node.props} colors={colors}/>;break;
      case "track":
        content=isMarkTrack(node.props) ? <MarkedTrack component={node} context={compContext} digits={size?.characters}/> :
          node.props.spans ? <Intervals component={node} context={compContext}/> :
          <Track component={node} context={compContext} cursor={cursor} digits={size?.characters}/>;
        break;
      case "chart": content = <BarChart component={node} context={compContext} digits={size?.characters}/>; break;
      case "inputform":
        content = node.props.selected!==undefined
          ? <ChoiceForm component={node} context={compContext} questions={group?.questions} bundled={isBundled} />
          : <InputForm component={node} context={compContext} questions={group?.questions} bundled={isBundled}
          incomplete={submissions.incompleteFormIds.has(id)} registerSaver={submissions.registerSaver} />;
        break;
      case "input": case "textarea": case "numberinput": case "datepicker":
      case "checkbox": case "select": case "multiselect": case "slider": case "grid":
        content = type==="grid" && node.props.transforms && !Array.isArray(node.props.transforms)
          ? <GridWindow component={node} context={compContext}/>
          : <StandaloneInput component={node} context={compContext} control={binding}/>; break;
      case "button": case "guidedchoice":
        if (type==="button" && !node.props.fields && !node.props.prompts) {
          const click = node.props.onClick;
          content = <Action label={titleText(node.props.label)} colors={colors} literal
            primary={node.props.primary===true} selected={node.props.selected===true} accessibilityLabel={binding?node.props.accessibilityLabel:undefined}
            disabled={(!binding?.press && !click) || node.props.disabled===true} onPress={binding?.press??(()=>context.events?.dispatch(click))}/>;
          break;
        }
        content = <DecisionControl component={node} context={compContext} components={components} group={group} actionColors={actionColors}
          inputs={inputs.get(id)?.map(child => render(components.get(child)!, { contained: true }))}
          bundled={isBundled} externalBatch={externalBatch} batchAction={submissions.buttons.get(id)} />;
        break;
      case "plot": case "dataview":
        content = type==="plot" && cursor && (node.props.samples || typeof node.props.labels==="string")
          ? <ReplayPlot component={node} context={compContext} cursor={cursor}/>
          : <Analytics component={node} context={compContext} />;
        break;
      case "details": {
        const expanded = isDetailsOpen(node, details);
        content = <DetailsView node={node} colors={colors} insideWindow={insideWindow} expanded={expanded} trailingAction={trailing}
          onToggle={() => setDetails(prev => new Map(prev).set(node.id, !expanded))}>
          {childrenOf(node).filter(child => !attached.has(child.id)).map(child => render(child, { contained: true, hidden: !expanded }))}
        </DetailsView>;
        break;
      }
      case "steps":
        content = <StepsView node={node} context={compContext} localFocus={steps.get(node.id)}
          onLocalFocus={index => setSteps(prev => new Map(prev).set(node.id, index))}/>;
        break;
      case "tabs": {
        const active = activeTab(node, tabs);
        const labels = values(node.props.labels) as string[];
        const doneLabels = submissions.completedTabs(node, labels);
        content = <Tabs component={node} colors={colors} active={active} trailingAction={trailing} doneLabels={doneLabels} ko={ko}
          onSelect={label => setTabs(prev => new Map(prev).set(node.id, label))}>
          {childrenOf(node).map((child, i) => render(child, { hidden: labels[i] !== active }))}
        </Tabs>;
        break;
      }
      case "sample": content=<Sample component={node} context={compContext}/>;break;
      case "swatch":
        content = <Visual component={node} colors={colors} size={size}/>; break;
      case "metric": case "text": {
        const result=(item:RenderNode)=>type==="text"
          ? (node.props.bold || node.props.italic || node.props.size || node.props.color ||
            node.children.some(child=>typeof child!=="string")) ? <RichText node={node} colors={colors}/> :
            <AnswerProse node={item} colors={colors}/>
          : <Visual component={item} colors={colors} size={size}/>;
        content = type==="text" && placement.caption
          ? <WindowCaption colors={placement.caption} title={titleText(node.props.text)} trailing={trailing}/>
          : size ? sceneResult(node,size.samples,result) : result(node);
        const {value,max}=node.props;
        if(type==="metric" && typeof max==="number" && typeof value==="number")
          content=<View style={{gap:4}}>{content}<ProgressTrack colors={colors} value={value} max={max} tone={value>=max?"good":"info"}/></View>;
        break;
      }
      case "snapshot":
        content=cursor && <FrameSnapshot cursor={cursor} colors={colors}/>;
        break;
      case "reveal": case "card": case "row": case "box": {
        content=renderContainer(node, compContext, containers, render,
          child=>takeAction([...next,child.id],colorsFor(nodeStyleKey(child))));
        if(node.preview)content=<GestureBindings component={node} context={compContext} components={components}>{content}</GestureBindings>;
        break;
      }
      default: {
        content = <Caption colors={colors}>Unsupported view: {node.tag}</Caption>;
      }
    }
    if (besideContent) {
      content = <HeaderRow trailing={trailing}><View style={{ flex: 1, minWidth: 0 }}>{content}</View></HeaderRow>;
    }
    // Titled boxes normalize to cards. Within a window their heading is the separator.
    const nestedHeader = insideWindow && isDesktop(colors) && type==="card" && node.props.title;
    const frame = placement.joined || nestedHeader ? undefined : componentFrame(type, colors, !!placement.contained, compact);
    return <View key={id} collapsable={onMeasure ? false : undefined}
      ref={onMeasure ? element => {
        if (element) componentRefs.current.set(id, element);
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
        type==="grid"&&!placement.stretch ? {width:"100%",alignSelf:"flex-start",
          maxWidth:Math.max(280,Number(node.props.cols)*sizeStep(colors,32,40,46))+(colors.windowCaption?32:0)} : undefined,
      ]}>
      {content}
    </View>;
  }
  // Paseo Markdown uses a translucent selection. The plugin theme exposes only the surface colors.
  const background = Platform.OS === "web" && hexToRgb(context.colors.surface0);
  const selection = background && luminance(background) < 0.18 ? "dark" : "light";
  return <View testID={Platform.OS === "web" ? "iui-" + selection : undefined} ref={onMeasure ? rootRef : undefined} collapsable={onMeasure ? false : undefined}
    onLayout={onMeasure ? event => { rootOffset.current = event.nativeEvent.layout.y; } : undefined} style={{ gap: 24 }}>
    {renderNode(surface.root, [], false)}
    {externalBatch && batch?.questions ? batchFollowUps.picker : null}
    {footer && <BatchActionFooter {...footer} context={{ ...baseContext, trailingAction: renderTrailingAction?.(colorsFor("button")) }}
      followUps={batchFollowUps.picker} />}
    {Platform.OS === "web" && <style href="iui-selection" precedence="iui">{`
      [data-testid="iui-light"] ::selection { background-color: rgba(0,0,0,.15) }
      [data-testid="iui-dark"] ::selection { background-color: rgba(255,255,255,.2) }
    `}</style>}
  </View>;
}

const MemoAnswerRenderer = memo(AnswerRenderer);
export { MemoAnswerRenderer as AnswerRenderer };
