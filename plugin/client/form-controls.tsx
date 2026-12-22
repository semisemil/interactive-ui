import { plainText } from "../shared/markdown";
import { DisplayText } from "./display-text";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Platform, Text, View, type HostInstance, type ViewStyle } from "react-native";
import type { Component, Json } from "../shared/surface";
import { answerErrors, formFields, type FormField } from "../shared/forms";
import { useDeliveryPicker } from "./delivery-picker";
import type { Context } from "./surface-context";
import { record, values, titleText } from "./component-values";
import { useFollowUps } from "./decisions";
import { isDesktop,hasMaterial, cardRadius, heading, row, sizeStep, type Colors } from "./design";
import { formStyle } from "./form-styles";
import { borderEdges } from "./finish";
import { Action, Title, WindowCaption, controlStackFor, HeaderRow, MotionTabs } from "./presentation";
import { ChoiceControl, FieldControl } from "./field-controls";
import { useInputDraft } from "./field-draft";
import { GridControl, LineCounts } from "./direct-edits";
import type { Cell } from "../shared/coordinates";
import { validControl } from "../shared/controls";

type FormProps = { component: Component; context: Context; questions?: Component; bundled?: boolean };

function useFormSubmission({ component, context, questions }: FormProps, responseKey: string) {
  const [sent, setSent] = useState(false);
  const [sending, setSending] = useState(false);
  const delivery = useDeliveryPicker(context, sending, context.trailingAction);
  const reset = () => setSent(false);
  const followUps = useFollowUps(questions, context, context.pending || sending, reset);
  const current = useRef({ context, key: followUps.key });
  current.current = { context, key: followUps.key };
  useEffect(() => { setSent(false); }, [delivery.destination, responseKey, followUps.key]);

  async function submit(save?: () => Promise<boolean>) {
    const { destination } = delivery;
    if (!destination) return;
    setSending(true);
    try {
      // Saving a pane draft advances its revision. Only submit against that new
      // view if the follow-up questions still refer to the same prompts.
      if (save && (!await save() || current.current.key !== followUps.key)) {
        reset();
        return;
      }
      const owner = save ? current.current.context : context;
      setSent(await owner.submit(component.id, followUps.selection, destination));
    } finally {
      setSending(false);
    }
  }
  return { ...delivery, followUps: followUps.picker, sent, sending, submit, reset };
}

export function ChoiceForm(props: FormProps) {
  const { component, context, bundled } = props;
  const { colors, ko } = context;
  const styles = formStyle(colors);
  const selected = titleText(component.props.selected);
  const options = values(component.props.options);
  const compact = colors.styleId !== "ledger" && colors.styleId !== "editorial" &&
    options.length <= 4 && options.every(option => plainText(titleText(option)).length <= 24);
  const { destination, picker, doneLabel, measureRow, actionStyle, sent, sending, submit, followUps } = useFormSubmission(props, selected);
  const label = sending ? (ko ? "전달 중…" : "Delivering…")
    : sent ? doneLabel
    : context.preview ? (ko ? "전달 미리보기" : "Preview delivery")
    : destination === "composer" ? (ko ? "입력창에 추가" : "Add to message")
    : ko ? "제출" : "Submit";
  return <View style={controlStackFor(colors)}>
    <Title value={component.props.title} colors={colors} trailing={bundled ? context.trailingAction : undefined} />
    <View accessibilityRole="radiogroup" accessibilityLabel={plainText(titleText(component.props.title))} style={compact ? styles.options : styles.list}>
      {options.map((option, index) => <ChoiceControl key={index} index={index} compact={compact}
        accessibilityLabel={titleText(option)} label={titleText(option)} multiple={false} selected={option === selected}
        disabled={context.pending || sending || !component.editable?.includes("selected")} colors={colors}
        onPress={() => {
          context.anchor({ componentId: component.id });
          void context.change({ componentId: component.id, prop: "selected", value: option });
        }} />)}
    </View>
    {followUps}
    {!bundled ? <View style={styles.footer} onLayout={measureRow}>
      <Action label={label} colors={colors} style={actionStyle} done={sent} busy={sending} primary
        disabled={sending || !selected || context.pending || !destination || context.dirtyIds?.has(component.id) || sent}
        onPress={() => { void submit(); }} />
      {picker}
    </View> : null}
  </View>;
}

