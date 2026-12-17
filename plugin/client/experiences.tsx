import { DisplayText } from "./display-text";
import { useState } from "react";
import { View } from "react-native";
import type { z } from "zod";
import { experiences } from "../shared/experiences.ts";
import { decimalResult } from "../shared/decimal";
import type { Component } from "../shared/surface.ts";
import { body, caption, heading, inset, numeric, row, toneColor, type Colors } from "./design";
import { Action, Title } from "./presentation";
import { ChoiceControl } from "./field-controls";

type Props = {component:Component;colors:Colors;ko?:boolean};

export function Experience(props:Props) {
  // A changed lesson must not inherit an answer or navigation state from old content.
  return <Content key={JSON.stringify([props.component.id,props.component.type,props.component.props])} {...props}/>;
}

function Content({component,colors,ko=false}:Props) {
  const [step,setStep]=useState(0),[baseline,setBaseline]=useState(Number(component.props.baseline??0));
  const [differences,setDifferences]=useState(false),[expanded,setExpanded]=useState<number[]>([]);
  const [selected,setSelected]=useState(""),[checked,setChecked]=useState(false),[hint,setHint]=useState(false);
  const t=(en:string,korean:string)=>ko?korean:en;
  if (component.type==="RichText") return <DisplayText selectable style={body(colors)}>{String(component.props.markdown)}</DisplayText>;
  if (component.type==="Step") {
    const {title,steps}=component.props as z.infer<typeof experiences.Step>;
    const [name,explanation,state]=steps[step];
    return <View style={{gap:12}}>
      <Title value={title} colors={colors}/>
      <View style={row}>
        <DisplayText style={caption(colors)}>{step+1} / {steps.length}</DisplayText>
        <DisplayText selectable style={heading(colors)}>{name}</DisplayText>
      </View>
      <View accessibilityLiveRegion="polite" style={{gap:8}}>
        <DisplayText selectable style={body(colors)}>{explanation}</DisplayText>
        {state.map(([label,value,highlight],index)=><View key={index} style={[inset(colors),row,{justifyContent:"space-between",borderLeftWidth:highlight?3:0,borderLeftColor:colors.accent}]}>
          <DisplayText selectable style={[body(colors),{flexShrink:1,fontWeight:highlight?"700":"400"}]}>{highlight?"→ ":""}{label}</DisplayText>
          <DisplayText selectable style={[body(colors),numeric,{fontWeight:highlight?"700":"400"}]}>{String(value)}</DisplayText>
        </View>)}
      </View>
      <View style={row}>
        <Action label={t("Previous","이전")} colors={colors} disabled={step===0} onPress={()=>setStep(step-1)}/>
        <Action label={t("Next","다음")} colors={colors} disabled={step===steps.length-1} onPress={()=>setStep(step+1)}/>
      </View>
    </View>;
  }
  if (component.type==="Compare") {
    const {title,options,rows}=component.props as z.infer<typeof experiences.Compare>;
    const visible=differences?rows.filter(([,values])=>values.some(value=>value!==values[baseline])):rows;
    return <View style={{gap:12}}>
      <Title value={title} colors={colors}/>
      <DisplayText style={caption(colors)}>{t("Baseline","기준")}</DisplayText>
      <View style={row}>{options.map((option,index)=><Action key={option} label={option} accessibilityLabel={t("Baseline: ","기준: ")+option} colors={colors} selected={index===baseline} onPress={()=>setBaseline(index)}/>)}</View>
      <View style={row}><Action label={t("Differences only","차이만 표시")} colors={colors} accessibilityRole="checkbox" selected={differences} onPress={()=>setDifferences(!differences)}/></View>
      {visible.length===0?<DisplayText style={caption(colors)}>{t("No differences","차이 없음")}</DisplayText>:null}
      {visible.map(([criterion,values],index)=><View key={index} style={[inset(colors),{gap:8}]}>
        <DisplayText selectable style={heading(colors)}>{criterion}</DisplayText>
        <View style={[row,{alignItems:"flex-start"}]}>{options.map((option,column)=>{
          const value=values[column],reference=values[baseline];
          const delta=typeof value==="number"&&typeof reference==="number"?decimalResult(["-",value,reference]):undefined;
          const finiteDelta=delta!==undefined&&Number.isFinite(delta)?delta:undefined;
          return <View key={option} style={{flexGrow:1,flexBasis:140,minWidth:0,gap:3}}>
            <DisplayText selectable style={caption(colors)}>{option}{column===baseline?t(" (baseline)"," (기준)"):""}</DisplayText>
            <DisplayText selectable style={[body(colors),numeric]}>{String(value)}</DisplayText>
            {column!==baseline&&delta!==undefined?<DisplayText selectable style={[caption(colors),numeric]}>{finiteDelta===undefined?t("Δ outside numeric range","Δ 숫자 범위 초과"):"Δ "+(finiteDelta>0?"+":"")+finiteDelta}</DisplayText>:null}
          </View>;
        })}</View>
      </View>)}
    </View>;
  }
  if (component.type==="InlineExploration") {
    const {title,items}=component.props as z.infer<typeof experiences.InlineExploration>;
    return <View style={{gap:12}}><Title value={title} colors={colors}/>{items.map(([label,summary,detail],index)=>{
      const open=expanded.includes(index);
      return <View key={index} style={{gap:6}}>
        <Action label={(open?"− ":"+ ")+label} accessibilityLabel={label} colors={colors} selected={open} onPress={()=>setExpanded(open?expanded.filter(item=>item!==index):[...expanded,index])}/>
        <DisplayText selectable style={body(colors)}>{summary}</DisplayText>
        {open?<View style={inset(colors)}><DisplayText selectable style={body(colors)}>{detail}</DisplayText></View>:null}
      </View>;
    })}</View>;
  }
  const {question,options,correctId,hint:hintText,explanation}=component.props as z.infer<typeof experiences.KnowledgeCheck>;
  const answer=options.find(option=>option[0]===selected),correct=selected===correctId;
  return <View style={{gap:12}}>
    <Title value={question} colors={colors}/>
    <View accessibilityRole="radiogroup" style={{gap:8}}>{options.map(([id,label])=><ChoiceControl key={id} label={label} accessibilityLabel={label} colors={colors} selected={selected===id} multiple={false} disabled={checked} onPress={()=>setSelected(id)}/>)}</View>
    <View style={row}>
      <Action label={t("Hint","힌트")} colors={colors} selected={hint} onPress={()=>setHint(!hint)}/>
      {!checked?<Action label={t("Check answer","정답 확인")} colors={colors} primary disabled={!selected} onPress={()=>setChecked(true)}/>:<Action label={t("Retry","다시 풀기")} colors={colors} onPress={()=>{setChecked(false);setSelected("");setHint(false);}}/>}
    </View>
    {hint?<DisplayText selectable style={caption(colors)}>{hintText}</DisplayText>:null}
    {checked?<View accessibilityLiveRegion="polite" style={[inset(colors),{gap:6}]}>
      <DisplayText style={[heading(colors),{color:toneColor(colors,correct?"good":"warn")}]}>{correct?t("Correct","정답"):t("Not quite. Try again.","정답이 아닙니다. 다시 풀어 보세요.")}</DisplayText>
      <DisplayText selectable style={body(colors)}>{answer?.[2]}</DisplayText>
      {correct&&explanation?<DisplayText selectable style={body(colors)}>{explanation}</DisplayText>:null}
    </View>:null}
  </View>;
}
