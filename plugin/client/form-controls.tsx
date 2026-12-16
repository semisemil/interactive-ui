import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Text, View } from "react-native";
import type { SurfaceView, Json } from "../shared/surface";
import { answerErrors, formFields, type Answers, type FormField } from "../shared/forms";
import { useDeliveryPicker } from "./delivery-picker";
import { Action, type Context } from "./surface-content";
import { useFollowUps } from "./decisions";
import { isDesktop,hasMaterial, cardRadius, heading, row, sizeStep, type Colors } from "./design";
import { formStyle } from "./form-styles";
import { WindowCaption, controlStackFor, HeaderRow, MotionTabs } from "./presentation";
import { FieldControl } from "./field-controls";
import { useInputDraft } from "./field-draft";
import { validControl } from "../shared/controls";

type Component = SurfaceView["components"][number];
const object = (value: Json | undefined): Answers => value && typeof value === "object" && !Array.isArray(value) ? value : {};

export function InputForm({ component, context, questions, bundled = false, incomplete = false, registerSaver }: {
  component: Component; context: Context; questions?: Component; bundled?: boolean; incomplete?: boolean;
  registerSaver?: (id: string, save: (() => Promise<boolean>) | undefined) => void;
}) {
  const fields = useMemo(()=>formFields.parse(component.props.fields),[component.props.fields]);
  const answersKey = useMemo(()=>JSON.stringify(component.props.answers),[component.props.answers]);
  const [sent, setSent] = useState(false), [sending, setSending] = useState(false), [attempted, setAttempted] = useState(false);
  const {destination,picker,doneLabel,measureRow,actionStyle} = useDeliveryPicker(context,sending,context.trailingAction);
  const followUps = useFollowUps(questions,context,context.pending || sending,() => setSent(false));
  useEffect(() => { setSent(false); }, [destination, answersKey, followUps.key]);
  const draft = useInputDraft({component,context,prop:"answers",remote:object(component.props.answers),invalid:value => Object.keys(answerErrors(fields,value,false)).length>0,paused:sending||!component.editable?.includes("answers")});
  const saveRef = useRef(draft.save);
  saveRef.current = draft.save;
  useEffect(() => {
    if (!registerSaver) return;
    registerSaver(component.id, () => saveRef.current ? saveRef.current() : Promise.resolve(true));
    return () => registerSaver(component.id, undefined);
  }, [registerSaver, component.id]);
  const errors = answerErrors(fields,draft.value), invalid = answerErrors(fields,draft.value,false);
  const current = useRef({context, key:followUps.key}); current.current = {context, key:followUps.key};
  const editingDisabled = sending || !component.editable?.includes("answers"), disabled = context.pending || editingDisabled;
  const { colors } = context, styles = formStyle(colors);
  return <View style={controlStackFor(colors)}>
    {colors.windowCaption?<WindowCaption colors={colors} title={String(component.props.title)}/>:<Text selectable style={heading(colors)}>{String(component.props.title)}</Text>}
    {fields.map(field => <FieldControl key={field.id} field={field} value={draft.value[field.id]} disabled={editingDisabled} colors={colors} error={attempted||incomplete?errors[field.id]:invalid[field.id]} ko={context.ko}
      autoFocus={context.focusField===field.id} onFocus={() => context.anchor({componentId:component.id,field:field.id})}
      onChange={value => { setSent(false); draft.change({...draft.value,[field.id]:value}); }}/>) }
    {draft.conflict ? <View style={{gap:8}}>
      <Text selectable accessibilityRole="alert" style={{color:colors.statusWarning}}>The agent changed these answers. Your input has been kept.</Text>
      <View style={row}>
        <Action label="Keep my answers" colors={colors} disabled={disabled} onPress={() => draft.acceptRemote(true)}/>
        <Action label="Use latest answers" colors={colors} disabled={disabled} onPress={() => { draft.acceptRemote(false); setSent(false); }}/>
      </View>
    </View> : null}
    {draft.error ? <Text selectable accessibilityRole="alert" style={{color:colors.statusDanger}}>{draft.error}</Text> : null}
    {followUps.picker}
    {!bundled ? <View style={styles.footer} onLayout={measureRow}>
      <Action label={sending ? (context.ko?"전달 중…":"Delivering…") : sent ? doneLabel : String(component.props.submitLabel)} colors={colors} style={actionStyle} done={sent} busy={sending} primary disabled={disabled||sent||draft.conflict||!destination||Object.keys(invalid).length>0}
        onPress={() => { setAttempted(true); if(!destination||Object.keys(errors).length)return; setSending(true);
          const delivery = !draft.save ? context.submit(component.id,followUps.selection,destination)
            : draft.save().then(ok => ok && current.current.key===followUps.key ? current.current.context.submit(component.id,followUps.selection,destination) : false);
          void delivery.then(setSent).finally(() => setSending(false)); }}/>
      {draft.error ? <Action label={context.ko?"저장 재시도":"Retry save"} colors={colors} disabled={disabled||draft.conflict||Object.keys(invalid).length>0} onPress={() => { void draft.save?.(); }}/> : null}
      {picker}
    </View> : draft.error ? <View style={row}>
      <Action label={context.ko?"저장 재시도":"Retry save"} colors={colors} disabled={disabled||draft.conflict||Object.keys(invalid).length>0} onPress={() => { void draft.save?.(); }}/>
    </View> : null}
  </View>;
}

