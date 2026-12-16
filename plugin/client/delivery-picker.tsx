import { Select } from "@getpaseo/plugin/client/ui";
import { useState, type ReactNode } from "react";
import { Platform, View, type LayoutChangeEvent } from "react-native";
import type { Context } from "./surface-content";
import { formStyle } from "./form-styles";
import { settingsCopy } from "./i18n";
import type { Destination } from "./form-delivery";

export function useDeliveryPicker(context: Pick<Context, "colors" | "formDestination" | "ko" | "pending" | "preview">, busy = false, trailingAction?: ReactNode) {
  const [override, setOverride] = useState<Destination>();
  const [compact, setCompact] = useState(false);
  const [width,setWidth] = useState(0);
  const { colors, formDestination, ko, preview, pending } = context;
  const destination = formDestination && (override ?? formDestination);
  const copy = settingsCopy[ko?"ko":"en"];
  const doneLabel = preview ? (ko?"미리보기 완료":"Preview completed")
    : destination==="composer" ? (ko?"입력창에 추가됨":"Added to message input") : (ko?"전달됨":"Delivered");
  // Reserve room for a short label before wrapping. Measure the space left by the
  // action, not the select itself, so changing its label cannot resize the slot.
  const select = preview || !destination ? null : <View
    style={{flexGrow:1,flexShrink:1,flexBasis:128,minWidth:0,maxWidth:"100%",alignSelf:"center",alignItems:"flex-end",justifyContent:"center"}}
    onLayout={({nativeEvent})=>setCompact(nativeEvent.layout.width < (ko?220:240))}>
    <View style={{...formStyle(colors).chip(false), paddingHorizontal:4, paddingVertical:0, maxWidth:"100%"}}>
      <Select<Destination> title={ko?"전송 방식":"Delivery"} icon={destination==="send"?"Send":"MessageSquare"} value={destination} disabled={pending || busy}
        options={[
          {value:"send",label:compact && destination==="send" ? ko?"바로 전송":"Send now" : copy.formSend},
          {value:"composer",label:compact && destination==="composer" ? ko?"입력창에 추가":"Add to draft" : copy.formComposer},
        ]}
        onValueChange={({value})=>setOverride(value)}/>
    </View>
  </View>;
  // The icon and picker wrap as a unit instead of leaving the icon on its own line.
  const pickerWidth = Platform.OS==="web" ? 170 : 176;
  // Let the label wrap inside the button before breaking a short footer into
  // two rows. Extremely narrow cards can still wrap the entire picker group.
  const space = width - pickerWidth - 12;
  const measureRow = trailingAction && select
    ? (event:LayoutChangeEvent)=>setWidth(event.nativeEvent.layout.width) : undefined;
  const actionStyle = measureRow && space>=88
    ? {maxWidth:space,...(space<145?{paddingHorizontal:8}:{})} : undefined;
  const picker = trailingAction ? <View style={{flexDirection:"row",alignItems:"center",justifyContent:"flex-end",
    gap:8,maxWidth:"100%",flexGrow:1,flexShrink:1,flexBasis:select?pickerWidth:44}}>
    {select}{trailingAction}
  </View> : select;
  return {destination, picker, doneLabel, measureRow, actionStyle};
}
