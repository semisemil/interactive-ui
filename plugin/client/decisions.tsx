import { plainText } from "../shared/markdown";
import { DisplayText } from "./display-text";
import { memo, useMemo, useRef, useState, type ReactNode } from "react";
import { Text, View } from "react-native";
import type { RenderNode } from "../shared/answer-tree";
import type { Submission } from "../shared/surface";
import { isWeighted, isFollowUp, fieldLines, rankChoices, selectionDefinition, type ChoiceOption, type Criterion, type SubmissionGroup } from "../shared/choices";
import type { Destination } from "./form-delivery";
import { useDeliveryStatus } from "./delivery-status";
import { useDeliveryPicker } from "./delivery-picker";
import type { BatchAction } from "./batch-state";
import { useQuestionSelections } from "./surface-submissions";
import type { Context } from "./surface-context";
import { BatchActionFooter } from "./batch-submit";
import { body, caption, heading, numeric, row, sizeStep, type Colors } from "./design";
import { ChoiceControl, ChoiceIndicator, ValueTrack } from "./field-controls";
import { DragArea } from "./drag-area";
import { sliderValue } from "./drag-math";
import { MotionDisclosure, MotionFill, MotionPressable } from "./motion";
import { formStyle } from "./form-styles";
import { Action, Title, WindowCaption, controlBoxFor, controlStackFor, MotionTabs } from "./presentation";

type Props = {
  component: RenderNode;
  context: Context;
  actionColors: Colors;
  components: ReadonlyMap<string, RenderNode>;
  group?: SubmissionGroup;
  inputs?: ReactNode[];
  bundled?: boolean;
  externalBatch?: boolean;
  batchAction?: BatchAction;
};
const noFields:string[]=[];
const noOptions:ChoiceOption[]=[];
const noCriteria:Criterion[]=[];
const text = (value: unknown) => typeof value === "string" ? value : "";

export function useFollowUps(questions: RenderNode | undefined, context: Context, disabled: boolean, onChange: () => void) {
  const { ko } = context;
  const colors = questions && context.colorsFor ? context.colorsFor(questions.tag) : context.colors;
  const prompts = questions?.props.prompts as string[] | undefined;
  const key = selectionDefinition(questions);
  const initial = questions ? context.selections?.[questions.id]?.promptIndices : undefined;
  const [state, setState] = useState(() => ({ key, indices: initial ?? [] }));
  if (!context.select && state.key !== key) setState({key, indices: []});
  const indices = context.select ? initial ?? [] : state.key === key ? state.indices : [];
  const selection = indices.length ? { promptIndices: indices } : undefined;
  const picker = prompts && <View style={{ gap: 8 }}>
    <View style={row}>
      <DisplayText selectable style={heading(colors)}>{ko ? "함께 물어볼 질문" : "Ask with this reply"}</DisplayText>
      <DisplayText selectable accessibilityLiveRegion="polite" style={caption(colors)}>{indices.length
        ? ko ? indices.length + "개 선택" : indices.length + " selected"
        : ko ? "선택 사항, 여러 개 선택 가능" : "Optional, select any"}</DisplayText>
    </View>
    <View style={[row, {alignItems:"flex-start"}]}>{prompts.map((prompt,index) => {
      const checked = indices.includes(index);
      return <View key={index} style={{ maxWidth:"100%", ...(colors.narrow ? {width:"100%"} : {}) }}>
        <ChoiceControl label={prompt} accessibilityLabel={prompt} colors={colors} multiple selected={checked} disabled={disabled} onPress={() => {
          const next=checked ? indices.filter(i => i !== index) : [...indices,index].sort((a,b) => a-b);
          if (questions && context.select) context.select(questions.id,{promptIndices:next});
          else setState({ key, indices: next });
          onChange();
        }}/>
      </View>;
    })}</View>
  </View>;
  return { picker, selection, key };
}

