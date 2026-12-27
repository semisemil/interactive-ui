import type {useMetricGroups} from "./display-cache";
import { DisplayText, reserveHeight } from "./display-text";
import { useState, type ReactNode } from "react";
import { View } from "react-native";
import { isQuestionItem } from "../shared/choices";
import { isMarkTrack } from "../shared/scene";
import { displayValue } from "../shared/number-format";
import { type RenderNode, childrenOf, componentName } from "../shared/answer-tree";
import type { SceneSize } from "./scene-size";
import { metricText, titleText, values } from "./component-values";
import { card, divider, hasMaterial, headerBand, isDesktop, materialSection, section, sectionTitle, sizeStep, type Colors } from "./design";
import { controlStackFor, HeaderRow, WindowCaption } from "./presentation";
import { bareControls, estimateTextWidth, groupSiblings } from "./responsive";
import { SliderColumns } from "./field-controls";
import type { Context } from "./surface-context";

const windowTypes = new Set(["kanban", "box", "tabs", "card", "guidedchoice", "inputform", "table", "sample", "grid", "track", "steps"]);
const footerTypes = new Set(["guidedchoice", "button", "inputform", "quickquestions"]);
const headerTypes = new Set(["tabs", "table", "chart", "plot", "dataview", "diagram", "kanban", "sample", "grid", "track", "details", "steps"]);
const unframed = new Set(["box", "row", "text", "reveal", "swatch", "metric", "tabs", "details"]);

function titledCard(component: RenderNode) {
  return component.tag === "card" && !!titleText(component.props.title);
}

// A group of controls manipulating one result is one desktop window. Do
// not combine independent sections, tabs or a column with its own heading.
export function controlledDisplay(column:RenderNode) {
  let result:RenderNode|undefined;
  for(const item of childrenOf(column)){
    if(item.tag==="swatch" || item.preview || item.frames || item.playError || item.tag==="sample" || item.tag==="track"){
      if(result)return;
      result=item;
    }else if(!bareControls.has(item.tag) && item.tag!=="metric" &&
      !(item.tag==="row" && childrenOf(item).every(child=>child.tag==="metric")))return;
  }
  return result;
}

export function activeTab(component: RenderNode, choices: ReadonlyMap<string, string>) {
  const labels = component.props.labels as string[];
  const selected = choices.get(component.id);
  return selected && labels.includes(selected) ? selected : labels[0];
}

export function isDetailsOpen(component: RenderNode, details: ReadonlyMap<string, boolean>) {
  return details.get(component.id) ?? Boolean(component.props.open);
}

// Resolve an occurrence, not just an id. Inactive tabs and collapsed details stay mounted to retain their drafts.
export function actionPath(root: RenderNode, attached: ReadonlySet<string>,
  tabs: ReadonlyMap<string, string>, suppressed: ReadonlySet<string>,
  details: ReadonlyMap<string, boolean> = new Map()) {
  let fallback: string[] | undefined, footer: string[] | undefined;
  function visit(component: RenderNode, ancestors: string[]) {
    const { tag:type, id } = component;
    if (attached.has(id) || ancestors.includes(id)) return;
    const path = [...ancestors, id];
    if (!fallback && component.tag==="box" && component.props.title) fallback=path;
    if (!fallback && type==="box") {
      const display=controlledDisplay(component);
      if(display)fallback=[...path,display.id];
    }
    if (footerTypes.has(type) && (type!=="button" || component.props.fields || component.props.prompts) && !suppressed.has(id) && (!component.props.prompts || values(component.props.prompts).length)) footer = path;
    if (!fallback && type !== "box" && type !== "reveal" && (type !== "card" || titledCard(component))) fallback = path;
    if (type === "tabs") {
      const index = (component.props.labels as string[]).indexOf(activeTab(component, tabs));
      const active = childrenOf(component)[index];
      if (active) visit(active, path);
    } else if (type === "details") {
      if (isDetailsOpen(component, details)) {
        for (const child of childrenOf(component)) visit(child, path);
      }
    } else if (type === "box" || type === "card" || type === "row") {
      for (const child of childrenOf(component)) visit(child,path);
    }
  }
  visit(root, []);
  return footer ?? fallback ?? [root.id];
}

export function hasActionSlot(component: RenderNode, suppressed: ReadonlySet<string>) {
  // Bundled questions move the copy action to their title. Wrapping the form would narrow every field.
  const { id, tag:type } = component;
  // Quick boards and ruler-only tracks have no toolbar to host an untitled action.
  if ((type === "kanban" && component.props.quick) || (type === "track" && (component.props.spans || isMarkTrack(component.props)))) {
    return !!titleText(component.props.title).trim() || Array.isArray(component.props.titleChoices);
  }
  return type==="box" && !!component.props.title || headerTypes.has(type) || titledCard(component) || (footerTypes.has(type) && (type !== "button" || !!(component.props.fields || component.props.prompts) && !suppressed.has(id)));
}

