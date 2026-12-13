import { Icon } from "@getpaseo/plugin/client/ui";
import { useEffect, useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import type { Json } from "../shared/surface";
import type { FormField } from "../shared/forms";
import { isIsoDate } from "../shared/date";
import { numberDraft } from "../shared/controls";
import { decimalNumber } from "../shared/decimal";
import { caption, controlRadius, row, type Colors } from "./design";
import { contrastForeground } from "./theme";
import { formStyle } from "./form-styles";
import { controlBox, useMobileLayout } from "./presentation";
import { CalendarGrid, shiftMonth } from "./calendar-grid";
import { DragArea } from "./drag-area";
import { Action } from "./surface-content";

type Field = Omit<FormField, "id" | "type"> & { type: FormField["type"] | "slider"; min?: number; max?: number; step?: number };

function ChoiceControl({ label, accessibilityLabel, selected, multiple, disabled, colors, onPress, columns }: { label: string; accessibilityLabel: string; selected: boolean; multiple: boolean; columns?: number; disabled: boolean; colors: Colors; onPress: () => void }) {
  const styles = formStyle(colors), color = styles.choiceText(selected).color;
  const tile=columns?{
    flexBasis:columns===2?"45%" as const:"28%" as const,flexGrow:1,alignSelf:"stretch" as const,
    paddingHorizontal:5,gap:5,minHeight:Math.max(36,controlBox.minHeight),
  }:null;
  return <Pressable accessibilityRole={multiple ? "checkbox" : "radio"} accessibilityLabel={accessibilityLabel} accessibilityState={{checked:selected,disabled}} aria-checked={selected} aria-disabled={disabled} disabled={disabled} onPress={onPress}
    style={({pressed}) => [controlBox, styles.choice(selected), {flexDirection:"row",alignSelf:"flex-start",justifyContent:"flex-start",alignItems:"center",gap:8,opacity:disabled?0.5:pressed?0.8:1},tile]}>
    <View accessible={false} style={{width:multiple?18:20,height:multiple?18:20,borderWidth:1.5,borderColor:selected?color:colors.foregroundMuted,borderRadius:multiple?(colors.styleId==="ledger"?0:4):10,backgroundColor:selected&&multiple?color:"transparent",alignItems:"center",justifyContent:"center"}}>
      {selected ? multiple ? <Text style={{fontSize:13,lineHeight:15,fontWeight:"700",color:contrastForeground(String(color))}}>✓</Text> : <View style={{width:10,height:10,borderRadius:5,backgroundColor:color}}/> : null}
    </View>
    <Text style={[styles.choiceText(selected), {flexShrink:1},columns&&label.length>12?{fontSize:12}:null]}>{label}</Text>
  </Pressable>;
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
      <Text selectable style={[styles.label,{maxWidth:"100%"}]}>{label}{required?" *":""}</Text>
      <View style={{...row,flexWrap:"nowrap",maxWidth:"100%",gap:4}}>
        <TextInput accessibilityLabel={label} value={value} editable={!disabled} autoFocus={autoFocus} onFocus={onFocus} onChangeText={onChange}
          placeholder="YYYY-MM-DD" placeholderTextColor={colors.foregroundMuted} autoCapitalize="none"
          style={[controlBox,styles.input,{width:124,flexShrink:1,margin:0,textAlign:"center",fontVariant:["tabular-nums"]}]}/>
        <Pressable accessibilityRole="button" accessibilityLabel={ko?label+" 달력 "+(open?"닫기":"열기"):(open?"Close":"Open")+" calendar for "+label}
          accessibilityState={{expanded:open,disabled}} disabled={disabled} onPress={() => setOpen(previous => !previous)}
          style={({pressed}) => ({height:controlBox.minHeight,width:controlBox.minHeight,alignItems:"center",justifyContent:"center",borderWidth:1,borderColor:open?colors.accent:colors.border,
            borderRadius:controlRadius(colors),backgroundColor:open?colors.accentSoft??colors.surface2:colors.surface0,opacity:disabled?0.5:pressed?0.8:1})}>
          <Icon name="CalendarDays" size={18} color={colors.foreground}/>
        </Pressable>
      </View>
    </View>
    {open ? <View style={{gap:8,width:"100%",maxWidth:380,alignSelf:"flex-end"}}>
      <View style={row}>
        <Action label={ko?"이전 달":"Previous month"} accessibilityLabel={label+(ko?": 이전 달":": previous month")} colors={colors} disabled={disabled||shiftMonth(month,-1)===month} onPress={() => setMonth(previous => shiftMonth(previous,-1))}/>
        <Text selectable style={caption(colors)}>{month}</Text>
        <Action label={ko?"다음 달":"Next month"} accessibilityLabel={label+(ko?": 다음 달":": next month")} colors={colors} disabled={disabled||shiftMonth(month,1)===month} onPress={() => setMonth(previous => shiftMonth(previous,1))}/>
      </View>
      <CalendarGrid month={month} ko={ko} selected={isIsoDate(value)?value:undefined} colors={colors} onPick={disabled?undefined:date => { onChange(date); setOpen(false); }}/>
    </View> : null}
  </View>;
}

function SliderControl({ field, value, disabled, colors, onChange, onEditing, ko }: { field: Field; value: Json | undefined; disabled: boolean; colors: Colors; onChange: (value: Json) => void; onEditing?: (editing: boolean) => void; ko?: boolean }) {
  const min = field.min ?? 0, step = field.step ?? 1;
  const steps = Math.max(0,Math.floor(((field.max??100)-min)/step+1e-9));
  const max = Number((min+steps*step).toPrecision(15));
  const current = typeof value === "number" ? value : min;
  const [preview, setPreview] = useState(current), [dragging, setDragging] = useState(false);
  const shown = dragging ? preview : current;
  const ratio = max > min ? Math.max(0,Math.min(1,(shown-min)/(max-min))) : 0;
  function snap(value: number) {
    const result = min+Math.max(0,Math.min(steps,Math.round((value-min)/step)))*step;
    return Number(result.toPrecision(15));
  }
  function adjust(direction: number) { if (!disabled) onChange(snap(current+direction*step)); }
  return <View style={{gap:2}}>
    <View style={[row,{justifyContent:"space-between"}]}>
      <Text selectable style={[formStyle(colors).label,{maxWidth:"100%"}]}>{field.label}</Text>
      <View style={{...row,flexWrap:"nowrap",maxWidth:"100%"}}>
        <Action label="−" accessibilityLabel={ko?field.label+" "+step+" 감소":"Decrease "+field.label+" by "+step} colors={colors} disabled={disabled||shown<=min} onPress={() => adjust(-1)}/>
        <Text selectable style={{color:colors.foreground,fontVariant:["tabular-nums"],fontWeight:"600",textAlign:"center",minWidth:48,flexShrink:1}}>{shown}</Text>
        <Action label="+" accessibilityLabel={ko?field.label+" "+step+" 증가":"Increase "+field.label+" by "+step} colors={colors} disabled={disabled||shown>=max} onPress={() => adjust(1)}/>
      </View>
    </View>
    <DragArea accessibilityRole="adjustable" accessibilityLabel={field.label} accessibilityValue={{min,max,now:shown}} accessibilityActions={[{name:"increment",label:ko?"증가":"Increase"},{name:"decrement",label:ko?"감소":"Decrease"}]} disabled={disabled}
      onAccessibilityAction={event => { if(event.nativeEvent.actionName==="increment")adjust(1); else if(event.nativeEvent.actionName==="decrement")adjust(-1); }}
      onStart={() => { setPreview(current); setDragging(true); onEditing?.(true); }} onPreview={({x}) => setPreview(snap(min+x*(max-min)))}
      onCommit={({x}) => { setDragging(false); onChange(snap(min+x*(max-min))); onEditing?.(false); }} onCancel={() => { setDragging(false); onEditing?.(false); }} style={{height:controlBox.minHeight,opacity:disabled?0.5:1}}>
      <View style={{height:6,backgroundColor:colors.surface2,borderRadius:controlRadius(colors)}}>
        <View style={{height:6,width:`${ratio*100}%`,backgroundColor:colors.accent,borderRadius:controlRadius(colors)}}/>
        <View style={{position:"absolute",top:-7,left:`${ratio*100}%`,marginLeft:-10,width:20,height:20,borderRadius:controlRadius(colors),borderWidth:2,borderColor:colors.accent,backgroundColor:colors.surface0}}/>
      </View>
    </DragArea>
    <View style={[row,{justifyContent:"space-between"}]}><Text selectable style={caption(colors)}>{min}</Text><Text selectable style={caption(colors)}>{max}</Text></View>
  </View>;
}

export function FieldControl({ field, value, disabled, colors, onChange, error, onFocus, autoFocus, onEditing, ko }: { field: Field; value: Json | undefined; disabled: boolean; colors: Colors; onChange: (value: Json) => void; error?: string; onFocus?: () => void; autoFocus?: boolean; onEditing?: (editing: boolean) => void; ko?: boolean }) {
  const styles = formStyle(colors);
  const mobile = useMobileLayout();
  const columns = field.options.length>=5 && field.options.every(option=>option.length<=8)?3:2;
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
    {field.type!=="checkbox" && field.type!=="slider" && field.type!=="date" ? <Text selectable style={styles.label}>{label}</Text> : null}
    {field.hint ? <Text selectable style={caption(colors)}>{field.hint}</Text> : null}
    {field.type === "checkbox" ? <ChoiceControl label={label} accessibilityLabel={field.label} colors={colors} multiple selected={value===true} disabled={disabled} onPress={() => onChange(value!==true)}/> :
      field.type === "select" || field.type === "multiselect" ? <View style={styles.options} accessibilityRole={field.type==="select"?"radiogroup":undefined} accessibilityLabel={field.label}>{field.options.map(option => {
        const selected = field.type==="select" ? value===option : Array.isArray(value)&&value.includes(option);
        return <ChoiceControl key={option} columns={mobile?columns:undefined} label={option} colors={colors} multiple={field.type==="multiselect"} accessibilityLabel={field.label+": "+option} selected={selected} disabled={disabled}
          onPress={() => onChange(field.type==="select" ? option : selected ? (Array.isArray(value)?value.filter(item => item!==option):[]) : [...(Array.isArray(value)?value:[]),option])}/>;
      })}</View> : field.type === "slider" ? <SliderControl field={field} value={value} disabled={disabled} colors={colors} onChange={onChange} onEditing={onEditing} ko={ko}/> :
      field.type === "date" ? <DateControl value={stringValue} label={field.label} required={field.required} disabled={disabled} colors={colors} onChange={onChange} onFocus={onFocus} autoFocus={autoFocus} ko={ko}/> :
      <TextInput accessibilityLabel={field.label} value={inputText} editable={!disabled} multiline={field.type==="textarea"} keyboardType={field.type==="number"?"numeric":"default"} autoFocus={autoFocus} onFocus={onFocus} placeholderTextColor={colors.foregroundMuted}
        onChangeText={text => {
          if (field.type!=="number") { onChange(text); return; }
          setNumberText(text);
          onChange(numberDraft(text));
        }} style={[controlBox,styles.input,field.type==="textarea"?{minHeight:100,textAlignVertical:"top"}:{textAlignVertical:"center"}]}/>}
    {error ? <Text selectable accessibilityRole="alert" style={{color:colors.statusDanger}}>{error}</Text> : null}
  </View>;
}