export function InputForm(props: FormProps & {
  incomplete?: boolean;
  registerSaver?: (id: string, save: (() => Promise<boolean>) | undefined) => void;
}) {
  const { component, context, bundled, incomplete, registerSaver } = props;
  const { colors, ko } = context;
  const fields = useMemo(() => formFields.parse(component.props.fields), [component.props.fields]);
  const answersKey = useMemo(() => JSON.stringify(component.props.answers), [component.props.answers]);
  const [attempted, setAttempted] = useState(false);
  const { destination, picker, doneLabel, measureRow, actionStyle, sent, sending, submit, reset, followUps } = useFormSubmission(props, answersKey);
  const editingDisabled = sending || !component.editable?.includes("answers");
  const draft = useInputDraft({
    component, context, prop: "answers", remote: record(component.props.answers),
    invalid: value => Object.keys(answerErrors(fields, value, false)).length > 0, paused: editingDisabled,
  });
  const saveRef = useRef(draft.save);
  saveRef.current = draft.save;
  useEffect(() => {
    if (!registerSaver) return;
    registerSaver(component.id, () => saveRef.current?.() ?? Promise.resolve(true));
    return () => registerSaver(component.id, undefined);
  }, [registerSaver, component.id]);
  const errors = answerErrors(fields, draft.value);
  const invalid = answerErrors(fields, draft.value, false);
  const disabled = context.pending || editingDisabled;
  const saveDisabled = disabled || draft.conflict || Object.keys(invalid).length > 0;
  const styles = formStyle(colors);
  const retry = draft.error ? <Action label={ko ? "저장 재시도" : "Retry save"} colors={colors}
    disabled={saveDisabled} onPress={() => { void draft.save?.(); }} /> : null;
  return <View style={controlStackFor(colors)}>
    <Title colors={colors} value={component.props.title} trailing={bundled ? context.trailingAction : undefined} />
    {fields.map(field => <FieldControl key={field.id} field={field} value={draft.value[field.id]} disabled={editingDisabled}
      colors={colors} error={attempted || incomplete ? errors[field.id] : invalid[field.id]} ko={ko}
      autoFocus={context.focusField === field.id} onFocus={() => context.anchor({ componentId: component.id, field: field.id })}
      onChange={value => { reset(); draft.change({ ...draft.value, [field.id]: value }); }} />)}
    {draft.conflict ? <View style={{ gap: 8 }}>
      <Text selectable accessibilityRole="alert" style={{ color: colors.statusWarning }}>The agent changed these answers. Your input has been kept.</Text>
      <View style={row}>
        <Action label="Keep my answers" colors={colors} disabled={disabled} onPress={() => draft.acceptRemote(true)} />
        <Action label="Use latest answers" colors={colors} disabled={disabled} onPress={() => { draft.acceptRemote(false); reset(); }} />
      </View>
    </View> : null}
    {draft.error ? <Text selectable accessibilityRole="alert" style={{ color: colors.statusDanger }}>{draft.error}</Text> : null}
    {followUps}
    {!bundled ? <View style={styles.footer} onLayout={measureRow}>
      <Action label={sending ? (ko ? "전달 중…" : "Delivering…") : sent ? doneLabel : String(component.props.submitLabel)}
        colors={colors} style={actionStyle} done={sent} busy={sending} primary disabled={saveDisabled || sent || !destination}
        onPress={() => {
          setAttempted(true);
          if (!Object.keys(errors).length) void submit(draft.save);
        }} />
      {retry}
      {picker}
    </View> : retry ? <View style={row}>{retry}</View> : null}
  </View>;
}

const fieldTypes: Record<string, FormField["type"] | "slider"> = {
  TextInput: "text", TextArea: "textarea", NumberInput: "number", DatePicker: "date",
  Checkbox: "checkbox", Select: "select", MultiSelect: "multiselect", Slider: "slider",
};

