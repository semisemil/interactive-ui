import {samePresentation} from "./display-cache";
import { plainText } from "../shared/markdown";
import { DisplayText, reserveHeight } from "./display-text";
import { memo, useState, type ReactNode } from "react";
import { Platform, Pressable, View, type TextStyle, type ViewStyle } from "react-native";
import type { Context } from "./surface-context";
import { values, titleText, numberValue } from "./component-values";
import type { RenderNode } from "../shared/answer-tree";
import {
  materialFill, body, displayValue, divider, numeric, row, seriesColor, sizeStep,
  type Colors,
} from "./design";
import { MotionFill } from "./motion";
import { Title, Caption, controlStackFor } from "./presentation";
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

function Chart({ component, colors, marks, digits }: { component: RenderNode; colors: Colors; marks: string[]; digits?:number }) {
  const labels = values(component.props.labels), numbers = values(component.props.values).map(numberValue);
  const domain = barDomain(numbers);
  const [available, setAvailable] = useState(0);

  const maxLabel = labels.reduce<number>((best, label) => Math.max(best, estimateTextWidth(plainText(titleText(label)))), 0);
  const labelWidth = Math.min(148, available * 0.28, Math.max(32, maxLabel + 10));
  const styleId = colors.styleId ?? "fieldwork";
  const maxNumber = digits ? Math.max(36,Math.ceil(body(colors).fontSize!*.66*digits)+8) :
    Math.max(36, ...numbers.map(n => estimateTextWidth(displayValue(n)) + 12));
  const stacked = available < labelWidth + maxNumber + 120;
  const separateLabel = !!digits && available < labelWidth + maxNumber + 12;
  return <View style={controlStackFor(colors)} onLayout={event => setAvailable(event.nativeEvent.layout.width)}>
    {!labels.length ? <Caption colors={colors}>No data to display.</Caption> : null}
    <View style={{ gap: styleId === "ledger" ? 0 : sizeStep(colors, 3, stacked ? 8 : 5, 8) }}>{labels.map((label, index) => {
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
        {ledger && bar.width > 0 ? <MotionFill left={point} style={{ position: "absolute", top: 2, height: 12 + extra, width: 2, marginLeft: num < 0 ? 0 : -2, backgroundColor: markColor }} /> : null}
        {editorial && bar.width > 0 ? <MotionFill left={point} style={{ position: "absolute", top: 1 + extra / 2, height: 8, width: 8, borderRadius: 4, marginLeft: -4, backgroundColor: markColor }} /> : null}
        {domain.min < 0 && domain.max > 0 ? <View style={{ position: "absolute", left: (domain.zero + "%") as `${number}%`, top: 0, bottom: 0, width: 1, backgroundColor: colors.foregroundMuted }} /> : null}
      </View>;
      const labelText = <DisplayText selectable style={[body(colors), {flex: stacked && !separateLabel ? 1 : undefined,
        width: separateLabel ? "100%" : stacked ? undefined : labelWidth}]}>{titleText(label)}</DisplayText>;
      const styleNumber:TextStyle = {...body(colors),...numeric,fontWeight:fieldwork?"700":"600",textAlign:"right"};
      const numberText = stacked && digits ? <View style={{width:separateLabel?"100%":maxNumber}}>
        {reserveHeight(<DisplayText selectable style={styleNumber}>{displayValue(num)}</DisplayText>,
          [<DisplayText style={styleNumber}>{"8".repeat(digits)}</DisplayText>])}
      </View> : <DisplayText selectable style={[styleNumber,{minWidth:stacked?0:maxNumber}]}>{displayValue(num)}</DisplayText>;
      const style: ViewStyle = stacked ? { gap: 4 } : ledger ? { ...row, ...divider(colors), paddingVertical: 6 } : { flexDirection: "row", alignItems: "center", gap: 12 };
      return <BarValue key={index} text={marks[index]} colors={colors} style={style}>
        {stacked ? <><View style={[row, { justifyContent: "space-between" }]}>{labelText}{numberText}</View>{track}</> : <>{labelText}{track}{numberText}</>}
      </BarValue>;
    })}</View>
  </View>;
}

const MemoChart=memo(Chart,samePresentation);

export function BarChart({ component, context, digits }: { component: RenderNode; context: Context; digits?:number }) {
  const { colors } = context;
  const { props } = component;
  const marks = values(props.labels).map((label, index) => titleText(label) + ": " + displayValue(values(props.values)[index]) + (props.unit ? " " + props.unit : ""));
  const unit = titleText(props.unit);
  const heading = <View style={[row,{flex:1,flexWrap:"nowrap",minWidth:88,
    ...(Platform.OS === "web" ? {wordBreak:"keep-all",overflowWrap:"anywhere"} : {})}]}>
    <Title value={props.title} colors={colors} />
    {unit ? <Caption colors={colors}>{unit}</Caption> : null}
  </View>;
  return <View style={{gap:sizeStep(colors,4,6,8)}}>
    <DataQuestion context={context} title={titleText(props.title)} heading={heading} target="" values={marks} />
    <MemoChart component={component} colors={colors} marks={marks} digits={digits}/>
  </View>;
}