const ChoiceRow = memo(function ChoiceRow({ id, title, detail, index, score, selected, recommended, tied, disabled, colors, ko, onPress }: {
  id: string; title: string; detail: string; index: number; score?: number; selected: boolean; recommended: boolean; tied: boolean; disabled: boolean; colors: Colors; ko: boolean; onPress: (id:string) => void;
}) {
  const styles = formStyle(colors);
  const titleStyle = styles.choiceText(selected);
  const recommendation = recommended ? ko ? tied ? "공동 1위" : "추천" : tied ? "Joint first" : "Recommended" : "";
  const scoreText = score === undefined ? "" : score.toFixed(2) + " / 5";
  return <MotionPressable accessibilityRole="radio" accessibilityLabel={[plainText(title) + ". " + plainText(detail), recommendation, scoreText].filter(Boolean).join(" ")}
    accessibilityState={{ checked: selected, disabled }} aria-checked={selected} disabled={disabled} onPress={()=>onPress(id)}
    style={[controlBoxFor(colors), styles.choice(selected,index), {flexDirection:"row",alignItems:"flex-start",gap:sizeStep(colors,8,10,12)}]}>
    {colors.styleId==="ledger" ? <DisplayText style={[styles.detailText,numeric,{lineHeight:titleStyle.lineHeight}]}>{String(index+1).padStart(2,"0")}</DisplayText> : null}
    {colors.styleId!=="glass" && <ChoiceIndicator styles={styles} selected={selected} lineHeight={Number(titleStyle.lineHeight)}/>}
    <View style={{flex:1,minWidth:0,gap:5}}>
      <View style={[row,{rowGap:4}]}>
        <DisplayText selectable style={[titleStyle,{flexShrink:1},disabled && !selected && styles.disabledText]}>{title}</DisplayText>
        {recommendation ? <View style={styles.badge}>
          {styles.badgeDot ? <View style={{width:5,height:5,borderRadius:3,backgroundColor:colors.accentSecondary??styles.ink}}/> : null}
          <DisplayText selectable style={styles.badgeText}>{recommendation}</DisplayText>
        </View> : null}
        {scoreText ? <DisplayText selectable style={[styles.chipText(true),numeric,{marginLeft:"auto"}]}>{scoreText}</DisplayText> : null}
      </View>
      <DisplayText selectable style={styles.detailText}>{detail}</DisplayText>
      {score !== undefined ? <View accessible={false} style={[styles.track,{marginTop:4,overflow:"hidden"}]}>
        <MotionFill percent={score*20} style={{...styles.track,backgroundColor:styles.ink}}/>
      </View> : null}
    </View>
    {colors.styleId==="glass" && <ChoiceIndicator styles={styles} selected={selected} lineHeight={Number(titleStyle.lineHeight)}/>}
  </MotionPressable>;
});

export function DecisionControl(props: Props) {
  return props.context.select ? <DefinedDecision {...props}/> : <StandaloneDecision {...props}/>;
}

// Keep standalone picks above the keyed presentation, using the same
// definition and seed validation as the surface's batch controls.
function StandaloneDecision(props: Props) {
  const {valid, select} = useQuestionSelections(props.components, props.context.selections);
  return <DefinedDecision {...props} context={{...props.context, selections:valid.selections, select}}/>;
}

function DefinedDecision(props: Props) {
  const { component, components } = props;
  const definition = useMemo(()=>{
    const fields = props.group?.fields ?? (component.props.fields ?? noFields) as string[];
    const fieldDefinitions = fields.map(id => {
      const field = components.get(id);
      if (!field) return [id, null];
      const { value, ...definition } = field.props;
      return [id, field.tag, field.binding, definition];
    });
    return JSON.stringify([component.id, component.tag, selectionDefinition(component), component.props.label, component.props.recommendedId,
      component.props.fields, component.props.fallback, fieldDefinitions, props.group?.button?.id, props.group?.fields, props.group?.targets]);
  },[component,components,props.group]);
  return <Decision key={definition} {...props}/>;
}

function QuickQuestion({ prompt, colors, busy, destination, doneLabel, onSubmit }: {
  prompt: string; colors: Colors; busy: boolean; destination?: Destination; doneLabel: string; onSubmit: () => Promise<boolean>;
}) {
  const [sent, setSent] = useState<Destination>();
  const done = destination !== undefined && sent === destination;
  return <View style={row}>
    <Action label={prompt} chip done={done} colors={colors} disabled={busy || !destination || done}
      onPress={() => { if(destination) void onSubmit().then(ok => { if(ok) setSent(destination); }); }}/>
    {done ? <DisplayText selectable accessibilityLiveRegion="polite" style={caption(colors)}>{doneLabel}</DisplayText> : null}
  </View>;
}

