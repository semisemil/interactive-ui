import { useRef, useState, type ReactNode } from "react";
import { Pressable, Text, View } from "react-native";
import type { Submission, SurfaceView } from "../shared/surface";
import { fieldLines, rankChoices, type ChoiceOption, type Criterion, type SubmissionGroup } from "../shared/choices";
import type { Destination } from "./form-delivery";
import { useDeliveryPicker } from "./delivery-picker";
import { Action, type Context } from "./surface-content";
import { body, caption, heading, inset, numeric, row, seriesColor, type Colors } from "./design";
import { DragArea } from "./drag-area";
import { sliderValue } from "./drag-math";
import { formStyle, tabStyle } from "./form-styles";
import { controlBox, controlStack } from "./presentation";

type Component = SurfaceView["components"][number];
type Props = { component: Component; context: Context; components: ReadonlyMap<string, Component>; group?: SubmissionGroup; inputs?: ReactNode[] };
const text = (value: unknown) => typeof value === "string" ? value : "";

export function useFollowUps(questions: Component | undefined, context: Context, disabled: boolean, onChange: () => void) {
  const { colors, ko } = context;
  const prompts = questions?.props.prompts as string[] | undefined;
  const key = JSON.stringify([questions?.id, prompts]);
  const initial = questions ? context.selections?.[questions.id]?.promptIndices : undefined;
  const [state, setState] = useState(() => ({ key, indices: initial ?? [] }));
  const indices = state.key === key ? state.indices : [];
  const selection = indices.length ? { promptIndices: indices } : undefined;
  const picker = prompts && <View style={{ gap: 8 }}>
    <View style={row}>
      <Text selectable style={heading(colors)}>{ko ? "함께 물어볼 질문" : "Ask with this reply"}</Text>
      <Text selectable accessibilityLiveRegion="polite" style={caption(colors)}>{indices.length
        ? ko ? indices.length + "개 선택" : indices.length + " selected"
        : ko ? "선택 사항, 여러 개 선택 가능" : "Optional, select any"}</Text>
    </View>
    <View style={[row, {alignItems:"flex-start"}]}>{prompts.map((prompt,index) => {
      const checked = indices.includes(index);
      return <View key={index} style={{ maxWidth:"100%" }}>
        <Action label={prompt} colors={colors} accessibilityRole="checkbox" selected={checked} disabled={disabled} onPress={() => {
          const next=checked ? indices.filter(i => i !== index) : [...indices,index].sort((a,b) => a-b);
          setState({ key, indices: next });
          if(questions)context.select?.(questions.id,{promptIndices:next});
          onChange();
        }}/>
      </View>;
    })}</View>
  </View>;
  return { picker, selection, key };
}

function ChoiceRow({ option, score, selected, recommended, tied, disabled, colors, ko, onPress }: {
  option: ChoiceOption; score?: number; selected: boolean; recommended: boolean; tied: boolean; disabled: boolean; colors: Colors; ko: boolean; onPress: () => void;
}) {
  const styles = formStyle(colors), ink = styles.choiceText(selected).color;
  const recommendation = recommended ? ko ? tied ? "공동 1위" : "추천" : tied ? "Joint first" : "Recommended" : "";
  const scoreText = score === undefined ? "" : score.toFixed(2) + " / 5";
  return <Pressable accessibilityRole="radio" accessibilityLabel={[option.title + ". " + option.detail, recommendation, scoreText].filter(Boolean).join(" ")}
    accessibilityState={{ checked: selected, disabled }} aria-checked={selected} disabled={disabled} onPress={onPress}
    style={({ pressed }) => [controlBox, styles.choice(selected), { flexDirection: "row", alignItems: "flex-start", gap: 8, opacity: disabled ? 0.6 : pressed ? 0.8 : 1 }]}>
    <View accessible={false} style={{ width: 20, height: 20, marginTop: 1, borderRadius: 10, borderWidth: 1.5, borderColor: selected ? ink : colors.foregroundMuted, alignItems: "center", justifyContent: "center" }}>
      {selected ? <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: ink }}/> : null}
    </View>
    <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
      <View style={row}><Text selectable style={[styles.choiceText(selected), { flexShrink: 1, fontWeight: "700" }]}>{option.title}</Text>
        {recommendation ? <Text selectable style={[styles.choiceText(selected), { fontSize: 12, fontWeight: "700" }]}>{recommendation}</Text> : null}
        {scoreText ? <Text selectable style={[styles.choiceText(selected), numeric, { marginLeft: "auto" }]}>{scoreText}</Text> : null}
      </View>
      <Text selectable style={[caption(colors), { color: selected && colors.styleId === "soft" ? colors.accentForeground : colors.foregroundMuted }]}>{option.detail}</Text>
      {score !== undefined ? <View accessible={false} style={{ height: 5, marginTop: 3, borderRadius: 3, backgroundColor: colors.surface2, overflow: "hidden" }}>
        <View style={{ height: 5, borderRadius: 3, backgroundColor: selected && colors.styleId === "soft" ? colors.accentForeground : seriesColor(colors, 0), width: `${score * 20}%` }}/>
      </View> : null}
    </View>
  </Pressable>;
}

