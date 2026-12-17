import { plainText } from "../shared/markdown";
import { DisplayText } from "./display-text";
import { useState, type ReactNode } from "react";
import { Pressable, View, type ViewStyle } from "react-native";
import type { Context } from "./surface-context";
import { values, record, titleText, numberValue } from "./component-values";
import type { Component } from "../shared/surface";
import {
  hasMaterial, isDesktop, materialFill, body, displayValue, divider, heading, numeric, row, seriesColor, sizeStep,
  type Colors,
} from "./design";
import { MotionFill } from "./motion";
import { TrackGaps, Title, Caption, controlStackFor, HeaderRow } from "./presentation";
import { barStyle } from "./data-styles";
import { barDomain } from "./chart-domain";
import { estimateTextWidth } from "./responsive";
import { HoverTip } from "./hover-tip";
import { DataQuestion } from "./data-question";

function BarValue({ text, colors, style, children }: { text: string; colors: Colors; style: ViewStyle; children: ReactNode }) {
  const [show, setShow] = useState(false);
  return <Pressable accessibilityRole="image" accessibilityLabel={plainText(text)} tabIndex={0}
    onHoverIn={() => setShow(true)} onHoverOut={() => setShow(false)} onFocus={() => setShow(true)} onBlur={() => setShow(false)}
    style={[style, show ? { zIndex: 1 } : null]}>
    {children}
    {show ? <View pointerEvents="none" style={{ position: "absolute", bottom: "100%", left: 0, right: 0, alignItems: "center" }}>
      <HoverTip colors={colors} text={text} />
    </View> : null}
  </Pressable>;
}

function Chart({ component, colors, marks, trailing }: { trailing?: ReactNode; component: Component; colors: Colors; marks: string[] }) {
  const labels = values(component.props.labels), numbers = values(component.props.values).map(numberValue);
  const domain = barDomain(numbers);
  const [available, setAvailable] = useState(0);

  const unit = titleText(component.props.unit);
  const maxLabel = labels.reduce<number>((best, label) => Math.max(best, estimateTextWidth(plainText(titleText(label)))), 44);
  const labelWidth = Math.min(Math.min(148, available * 0.28), Math.max(44, maxLabel + 12));
  const styleId = colors.styleId ?? "fieldwork";
  const maxNumber = Math.max(48, ...numbers.map(n => estimateTextWidth(displayValue(n)) + 12));
  const stacked = available < Math.max(300, labelWidth + maxNumber + 120);
  return <View style={controlStackFor(colors)} onLayout={event => setAvailable(event.nativeEvent.layout.width)}>
    <HeaderRow trailing={trailing}><Title value={component.props.title} colors={colors} />{unit ? <Caption colors={colors}>{unit}</Caption> : null}</HeaderRow>
    {!labels.length ? <Caption colors={colors}>No data to display.</Caption> : null}
    <View style={{ gap: styleId === "ledger" ? 0 : sizeStep(colors, 6, stacked ? 10 : styleId === "fieldwork" ? 12 : 8, 15) }}>{labels.map((label, index) => {
      const num = numbers[index] ?? 0;
      const markColor = seriesColor(colors, index);
      const bar = domain.bar(num);
      const point = num < 0 ? bar.left : bar.left + bar.width;
      const ledger = styleId === "ledger";
      const fieldwork = styleId === "fieldwork";
      const editorial = styleId === "editorial";
      const { track: trackStyle, fill } = barStyle(styleId, bar);
      const extra = sizeStep(colors, -2, 0, 3);
      const track = <View style={{
        ...trackStyle, height: trackStyle.height + extra, marginHorizontal: editorial ? 4 : 0, flex: stacked ? undefined : 1, minWidth: 0,
        backgroundColor: ledger || editorial ? "transparent" : colors.accentSoft ?? colors.surface2,
        overflow: ledger || editorial ? "visible" : "hidden", justifyContent: "center",
      }}>
        {ledger && [0, 25, 50, 75, 100].map(t => <View key={t} style={{ position: "absolute", left: (t + "%") as `${number}%`, top: 1, bottom: 1, width: 1, backgroundColor: colors.border, opacity: 0.65 }} />)}
        {editorial ? <View style={{ height: 1, backgroundColor: colors.border }} /> : null}
        <MotionFill percent={bar.width} left={bar.left} style={{
          top: fill.top, height: fill.height + extra, borderRadius: fill.borderRadius,
          position: "absolute", backgroundColor: markColor, ...materialFill(colors),
        }} />
        {isDesktop(colors) && !colors.webMaterial ? <TrackGaps background={colors.accentSoft ?? colors.surface2} /> : null}
        {ledger && bar.width > 0 ? <MotionFill left={point} style={{ position: "absolute", top: 2, height: 12 + extra, width: 2, marginLeft: num < 0 ? 0 : -2, backgroundColor: markColor }} /> : null}
        {editorial && bar.width > 0 ? <MotionFill left={point} style={{ position: "absolute", top: 1 + extra / 2, height: 8, width: 8, borderRadius: 4, marginLeft: -4, backgroundColor: markColor }} /> : null}
        {domain.min < 0 && domain.max > 0 ? <View style={{ position: "absolute", left: (domain.zero + "%") as `${number}%`, top: 0, bottom: 0, width: 1, backgroundColor: colors.foregroundMuted }} /> : null}
      </View>;
      const labelText = <DisplayText selectable style={[body(colors), { flex: stacked ? 1 : undefined, width: stacked ? undefined : labelWidth }]}>{titleText(label)}</DisplayText>;
      const numberText = <DisplayText selectable style={[body(colors), numeric, { fontWeight: fieldwork ? "700" : "600", minWidth: stacked ? 0 : maxNumber, textAlign: "right" }]}>{displayValue(num)}</DisplayText>;
      const style: ViewStyle = stacked ? { gap: 4 } : ledger ? { ...row, ...divider(colors), paddingVertical: 6 } : { flexDirection: "row", alignItems: "center", gap: 12 };
      return <BarValue key={index} text={marks[index]} colors={colors} style={style}>
        {stacked ? <><View style={[row, { justifyContent: "space-between" }]}>{labelText}{numberText}</View>{track}</> : <>{labelText}{track}{numberText}</>}
      </BarValue>;
    })}</View>
  </View>;
}

