import { DisplayText } from "./display-text";
import { View } from "react-native";
import type { Component, Json } from "../shared/surface";
import { livePreview } from "../shared/live-preview";
import { body, caption, displayNumber, heading, numeric, type Colors } from "./design";

export function LivePreview({ component, components, drafts, colors, ko }: {
  component: Component; components: ReadonlyMap<string, Component>; drafts: ReadonlyMap<string, Json>; colors: Colors; ko?: boolean;
}) {
  let result;
  try {
    result = livePreview(component,components,drafts);
  } catch {
    return <DisplayText accessibilityRole="alert" style={{color:colors.statusDanger}}>{ko ? "미리보기 입력을 확인하세요." : "Check the preview inputs."}</DisplayText>;
  }
  const {title,unit} = component.props;
  if (result.kind === "CardPreview") {
    const {padding,borderRadius,gap,fontSize,width,level} = result;
    return <View style={{backgroundColor:colors.surface2, borderRadius:12, padding:16, gap:12, alignItems:"center"}}>
      <View style={{padding,borderRadius,gap,width,maxWidth:"100%",backgroundColor:colors.surface1,
        borderWidth:1,borderColor:colors.border,boxShadow:level ? "0 "+level*2+"px "+level*6+"px rgba(0,0,0,"+(0.08+level*0.08)+")" : "none"}}>
        <DisplayText selectable style={heading(colors)}>{String(title)}</DisplayText>
        <DisplayText selectable style={{color:colors.foreground,fontSize,lineHeight:Math.ceil(fontSize*1.45)}}>{String(component.props.body)}</DisplayText>
      </View>
      <DisplayText style={caption(colors)}>{width} px / {ko ? "화면 폭에 맞춰 축소" : "Fits available width"}</DisplayText>
    </View>;
  }
  const {total,savings,baseline,hit,requests} = result;
  const amount = (value:number) => value + " " + unit;
  return <View style={{gap:8}}>
    <DisplayText selectable style={heading(colors)}>{String(title)}</DisplayText>
    <DisplayText style={caption(colors)}>{requests}{ko ? "건, 적중률 " : " requests, hit rate "}{hit}%</DisplayText>
    <DisplayText selectable accessibilityLiveRegion="polite" style={displayNumber(colors)}>{amount(total)}</DisplayText>
    <View style={{height:6,borderRadius:3,backgroundColor:colors.surface2,overflow:"hidden"}}>
      <View style={{height:6,width:baseline ? `${total/baseline*100}%` : 0,backgroundColor:colors.accent}}/>
    </View>
    <DisplayText selectable style={[body(colors),numeric]}>{ko ? "캐시 미사용 " : "Without cache "}{amount(baseline)}</DisplayText>
    <DisplayText selectable style={[body(colors),numeric]}>{ko ? "예상 절감액 " : "Estimated savings "}{amount(savings)}</DisplayText>
    <DisplayText selectable style={caption(colors)}>{ko ? "요청당 일반 / 캐시: " : "Regular / cached per request: "}{String(component.props.regularPerRequest)} / {String(component.props.cachedPerRequest)} {String(unit)}</DisplayText>
  </View>;
}