function Decision({ component, context, actionColors, components, group, inputs, bundled = false, externalBatch = false, batchAction }: Props) {
  const { colors } = context, ko = context.ko === true;
  const t = (en: string, korean: string) => ko ? korean : en;
  const weighted = isWeighted(component), quick = isFollowUp(component), button = !quick && component.tag === "button";
  const batchTargets = button && group?.targets?.length ? group.targets : undefined;
  const options = (Array.isArray(component.props.options) ? component.props.options : noOptions) as ChoiceOption[];
  const criteria = (Array.isArray(component.props.criteria) ? component.props.criteria : noCriteria) as Criterion[];
  const prompts = (Array.isArray(component.props.prompts) ? component.props.prompts : []) as string[];
  const defaults = useMemo(()=>Object.fromEntries(criteria.map(criterion => [criterion.id,criterion.weight ?? 1])),[criteria]);
  const choice=context.selections?.[component.id];
  const weights = choice?.weights ?? defaults;
  const selected = choice?.optionId ?? "";
  const [tab, setTab] = useState("options"), [expanded, setExpanded] = useState(false);
  const { sending, sent, error, clearError, deliver } = useDeliveryStatus(ko, "single");
  const latest = useRef({ context, components }); latest.current = { context, components };
  const fields = group?.fields ?? (component.props.fields ?? noFields) as string[];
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
  const includedSignature = useMemo(()=>JSON.stringify(fields.map(id => {
    const field = components.get(id);
    return field ? [field.id,field.tag,field.props] : null;
  })),[fields,components]);
  const {destination:delivery, picker, doneLabel, measureRow, actionStyle} = useDeliveryPicker(
    quick ? context : {...context,colors:actionColors}, sending, context.trailingAction, quick ? "chip" : "primary");
  const [showInputs,setShowInputs] = useState(false);
  const disabled = context.pending || sending;
  const followUps = useFollowUps(group?.questions, context, disabled, clearError);
  const blocked = disabled || !delivery || invalidFields || dirtyFields;
  const styles = formStyle(colors), controlBox = controlBoxFor(colors);
  const ranking = useMemo(()=>weighted ? rankChoices(options, criteria, weights) : { scores: [], leaders: text(component.props.recommendedId) ? [text(component.props.recommendedId)] : [] },[weighted,options,criteria,weights,component.props.recommendedId]);
  const leaders = ranking.leaders;
  const selectedOption = options.find(option => option.id === selected);
  const request = (selection?: Submission) => JSON.stringify([selection ?? null, delivery, context.preview, includedSignature]);
  const selection: Submission | undefined = button ? followUps.selection : { optionId: selected, ...(weighted ? { weights } : {}), ...followUps.selection };
  const selectionKey = request(selection);
  const actionLabel = context.preview ? t("Preview delivery", "전달 미리보기") : delivery === "composer" ? t("Add to message", "입력창에 추가") : t("Send selection", "선택 전달");

  async function submit(selection?: Submission) {
    const key = request(selection);
    if (!delivery || blocked) return false;
    // Recheck the displayed values before delivery.
    const current = latest.current;
    try { fieldLines(fields, current.components); } catch { return false; }
    if (fields.some(id => current.context.dirtyIds?.has(id))) return false;
    return deliver(key, () => current.context.submit(group?.button?.id ?? component.id, selection, delivery));
  }

  const notices = <>
    {fields.length && !context.input ? <View style={{...styles.panel,paddingVertical:showInputs?6:0,gap:6}}>
      <MotionPressable accessibilityRole="button" accessibilityState={{expanded:showInputs}} onPress={()=>setShowInputs(!showInputs)}
        style={{...controlBox,justifyContent:"center"}}>
        <DisplayText style={body(colors)}>{showInputs?"▾  ":"▸  "}{ko?"전달할 입력 "+fields.length+"개":"Included inputs ("+fields.length+")"}</DisplayText>
      </MotionPressable>
      {showInputs ? <MotionDisclosure style={{gap:6}}>{lines.map((line, index) => {
        const field = included[index], value = field?.props.value;
        const display = typeof value === "boolean" ? value ? t("Yes","예") : t("No","아니요")
          : value === "" || Array.isArray(value) && !value.length ? t("Not provided","미입력") : undefined;
        return <Text selectable key={fields[index]} style={body(colors)}>{display && !invalidFields ? plainText(text(field?.props.label))+": "+display : line}</Text>;
      })}</MotionDisclosure> : null}
      {invalidFields ? <DisplayText selectable accessibilityRole="alert" style={{ ...caption(colors), color: colors.statusDanger }}>{t("An included input is invalid or unavailable.", "함께 전달할 입력이 올바르지 않거나 없습니다.")}</DisplayText> : null}
      {dirtyFields ? <DisplayText selectable accessibilityRole="alert" style={{ ...caption(colors), color: colors.statusWarning }}>{t("Check the input or wait for changes to finish.", "입력을 확인하거나 변경이 끝날 때까지 기다리세요.")}</DisplayText> : null}
    </View> : null}
    {error ? <Text selectable accessibilityRole="alert" style={{ ...caption(colors), color: colors.statusDanger }}>{error}</Text> : null}
  </>;

  const choose = useMemo(() => (id: string) => {
    if(disabled)return;
    const optionId = selected === id ? undefined : id;
    latest.current.context.select?.(component.id,{optionId});
    clearError();
  },[disabled,component.id,selected]);

  if (quick) {
    if (!prompts.length) return null;
    const title = t("Follow-up questions", "후속 질문");
    return <View style={{gap:6}}>
      {colors.windowCaption ? <WindowCaption colors={colors} title={title}>{picker}</WindowCaption> :
        <View style={row} onLayout={measureRow}>
          <DisplayText selectable style={heading(colors)}>{title}</DisplayText>
          {picker}
        </View>}
      {prompts.map((prompt,promptIndex) => <QuickQuestion key={promptIndex} prompt={prompt} colors={colors}
        destination={delivery} doneLabel={doneLabel} busy={blocked} onSubmit={() => submit({promptIndex})}/>)}
      {error ? <Text selectable accessibilityRole="alert" style={{ ...caption(colors), color: colors.statusDanger }}>{error}</Text> : null}
    </View>;
  }

  if (batchTargets) {
    if (externalBatch) {
      if (!followUps.picker && !inputs?.length && !fields.length) return null;
      return <View style={controlStackFor(colors)}>{followUps.picker}{inputs}{notices}</View>;
    }
    return <View style={controlStackFor(colors)}>
      {batchAction && <BatchActionFooter {...batchAction} context={context} customLabel={text(component.props.label)}
        followUps={followUps.picker} inputs={inputs}/>}
    </View>;
  }

  const done = sent === selectionKey;
  const customLabel = button ? text(component.props.label) : text(group?.button?.props.label);
  const label = customLabel || (followUps.selection && !context.preview && delivery === "send" ? t("Send together", "한 번에 전달") : actionLabel);
  const footer = <>
    {followUps.picker}
    {inputs}
    {notices}
    {!bundled ? <>
      <View style={formStyle(actionColors).footer} onLayout={measureRow}>
        <Action label={sending ? t("Delivering…", "전달 중…") : done && !customLabel ? doneLabel : label} colors={actionColors} style={actionStyle} primary busy={sending} done={done}
          disabled={blocked || (!button && !selectedOption) || done} onPress={() => { void submit(selection); }}/>
        {picker}
      </View>
      {done && customLabel ? <DisplayText selectable accessibilityLiveRegion="polite" style={caption(actionColors)}>{doneLabel}</DisplayText> : null}
    </> : null}
  </>;
  if (button) return <View style={controlStackFor(colors)}>{footer}</View>;

  function changeWeights(next: Record<string,number>) {
    if(disabled)return;
    context.select?.(component.id,{weights:next});
    clearError();
  }
  const tabLabels = [t("Options","선택지"),t("Compare criteria","기준별 비교")];
  const comparing = weighted && tab === "comparison";
  return <View style={controlStackFor(colors)}>
    <Title colors={colors} value={component.props.topic} trailing={bundled ? context.trailingAction : undefined}/>
    {weighted ? <DisplayText selectable accessibilityLiveRegion="polite" style={[caption(colors), { flexShrink: 1 }]}>{leaders.length
        ? (leaders.length > 1 ? t("Joint first: ", "공동 1위: ") : t("Recommended: ", "추천: ")) + options.filter(option => leaders.includes(option.id)).map(option => option.title).join(", ")
        : t("Set an importance above zero to compare scores. You can still choose manually.", "점수를 비교하려면 중요도를 1 이상으로 설정하세요. 직접 선택할 수 있습니다.")}</DisplayText> : null}
    {component.props.fallback ? <DisplayText selectable style={{ ...caption(colors), color: colors.statusWarning }}>{t("Scores or their basis are incomplete. Compare the descriptions without a ranking.", "점수나 평가 근거가 부족합니다. 순위 없이 설명을 비교하세요.")}</DisplayText> : null}
    {weighted ? <MotionTabs title={text(component.props.topic)} colors={colors} labels={tabLabels}
      active={tabLabels[comparing?1:0]} onSelect={label=>setTab(label===tabLabels[0]?"options":"comparison")}/> : null}
    {comparing ? <MotionDisclosure style={{ gap: 8 }}>
      <View style={row}>
        <DisplayText selectable style={[heading(colors), { flexGrow: 1 }]}>{t("Importance", "중요도")} <DisplayText style={caption(colors)}>0–5</DisplayText></DisplayText>
        <MotionPressable accessibilityRole="button" accessibilityState={{ expanded }} onPress={() => setExpanded(!expanded)} style={[controlBox,styles.chip(expanded),{justifyContent:"center"}]}><DisplayText style={styles.chipText(expanded)}>{expanded ? "− " : "+ "}{t("Raw scores and basis", "원점수와 평가 근거")}</DisplayText></MotionPressable>
        <Action label={t("Defaults", "기본값")} colors={colors} disabled={disabled} onPress={() => changeWeights(defaults)}/>
      </View>
      <View style={[row, { gap: 18, alignItems: "flex-end" }]}>{criteria.map(criterion => {
        const value = weights[criterion.id] ?? criterion.weight ?? 1;
        const update = (next: number) => changeWeights({...weights,[criterion.id]:next});
        return <View key={criterion.id} style={[styles.panel,{flexGrow:1,flexShrink:1,flexBasis:criteria.length===3?240:280,minWidth:0,gap:6}]}>
          <View style={[row, { justifyContent: "space-between" }]}><DisplayText selectable style={[styles.label,{flex:1}]}>{criterion.title}</DisplayText><DisplayText selectable style={[body(colors), numeric]}>{value} / 5</DisplayText></View>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <Action label="−" accessibilityLabel={t("Decrease importance: ", "중요도 낮추기: ") + criterion.title} colors={colors} disabled={disabled || value <= 0} onPress={() => update(Math.max(0, value - 1))}/>
            <DragArea accessibilityRole="adjustable" accessibilityLabel={plainText(criterion.title) + t(" importance", " 중요도")} accessibilityValue={{ min: 0, max: 5, now: value }} accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
              onAccessibilityAction={event => update(Math.max(0, Math.min(5, value + (event.nativeEvent.actionName === "increment" ? 1 : -1))))} disabled={disabled}
              onPreview={({ x }) => update(sliderValue(x, 5))} onCommit={({ x }) => update(sliderValue(x, 5))} style={{ flex: 1, minHeight: controlBox.minHeight, justifyContent: "center" }}>
              <ValueTrack colors={colors} ratio={value/5} disabled={disabled}/>
            </DragArea>
            <Action label="+" accessibilityLabel={t("Increase importance: ", "중요도 높이기: ") + criterion.title} colors={colors} disabled={disabled || value >= 5} onPress={() => update(Math.min(5, value + 1))}/>
          </View>
        </View>;
      })}</View>
      {expanded ? <MotionDisclosure style={{ ...styles.panel, gap: 8 }}>
        <DisplayText selectable style={caption(colors)}>{text(component.props.basis)}</DisplayText>
        <DisplayText selectable style={caption(colors)}>{t("Higher scores are better. Each score is multiplied by its importance; the sum is divided by total importance.", "높은 점수가 유리합니다. 각 점수에 중요도를 곱해 더한 뒤 중요도 합으로 나눕니다.")}</DisplayText>
        {options.map(option => <View key={option.id} style={{gap:4,borderTopWidth:1,borderColor:colors.border,paddingTop:8}}><DisplayText selectable style={styles.label}>{option.title}</DisplayText>{criteria.map(criterion => <DisplayText selectable key={criterion.id} style={caption(colors)}>{criterion.title}: {option.scores?.[criterion.id]} / 5</DisplayText>)}</View>)}
      </MotionDisclosure> : null}
    </MotionDisclosure> : null}
    <View accessibilityRole="radiogroup" accessibilityLabel={plainText(text(component.props.topic))} style={styles.list}>
      {options.map((option,index) => <ChoiceRow index={index} key={option.id} id={option.id} title={option.title} detail={option.detail} colors={colors} ko={ko} score={comparing ? ranking.scores[index] : undefined}
        selected={selected === option.id} recommended={leaders.includes(option.id)} tied={leaders.length > 1} disabled={disabled} onPress={choose}/>)}
    </View>
    {selectedOption ? <DisplayText selectable accessibilityLiveRegion="polite" style={[caption(colors),{fontSize:12,fontWeight:"500"}]}>✓  {t("My selection: ", "내 선택: ") + selectedOption.title}</DisplayText> : null}
    {footer}
  </View>;
}