export function windowColors(component: RenderNode, palette: Colors, insideWindow: boolean, {attached}: Layout): Colors {
  if (insideWindow || !isDesktop(palette) || !windowTypes.has(component.tag)) return palette;
  if(component.tag==="kanban" && !component.props.quick)return palette;
  if (component.tag === "card" && !titledCard(component)) return palette;
  if (["steps","tabs","kanban","track"].includes(component.tag) && !titleText(component.props.title).trim()) return palette;
  if (component.tag === "box" && !component.props.title) {
    const children = childrenOf(component).filter(item=>!attached.has(item.id));
    const first = children[0];
    if (first?.tag !== "text" || !titleText(first.props.text).trim() ||
        !children.some(child => child.tag !== "text")) return palette;
  }
  return { ...palette, windowCaption: true };
}

export function componentFrame(type: string, colors: Colors, contained: boolean, compact = false) {
  if (contained && type === "steps" && !colors.windowCaption) return undefined;
  const bare = unframed.has(type) || bareControls.has(type);
  if (isDesktop(colors)) return colors.windowCaption || (!bare && type !== "button") ? section(colors) : undefined;
  if (hasMaterial(colors)) return materialSection(componentName(type)) ? section(colors, componentName(type)) : undefined;
  if (type === "card") return section(colors);
  return contained || compact || bare ? undefined : card(colors);
}

export type Placement = { contained?: boolean; stretch?: boolean; hidden?: boolean; caption?: Colors; joined?:boolean };

