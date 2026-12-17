import { DisplayText } from "./display-text";
import type { ReactNode } from "react";
import { View, type ViewStyle } from "react-native";
import { isQuestionItem } from "../shared/choices";
import type { Component } from "../shared/surface";
import { titleText, values } from "./component-values";
import { card, divider, hasMaterial, headerBand, isDesktop, materialSection, section, sectionTitle, sizeStep, type Colors } from "./design";
import { controlStackFor, HeaderRow, WindowCaption } from "./presentation";
import { bareControls, groupSiblings } from "./responsive";
import type { Context } from "./surface-context";

const windowTypes = new Set(["Tabs", "Card", "GuidedChoice", "WeightedChoice", "InputForm", "QuickQuestions", "Calculator", "ChoiceForm", "Form", "Table"]);
const footerTypes = new Set(["GuidedChoice", "WeightedChoice", "Button", "InputForm", "ChoiceForm", "Form", "QuickQuestions"]);
const headerTypes = new Set(["Todo", "Plan", "Tabs", "Table", "Schedule", "Chart", "Comparison", "Plot", "DataView", "Kanban", "Calculator", "AnnotatedVisual"]);
const unframed = new Set(["Column", "Row", "Text", "RichText", "Reveal", "Metric", "Badge", "Callout", "Tabs"]);

function titledCard(component: Component) {
  return component.type === "Card" && !!titleText(component.props.title);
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

export function windowColors(component: Component, palette: Colors, insideWindow: boolean): Colors {
  if (insideWindow || !isDesktop(palette) || !windowTypes.has(component.type)) return palette;
  if (component.type === "Card" && !titledCard(component)) return palette;
  return { ...palette, windowCaption: true };
}

export function componentFrame(type: string, colors: Colors, contained: boolean) {
  const bare = unframed.has(type) || bareControls.has(type);
  if (isDesktop(colors)) return colors.windowCaption || (!bare && type !== "Button") ? section(colors) : undefined;
  if (hasMaterial(colors)) return materialSection(type) ? section(colors, type) : undefined;
  if (type === "Card") return section(colors);
  return contained || bare ? undefined : card(colors);
}

export type Placement = { contained?: boolean; stretch?: boolean; hidden?: boolean };
type Layout = {
  components: ReadonlyMap<string, Component>;
  attached: ReadonlySet<string>;
  suppressed: ReadonlySet<string>;
  mobile: boolean;
};

export function renderContainer(component: Component, context: Context, { components, attached, suppressed, mobile }: Layout,
  render: (child: Component, placement?: Placement) => ReactNode) {
  const { colors, trailingAction } = context;
  const children = (component.children ?? []).filter(id => !attached.has(id));
  const metricBasis = (count: number, index: number): ViewStyle["flexBasis"] => {
    if (!mobile) return 124;
    return count % 2 === 1 && index === 0 ? "100%" : "46%";
  };
  if (component.type === "Row") {
    const metrics = mobile && children.every(id => components.get(id)?.type === "Metric");
    return <View style={{ flexDirection: "row", flexWrap: "wrap", gap: sizeStep(colors, 8, 12, 16), alignItems: "stretch" }}>
      {children.map((id, index) => {
        const child = components.get(id);
        if (!child) return null;
        const compactBadge = mobile && child.type === "Badge";
        const flexBasis = child.type === "Metric" ? metricBasis(metrics ? children.length : 0, index) : compactBadge ? "auto" : 160;
        return <View key={id} style={{ flexGrow: compactBadge ? 0 : 1, flexBasis, minWidth: 0 }}>{render(child, { stretch: true })}</View>;
      })}
    </View>;
  }

  const isCard = component.type === "Card";
  const title = isCard ? titleText(component.props.title) : "";
  const first = components.get(children[0]);
  const badge = title && first?.type === "Badge" ? first : undefined;
  const ledger = colors.styleId === "ledger";
  const metricColors = context.colorsFor?.("Metric") ?? colors;
  const ledgerMetrics = metricColors.styleId === "ledger";
  const gap = sizeStep(colors, isCard ? 12 : 14, ledger ? 14 : colors.narrow ? 12 : isCard ? 20 : mobile ? 18 : 24, isCard ? 26 : 30);
  const grouped = groupSiblings(badge ? children.slice(1) : children, components);
  const bundled = (item?: Component) => !!item && isQuestionItem(item) && suppressed.has(item.id);
  const framed = (item?: Component) => item?.type === "Card" || item?.type === "Tabs";

  return <View style={{ gap }}>
    {title ? colors.windowCaption
      ? <WindowCaption colors={colors} title={title} trailing={trailingAction}>{badge ? render(badge, { contained: true }) : null}</WindowCaption>
      : <HeaderRow trailing={trailingAction} style={[headerBand(colors), ledger
        ? { padding: sizeStep(colors, 8, 9, 11), margin: -sizeStep(colors, 9, 10, 11), marginBottom: 0 }
        : colors.styleId === "paseo" ? { paddingBottom: 8 } : undefined]}>
        <DisplayText selectable style={[sectionTitle(colors), { flexShrink: 1 }]}>{title}</DisplayText>
        {badge ? <View style={{ maxWidth: "100%" }}>{render(badge, { contained: true })}</View> : null}
      </HeaderRow> : null}
    {grouped.map((group, index) => {
      const id = group[0], child = components.get(id);
      if (!child) return null;
      if (bareControls.has(child.type)) return <View key={id} style={controlStackFor(colors)}>
        {group.map(control => render(components.get(control)!, { contained: true }))}
      </View>;
      if (group.length > 1) return <View key={id} style={ledgerMetrics ? {} :
        { flexDirection: "row", flexWrap: "wrap", gap: sizeStep(colors, 8, metricColors.narrow ? 8 : 12, 16) }}>
        {group.map((key, i) => <View key={key} style={ledgerMetrics ? divider(metricColors) :
          { flexGrow: 1, flexBasis: metricBasis(group.length, i), minWidth: 0 }}>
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
