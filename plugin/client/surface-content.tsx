import { useUiPreferences } from "./preferences";
import {
  resolveComponentSize, withComponentSize, type ComponentSizes, resolveComponentTheme, themeColors,
  type AccentSetting, type SecondaryAccentSetting, type ComponentThemes, type ThemeId,
} from "./theme";
import { memo, useMemo, useRef, useState, type ReactNode } from "react";
import { Platform, Text, View } from "react-native";
import { borderEdges } from "./finish";
import type { Context } from "./surface-context";
import { values, titleText } from "./component-values";
import type { SurfaceView, Component } from "../shared/surface";
import { isDesktop, hasMaterial, body, type Colors } from "./design";
import { Caption, HeaderRow, useMobileLayout } from "./presentation";
import { Visual } from "./visuals";
import { Diagram } from "./diagram";
import { InputForm, StandaloneInput, Tabs, ChoiceForm } from "./form-controls";
import { DecisionControl, useFollowUps } from "./decisions";
import { BatchActionFooter } from "./batch-submit";
import { useSurfaceSubmissions, type BatchOptions } from "./surface-submissions";
import { Analytics } from "./analytics";
import { HistoryBar, RenderDiagnostic } from "./feedback";
import { Todo, Plan, Kanban, Schedule } from "./work-editors";
import { BarChart } from "./bar-chart";
import { Calculator } from "./calculator";
import { actionPath, activeTab, componentFrame, hasActionSlot, renderContainer, windowColors, type Placement } from "./surface-layout";

export type SurfaceOverrides = {
  themeOverride?: ThemeId; accentOverride?: AccentSetting; secondaryAccentOverride?: SecondaryAccentSetting;
  componentThemesOverride?: Partial<ComponentThemes>; componentSizesOverride?: ComponentSizes;
};