type Layout = {
  sizes: ReadonlyMap<string,SceneSize>;
  attached: ReadonlySet<string>;
  suppressed: ReadonlySet<string>;
  mobile: boolean;
  metrics:ReturnType<typeof useMetricGroups>;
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

export function sceneResult(display:RenderNode, samples:(string|number)[], render:(result:RenderNode)=>ReactNode) {
  const prop=display.tag==="metric"?"value":"text";
  const others=samples.filter(sample=>displayValue(sample)!==displayValue(display.props[prop]));
  return reserveHeight(render(display),others.map(sample=>render({...display,props:{...display.props,...(display.props.max!==undefined?{note:"100%"}:{}),[prop]:sample}})));
}

export function renderContainer(component: RenderNode, context: Context, layout: Layout,
  render: (child: RenderNode, placement?: Placement) => ReactNode, takeAction?: (child: RenderNode) => ReactNode) {
  const { sizes, attached, suppressed, mobile }=layout;
  const { colors, trailingAction } = context;
  const children = childrenOf(component).filter(item=>!attached.has(item.id));
  const explicitGap = typeof component.props.gap==="number" ? Math.max(0,Math.min(128,component.props.gap)) : undefined;
  const metricColors = context.colorsFor?.("metric") ?? colors;
  function renderMetrics(items: RenderNode[]) {
    return layout.metrics(component,items,metricColors,context.hidden,()=>grid(items));
  }
  function grid(items:RenderNode[]){
    const gap = sizeStep(metricColors, 6, 8, 10);
    const widths = items.map(({id,props}) => {
      const {amount, detail, suffix} = metricText(props);
      const compact = (!detail || suffix) && metricColors.styleId !== "ledger";
      const floor = !compact ? sizeStep(metricColors, 108, 120, 144) :
        isDesktop(metricColors)||component.props.title ? sizeStep(metricColors, 78, 82, 112) : sizeStep(metricColors, 84, 90, 112);
      // The width estimator uses body text. Reserve larger digits, a baseline suffix and both insets.
      const alternatives=sizes.get(id)?.samples??[amount];
      const digits = Math.max(...alternatives.map(value=>estimateTextWidth(displayValue(value)))) * sizeStep(metricColors, 1.4, 1.55, 1.8);
      return Math.max(floor, digits + (suffix ? estimateTextWidth(detail) + 6 : 0) + 20);
    });
    const cells = items.map(item => ({id:item.id, content: render(item, {stretch:true})}));
    return <BalancedGrid key={items[0].id} cells={cells} gap={gap} widths={widths}/>;
  }
  if (component.tag === "row") {
    if (children.length && children.every(child => child.tag === "metric"))
      return renderMetrics(children);
    return <View style={{ flexDirection: "row", flexWrap: component.props.wrap===false ? "nowrap" : "wrap", gap: explicitGap ?? sizeStep(colors, 8, 12, 16), alignItems: "stretch" }}>
      {children.map(child => {
        const {id}=child;
        const flexBasis = child.props.command ? 78 : child.tag === "metric" ? (mobile ? "46%" : 124) : 160;
        return <View key={id} style={{ flexGrow: 1, flexShrink: 1, flexBasis, minWidth: 0 }}>{render(child, { stretch: true })}</View>;
      })}
    </View>;
  }

  const isCard = component.tag === "card";
  const title = isCard || component.tag==="box" ? titleText(component.props.title) : "";
  const ledger = colors.styleId === "ledger";
  const ledgerMetrics = metricColors.styleId === "ledger";
  const grouped = groupSiblings(children);
  const calculation = component.props.title || children.some(item => {
    return item?.tag === "slider" || item?.tag === "checkbox" || item?.tag === "metric" || item?.tag==="swatch" || item?.preview || item?.frames || item?.playError || item?.tag==="sample" || item?.tag==="track" ||
      (item?.tag === "row" && childrenOf(item).some(child=>child.tag === "metric"));
  });
  const gap = explicitGap ?? (calculation ? sizeStep(colors, 7, 10, 14) :
    sizeStep(colors, isCard ? 12 : 14, ledger ? 14 : colors.narrow ? 12 : isCard ? 20 : mobile ? 18 : 24, isCard ? 26 : 30));
  const bundled = (item?: RenderNode) => !!item && isQuestionItem(item) && suppressed.has(item.id);
  const framed = (item?: RenderNode) => item?.tag === "card" || item?.tag === "tabs" || item?.tag === "details";

  return <View style={{ gap }}>
    {title ? colors.windowCaption
      ? <WindowCaption colors={colors} title={title} trailing={trailingAction}/>
      : <HeaderRow trailing={trailingAction} style={[headerBand(colors), ledger
        ? { padding: sizeStep(colors, 8, 9, 11), margin: -sizeStep(colors, 9, 10, 11), marginBottom: 0 }
        : isDesktop(colors) ? { paddingHorizontal:sizeStep(colors,10,12,14), paddingVertical:sizeStep(colors,6,8,10) }
        : colors.styleId === "paseo" ? { paddingBottom: 8 } : undefined]}>
        <DisplayText selectable style={[sectionTitle(colors), { flexShrink: 1 }]}>{title}</DisplayText>
      </HeaderRow> : null}
    {grouped.map((group, index) => {
      const child=group[0], id=child.id;
      // Keep the heading's original id, measurement and copy-action path in both chat and panes.
      if (component.tag === "box" && !component.props.title && colors.windowCaption && index === 0) return render(child, {caption:colors});
      if (group.length > 1 && child.tag === "details") {
        return <View key={id} style={{gap:explicitGap ?? sizeStep(colors,6,8,10)}}>
          {group.map(item=>render(item,{contained:isCard}))}
        </View>;
      }
      if (group.length>1 && group.every(item=>item.tag==="checkbox")) {
        const options=group;
        const widths=options.map(item=>Math.max(sizeStep(colors,100,120,144),
          estimateTextWidth(titleText(item.props.label))+sizeStep(colors,42,54,66)));
        const cells=options.map(item=>({id:item.id,content:render(item,{contained:true,stretch:true})}));
        return <BalancedGrid key={id} cells={cells} widths={widths} gap={sizeStep(colors,4,6,8)}/>;
      }
      if (bareControls.has(child.tag)) {
        const controls=group;
        const sliders=controls.filter(item=>item.tag==="slider");
        const style=sliders.length===group.length ? {gap:sizeStep(colors,3,5,7)} : controlStackFor(colors);
        const action=sliders.length>1&&child.tag==="slider"?takeAction?.(child):undefined;
        const fields=controls.map(item=>render(item,{contained:true}));
        if(sliders.length<2)return <View key={id} style={style}>{fields}</View>;
        return <HeaderRow key={id} trailing={action}>
          <View style={[style,{flex:1,minWidth:0}]}>
            <SliderColumns sliders={sliders}>{fields}</SliderColumns>
          </View>
        </HeaderRow>;
      }
      if (group.length > 1 && child.tag === "row") return render({...child,children:[...child.children!,...group.slice(1)]}, {contained:isCard});
      if (group.length > 1 && !ledgerMetrics) return renderMetrics(group);
      if (group.length > 1) return <View key={id}>
        {group.map(item => <View key={item.id} style={divider(metricColors)}>
          {render(item, { contained: true })}
        </View>)}
      </View>;
      const previous = index > 0 ? grouped[index - 1][0] : undefined;
      const separate = index > 0 && !framed(child) && !framed(previous) && (bundled(child) || bundled(previous));
      const separator = separate ? { borderTopWidth: 1, borderTopColor: colors.border, paddingTop: sizeStep(colors, 14, 18, 22) } : undefined;
      if (isCard || separate) return <View key={id} style={separator}>{render(child, { contained: isCard })}</View>;
      return render(child);
    })}
  </View>;
}