function Comparison({ component, colors, marks, trailing }: { component: Component; colors: Colors; marks: string[]; trailing?: ReactNode }) {
  const items = values(component.props.rows).map(record);
  const domain = barDomain(items.map(item => numberValue(item.value)));
  const styleId = colors.styleId ?? "fieldwork";
  const ledger = styleId === "ledger";
  const fieldwork = styleId === "fieldwork";
  const editorial = styleId === "editorial";
  const soft = styleId === "soft";
  return <View style={controlStackFor(colors)}>
    <Title value={component.props.title} colors={colors} trailing={trailing} />
    {items.map((item, i) => {
      const num = numberValue(item.value);
      const markColor = seriesColor(colors, i);
      const bar = domain.bar(num);
      const point = num < 0 ? bar.left : bar.left + bar.width;
      const barHeight = (hasMaterial(colors) ? 9 : soft ? 12 : fieldwork ? 8 : 4) + sizeStep(colors, -1, 0, 2);
      const barRadius = hasMaterial(colors) ? barHeight / 2 : soft ? 4 : 2;
      return <BarValue key={i} colors={colors} text={marks[i]} style={{ gap: sizeStep(colors, 4, 6, 9), ...(ledger && i ? divider(colors) : {}), paddingVertical: ledger ? 5 : 2 }}>
        <View style={[row, { justifyContent: "space-between" }]}>
          <DisplayText selectable style={[body(colors), { flex: 1 }]}>{titleText(item.name)}</DisplayText>
          <DisplayText selectable style={[heading(colors), numeric]}>{displayValue(item.value)}</DisplayText>
        </View>
        {ledger || editorial ? <View style={{ height: 7, marginHorizontal: editorial ? 4 : 0, justifyContent: "center" }}>
          <View style={{ height: 1, backgroundColor: colors.border }} />
          <MotionFill left={bar.left} percent={bar.width} style={{ position: "absolute", height: 3, top: 2, backgroundColor: markColor }} />
          {bar.width > 0 ? (editorial
            ? <MotionFill left={point} style={{ position: "absolute", height: 7, width: 7, borderRadius: 3.5, top: 0, marginLeft: -3.5, backgroundColor: markColor }} />
            : <MotionFill left={point} style={{ position: "absolute", height: 7, top: 0, width: 2, marginLeft: num < 0 ? 0 : -2, backgroundColor: markColor }} />) : null}
        </View> : <View style={{ height: barHeight, backgroundColor: colors.accentSoft ?? colors.surface2, borderRadius: barRadius, overflow: "hidden" }}>
          <MotionFill left={bar.left} percent={bar.width} style={{ position: "absolute", height: barHeight, backgroundColor: markColor, borderRadius: barRadius, ...materialFill(colors) }} />
          {isDesktop(colors) && !colors.webMaterial ? <TrackGaps background={colors.accentSoft ?? colors.surface2} /> : null}
        </View>}
      </BarValue>;
    })}
  </View>;
}
export function BarChart({ component, context }: { component: Component; context: Context }) {
  const { colors, trailingAction } = context;
  const { props } = component;
  const marks = component.type === "Chart"
    ? values(props.labels).map((label, index) => titleText(label) + ": " + displayValue(values(props.values)[index]) + (props.unit ? " " + props.unit : ""))
    : values(props.rows).map(record).map(item => titleText(item.name) + ": " + displayValue(item.value));
  const Bars = component.type === "Chart" ? Chart : Comparison;
  return <View style={controlStackFor(colors)}>
    <Bars component={component} colors={colors} marks={marks} trailing={trailingAction} />
    <DataQuestion context={context} title={titleText(props.title)} target="" values={marks} />
  </View>;
}