export function StandaloneInput({ component, context, previewInput }: { component: Component; context: Context; previewInput?: (id:string,value?:Json,temporary?:boolean)=>void }) {
  const { props } = component;
  const field = {
    id: component.id, label: String(props.label), type: fieldTypes[component.type], required: false, hint: "",
    options: (props.options ?? []) as string[], min: props.min as number | undefined,
    max: props.max as number | undefined, step: props.step as number | undefined, lineLimit: props.lineLimit as number | undefined,
  };
  function error(value: Json): string | undefined {
    if (validControl(component.type,{...component.props,value})) return;
    if (field.type==="slider") return context.ko?"범위와 간격에 맞는 값을 선택하세요.":"Choose a step within the slider range.";
    if (field.type==="number") return context.ko?"숫자를 끝까지 입력하세요.":"Enter a complete, finite number.";
    if (field.type==="date") return context.ko?"실제 날짜를 YYYY-MM-DD 형식으로 입력하세요.":"Enter a real date in YYYY-MM-DD format.";
    if (field.type==="select" || field.type==="multiselect") return context.ko?"목록에서 항목을 선택하세요.":"Choose options from the list.";
    return context.ko?"입력값을 확인하세요.":"Check the input value.";
  }
  const disabled = !component.editable?.includes("value"), colors = context.colors;
  const draft = useInputDraft<Json>({
    component, context, prop: "value", remote: props.value ?? "", invalid: value => Boolean(error(value)), paused: disabled,
  });
  const dragging = useRef(false);
  const pending = draft.dirty ? draft.value : undefined;
  // SliderControl updates its thumb in the very same event. Publish the
  // linked value here, not in a second commit after layout.
  function drag(value?: number) {
    dragging.current = value !== undefined;
    previewInput?.(component.id,value ?? pending,dragging.current || (pending!==undefined && !!error(pending)));
  }
  function change(value: Json) {
    // Pane drafts are local until saved. Publish the release/keyboard step
    // alongside the field update, without briefly exposing the old value.
    if (field.type==="slider" && !context.input) {
      previewInput?.(component.id,Object.is(value,props.value) && !draft.dirty ? undefined : value);
    }
    draft.change(value);
  }
  useLayoutEffect(() => {
    if (!dragging.current) previewInput?.(component.id,pending,pending!==undefined && !!error(pending));
  }, [previewInput,component.id,pending]);
  useLayoutEffect(() => () => previewInput?.(component.id), [previewInput,component.id]);
  return <View style={{gap:8}}>
    {component.type==="Grid" ? <GridControl component={component} context={context} cells={draft.value as Cell[]}
      disabled={disabled} onChange={draft.change}/> :
    <FieldControl field={field} value={draft.value} disabled={disabled} colors={colors} onChange={change} error={error(draft.value)} onEditing={draft.setEditing} ko={context.ko}
      onDrag={previewInput ? drag : undefined}
      autoFocus={context.focusField===component.id} onFocus={() => context.anchor({componentId:component.id,field:component.id})}/>}
    {component.type==="TextArea" && typeof props.lineLimit==="number" && <LineCounts value={String(draft.value)} limit={props.lineLimit} colors={colors} ko={context.ko}/>}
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

// Keep each native parent in the tree. Absolute panels share the visible
// panel's content width without contributing to the height of the message.
const hiddenPanel: ViewStyle = Platform.OS === "web" ? { display: "none" }
  : { position: "absolute", left: 0, right: 0, top: 0, opacity: 0 };

export function Tabs({ component, colors, children, active, onSelect, trailingAction, doneLabels, ko }: {
  component:Component; colors:Colors; children:ReactNode[]; active:string;
  onSelect:(label:string)=>void; trailingAction?:ReactNode; doneLabels?:ReadonlySet<string>; ko?:boolean;
}) {
  const labels = component.props.labels as string[];
  const focused = useRef<HostInstance | null>(null);
  const frame = isDesktop(colors) ? undefined : hasMaterial(colors) ? { ...borderEdges(0), gap: 14 }
    : colors.styleId === "editorial"
      ? { ...borderEdges(0), borderLeftWidth: 2, borderLeftColor: colors.border, paddingLeft: sizeStep(colors, 10, 12, 14), paddingVertical: sizeStep(colors, 4, 6, 8) }
      : { ...borderEdges(1), borderColor: colors.border, borderRadius: cardRadius(colors), backgroundColor: colors.surface0, padding: sizeStep(colors, 10, 12, 14) };
  return <View style={[controlStackFor(colors), frame]}>
    {colors.windowCaption?<WindowCaption colors={colors} title={String(component.props.title)} trailing={trailingAction}/>:<HeaderRow trailing={trailingAction}>
      <DisplayText selectable style={[heading(colors),{flex:1}]}>{String(component.props.title)}</DisplayText>
    </HeaderRow>}
    <MotionTabs colors={colors} labels={labels} active={active} doneLabels={doneLabels} ko={ko}
      onSelect={label => {
        if (label === active) return;
        // A retained input can still receive keystrokes after its tab disappears.
        focused.current?.blur();
        onSelect(label);
      }}/>
    <View onFocus={event => { focused.current = event.target; }} onBlur={() => { focused.current = null; }}>
      {labels.map((label, index) => {
        const visible = active === label;
        return <View key={label} collapsable={false} style={visible ? undefined : hiddenPanel}
          pointerEvents={visible ? "auto" : "none"} accessibilityElementsHidden={!visible}
          importantForAccessibility={visible ? "auto" : "no-hide-descendants"}>
          {children[index]}
        </View>;
      })}
    </View>
  </View>;
}
