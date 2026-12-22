import { DisplayText, reserveHeight } from "./display-text";
import { useState, type ReactNode } from "react";
import { View } from "react-native";
import { isQuestionItem } from "../shared/choices";
import { displayValue } from "../shared/markdown";
import type { Component } from "../shared/surface";
import type { SceneSize } from "./scene-size";
import { metricText, titleText, values } from "./component-values";
import { card, divider, hasMaterial, headerBand, isDesktop, materialSection, section, sectionTitle, sizeStep, type Colors } from "./design";
import { controlStackFor, HeaderRow, WindowCaption } from "./presentation";
import { bareControls, estimateTextWidth, groupSiblings } from "./responsive";
import { SliderColumns } from "./field-controls";
import type { Context } from "./surface-context";

const windowTypes = new Set(["Kanban", "Column", "Tabs", "Card", "GuidedChoice", "WeightedChoice", "InputForm", "QuickQuestions", "ChoiceForm", "Form", "Table", "Play", "Scene", "Sample", "Grid", "Track"]);
const footerTypes = new Set(["GuidedChoice", "WeightedChoice", "Button", "InputForm", "ChoiceForm", "Form", "QuickQuestions"]);
const headerTypes = new Set(["Todo", "Plan", "Tabs", "Table", "Schedule", "Chart", "Plot", "DataView", "Diagram", "Kanban", "Play", "Scene", "Sample", "Grid", "Track"]);
const unframed = new Set(["Column", "Row", "Text", "Reveal", "Swatch", "Metric", "Tabs"]);

function titledCard(component: Component) {
  return component.type === "Card" && !!titleText(component.props.title);
}

// A group of controls manipulating one result is one desktop window. Do
// not combine independent sections, tabs or a column with its own heading.
export function controlledDisplay(column:Component,components:ReadonlyMap<string,Component>) {
  let result:Component|undefined;
  for(const id of column.children??[]){
    const item=components.get(id)!;
    if(item.type==="Swatch" || item.type==="Play" || item.type==="Scene" || item.type==="Sample" || item.type==="Track"){
      if(result)return;
      result=item;
    }else if(!bareControls.has(item.type) && item.type!=="Metric" &&
      !(item.type==="Row" && item.children?.every(key=>components.get(key)?.type==="Metric")))return;
  }
  return result;
}

export function activeTab(component: Component, choices: ReadonlyMap<string, string>) {
  const labels = component.props.labels as string[];
  const selected = choices.get(component.id);
  return selected && labels.includes(selected) ? selected : labels[0];
}

// Resolve an occurrence, not just an id. Inactive tabs stay mounted to retain their drafts.
export function actionPath(roots: Component[], components: ReadonlyMap<string, Component>, attached: ReadonlySet<string>,
  tabs: ReadonlyMap<string, string>, suppressed: ReadonlySet<string>) {
  let fallback: string[] | undefined, footer: string[] | undefined;
  function visit(component: Component, ancestors: string[]) {
    const { type, id, children } = component;
    if (attached.has(id) || ancestors.includes(id)) return;
    const path = [...ancestors, id];
    if (!fallback && type==="Column") {
      const display=controlledDisplay(component,components);
      if(display)fallback=[...path,display.id];
    }
    if (footerTypes.has(type) && !suppressed.has(id) && (type !== "QuickQuestions" || values(component.props.prompts).length)) footer = path;
    if (!fallback && type !== "Column" && type !== "Reveal" && (type !== "Card" || titledCard(component))) fallback = path;
    if (type === "Tabs") {
      const index = (component.props.labels as string[]).indexOf(activeTab(component, tabs));
      const active = components.get(children?.[index] ?? "");
      if (active) visit(active, path);
    } else if (type === "Column" || type === "Card" || type === "Row") {
      for (const child of children ?? []) {
        const item = components.get(child);
        if (item) visit(item, path);
      }
    }
  }
  for (const root of roots) visit(root, []);
  return footer ?? fallback ?? [roots[0]?.id];
}

export function hasActionSlot(component: Component, suppressed: ReadonlySet<string>) {
  // Bundled questions move the copy action to their title. Wrapping the form would narrow every field.
  const { id, type } = component;
  return headerTypes.has(type) || titledCard(component) || (footerTypes.has(type) && (type !== "Button" || !suppressed.has(id)));
}

export function windowColors(component: Component, palette: Colors, insideWindow: boolean, {components, attached}: Layout): Colors {
  if (insideWindow || !isDesktop(palette) || !windowTypes.has(component.type)) return palette;
  if(component.type==="Kanban" && !component.props.quick)return palette;
  if (component.type === "Card" && !titledCard(component)) return palette;
  if (component.type === "Column") {
    const children = (component.children ?? []).filter(id => !attached.has(id));
    const first = components.get(children[0]);
    if (first?.type !== "Text" || !titleText(first.props.text).trim() ||
        !children.some(id => components.get(id)?.type !== "Text")) return palette;
  }
  return { ...palette, windowCaption: true };
}

