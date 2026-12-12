import { useEffect, useRef, useState, type ReactNode } from "react";
import { Pressable, ScrollView, Text, TextInput, View } from "react-native";
import type { SurfaceView, Json } from "../shared/surface";
import { answerErrors, formFields, type Answers } from "../shared/forms";
import { Action, type Context } from "./surface-content";
import { caption, heading, row, stack, type Colors } from "./design";
import { formStyle, tabStyle } from "./form-styles";

type Component = SurfaceView["components"][number];
const object = (value: Json | undefined): Answers => value && typeof value === "object" && !Array.isArray(value) ? value : {};

function ChoiceControl({label,accessibilityLabel,selected,multiple,disabled,colors,onPress}:{label:string;accessibilityLabel:string;selected:boolean;multiple:boolean;disabled:boolean;colors:Colors;onPress:()=>void}) {
  const styles=formStyle(colors);
  const color=styles.choiceText(selected).color;
  return <Pressable accessibilityRole={multiple?"checkbox":"radio"} accessibilityLabel={accessibilityLabel} accessibilityState={{checked:selected,disabled}} aria-checked={selected} aria-disabled={disabled} disabled={disabled} onPress={onPress}
    style={({pressed})=>[styles.choice(selected),{flexDirection:"row",alignItems:"center",gap:9,opacity:disabled?0.5:pressed?0.8:1}]}>
    <View accessible={false} style={{width:20,height:20,borderWidth:1.5,borderColor:selected?color:colors.foregroundMuted,borderRadius:multiple?(colors.styleId==="ledger"?0:4):10,backgroundColor:selected&&multiple?color:"transparent",alignItems:"center",justifyContent:"center"}}>
      {selected?(multiple?<Text style={{fontSize:14,lineHeight:17,fontWeight:"700",color:colors.styleId==="soft"?colors.accent:colors.accentForeground}}>✓</Text>:<View style={{width:10,height:10,borderRadius:5,backgroundColor:color}}/>):null}
    </View>
    <Text style={[styles.choiceText(selected),{flexShrink:1}]}>{label}</Text>
  </Pressable>;
}

