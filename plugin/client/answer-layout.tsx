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
import { nodeStyleKey } from "./theme";

// Policy describes what a node can host. Theme, placement and the active
// occurrence decide which capabilities are used for this render.
type Rule = {
  frame?: "bare" | "none" | "section" | "standalone";
  caption?: boolean | "firstHeading";
  slot?: "header" | "footer" | "submit";
  fallback?: "children" | "controlled";
  visit?: "children" | "activeTab" | "expanded";
  display?: "result" | "control" | "exclude";
  dense?: boolean;
  separatesGroups?: boolean;
  stableMount?: boolean;
  workspaceImage?: boolean;
  joinScene?: boolean;
  gridWidth?: boolean;
};

const control:Rule={frame:"bare",display:"control"};
const image:Rule={frame:"none",display:"exclude",stableMount:true,workspaceImage:true};
const titled=(node:RenderNode)=>!!titleText(node.props.title).trim();
const toolbar=(node:RenderNode)=>titled(node) || Array.isArray(node.props.titleChoices);

const layoutRules:Record<string,Rule | ((node:RenderNode)=>Rule)>={
  box:({props})=>props.title
    ? {frame:"bare",caption:true,slot:"header",visit:"children"}
    : {frame:"bare",caption:"firstHeading",fallback:"controlled",visit:"children"},
  card:({props})=>titleText(props.title)
    ? {frame:"section",caption:true,slot:"header",visit:"children",separatesGroups:true}
    : {frame:"section",fallback:"children",visit:"children",separatesGroups:true},
  row:node=>{
    const children=childrenOf(node);
    return {frame:"bare",visit:"children",dense:children.some(child=>child.tag==="metric"),
      display:children.every(child=>child.tag==="metric") ? "control" : undefined};
  },
  reveal:{frame:"bare",fallback:"children"},
  text:{frame:"bare"},
  metric:{...control,dense:true},
  checkbox:{...control,dense:true},
  slider:{...control,dense:true},
  swatch:{frame:"bare",display:"result"},
  tabs:node=>({frame:"bare",caption:titled(node),slot:"header",visit:"activeTab",separatesGroups:true}),
  details:{frame:"bare",slot:"header",visit:"expanded",separatesGroups:true},
  steps:node=>({frame:"standalone",caption:titled(node),slot:"header"}),
  guidedchoice:{caption:true,slot:"footer"},
  inputform:{caption:true,slot:"footer"},
  quickquestions:{slot:"footer"},
  button:({props})=>props.fields || props.prompts ? {...control,slot:"submit"} : control,
  table:{caption:true,slot:"header"},
  grid:{...control,caption:true,slot:"header",gridWidth:true},
  chart:{slot:"header"},
  dataview:{slot:"header"},
  plot:{slot:"header",joinScene:true},
  diagram:{slot:"header",joinScene:true},
  snapshot:{joinScene:true},
  sample:{caption:true,slot:"header",display:"result"},
  kanban:node=>({caption:!!node.props.quick && titled(node),
    slot:!node.props.quick || toolbar(node) ? "header" : undefined}),
  track:node=>({caption:titled(node),display:"result",joinScene:true,
    slot:!(node.props.spans || isMarkTrack(node.props)) || toolbar(node) ? "header" : undefined}),
  image,
  drawing:({props})=>"src" in props ? {...image,joinScene:true} : {joinScene:true},
};

function layoutRule(node:RenderNode):Rule {
  const rule=layoutRules[node.tag];
  if(typeof rule==="function")return rule(node);
  return rule ?? (bareControls.has(node.tag) ? control : {});
}

function isResult(node:RenderNode,rule:Rule) {
  return node.preview || node.frames || node.playError || rule.display==="result";
}

// A group of controls manipulating one result is one desktop window.
function controlledDisplay(column:RenderNode) {
  let result:RenderNode|undefined;
  for(const item of childrenOf(column)){
    const rule=layoutRule(item);
    if(rule.display==="exclude")return;
    if(isResult(item,rule)){
      if(result)return;
      result=item;
    }else if(rule.display!=="control")return;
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
    const {id}=component;
    if (attached.has(id) || ancestors.includes(id)) return;
    const path = [...ancestors, id];
    const rule=layoutRule(component);
    if (!fallback && rule.fallback==="controlled") {
      const display=controlledDisplay(component);
      if(display)fallback=[...path,display.id];
    }
    if (!fallback && !rule.fallback) fallback=path;
    if ((rule.slot==="footer" || rule.slot==="submit") && !suppressed.has(id) &&
        (!component.props.prompts || values(component.props.prompts).length)) footer=path;
    if (rule.visit==="activeTab") {
      const index = (component.props.labels as string[]).indexOf(activeTab(component, tabs));
      const active = childrenOf(component)[index];
      if (active) visit(active, path);
    } else if (rule.visit==="children" || (rule.visit==="expanded" && isDetailsOpen(component, details))) {
      for (const child of childrenOf(component)) visit(child,path);
    }
  }
  visit(root, []);
  return footer ?? fallback ?? [root.id];
}