export function componentFrame(type: string, colors: Colors, contained: boolean) {
  const bare = unframed.has(type) || bareControls.has(type);
  if (isDesktop(colors)) return colors.windowCaption || (!bare && type !== "Button") ? section(colors) : undefined;
  if (hasMaterial(colors)) return materialSection(type) ? section(colors, type) : undefined;
  if (type === "Card") return section(colors);
  return contained || bare ? undefined : card(colors);
}

export type Placement = { contained?: boolean; stretch?: boolean; hidden?: boolean; caption?: Colors; joined?:boolean };
type Layout = {
  components: ReadonlyMap<string, Component>;
  metric: (id: string) => Component;
  sizes: ReadonlyMap<string,SceneSize>;
  attached: ReadonlySet<string>;
  suppressed: ReadonlySet<string>;
  mobile: boolean;
};

function BalancedGrid({cells, gap, widths}: {
  cells: {id: string; content: ReactNode}[]; gap: number; widths: number[];
}) {
  const [width, setWidth] = useState(0);
  const minimum=Math.max(...widths);
  const contentWidth=width-(cells.length-1)*gap;
  const fitsOne=minimum*cells.length>contentWidth && widths.reduce((a,b)=>a+b,0)<=contentWidth;
  const fit = fitsOne ? cells.length : Math.max(1, Math.floor((width + gap) / (minimum + gap)));
  // Balance incomplete rows (in particular, four results should wrap as two pairs).
  const columns = Math.ceil(cells.length / Math.ceil(cells.length / fit));
  const basis = Math.floor((width + gap) / columns) - gap;
  return <View onLayout={event => setWidth(event.nativeEvent.layout.width)}
    style={{ flexDirection: "row", flexWrap: "wrap", gap }}>
    {cells.map(({id, content}, index) => <View key={id} style={{ flexGrow: 1, minWidth: 0,
      flexBasis: fitsOne ? Math.floor(widths[index]) : columns === 2 && cells.length % 2 === 1 && !index ? "100%" : basis }}>
      {content}
    </View>)}
  </View>;
}

export function sceneResult(display:Component, samples:(string|number)[], render:(result:Component)=>ReactNode) {
  const prop=display.type==="Metric"?"value":"text";
  const others=samples.filter(sample=>displayValue(sample)!==displayValue(display.props[prop]));
  return reserveHeight(render(display),others.map(sample=>render({...display,props:{...display.props,...(display.props.max!==undefined?{note:"100%"}:{}),[prop]:sample}})));
}

