import { Icon, Select } from "@getpaseo/plugin/client/ui";
import { useState, type ReactNode } from "react";
import { Platform, Text, View, type LayoutChangeEvent } from "react-native";
import type { Context } from "./surface-context";
import { sizeStep } from "./design";
import { controlBoxFor } from "./presentation";
import { formStyle } from "./form-styles";
import { settingsCopy } from "./i18n";
import type { Destination } from "./form-delivery";

type DeliveryStyle = "primary" | "chip" | "secondary";

function DeliverySelect({colors,ko,value,compact,disabled,onChange,variant}: Pick<Context,"colors"|"ko"> & {
  variant: DeliveryStyle;
  value: Destination; compact: boolean; disabled: boolean; onChange: (value: Destination) => void;
}) {
  const [hovered,setHovered] = useState(false);
  const [focused,setFocused] = useState(false);
  const copy = settingsCopy[ko?"ko":"en"];
  const icon = value==="send" ? "Send" : "MessageSquare";
  const labels = {
    send: compact && value==="send" ? ko?"바로 전송":"Send now" : copy.formSend,
    composer: compact && value==="composer" ? ko?"입력창에 추가":"Add to draft" : copy.formComposer,
  };
  const select = <Select<Destination> title={ko?"전송 방식":"Delivery"} icon={icon} value={value} disabled={disabled}
    options={[{value:"send",label:labels.send},{value:"composer",label:labels.composer}]}
    onValueChange={({value})=>onChange(value)}/>;
  const styles = formStyle(colors);
  const face = variant==="primary" ? styles.button : variant==="chip" ? styles.chip(false) : styles.secondaryButton;
  const label = variant==="primary" ? styles.buttonText : variant==="chip" ? styles.chipText(false) : styles.secondaryButtonText;
  const ink = String(disabled ? styles.disabledText.color : label.color);
  // Keep the host's focus handling and menu, but paint the same face as its action.
  const active = !disabled && (hovered || focused);
  const highlight = {
    outlineWidth:focused?2:1, outlineStyle:"solid" as const, outlineOffset:1,
    outlineColor:colors.accentInk ?? colors.accent,
  };
  return <View onPointerEnter={()=>setHovered(true)} onPointerLeave={()=>setHovered(false)}
    onFocus={()=>setFocused(true)} onBlur={()=>setFocused(false)}
    style={[controlBoxFor(colors),face,{paddingHorizontal:12,maxWidth:"100%",justifyContent:"center"},disabled && styles.disabledButton,active && highlight]}>
    <View pointerEvents="none" aria-hidden style={{flexDirection:"row",alignItems:"center",gap:6,
      justifyContent:"center"}}>
      <Icon name={icon} size={14} color={ink}/>
      <Text numberOfLines={1} style={[{fontSize:sizeStep(colors,12,13,15),lineHeight:sizeStep(colors,16,18,21)},label,{flexShrink:1,color:ink}]}>{labels[value]}</Text>
      <Icon name="ChevronDown" size={13} color={ink}/>
    </View>
    <View style={{position:"absolute",inset:0,opacity:0}}>{select}</View>
  </View>;
}

export function useDeliveryPicker(context: Pick<Context, "colors" | "formDestination" | "ko" | "pending" | "preview">, busy = false, trailingAction?: ReactNode, variant:DeliveryStyle="primary") {
  const [override, setOverride] = useState<Destination>();
  const [compact, setCompact] = useState(false);
  const [width,setWidth] = useState(0);
  const { colors, formDestination, ko, preview, pending } = context;
  const destination = formDestination && (override ?? formDestination);
  const doneLabel = preview ? (ko?"미리보기 완료":"Preview completed")
    : destination==="composer" ? (ko?"입력창에 추가됨":"Added to message input") : (ko?"전달됨":"Delivered");
  // Reserve room for a short label before wrapping. Measure the space left by the
  // action, not the select itself, so changing its label cannot resize the slot.
  const select = preview || !destination ? null : <View
    style={{flexGrow:1,flexShrink:1,flexBasis:128,minWidth:0,maxWidth:"100%",alignSelf:"center",alignItems:"flex-end",justifyContent:"center"}}
    onLayout={({nativeEvent})=>setCompact(nativeEvent.layout.width < (ko?220:240))}>
    <DeliverySelect colors={colors} ko={ko} value={destination} compact={compact} disabled={!!pending || busy} variant={variant} onChange={setOverride}/>
  </View>;
  // The icon and picker wrap as a unit instead of leaving the icon on its own line.
  const pickerWidth = Platform.OS==="web" ? 170 : 194;
  const space = width - pickerWidth - 12;
  const measureRow = trailingAction && select
    ? (event:LayoutChangeEvent)=>setWidth(event.nativeEvent.layout.width) : undefined;
  // Below a comfortable label width give the action a whole line rather
  // than squeezing its caption into two or three words per line.
  const stacked = !!measureRow && width>0 && space < (ko?102:122);
  const actionStyle = stacked ? {width:"100%" as const} : measureRow && space>=88
    ? {maxWidth:space,...(space<145?{paddingHorizontal:10}:{})} : undefined;
  const picker = trailingAction ? <View style={{flexDirection:"row",alignItems:"center",justifyContent:"flex-end",
    gap:8,maxWidth:"100%",flexGrow:1,flexShrink:1,flexBasis:stacked?"100%":select?pickerWidth:44}}>
    {select}{trailingAction}
  </View> : select;
  return {destination, picker, doneLabel, measureRow, actionStyle};
}