function hasActionSlot(rule:Rule, suppressed:boolean) {
  // Bundled questions retain their title action, but their submit button does not.
  return rule.slot==="submit" ? !suppressed : !!rule.slot;
}

function windowColors(node:RenderNode, {caption}:Rule, palette:Colors, insideWindow:boolean, {attached}:Layout) {
  if (insideWindow || !isDesktop(palette)) return palette;
  if (!caption) return palette;
  if (caption==="firstHeading") {
    const children = childrenOf(node).filter(item=>!attached.has(item.id));
    const first = children[0];
    if (first?.tag !== "text" || !titleText(first.props.text).trim() ||
        !children.some(child => child.tag !== "text")) return palette;
  }
  return { ...palette, windowCaption: true };
}

function componentFrame(node:RenderNode, {frame,joinScene}:Rule, colors:Colors, placement:Placement, insideWindow:boolean, compact:boolean) {
  if (placement.joined || (placement.scoped && joinScene) || frame==="none") return;
  if (frame==="standalone" && placement.contained && !colors.windowCaption) return;
  if (isDesktop(colors)) {
    // Inside a window the card heading itself is the separator.
    if (insideWindow && frame==="section" && node.props.title) return;
    return colors.windowCaption || frame!=="bare" ? section(colors) : undefined;
  }
  if (hasMaterial(colors)) return materialSection(componentName(node.tag)) ? section(colors, componentName(node.tag)) : undefined;
  if (frame==="section") return section(colors);
  return placement.contained || compact || frame==="bare" ? undefined : card(colors);
}

type NodeLayout = {
  colorsFor:(type:string)=>Colors;
  placement:Placement;
  insideWindow:boolean;
  compact:boolean;
  ko:boolean;
  paneTitle?:string;
};

export function componentLayout(node:RenderNode, layout:Layout,
  {colorsFor,placement,insideWindow,compact,ko,paneTitle}:NodeLayout) {
  let rule=layoutRule(node);
  const single=!insideWindow && rule.fallback==="controlled" ? controlledDisplay(node) : undefined;
  const owner=single && isDesktop(colorsFor(nodeStyleKey(single))) ? single : undefined;
  if(owner){
    node={...node,tag:"card",props:{title:owner.props.title??(ko?"컴포넌트":"Component")}};
    rule=layoutRule(node);
  }
  const colors=windowColors(node,rule,colorsFor(nodeStyleKey(owner??node)),insideWindow,layout);
  if(node.preview && paneTitle!==undefined && !colors.windowCaption && node.props.title===paneTitle){
    node={...node,props:{...node.props,title:""}};
    rule=layoutRule(node);
  }
  return {
    node,owner,colors,
    workspaceImage:rule.workspaceImage,
    actionSlot:!!placement.caption || hasActionSlot(rule,layout.suppressed.has(node.id)),
    stableMount:rule.stableMount,
    frame:componentFrame(node,rule,colors,placement,insideWindow,compact),
    sizing:rule.gridWidth && !placement.stretch ? {width:"100%",alignSelf:"flex-start",
      maxWidth:Math.max(280,Number(node.props.cols)*sizeStep(colors,32,40,46))+(colors.windowCaption?32:0)} as const : undefined,
  };
}

export type Placement = { contained?: boolean; stretch?: boolean; hidden?: boolean; caption?: Colors; joined?:boolean; scoped?:boolean };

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
    const rule=layoutRule(item);
    return rule.dense || isResult(item,rule);
  });
  const gap = explicitGap ?? (calculation ? sizeStep(colors, 7, 10, 14) :
    sizeStep(colors, isCard ? 12 : 14, ledger ? 14 : colors.narrow ? 12 : isCard ? 20 : mobile ? 18 : 24, isCard ? 26 : 30));
  const bundled = (item?: RenderNode) => !!item && isQuestionItem(item) && suppressed.has(item.id);
  const framed = (item?: RenderNode) => item && layoutRule(item).separatesGroups;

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