export function renderContainer(component: Component, context: Context, { components, metric, sizes, attached, suppressed, mobile }: Layout,
  render: (child: Component, placement?: Placement) => ReactNode, takeAction?: (child: Component) => ReactNode) {
  const { colors, trailingAction } = context;
  const children = (component.children ?? []).filter(id => !attached.has(id));
  const metricColors = context.colorsFor?.("Metric") ?? colors;
  function renderMetrics(ids: string[]) {
    const items = ids.map(metric);
    const gap = sizeStep(metricColors, 6, 8, 10);
    const widths = items.map(({id,props}) => {
      const {amount, detail, suffix} = metricText(props);
      const compact = (!detail || suffix) && metricColors.styleId !== "ledger";
      const floor = !compact ? sizeStep(metricColors, 108, 120, 144) :
        isDesktop(metricColors)||component.type==="Play"||component.type==="Scene" ? sizeStep(metricColors, 78, 82, 112) : sizeStep(metricColors, 84, 90, 112);
      // The width estimator uses body text. Reserve larger digits, a baseline suffix and both insets.
      const alternatives=sizes.get(id)?.samples??[amount];
      const digits = Math.max(...alternatives.map(value=>estimateTextWidth(displayValue(value)))) * sizeStep(metricColors, 1.4, 1.55, 1.8);
      return Math.max(floor, digits + (suffix ? estimateTextWidth(detail) + 6 : 0) + 20);
    });
    const cells = ids.map(id => ({id, content: render(components.get(id)!, {stretch:true})}));
    return <BalancedGrid key={ids[0]} cells={cells} gap={gap} widths={widths}/>;
  }
  if (component.type === "Row") {
    if (children.length && children.every(id => components.get(id)?.type === "Metric"))
      return renderMetrics(children);
    return <View style={{ flexDirection: "row", flexWrap: "wrap", gap: sizeStep(colors, 8, 12, 16), alignItems: "stretch" }}>
      {children.map(id => {
        const child = components.get(id);
        if (!child) return null;
        const flexBasis = child.type === "Metric" ? (mobile ? "46%" : 124) : 160;
        return <View key={id} style={{ flexGrow: 1, flexBasis, minWidth: 0 }}>{render(child, { stretch: true })}</View>;
      })}
    </View>;
  }

  const isCard = component.type === "Card";
  const title = isCard ? titleText(component.props.title) : "";
  const ledger = colors.styleId === "ledger";
  const ledgerMetrics = metricColors.styleId === "ledger";
  const grouped = groupSiblings(children, components);
  const calculation = component.type==="Play" || component.type==="Scene" || children.some(id => {
    const item = components.get(id);
    return item?.type === "Slider" || item?.type === "Checkbox" || item?.type === "Metric" || item?.type==="Swatch" || item?.type==="Play" || item?.type==="Scene" || item?.type==="Sample" || item?.type==="Track" ||
      (item?.type === "Row" && item.children?.some(key => components.get(key)?.type === "Metric"));
  });
  const gap = calculation ? sizeStep(colors, 7, 10, 14) :
    sizeStep(colors, isCard ? 12 : 14, ledger ? 14 : colors.narrow ? 12 : isCard ? 20 : mobile ? 18 : 24, isCard ? 26 : 30);
  const bundled = (item?: Component) => !!item && isQuestionItem(item) && suppressed.has(item.id);
  const framed = (item?: Component) => item?.type === "Card" || item?.type === "Tabs";

  return <View style={{ gap }}>
    {title ? colors.windowCaption
      ? <WindowCaption colors={colors} title={title} trailing={trailingAction}/>
      : <HeaderRow trailing={trailingAction} style={[headerBand(colors), ledger
        ? { padding: sizeStep(colors, 8, 9, 11), margin: -sizeStep(colors, 9, 10, 11), marginBottom: 0 }
        : colors.styleId === "paseo" ? { paddingBottom: 8 } : undefined]}>
        <DisplayText selectable style={[sectionTitle(colors), { flexShrink: 1 }]}>{title}</DisplayText>
      </HeaderRow> : null}
    {grouped.map((group, index) => {
      const id = group[0], child = components.get(id);
      if (!child) return null;
      // Keep the heading's original id, measurement and copy-action path in both chat and panes.
      if (component.type === "Column" && colors.windowCaption && index === 0) return render(child, {caption:colors});
      if (group.length>1 && group.every(key=>components.get(key)?.type==="Checkbox")) {
        const options=group.map(key=>components.get(key)!);
        const widths=options.map(item=>Math.max(sizeStep(colors,100,120,144),
          estimateTextWidth(titleText(item.props.label))+sizeStep(colors,42,54,66)));
        const cells=options.map(item=>({id:item.id,content:render(item,{contained:true,stretch:true})}));
        return <BalancedGrid key={id} cells={cells} widths={widths} gap={sizeStep(colors,4,6,8)}/>;
      }
      if (bareControls.has(child.type)) {
        const controls=group.map(key=>components.get(key)!);
        const sliders=controls.filter(item=>item.type==="Slider");
        const style=sliders.length===group.length ? {gap:sizeStep(colors,3,5,7)} : controlStackFor(colors);
        const action=sliders.length>1&&child.type==="Slider"?takeAction?.(child):undefined;
        const fields=controls.map(item=>render(item,{contained:true}));
        if(sliders.length<2)return <View key={id} style={style}>{fields}</View>;
        return <HeaderRow key={id} trailing={action}>
          <View style={[style,{flex:1,minWidth:0}]}>
            <SliderColumns sliders={sliders}>{fields}</SliderColumns>
          </View>
        </HeaderRow>;
      }
      if (group.length > 1 && child.type === "Row") return render({...child,children:[...child.children!,...group.slice(1)]}, {contained:isCard});
      if (group.length > 1 && !ledgerMetrics) return renderMetrics(group);
      if (group.length > 1) return <View key={id}>
        {group.map(key => <View key={key} style={divider(metricColors)}>
          {render(components.get(key)!, { contained: true })}
        </View>)}
      </View>;
      const previous = index > 0 ? components.get(grouped[index - 1][0]) : undefined;
      const separate = index > 0 && !framed(child) && !framed(previous) && (bundled(child) || bundled(previous));
      const separator = separate ? { borderTopWidth: 1, borderTopColor: colors.border, paddingTop: sizeStep(colors, 14, 18, 22) } : undefined;
      if (isCard || separate) return <View key={id} style={separator}>{render(child, { contained: isCard })}</View>;
      return render(child);
    })}
  </View>;
}
