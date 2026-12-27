import { Platform, Text, View, type TextStyle } from "react-native";
import type { ReactNode } from "react";
import type { AnswerNode } from "../shared/answer";
import { body, type Colors } from "./design";
import { DisplayText } from "./display-text";
import { AnswerMath } from "./answer-math";
import { ProgressTrack } from "./presentation";
import type { Json } from "../shared/surface";

function answerNumber(value: unknown, fallback: number, min = -Number.MAX_VALUE, max = Number.MAX_VALUE): number {
  return typeof value === "number" && Number.isFinite(value) ? Math.max(min, Math.min(max, value)) : fallback;
}
export function answerColor(value: unknown, fallback: string): string {
  return typeof value === "string" && /^(?:#[\da-f]{3,8}|[a-z]{1,30}|(?:rgb|rgba|hsl|hsla)\([\d.,%\s+-]+\))$/i.test(value) ? value : fallback;
}
function identity(node: AnswerNode | string, index: number) {
  return typeof node === "string" ? index : String(node.props.key ?? node.props.id ?? index);
}
function textStyle(node: AnswerNode, colors: Colors): TextStyle {
  const p = node.props;
  return { ...(typeof p.color === "string" ? { color: answerColor(p.color, colors.foreground) } : {}),
    ...(typeof p.size === "number" ? { fontSize: answerNumber(p.size, 14, 8, 96), lineHeight: answerNumber(p.size, 14, 8, 96) * 1.5 } : {}),
    ...(p.bold === true || node.tag === "b" || node.tag === "strong" ? { fontWeight: "700" } : {}),
    ...(p.italic === true || node.tag === "i" || node.tag === "em" ? { fontStyle: "italic" } : {}) };
}
function Inline({ node, colors }: { node: AnswerNode; colors: Colors }) {
  return <DisplayText style={textStyle(node, colors)}>{node.children.map((child, index) => typeof child === "string" ? child :
    <Inline key={identity(child, index)} node={child} colors={colors}/>)}</DisplayText>;
}
function hasMath(node: AnswerNode): boolean {
  return node.tag === "math" || node.children.some(child => typeof child !== "string" && hasMath(child));
}
function MixedText({ node, colors }: { node: AnswerNode; colors: Colors }) {
  function runs(part: AnswerNode, inherited: TextStyle, path: string): ReactNode {
    if (part.tag === "math") return <AnswerMath key={path} tex={typeof part.props.tex === "string" ? part.props.tex : ""} colors={colors} inline/>;
    const style = { ...inherited, ...textStyle(part, colors) };
    return part.children.map((child, index) => typeof child === "string" ?
      <DisplayText key={path + "/" + index} selectable style={style}>{child}</DisplayText> : runs(child, style, path + "/" + identity(child, index)));
  }
  const children = runs(node, body(colors), "text");
  return Platform.OS === "web" ? <div style={{ color: colors.foreground, fontSize: 14, lineHeight: "1.5", minWidth: 0 }}>{children}</div> :
    <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", minWidth: 0 }}>{children}</View>;
}
export function RichText({ node, colors }: { node: AnswerNode; colors: Colors }) {
  return hasMath(node) ? <MixedText node={node} colors={colors}/> :
    <Text selectable style={body(colors)}><Inline node={node} colors={colors}/></Text>;
}

export function ValueBar({ props, colors }: { props: Record<string,Json>; colors: Colors }) {
  const {value, max = 100, label = "", color} = props;
  if (typeof value !== "number" || typeof max !== "number" || max <= 0)
    return <Text style={body(colors)}>{String(label)} {"\u2014"}</Text>;
  return <View style={{ gap: 4, minWidth: 0 }}>
    <Text style={body(colors)}>{String(label)}{label ? ": " : ""}{value}</Text>
    <ProgressTrack colors={colors} label={String(label)} ink={color ? answerColor(color,colors.accent) : undefined}
      value={value} max={max}/>
  </View>;
}