export function DecisionControl(props: Props) {
  const { component, components } = props;
  const fields = props.group?.fields ?? (component.props.fields ?? []) as string[];
  const fieldDefinitions = fields.map(id => {
    const field = components.get(id);
    if (!field) return [id, null];
    const { value, ...definition } = field.props;
    return [id, field.type, field.binding, definition];
  });
  const definition = JSON.stringify([component.id, component.type, component.props.prompts, component.props.label, component.props.topic, component.props.options, component.props.criteria, component.props.basis, component.props.recommendedId, component.props.fields, component.props.fallback, fieldDefinitions]);
  return <Decision key={definition + JSON.stringify(props.group)} {...props}/>;
}

function QuickQuestion({ prompt, context, busy, onSubmit }: {
  prompt: string; context: Context; busy: boolean; onSubmit: (destination: Destination) => Promise<boolean>;
}) {
  const {destination, picker, doneLabel} = useDeliveryPicker(context, busy);
  const [sent, setSent] = useState<Destination>();
  const done = destination && sent === destination;
  return <View style={row}>
    <Action label={prompt} colors={context.colors} disabled={busy || !destination || done}
      onPress={() => { if(destination) void onSubmit(destination).then(ok => { if(ok) setSent(destination); }); }}/>
    {done ? <Text selectable accessibilityLiveRegion="polite" style={caption(context.colors)}>{doneLabel}</Text> : null}
    {picker}
  </View>;
}

