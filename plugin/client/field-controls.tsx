import { useCommitted } from "./edit-state";
import { sliderText } from "../shared/number-format";
import { plainText } from "../shared/markdown";
import { DisplayText } from "./display-text";
import { Icon } from "@getpaseo/plugin/client/ui";
import { createContext, useContext, type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { TextInput, View } from "react-native";
import type { RenderNode } from "../shared/answer-tree";
import type { Json } from "../shared/surface";
import type { FormField } from "../shared/forms";
import { isIsoDate } from "../shared/date";
import { numberDraft, optionPair, type InputOption } from "../shared/controls";
import { decimalNumber, sliderGrid } from "../shared/decimal";
import { glassBorder, materialFill, materialPanel, caption, row, sizeStep, type Colors } from "./design";
import { formStyle } from "./form-styles";
import { borderEdges } from "./finish";
import { MotionDisclosure, MotionMark, MotionPressable } from "./motion";
import { Action, controlBoxFor, useMobileLayout } from "./presentation";
import { CalendarGrid, shiftMonth } from "./calendar-grid";
import { DragArea } from "./drag-area";
import { estimateTextWidth } from "./responsive";


type Field = Omit<FormField, "id" | "type" | "options"> & { type: FormField["type"] | "slider"; options:InputOption[]; min?: number; max?: number; step?: number; lineLimit?:number };

export function ChoiceIndicator({ selected, multiple = false, styles, lineHeight }: {
  selected: boolean; multiple?: boolean; styles: ReturnType<typeof formStyle>; lineHeight: number;
}) {
  const { ring, check, dot, core } = styles.indicator(selected, multiple);
  // A preselected value is settled content, not a selection transition.
  const initiallySelected = useRef(selected);
  useEffect(()=>{ if(!selected) initiallySelected.current=false; },[selected]);
  const mark = check
      ? <View style={{width:9,height:5,borderLeftWidth:2,borderBottomWidth:2,borderColor:core,
          transform:[{translateY:-1},{rotate:"-45deg"}]}}/>
      : <View style={dot}/>;
  return <View accessible={false} style={{height:lineHeight, justifyContent:"center"}}>
    <View style={ring}>{selected && (initiallySelected.current ? mark : <MotionMark>{mark}</MotionMark>)}</View>
  </View>;
}

export function ValueTrack({ colors, ratio, disabled }: { colors: Colors; ratio: number; disabled: boolean }) {
  const { track, ink } = formStyle(colors);
  const position = `${Math.min(1, Math.max(0, ratio)) * 100}%` as const;
  const fill = disabled ? (colors.styleId==="ledger" ? colors.border : colors.foregroundMuted) : ink;
  const size = sizeStep(colors,14,colors.styleId==="soft" ? 20 : 16,22);
  return <View pointerEvents="none" style={track}>
    <View style={[track,{width:position,backgroundColor:fill,...materialFill(colors,"track")}]}/>
    <View style={{position:"absolute",left:position,marginLeft:-size/2,top:(Number(track.height)-size)/2,
      width:size,height:size,borderRadius:colors.styleId==="ledger"?1:size/2,
      backgroundColor:colors.styleId==="studio"?fill:colors.surface0,
      ...(colors.styleId==="glass"?materialPanel(colors):{}),...borderEdges(3),borderColor:glassBorder(colors,fill)}}/>
  </View>;
}

export function ChoiceControl({ label, accessibilityLabel, selected, multiple, disabled, colors, onPress, columns, index, compact }: { label: string; accessibilityLabel: string; selected: boolean; multiple: boolean; columns?: number; index?: number; compact?: boolean; disabled: boolean; colors: Colors; onPress: () => void }) {
  const styles = formStyle(colors);
  const textStyle = index === undefined ? styles.chipText(selected) : styles.choiceText(selected);
  const tile=columns?{
    flexBasis:columns===2?"45%" as const:"28%" as const,flexGrow:1,alignSelf:"stretch" as const,
    paddingHorizontal:5,gap:5,minHeight:Math.max(sizeStep(colors,28,36,38),controlBoxFor(colors).minHeight),paddingVertical:sizeStep(colors,3,5,7),
  }:null;
  return <MotionPressable accessibilityRole={multiple ? "checkbox" : "radio"} accessibilityLabel={plainText(accessibilityLabel)} accessibilityState={{checked:selected,disabled}} aria-checked={selected} aria-disabled={disabled} disabled={disabled} onPress={onPress}
    style={[controlBoxFor(colors), index === undefined ? styles.chip(selected) : styles.choice(selected,index),
      {flexDirection:"row",alignItems:index===undefined || compact?"center":"flex-start",gap:sizeStep(colors,6,8,10)}, compact && {flexGrow:1,flexBasis:112,minWidth:0},tile,disabled && !selected && styles.disabledButton]}>
    {index !== undefined && colors.styleId==="ledger" ? <DisplayText style={[styles.detailText,{lineHeight:textStyle.lineHeight,fontVariant:["tabular-nums"]}]}>{String(index+1).padStart(2,"0")}</DisplayText> : null}
    <ChoiceIndicator styles={styles} selected={selected} multiple={multiple} lineHeight={Number(textStyle.lineHeight)}/>
    <DisplayText style={[textStyle, {flexShrink:1},disabled && !selected && styles.disabledText,columns&&plainText(label).length>12?{fontSize:12}:null]}>{label}</DisplayText>
  </MotionPressable>;
}

function DateControl({ value, label, required, disabled, colors, onChange, onFocus, autoFocus, ko }: { value: string; label: string; required?: boolean; disabled: boolean; colors: Colors; onChange: (value: string) => void; onFocus?: () => void; autoFocus?: boolean; ko?: boolean }) {
  const [open, setOpen] = useState(false);
  const [month, setMonth] = useState(() => {
    if (isIsoDate(value)) return value.slice(0,7);
    const today = new Date();
    return today.getFullYear()+"-"+String(today.getMonth()+1).padStart(2,"0");
  });
  useEffect(() => { if (isIsoDate(value)) setMonth(value.slice(0,7)); }, [value]);
  const styles = formStyle(colors);
  return <View style={{gap:8}}>
    <View style={[row,{justifyContent:"space-between"}]}>
      <DisplayText selectable style={[styles.label,{maxWidth:"100%"}]}>{label}{required?" *":""}</DisplayText>
      <View style={{...row,flexWrap:"nowrap",maxWidth:"100%",gap:4}}>
        <TextInput accessibilityLabel={plainText(label)} value={value} editable={!disabled} autoFocus={autoFocus} onFocus={onFocus} onChangeText={onChange}
          placeholder="YYYY-MM-DD" placeholderTextColor={colors.foregroundMuted} autoCapitalize="none"
          style={[controlBoxFor(colors),styles.input,disabled && styles.disabledButton,{width:124,flexShrink:1,margin:0,textAlign:"center",fontVariant:["tabular-nums"]}]}/>
        <MotionPressable accessibilityRole="button" accessibilityLabel={ko?plainText(label)+" 달력 "+(open?"닫기":"열기"):(open?"Close":"Open")+" calendar for "+plainText(label)}
          accessibilityState={{expanded:open,disabled}} disabled={disabled} onPress={() => setOpen(previous => !previous)}
          style={{...styles.chip(open),height:controlBoxFor(colors).minHeight,width:controlBoxFor(colors).minHeight,paddingHorizontal:0,paddingVertical:0,
            alignItems:"center",justifyContent:"center",...(disabled?styles.disabledButton:{})}}>
          <Icon name="CalendarDays" size={18} color={colors.foreground}/>
        </MotionPressable>
      </View>
    </View>
    {open ? <MotionDisclosure style={[styles.panel,{gap:8,width:"100%",maxWidth:380,alignSelf:"flex-end"}]}>
      <View style={[row,{justifyContent:"space-between"}]}>
        <Action label="‹" textStyle={{fontSize:18}} accessibilityLabel={label+(ko?": 이전 달":": previous month")} colors={colors} disabled={disabled||shiftMonth(month,-1)===month} onPress={() => setMonth(previous => shiftMonth(previous,-1))}/>
        <DisplayText selectable style={[styles.label,{fontVariant:["tabular-nums"]}]}>{month}</DisplayText>
        <Action label="›" textStyle={{fontSize:18}} accessibilityLabel={label+(ko?": 다음 달":": next month")} colors={colors} disabled={disabled||shiftMonth(month,1)===month} onPress={() => setMonth(previous => shiftMonth(previous,1))}/>
      </View>
      <CalendarGrid month={month} ko={ko} selected={isIsoDate(value)?value:undefined} colors={colors} onPick={disabled?undefined:date => { onChange(date); setOpen(false); }}/>
    </MotionDisclosure> : null}
  </View>;
}

function sliderSpace(label:string,min:number,max:number,step:number) {
  const digits=Math.max(sliderText(min,step).length,sliderText(max,step).length);
  const decimals=Math.max(...[min,step].map(n=>sliderText(n,step).split(".")[1]?.length??0));
  const value=decimals?Math.max(String(Math.trunc(min)).length,String(Math.trunc(max)).length)+1+decimals:digits;
  return {label:estimateTextWidth(plainText(label)),digits,value:Math.max(digits,value)};
}

const SliderColumnContext=createContext<ReturnType<typeof sliderSpace>|null>(null);

export function SliderColumns({sliders,children}:{sliders:RenderNode[];children:ReactNode}) {
  const sizes=sliders.map(({props})=>sliderSpace(String(props.label),Number(props.min),Number(props.max),Number(props.step??1)));
  const label=Math.max(...sizes.map(size=>size.label));
  const digits=Math.max(...sizes.map(size=>size.digits));
  const value=Math.max(...sizes.map(size=>size.value));
  const columns=useMemo(()=>({label,digits,value}),[label,digits,value]);
  return <SliderColumnContext.Provider value={columns}>{children}</SliderColumnContext.Provider>;
}

function SliderControl({ field, value, disabled, colors, onChange, onEditing, onDrag, ko }: { field: Field; value: Json | undefined; disabled: boolean; colors: Colors; onChange: (value: Json) => void; onDrag?: (value?: number) => void; onEditing?: (editing: boolean) => void; ko?: boolean }) {
  const min = field.min ?? 0, step = field.step ?? 1;
  const grid = useMemo(()=>sliderGrid(min,field.max??100,step),[min,field.max,step]);
  const {max, snap} = grid;
  const current = typeof value === "number" ? value : min;
  const [preview, setPreview] = useState(current), [dragging, setDragging] = useState(false);
  const shown = dragging ? preview : current;
  const ratio = grid.ratio(shown);
  const [width, setWidth] = useState(0);
  const target = controlBoxFor(colors).minHeight;
  const columns = useContext(SliderColumnContext) ?? sliderSpace(field.label,min,max,step);
  const labelWidth = Math.max(sizeStep(colors, 96, 108, 128), Math.min(width / 3, columns.label + 8));
  const digitWidth = sizeStep(colors, 8, 9, 10);
  const bound = Math.max(sizeStep(colors, 24, 28, 32), columns.digits * digitWidth);
  const shownText=sliderText(shown,step);
  const valueWidth = Math.max(36, Math.max(columns.value,shownText.length) * digitWidth + 8);
  // Reserve the thumb margins and a usable drag distance before placing everything in one row.
  const inline = width >= labelWidth + 2 * (bound + target) + valueWidth + 172;
  function adjust(direction: number) {
    if (!disabled) onChange(grid.adjust(current, direction));
  }
  const rail = <View key="rail" style={[row,{flexWrap:"nowrap",gap:4},inline ? {flex:1} : {width:"100%"}]}>
    <DisplayText selectable style={[caption(colors),{width:Math.min(bound,width/4),fontVariant:["tabular-nums"],textAlign:"right"}]}>{sliderText(min,step)}</DisplayText>
    <DragArea accessibilityRole="adjustable" accessibilityLabel={plainText(field.label)} accessibilityValue={{min,max,now:shown}} accessibilityActions={[{name:"increment",label:ko?"증가":"Increase"},{name:"decrement",label:ko?"감소":"Decrease"}]} disabled={disabled}
      onAccessibilityAction={event => { if(event.nativeEvent.actionName==="increment")adjust(1); else if(event.nativeEvent.actionName==="decrement")adjust(-1); }}
      onKeyDown={event => {
        if (dragging) return;
        switch (event.key) {
          case "ArrowLeft": case "ArrowDown": adjust(-1); break;
          case "ArrowRight": case "ArrowUp": adjust(1); break;
          case "PageDown": adjust(-10); break;
          case "PageUp": adjust(10); break;
          case "Home": onChange(min); break;
          case "End": onChange(max); break;
          default: return;
        }
        event.preventDefault();
      }}
      onStart={() => { setPreview(current); setDragging(true); onEditing?.(true); }} onPreview={({x}) => { const next = snap(x); setPreview(next); onDrag?.(next); }}
      onCommit={({x}) => { setDragging(false); onDrag?.(); onChange(snap(x)); onEditing?.(false); }} onCancel={() => { setDragging(false); onDrag?.(); onEditing?.(false); }} style={{flex:1,height:target,justifyContent:"center",marginHorizontal:10}}>
      <ValueTrack colors={colors} ratio={ratio} disabled={disabled}/>
    </DragArea>
    <DisplayText selectable style={[caption(colors),{width:Math.min(bound,width/4),fontVariant:["tabular-nums"]}]}>{sliderText(max,step)}</DisplayText>
  </View>;
  return <View onLayout={event => setWidth(event.nativeEvent.layout.width)} style={[row,{columnGap:8,rowGap:5,flexWrap:inline?"nowrap":"wrap"}]}>
    <DisplayText selectable style={[formStyle(colors).label,inline ? {width:labelWidth} : {flex:1,minWidth:"30%"}]}>{field.label}</DisplayText>
    {inline && rail}
    <View style={[row,{flexWrap:"nowrap",gap:4,maxWidth:"100%"}]}>
      <Action compact label="−" accessibilityLabel={ko?field.label+" "+step+" 감소":"Decrease "+field.label+" by "+step} colors={colors} disabled={disabled||shown<=min} onPress={() => adjust(-1)}/>
      <DisplayText selectable style={{color:colors.foreground,fontVariant:["tabular-nums"],fontWeight:"600",textAlign:"center",width:valueWidth,flexShrink:1}}>{shownText}</DisplayText>
      <Action compact label="+" accessibilityLabel={ko?field.label+" "+step+" 증가":"Increase "+field.label+" by "+step} colors={colors} disabled={disabled||shown>=max} onPress={() => adjust(1)}/>
    </View>
    {!inline && rail}
  </View>;
}

type FieldProps = {
  field:Field; value:Json|undefined; disabled:boolean; colors:Colors; error?:string; autoFocus?:boolean; ko?:boolean;
  onChange:(value:Json)=>void; onFocus?:()=>void; onDrag?:(value?:number)=>void; onEditing?:(editing:boolean)=>void;
};

export function FieldControl(props:FieldProps) {
  const latest=useCommitted(props);
  const {field,value,disabled,colors,error,autoFocus,ko}=props;
  const definition=JSON.stringify(field);
  return useMemo(()=><FieldInput field={field} value={value} disabled={disabled} colors={colors} error={error} autoFocus={autoFocus} ko={ko}
    onChange={next=>latest.current.onChange(next)} onFocus={()=>latest.current.onFocus?.()}
    onDrag={next=>latest.current.onDrag?.(next)} onEditing={active=>latest.current.onEditing?.(active)}/>,
    [definition,value,disabled,colors,error,autoFocus,ko,latest]);
}

function FieldInput({ field, value, disabled, colors, onChange, error, onFocus, autoFocus, onEditing, onDrag, ko }: FieldProps) {
  const styles = formStyle(colors);
  const mobile = useMobileLayout();
  const [focused,setFocused] = useState(false);
  const options = field.options.map(optionPair);
  const columns = options.length>=5 && options.every(([,label])=>plainText(label).length<=8)?3:2;
  const stringValue = value === undefined || value === null ? "" : String(value);
  const [numberText, setNumberText] = useState(stringValue);
  // Keep the spelling while typing: replacing "10.0" with "10" turns the
  // next keystroke "5" into 105 instead of 10.05. Remote changes still win.
  const inputText = field.type==="number" && numberDraft(numberText)===value ? numberText : stringValue;
  if (field.type==="number" && typeof value==="string" && decimalNumber(value)==="inexact") {
    error = ko ? "이 숫자는 정확히 표현할 수 없습니다. 자릿수를 줄이거나 단위를 바꿔 주세요."
      : "This number cannot be represented exactly. Use fewer digits or change units.";
  }
  const label = field.label+(field.required?" *":"");
  return <View style={styles.field}>
    {field.type!=="checkbox" && field.type!=="slider" && field.type!=="date" ? <DisplayText selectable style={styles.label}>{label}</DisplayText> : null}
    {field.hint ? <DisplayText selectable style={caption(colors)}>{field.hint}</DisplayText> : null}
    {field.type === "checkbox" ? <ChoiceControl label={label} accessibilityLabel={field.label} colors={colors} multiple selected={value===true} disabled={disabled} onPress={() => onChange(value!==true)}/> :
      field.type === "select" || field.type === "multiselect" ? <View style={styles.options} accessibilityRole={field.type==="select"?"radiogroup":undefined} accessibilityLabel={plainText(field.label)}>{options.map(([option,optionLabel]) => {
        const selected = field.type==="select" ? value===option : Array.isArray(value)&&value.includes(option);
        return <ChoiceControl key={option} columns={mobile?columns:undefined} label={optionLabel} colors={colors} multiple={field.type==="multiselect"} accessibilityLabel={field.label+": "+optionLabel} selected={selected} disabled={disabled}
          onPress={() => onChange(field.type==="select" ? option : selected ? (Array.isArray(value)?value.filter(item => item!==option):[]) : [...(Array.isArray(value)?value:[]),option])}/>;
      })}</View> : field.type === "slider" ? <SliderControl field={field} value={value} disabled={disabled} colors={colors} onChange={onChange} onEditing={onEditing} onDrag={onDrag} ko={ko}/> :
      field.type === "date" ? <DateControl value={stringValue} label={field.label} required={field.required} disabled={disabled} colors={colors} onChange={onChange} onFocus={onFocus} autoFocus={autoFocus} ko={ko}/> :
      <TextInput accessibilityLabel={plainText(field.label)} value={inputText} editable={!disabled} multiline={field.type==="textarea"} keyboardType={field.type==="number"?"numeric":"default"} autoFocus={autoFocus} onFocus={()=>{setFocused(true);onFocus?.();}} onBlur={()=>setFocused(false)} placeholderTextColor={colors.foregroundMuted}
        onChangeText={text => {
          if (field.type!=="number") { onChange(text); return; }
          setNumberText(text);
          onChange(numberDraft(text));
        }} style={[controlBoxFor(colors),styles.input,disabled && styles.disabledButton,focused && {borderColor:styles.ink},error ? {borderColor:colors.statusDanger} : null,field.type==="textarea"?{minHeight:field.lineLimit?
          Math.min(6,Math.max(2,inputText.split(/\r\n?|\n/).length))*sizeStep(colors,18,20,24)+18:
          sizeStep(colors,84,100,124),textAlignVertical:"top"}:{textAlignVertical:"center"}]}/>}
    {error ? <DisplayText selectable accessibilityRole="alert" style={{color:colors.statusDanger}}>{error}</DisplayText> : null}
  </View>;
}