function SurfaceContent({ surface, context, onMeasure, compact = false, themeOverride, accentOverride, secondaryAccentOverride,
  componentThemesOverride, componentSizesOverride, renderTrailingAction, ...batchOptions }: BatchOptions & SurfaceOverrides & {
    surface: SurfaceView; context: Context; compact?: boolean; renderTrailingAction?: (colors: Colors) => ReactNode;
    onMeasure?: (componentId: string, y: number) => void;
  }) {
  const mobile = useMobileLayout();
  const { preferences, ko } = useUiPreferences();
  const [showHistory, setShowHistory] = useState(false);
  const [tabs, setTabs] = useState<Map<string, string>>(() => new Map());
  const { externalBatch = false } = batchOptions;
  const submissions = useSurfaceSubmissions(surface, context, ko, batchOptions);
  const { layout, suppressed, footer } = submissions;
  const { components, roots, groups, attached, batch, inputs } = layout;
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
  const batchFollowUps = useFollowUps(batch?.questions, baseContext, context.pending, () => { });
  const path = renderTrailingAction && !footer ? actionPath(roots, components, attached, tabs, suppressed) : [];
  // Even a repeated sibling reference must consume this slot only once.
  let remainingAction = renderTrailingAction;
  const containers = { components, attached, suppressed, mobile };
  function renderNode(component: Component, ancestors: string[], insideWindow: boolean, placement: Placement = {}): ReactNode {
    const { id, type } = component;
    if (ancestors.includes(id)) return null;
    const next = [...ancestors, id];
    const colors = windowColors(component, colorsFor(type), insideWindow);
    function render(child: Component, childPlacement: Placement = {}) {
      return renderNode(child, next, insideWindow || !!colors.windowCaption, {
        ...childPlacement, hidden: placement.hidden || childPlacement.hidden,
      });
    }
    const group = groups.get(id);
    const isBundled = suppressed.has(id) && type !== "Button";
    // A bundled decision keeps the copy control in its heading, not the shared submit row.
    const actionColors = group?.button && !isBundled ? colorsFor(group.button.type) : colors;
    const trailing = !placement.hidden && path.length === next.length && next.every((id, i) => path[i] === id)
      ? remainingAction?.(actionColors) : undefined;
    if (trailing) remainingAction = undefined;
    const compContext = {
      ...baseContext, trailingAction: trailing, hidden: placement.hidden, colors,
      focusField: placement.hidden ? undefined : baseContext.focusField,
    };
    let content: ReactNode;
    switch (component.type) {
      case "RenderError": content = <RenderDiagnostic component={titleText(component.props.component)} context={compContext} />; break;
      case "Todo": content = <Todo component={component} context={compContext} />; break;
      case "Plan": content = <Plan component={component} context={compContext} />; break;
      case "Kanban": content = <Kanban component={component} context={compContext} />; break;
      case "Schedule": content = <Schedule component={component} context={compContext} />; break;
      case "Diagram": content = <Diagram component={component} context={compContext} />; break;
      case "Chart": case "Comparison": content = <BarChart component={component} context={compContext} />; break;
      case "InputForm":
        content = <InputForm component={component} context={compContext} questions={group?.questions} bundled={isBundled}
          incomplete={submissions.incompleteFormIds.has(id)} registerSaver={submissions.registerSaver} />;
        break;
      case "TextInput": case "TextArea": case "NumberInput": case "DatePicker":
      case "Checkbox": case "Select": case "MultiSelect": case "Slider":
        content = <StandaloneInput component={component} context={compContext} />; break;
      case "Button": case "QuickQuestions": case "GuidedChoice": case "WeightedChoice":
        content = <DecisionControl component={component} context={compContext} components={components} group={group} actionColors={actionColors}
          inputs={inputs.get(id)?.map(child => render(components.get(child)!, { contained: true }))}
          bundled={isBundled} externalBatch={externalBatch} batchAction={submissions.buttons.get(id)} />;
        break;
      case "Plot": case "DataView": case "Table": content = <Analytics component={component} context={compContext} />; break;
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
      case "Calculator": content = <Calculator component={component} context={compContext} />; break;
      case "Metric": case "Badge": case "Callout": case "Progress": case "Timeline": case "Board": case "Calendar":
        content = <Visual component={component} colors={colors} ko={ko} />; break;
      case "Text": content = <Text selectable style={body(colors)}>{titleText(component.props.text)}</Text>; break;
      case "Card": case "Row": case "Column":
        content = renderContainer(component, compContext, containers, render);
        break;
      default: content = <Caption colors={colors}>Unsupported view: {component.type}</Caption>;
    }
    if (trailing && !hasActionSlot(component, suppressed)) {
      content = <HeaderRow trailing={trailing}><View style={{ flex: 1, minWidth: 0 }}>{content}</View></HeaderRow>;
    }
    const frame = componentFrame(type, colors, !!placement.contained || compact);
    const highlighted = showHistory && surface.history?.highlight.includes(id);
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
        highlighted ? { borderLeftColor: colors.accent, borderLeftWidth: 3, paddingLeft: 10 } : undefined,
      ]}>
      {content}
    </View>;
  }
  return <View ref={onMeasure ? rootRef : undefined} collapsable={onMeasure ? false : undefined}
    onLayout={onMeasure ? event => { rootOffset.current = event.nativeEvent.layout.y; } : undefined} style={{ gap: 24 }}>
    {roots.map(component => renderNode(component, [], false))}
    {externalBatch && batch?.questions ? batchFollowUps.picker : null}
    {footer && <BatchActionFooter {...footer} context={{ ...baseContext, trailingAction: renderTrailingAction?.(colorsFor("Button")) }}
      followUps={batchFollowUps.picker} />}
    <HistoryBar surface={surface} context={baseContext} expanded={showHistory} toggle={() => setShowHistory(value => !value)} />
  </View>;
}

const MemoSurfaceContent = memo(SurfaceContent);
export { MemoSurfaceContent as SurfaceContent };