function Decision({ component, context, components, group, inputs }: Props) {
  const { colors } = context, ko = context.ko === true;
  const t = (en: string, korean: string) => ko ? korean : en;
  const weighted = component.type === "WeightedChoice", quick = component.type === "QuickQuestions", button = component.type === "Button";
  const options = (Array.isArray(component.props.options) ? component.props.options : []) as ChoiceOption[];
  const criteria = (Array.isArray(component.props.criteria) ? component.props.criteria : []) as Criterion[];
  const prompts = (Array.isArray(component.props.prompts) ? component.props.prompts : []) as string[];
  const defaults = Object.fromEntries(criteria.map(criterion => [criterion.id, criterion.weight ?? 1]));
  const initial=context.selections?.[component.id];
  const [weights, setWeights] = useState<Record<string, number>>(initial?.weights??defaults);
  const [selected, setSelected] = useState(initial?.optionId??"");
  const [tab, setTab] = useState("options"), [expanded, setExpanded] = useState(false);
  const [sending, setSending] = useState(false), [sent, setSent] = useState("");
  const [error, setError] = useState("");
  const locked = useRef(false), completed = useRef("");
  const latest = useRef({ context, components }); latest.current = { context, components };
  const fields = group?.fields ?? (component.props.fields ?? []) as string[];
  const included = fields.map(id => components.get(id));
  let lines: string[] = [], invalidFields = false;
  try { lines = fieldLines(fields, components); }
  catch {
    invalidFields = true;
    lines = fields.map(id => {
      const field = components.get(id);
      return field ? text(field.props.label) + t(": input unavailable", ": 입력을 확인하세요") : t("Missing input: ", "없는 입력: ") + id;
    });
  }
  const dirtyFields = fields.some(id => context.dirtyIds?.has(id));
  const includedSignature = JSON.stringify(included.map(field => field ? [field.id, field.type, field.props] : null));
  const {destination:delivery, picker, doneLabel} = useDeliveryPicker(context, sending);
  const [showInputs,setShowInputs] = useState(false);
  const disabled = context.pending || sending;
  const followUps = useFollowUps(group?.questions, context, disabled, () => setError(""));
  const blocked = disabled || !delivery || invalidFields || dirtyFields;
  const styles = formStyle(colors), tabs = tabStyle(colors);
  const ranking = weighted ? rankChoices(options, criteria, weights) : { scores: [], leaders: text(component.props.recommendedId) ? [text(component.props.recommendedId)] : [] };
  const leaders = ranking.leaders;
  const selectedOption = options.find(option => option.id === selected);
  const request = (selection?: Submission, destination = delivery) => JSON.stringify([selection ?? null, destination, context.preview, includedSignature]);
  const selection: Submission | undefined = button ? followUps.selection : { optionId: selected, ...(weighted ? { weights } : {}), ...followUps.selection };
  const selectionKey = request(selection);
  const actionLabel = context.preview ? t("Preview delivery", "전달 미리보기") : delivery === "composer" ? t("Add to message", "입력창에 추가") : t("Send selection", "선택 전달");

  async function submit(selection?: Submission, destination = delivery) {
    const key = request(selection, destination);
    if (!destination || blocked || locked.current || completed.current === key) return false;
    // Recheck the displayed values before delivery.
    const current = latest.current;
    try { fieldLines(fields, current.components); } catch { return false; }
    if (fields.some(id => current.context.dirtyIds?.has(id))) return false;
    locked.current = true; setSending(true); setError("");
    try {
      const ok = await current.context.submit(group?.button?.id ?? component.id, selection, destination);
      if (ok) { completed.current = key; setSent(key); }
      else setError(t("Delivery did not complete. Your selection is kept. Check the conversation before retrying if delivery is uncertain.", "전달이 완료되지 않았습니다. 선택은 유지됩니다. 전달 여부가 불확실하면 대화를 확인한 뒤 다시 시도하세요."));
      return ok;
    } catch {
      setError(t("Delivery could not be confirmed. Check the conversation before retrying.", "전달 여부를 확인할 수 없습니다. 다시 시도하기 전에 대화를 확인하세요."));
      return false;
    } finally { locked.current = false; setSending(false); }
  }

  const notices = <>
    {fields.length && !context.input ? <View style={{...inset(colors),paddingVertical:showInputs?6:0,gap:6}}>
      <Pressable accessibilityRole="button" accessibilityState={{expanded:showInputs}} onPress={()=>setShowInputs(!showInputs)}
        style={{...controlBox,justifyContent:"center"}}>
        <Text style={body(colors)}>{showInputs?"▾  ":"▸  "}{ko?"전달할 입력 "+fields.length+"개":"Included inputs ("+fields.length+")"}</Text>
      </Pressable>
      {showInputs ? lines.map((line, index) => {
        const field = included[index], value = field?.props.value;
        const display = typeof value === "boolean" ? value ? t("Yes","예") : t("No","아니요")
          : value === "" || Array.isArray(value) && !value.length ? t("Not provided","미입력") : undefined;
        return <Text selectable key={fields[index]} style={body(colors)}>{display && !invalidFields ? text(field?.props.label)+": "+display : line}</Text>;
      }) : null}
      {invalidFields ? <Text selectable accessibilityRole="alert" style={{ ...caption(colors), color: colors.statusDanger }}>{t("An included input is invalid or unavailable.", "함께 전달할 입력이 올바르지 않거나 없습니다.")}</Text> : null}
      {dirtyFields ? <Text selectable accessibilityRole="alert" style={{ ...caption(colors), color: colors.statusWarning }}>{t("Check the input or wait for changes to finish.", "입력을 확인하거나 변경이 끝날 때까지 기다리세요.")}</Text> : null}
    </View> : null}
    {error ? <Text selectable accessibilityRole="alert" style={{ ...caption(colors), color: colors.statusDanger }}>{error}</Text> : null}
  </>;

  if (quick) return prompts.length ? <View style={{gap:6}}>
    <Text selectable style={heading(colors)}>{t("Follow-up questions", "후속 질문")}</Text>
    {prompts.map((prompt,promptIndex) => <QuickQuestion key={promptIndex} prompt={prompt} context={context} busy={blocked}
      onSubmit={destination => submit({promptIndex}, destination)}/>)}
    {error ? <Text selectable accessibilityRole="alert" style={{ ...caption(colors), color: colors.statusDanger }}>{error}</Text> : null}
  </View> : null;

  const done = sent === selectionKey;
  const customLabel = button ? text(component.props.label) : text(group?.button?.props.label);
  const label = customLabel || (followUps.selection && !context.preview && delivery === "send" ? t("Send together", "한 번에 전달") : actionLabel);
  const footer = <>
    {followUps.picker}
    {inputs}
    {notices}
    <View style={row}>
      <Action label={sending ? t("Delivering…", "전달 중…") : done && !customLabel ? doneLabel : label} colors={colors} primary style={styles.button} textStyle={styles.buttonText}
        disabled={blocked || (!button && !selectedOption) || done} onPress={() => { void submit(selection); }}/>
      {picker}
    </View>
    {done && customLabel ? <Text selectable accessibilityLiveRegion="polite" style={caption(colors)}>{doneLabel}</Text> : null}
  </>;
  if (button) return <View style={controlStack}>{footer}</View>;

  const choose = (id: string) => {
    if(disabled)return;
    setSelected(id);
    context.select?.(component.id,{optionId:id});
    setError("");
  };
  function changeWeights(next: Record<string,number>) {
    if(disabled)return;
    setWeights(next);
    context.select?.(component.id,{weights:next});
    setError("");
  }
  const comparing = weighted && tab === "comparison";
  return <View style={controlStack}>
    <View style={[row, { justifyContent: "space-between" }]}>
      <Text selectable style={[heading(colors), { flexShrink: 1 }]}>{text(component.props.topic)}</Text>
      {weighted ? <Text selectable accessibilityLiveRegion="polite" style={[caption(colors), { flexShrink: 1 }]}>{leaders.length
        ? (leaders.length > 1 ? t("Joint first: ", "공동 1위: ") : t("Recommended: ", "추천: ")) + options.filter(option => leaders.includes(option.id)).map(option => option.title).join(", ")
        : t("Set an importance above zero to compare scores. You can still choose manually.", "점수를 비교하려면 중요도를 1 이상으로 설정하세요. 직접 선택할 수 있습니다.")}</Text> : null}
    </View>
    {component.props.fallback ? <Text selectable style={{ ...caption(colors), color: colors.statusWarning }}>{t("Scores or their basis are incomplete. Compare the descriptions without a ranking.", "점수나 평가 근거가 부족합니다. 순위 없이 설명을 비교하세요.")}</Text> : null}
    {weighted ? <View accessibilityRole="tablist" accessibilityLabel={text(component.props.topic)} style={[tabs.list, { flexWrap: "wrap" }]}>
      {[["options", t("Options", "선택지")], ["comparison", t("Compare criteria", "기준별 비교")]].map(([id, label]) => <Pressable key={id} accessibilityRole="tab" aria-selected={tab === id} accessibilityState={{ selected: tab === id }} onPress={() => setTab(id)} style={({ pressed }) => [controlBox, tabs.item, { flexGrow: 1, minWidth: 0 }, tab === id && tabs.selected, pressed && { opacity: 0.8 }]}>
        <Text style={{ color: tab === id ? tabs.selectedText : colors.foregroundMuted, fontWeight: "600", fontSize: 13 }}>{label}</Text>
      </Pressable>)}
    </View> : null}
    {comparing ? <View style={{ gap: 8 }}>
      <View style={row}>
        <Text selectable style={[heading(colors), { flexGrow: 1 }]}>{t("Importance", "중요도")} <Text style={caption(colors)}>0–5</Text></Text>
        <Pressable accessibilityRole="button" accessibilityState={{ expanded }} onPress={() => setExpanded(!expanded)} style={{ ...controlBox, justifyContent: "center" }}><Text style={caption(colors)}>{expanded ? "− " : "+ "}{t("Raw scores and basis", "원점수와 평가 근거")}</Text></Pressable>
        <Action label={t("Defaults", "기본값")} colors={colors} disabled={disabled} onPress={() => changeWeights(defaults)}/>
      </View>
      <View style={[row, { gap: 18, alignItems: "flex-end" }]}>{criteria.map(criterion => {
        const value = weights[criterion.id] ?? criterion.weight ?? 1;
        const update = (next: number) => changeWeights({...weights,[criterion.id]:next});
        return <View key={criterion.id} style={{ flexGrow: 1, flexShrink: 1, flexBasis: criteria.length === 3 ? 240 : 280, minWidth: 0, gap: 4 }}>
          <View style={[row, { justifyContent: "space-between" }]}><Text selectable style={[body(colors), { flex: 1 }]}>{criterion.title}</Text><Text selectable style={[body(colors), numeric]}>{value} / 5</Text></View>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <Action label="−" accessibilityLabel={t("Decrease importance: ", "중요도 낮추기: ") + criterion.title} colors={colors} disabled={disabled || value <= 0} onPress={() => update(Math.max(0, value - 1))}/>
            <DragArea accessibilityRole="adjustable" accessibilityLabel={criterion.title + t(" importance", " 중요도")} accessibilityValue={{ min: 0, max: 5, now: value }} accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
              onAccessibilityAction={event => update(Math.max(0, Math.min(5, value + (event.nativeEvent.actionName === "increment" ? 1 : -1))))} disabled={disabled}
              onPreview={({ x }) => update(sliderValue(x, 5))} onCommit={({ x }) => update(sliderValue(x, 5))} style={{ flex: 1, minHeight: controlBox.minHeight, justifyContent: "center" }}>
              <View style={{ height: 6, borderRadius: 3, backgroundColor: colors.surface2 }}><View style={{ height: 6, borderRadius: 3, backgroundColor: seriesColor(colors, 0), width: `${value * 20}%` }}/><View style={{ position: "absolute", left: `${value * 20}%`, marginLeft: -8, top: -5, width: 16, height: 16, borderRadius: 8, backgroundColor: seriesColor(colors, 0) }}/></View>
            </DragArea>
            <Action label="+" accessibilityLabel={t("Increase importance: ", "중요도 높이기: ") + criterion.title} colors={colors} disabled={disabled || value >= 5} onPress={() => update(Math.min(5, value + 1))}/>
          </View>
        </View>;
      })}</View>
      {expanded ? <View style={{ ...inset(colors), gap: 8 }}>
        <Text selectable style={caption(colors)}>{text(component.props.basis)}</Text>
        <Text selectable style={caption(colors)}>{t("Higher scores are better. Each score is multiplied by its importance; the sum is divided by total importance.", "높은 점수가 유리합니다. 각 점수에 중요도를 곱해 더한 뒤 중요도 합으로 나눕니다.")}</Text>
        {options.map(option => <View key={option.id} style={{ gap: 3 }}><Text selectable style={body(colors)}>{option.title}</Text>{criteria.map(criterion => <Text selectable key={criterion.id} style={caption(colors)}>{criterion.title}: {option.scores?.[criterion.id]} / 5</Text>)}</View>)}
      </View> : null}
    </View> : null}
    <View accessibilityRole="radiogroup" accessibilityLabel={text(component.props.topic)} style={{ gap: 8 }}>
      {options.map((option,index) => <ChoiceRow key={option.id} option={option} colors={colors} ko={ko} score={comparing ? ranking.scores[index] : undefined}
        selected={selected === option.id} recommended={leaders.includes(option.id)} tied={leaders.length > 1} disabled={disabled} onPress={() => choose(option.id)}/>)}
    </View>
    {selectedOption ? <Text selectable accessibilityLiveRegion="polite" style={body(colors)}>{t("My selection: ", "내 선택: ") + selectedOption.title}</Text> : null}
    {footer}
  </View>;
}
