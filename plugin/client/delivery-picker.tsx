import { Select } from "@getpaseo/plugin/client/ui";
import { useState } from "react";
import { View } from "react-native";
import type { Context } from "./surface-content";
import { settingsCopy } from "./i18n";
import type { Destination } from "./form-delivery";

export function useDeliveryPicker(context: Pick<Context, "formDestination" | "ko" | "pending" | "preview">, busy = false) {
  const [override, setOverride] = useState<Destination>();
  const [compact, setCompact] = useState(false);
  const { formDestination, ko, preview, pending } = context;
  const destination = formDestination && (override ?? formDestination);
  const copy = settingsCopy[ko?"ko":"en"];
  const doneLabel = preview ? (ko?"미리보기 완료":"Preview completed")
    : destination==="composer" ? (ko?"입력창에 추가됨":"Added to message input") : (ko?"전달됨":"Delivered");
  // Reserve room for a short label before wrapping. Measure the space left by the
  // action, not the select itself, so changing its label cannot resize the slot.
  const picker = preview || !destination ? null : <View
    style={{flexGrow:1,flexShrink:1,flexBasis:128,minWidth:0,alignItems:"flex-end"}}
    onLayout={({nativeEvent})=>setCompact(nativeEvent.layout.width < (ko?200:220))}>
    <Select<Destination> title={ko?"전송 방식":"Delivery"} icon={destination==="send"?"Send":"MessageSquare"} value={destination} disabled={pending || busy}
      options={[
        {value:"send",label:compact && destination==="send" ? ko?"바로 전송":"Send now" : copy.formSend},
        {value:"composer",label:compact && destination==="composer" ? ko?"입력창에 추가":"Add to draft" : copy.formComposer},
      ]}
      onValueChange={({value})=>setOverride(value)}/>
  </View>;
  return {destination, picker, doneLabel};
}
