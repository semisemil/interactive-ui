import { useState, type ReactNode } from "react";
import { TextInput, View } from "react-native";
import { plainText } from "../shared/markdown";
import { DisplayText as Text } from "./display-text";
import { useDeliveryPicker } from "./delivery-picker";
import type { Context } from "./surface-context";
import { Action } from "./presentation";
import { caption, input, row } from "./design";

export function DataQuestion({title, target, context, values, labels, navigation, literal}: {
  title: string; target: string; context: Context; values?: string[]; labels?: string[]; navigation?: ReactNode; literal?: boolean;
}) {
  const { ko, colors } = context;
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState(0);
  const point = values?.[selected] ?? target;
  if (!navigation && (!context.ask || !point)) return null;
  const stacked = !!navigation && colors.narrow;
  return <View style={{gap:8}}>
    <View style={stacked ? {gap:8} : [row,{justifyContent:"space-between"}]}>
      {navigation?<Text literal={literal} selectable style={{color:colors.foreground,fontWeight:"600",fontVariant:["tabular-nums"],maxWidth:"100%"}}>{target}</Text>:null}
      <View style={[row,stacked?{justifyContent:"space-between",flexWrap:"nowrap"}:navigation?{marginLeft:"auto",justifyContent:"flex-end",maxWidth:"100%"}:null]}>
        {navigation}
        {context.ask && point ? <Action colors={colors} selected={open} style={stacked?{flexShrink:1,paddingHorizontal:8}:undefined} label={open ? ko ? "질문 접기" : "Hide question" : ko ? "이 항목에 질문" : "Ask about this"}
          onPress={() => setOpen(!open)}/> : null}
      </View>
    </View>
    {open && values ? <View style={row}>{values.map((label, index) =>
      <Action key={index} colors={colors} literal={literal} label={labels?.[index]??label} selected={selected===index} onPress={()=>setSelected(index)}/>)}</View> : null}
    {open ? <QuestionEditor key={JSON.stringify([title,point,literal])} title={plainText(title)} point={literal?point:plainText(point)} context={context}/> : null}
  </View>;
}

function QuestionEditor({title,point,context}:{title:string;point:string;context:Context}) {
  const {ko,colors,preview}=context;
  const subject=point.length>1000?point.slice(0,1000)+"…":point;
  const [question,setQuestion]=useState(()=>ko ? "‘"+title+"’에서 "+subject+"의 의미를 설명해 주세요." :
    'In "' + title + '", what does ' + subject + ' mean?');
  const [sending,setSending]=useState(false), [sentTo,setSentTo]=useState<Context["formDestination"]>(), [failure,setFailure]=useState(false);
  const {destination:formDestination,picker,doneLabel}=useDeliveryPicker(context,sending);
  const sent=!!formDestination && sentTo===formDestination;
  const stage=formDestination==="composer";
  const label=preview?ko?"전달 미리보기":"Preview delivery":stage?ko?"입력창에 추가":"Add to message":ko?"질문 보내기":"Send question";
  return <View style={{gap:8}}>
    <Text selectable style={caption(colors)}>{preview ? ko?"미리보기에서는 전송하지 않습니다.":"Preview only. Nothing is sent." :
      ko?"아래 문장만 전달합니다.":"Only the message below is shared."}</Text>
    <TextInput accessibilityLabel={ko?"선택한 항목에 대한 질문":"Question about selected value"} multiline value={question} editable={!sending}
      onChangeText={value=>{setQuestion(value);setSentTo(undefined);setFailure(false);}} style={[input(colors),{minHeight:70,textAlignVertical:"top"}]}/>
    <View style={row}><Action primary done={sent} busy={sending} colors={colors} label={sending?"…":sent?doneLabel:label}
      disabled={!question.trim()||sending||sent||context.pending||!formDestination} onPress={()=>{
        if(!formDestination)return;
        setSending(true);setFailure(false);
        void context.ask!(question,formDestination).then(ok=>{setSentTo(ok?formDestination:undefined);setFailure(!ok);},()=>setFailure(true)).finally(()=>setSending(false));
      }}/>{picker}</View>
    {failure?<Text selectable accessibilityRole="alert" style={[caption(colors),{color:colors.statusDanger}]}>{ko?"전달하지 못했습니다. 직접 다시 시도해 주세요.":"Could not deliver the question. Try again."}</Text>:null}
  </View>;
}