export function InputForm({ component, context }: { component: Component; context: Context }) {
  const fields = formFields.parse(component.props.fields);
  const remote = object(component.props.answers), remoteText = JSON.stringify(remote);
  const [answers, setAnswers] = useState<Answers>(remote);
  const [numberText, setNumberText] = useState<Record<string,string>>({});
  const latest = useRef(answers); latest.current = answers;
  const saved = useRef(remoteText);
  const [sent, setSent] = useState(false), [sending, setSending] = useState(false);
  useEffect(() => { setSent(false); }, [context.formDestination]);
  const [attempted, setAttempted] = useState(false), [saveError, setSaveError] = useState("");
  const failed = useRef("");
  const flight = useRef<Promise<boolean> | undefined>(undefined);
  const current = useRef(context); current.current = context;
  const dirty = JSON.stringify(answers) !== saved.current;
  const conflict = dirty && remoteText !== saved.current && remoteText !== JSON.stringify(answers);
  const errors = answerErrors(fields, answers);
  useEffect(() => {
    if (!dirty || remoteText === JSON.stringify(latest.current)) {
      saved.current = remoteText; setAnswers(remote); setSaveError("");
    }
  }, [remoteText]);
  useEffect(() => { context.dirty(component.id, dirty); }, [dirty, component.id]);
  useEffect(() => () => current.current.dirty(component.id, false), [component.id]);
  async function save(): Promise<boolean> {
    if (flight.current) { await flight.current; return save(); }
    const value = latest.current, text = JSON.stringify(value);
    if (text === saved.current) return true;
    const request = current.current.change({ componentId: component.id, prop: "answers", value });
    flight.current = request;
    try {
      const ok = await request;
      if (ok) { saved.current = text; failed.current = ""; setSaveError(""); }
      else { failed.current = text; setSaveError("Answers could not be saved. Your input is kept here; retry when ready."); }
      return ok;
    } finally { flight.current = undefined; }
  }
  useEffect(() => {
    if (!dirty || conflict || context.pending || sending || failed.current === JSON.stringify(answers)) return;
    if (context.preview) { void save(); return; }
    const timer = setTimeout(() => { void save(); }, 600);
    return () => clearTimeout(timer);
  }, [answers, dirty, conflict, context.pending, context.preview, sending]);
  function change(id: string, value: Json) { setSent(false); setAnswers(previous => ({ ...previous, [id]: value })); }
  const editingDisabled = sending || !component.editable?.includes("answers");
  const disabled = context.pending || editingDisabled;
  const { colors } = context;
  const styles=formStyle(colors);
  return <View style={stack}>
    <Text style={heading(colors)}>{String(component.props.title)}</Text>
    {fields.map(field => {
      const value = answers[field.id];
      return <View key={field.id} style={styles.field}>
        {field.type!=="checkbox"?<Text style={styles.label}>{field.label}{field.required ? " *" : ""}</Text>:null}
        {field.hint ? <Text style={caption(colors)}>{field.hint}</Text> : null}
        {field.type === "checkbox" ? <ChoiceControl label={field.label+(field.required?" *":"")} accessibilityLabel={field.label} colors={colors} multiple selected={value===true} disabled={editingDisabled} onPress={() => change(field.id, value !== true)}/> :
          field.type === "select" || field.type === "multiselect" ? <View style={styles.options} accessibilityRole={field.type==="select"?"radiogroup":undefined} accessibilityLabel={field.label}>{field.options.map(option => {
            const selected = field.type === "select" ? value === option : Array.isArray(value) && value.includes(option);
            return <ChoiceControl key={option} label={option} colors={colors} multiple={field.type==="multiselect"} accessibilityLabel={field.label + ": " + option} selected={selected} disabled={editingDisabled}
              onPress={() => change(field.id, field.type === "select" ? option : selected ? (Array.isArray(value) ? value.filter(item => item !== option) : []) : [...(Array.isArray(value) ? value : []), option])}/>;
          })}</View> : <TextInput accessibilityLabel={field.label} value={field.type==="number"&&numberText[field.id]!==undefined?numberText[field.id]:value === undefined || value === null ? "" : String(value)}
            editable={!editingDisabled} multiline={field.type === "textarea"} keyboardType={field.type === "number" ? "numeric" : "default"}
            placeholder={field.type === "date" ? "YYYY-MM-DD" : undefined} placeholderTextColor={colors.foregroundMuted}
            onChangeText={text => {if(field.type==="number")setNumberText(previous=>({...previous,[field.id]:text})); change(field.id, field.type === "number" && text.trim() && Number.isFinite(Number(text)) ? Number(text) : text);}}
            onBlur={() => {if(field.type==="number")setNumberText(previous=>{const next={...previous};delete next[field.id];return next;});}}
            style={{ ...styles.input, minHeight: field.type === "textarea" ? 100 : 44, textAlignVertical: field.type === "textarea" ? "top" : "center" }}/>}
        {attempted && errors[field.id] ? <Text accessibilityRole="alert" style={{ color: colors.statusDanger }}>{errors[field.id]}</Text> : null}
      </View>;
    })}
    {conflict ? <View style={{ gap: 8 }}>
      <Text accessibilityRole="alert" style={{color:colors.statusWarning}}>The agent changed these answers. Your input has been kept.</Text>
      <View style={row}>
        <Action label="Keep my answers" colors={colors} disabled={disabled} onPress={() => { saved.current=remoteText; void save(); }}/>
        <Action label="Use latest answers" colors={colors} disabled={disabled} onPress={() => { saved.current=remoteText; setAnswers(remote); setNumberText({}); setSaveError(""); }}/>
      </View>
    </View> : null}
    {saveError ? <Text accessibilityRole="alert" style={{color:colors.statusDanger}}>{saveError}</Text> : null}
    <View style={row}>
      <Action label={sent&&context.preview?"Preview completed":context.formDestination==="composer"?(sent?"Added to message input":"Add to message"):(sent ? "Answers delivered" : String(component.props.submitLabel))} colors={colors} style={styles.button} textStyle={styles.buttonText} primary disabled={disabled || sent || conflict}
        onPress={() => { setAttempted(true); if(Object.keys(errors).length)return; setSending(true);
          void save().then(ok => ok ? current.current.submit(component.id) : false).then(setSent).finally(() => setSending(false)); }}/>
      {dirty ? <Action label="Save draft" colors={colors} disabled={disabled || conflict} onPress={() => { void save(); }}/> : null}
    </View>
    <Text style={caption(colors)}>{context.preview?"Preview only. No message is sent or added to your input.":context.formDestination==="composer"?"Adds answers to your message input without sending.":"Sends the completed form to the agent."}</Text>
  </View>;
}

export function Tabs({ component, colors, children }: { component: Component; colors: Colors; children: ReactNode[] }) {
  const labels = (component.props.labels as string[]);
  const [selected, setSelected] = useState(labels[0]);
  const active = labels.includes(selected) ? selected : labels[0];
  const styles = tabStyle(colors);
  return <View style={stack}>
    <Text style={heading(colors)}>{String(component.props.title)}</Text>
      <View accessibilityRole="tablist" style={[styles.list,{flexWrap:"wrap",alignItems:"stretch"}]}>
        {labels.map(label => {
          const current = active === label;
          return <Pressable key={label} accessibilityRole="tab" accessibilityLabel={label}
            aria-selected={current} accessibilityState={{selected:current}} onPress={() => setSelected(label)}
            style={({pressed}) => [styles.item,{flexGrow:1,minWidth:60,maxWidth:"100%",paddingHorizontal:10,paddingVertical:6},current && styles.selected, pressed && {opacity:0.75}]}>
            <Text style={{fontSize:14, fontWeight:"600",textAlign:"center", color:current ? styles.selectedText : colors.foregroundMuted}}>{label}</Text>
          </Pressable>;
        })}
      </View>
    {labels.map((label,index) => <View key={component.children?.[index] ?? label} style={{display:active===label?"flex":"none"}} accessibilityElementsHidden={active!==label} importantForAccessibility={active===label?"auto":"no-hide-descendants"}>{children[index]}</View>)}
  </View>;
}
