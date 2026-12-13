import { Select } from "@getpaseo/plugin/client/ui";
import { useState } from "react";
import { View } from "react-native";
import type { Context } from "./surface-content";
import { settingsCopy } from "./i18n";
import type { Destination } from "./form-delivery";

export function useDeliveryPicker(context: Pick<Context, "formDestination" | "ko" | "pending" | "preview">, busy = false) {
  const [override, setOverride] = useState<Destination>();
  const { formDestination, ko, preview, pending } = context;
  const destination = formDestination && (override ?? formDestination);
  const copy = settingsCopy[ko?"ko":"en"];
  const doneLabel = preview ? (ko?"미리보기 완료":"Preview completed")
    : destination==="composer" ? (ko?"입력창에 추가됨":"Added to message input") : (ko?"전달됨":"Delivered");
  const picker = preview || !destination ? null : <View style={{marginLeft:"auto",maxWidth:"100%"}}>
    <Select<Destination> title={ko?"전송 방식":"Delivery"} icon={destination==="send"?"Send":"MessageSquare"} value={destination} disabled={pending || busy}
      options={[{value:"send",label:copy.formSend},{value:"composer",label:copy.formComposer}]}
      onValueChange={({value})=>setOverride(value)}/>
  </View>;
  return {destination, picker, doneLabel};
}