export function StandaloneInput({ component, context }: { component: Component; context: Context }) {
  const types: Record<string,FormField["type"]|"slider"> = {TextInput:"text",TextArea:"textarea",NumberInput:"number",DatePicker:"date",Checkbox:"checkbox",Select:"select",MultiSelect:"multiselect",Slider:"slider"};
  const field = {id:component.id,label:String(component.props.label),type:types[component.type],required:false,hint:"",options:(component.props.options??[]) as string[],min:component.props.min as number|undefined,max:component.props.max as number|undefined,step:component.props.step as number|undefined};
  function error(value: Json): string | undefined {
    if (validControl(component.type,{...component.props,value})) return;
    if (field.type==="slider") return context.ko?"범위와 간격에 맞는 값을 선택하세요.":"Choose a step within the slider range.";
    if (field.type==="number") return context.ko?"숫자를 끝까지 입력하세요.":"Enter a complete, finite number.";
    if (field.type==="date") return context.ko?"실제 날짜를 YYYY-MM-DD 형식으로 입력하세요.":"Enter a real date in YYYY-MM-DD format.";
    if (field.type==="select" || field.type==="multiselect") return context.ko?"목록에서 항목을 선택하세요.":"Choose options from the list.";
    return context.ko?"입력값을 확인하세요.":"Check the input value.";
  }
  const draft = useInputDraft<Json>({component,context,prop:"value",remote:component.props.value??"",invalid:value => Boolean(error(value)),paused:!component.editable?.includes("value")});
  const disabled = !component.editable?.includes("value"), colors = context.colors;
  return <View style={{gap:8}}>
    <FieldControl field={field} value={draft.value} disabled={disabled} colors={colors} onChange={draft.change} error={error(draft.value)} onEditing={draft.setEditing} ko={context.ko}
      autoFocus={context.focusField===component.id} onFocus={() => context.anchor({componentId:component.id,field:component.id})}/>
    {draft.conflict ? <View style={{gap:8}}>
      <Text selectable accessibilityRole="alert" style={{color:colors.statusWarning}}>{context.ko?"에이전트가 값을 변경했습니다. 입력은 유지됩니다.":"The agent changed this value. Your input has been kept."}</Text>
      <View style={row}>
        <Action label={context.ko?"내 입력 유지":"Keep my value"} colors={colors} disabled={disabled||context.pending} onPress={() => draft.acceptRemote(true)}/>
        <Action label={context.ko?"최신 값 사용":"Use latest value"} colors={colors} disabled={context.pending} onPress={() => draft.acceptRemote(false)}/>
      </View>
    </View> : null}
    {draft.error ? <View style={{gap:8}}><Text selectable accessibilityRole="alert" style={{color:colors.statusDanger}}>{draft.error}</Text>
      <Action label={context.ko?"저장 재시도":"Retry save"} colors={colors} disabled={disabled||context.pending||draft.conflict||Boolean(error(draft.value))} onPress={() => { void draft.save?.(); }}/></View> : null}
  </View>;
}

export function Tabs({ component, colors, children, active, onSelect, trailingAction, doneLabels, ko }: {
  component:Component; colors:Colors; children:ReactNode[]; active:string;
  onSelect:(label:string)=>void; trailingAction?:ReactNode; doneLabels?:ReadonlySet<string>; ko?:boolean;
}) {
  const labels = component.props.labels as string[];
  const frame = colors.styleId === "editorial"
    ? { borderLeftWidth: 2, borderLeftColor: colors.border, paddingLeft: sizeStep(colors, 10, 12, 14), paddingVertical: sizeStep(colors, 4, 6, 8) }
    : { borderWidth: 1, borderColor: colors.border, borderRadius: cardRadius(colors), backgroundColor: colors.surface0, padding: sizeStep(colors, 10, 12, 14) };
  return <View style={[controlStackFor(colors), !isDesktop(colors) && frame, hasMaterial(colors) && {backgroundColor:"transparent",borderWidth:0,padding:0,gap:14}]}>
    {colors.windowCaption?<WindowCaption colors={colors} title={String(component.props.title)} trailing={trailingAction}/>:<HeaderRow trailing={trailingAction}>
      <Text selectable style={[heading(colors),{flex:1}]}>{String(component.props.title)}</Text>
    </HeaderRow>}
    <MotionTabs colors={colors} labels={labels} active={active} onSelect={onSelect} doneLabels={doneLabels} ko={ko}/>
    {labels.map((label,index) => <View key={label} style={{display:active===label?"flex":"none"}} accessibilityElementsHidden={active!==label} importantForAccessibility={active===label?"auto":"no-hide-descendants"}>{children[index]}</View>)}
  </View>;
}
