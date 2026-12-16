import { usePluginPreferences } from "./appearance-settings";
import { resolveComponentSize,withComponentSize,type ComponentSizes,resolveComponentTheme,themeColors,themeIds,type AccentSetting,type SecondaryAccentSetting,type ComponentThemes,type ThemeId } from "./theme";
import { memo, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Platform, Pressable, ScrollView, Text, TextInput, View, type ViewStyle, type TextStyle } from "react-native";
import { operationId, record } from "./surface-controller";
import type { EditInput, Json, Submission, SurfaceView } from "../shared/surface";
import { isDesktop, desktopPanel, hasMaterial, metricFinish, materialFill, materialPanel, materialSection, materialInset, body, border, card, controlRadius, section, sectionTitle, caption, displayNumber, displayValue, divider, headerBand, heading, input, inset, numeric, row, seriesColor, sizeStep, type Colors } from "./design";
import { MotionPressable, MotionDisclosure, MotionFill } from "./motion";
import { WindowCaption, controlBoxFor, controlStackFor, HeaderRow, useMobileLayout, ProgressTrack, StatusPill } from "./presentation";
import { DragArea } from "./drag-area";
import { sliderValue } from "./drag-math";
import { barStyle } from "./data-styles";
import { barDomain } from "./chart-domain";
import { bareControls, estimateTextWidth, spreadWidths, groupSiblings } from "./responsive";
import { Visual } from "./visuals";
import { HoverTip } from "./hover-tip";
import { ChoiceControl, ChoiceIndicator, FieldControl, ValueTrack } from "./field-controls";
import { CalendarGrid, shiftMonth, useEventSelection } from "./calendar-grid";
import { Diagram } from "./diagram";
import { isIsoDate } from "../shared/date";
import { InputForm, StandaloneInput, Tabs } from "./form-controls";
import type { Destination } from "./form-delivery";
import { useDeliveryPicker } from "./delivery-picker";
import { DecisionControl, useFollowUps } from "./decisions";
import { BatchActionFooter, type SegmentBatchState } from "./batch-submit";
import { BATCH_SUBMIT_ID, evaluateBatch, isDecision, isQuestionItem, submissionLayout, submissionMessage, type BatchSummaryItem } from "../shared/choices";
import { pendingControls } from "../shared/controls";
import { Analytics } from "./analytics";
import { DataQuestion } from "./data-question";
import { HistoryBar, RenderDiagnostic } from "./feedback";
import { formStyle } from "./form-styles";

type Component = SurfaceView["components"][number];
type Edit = Omit<EditInput, "agentId" | "surfaceId" | "operationId" | "expectedRevision">;
export type ViewAnchor = { componentId: string; field?: string };

export type Context = {
  trailingAction?: ReactNode;
  colorsFor?: (type: string) => Colors;
  colors: Colors;
  pending: boolean;
  selections?: SurfaceView["selections"];
  select?: (id:string,selection:Submission)=>void;
  input?: (binding: string, value: Json, valid: boolean) => void;
  change: (edit: Edit) => Promise<boolean>;
  submit: (componentId: string, selection: Submission | undefined, destination: Destination) => Promise<boolean>;
  agentId?: string;
  ask?: (question: string, destination: Destination) => Promise<boolean>;
  dirtyIds?: ReadonlySet<string>;
  navigate?: (direction:"undo"|"redo")=>Promise<boolean>;
  ko?: boolean;
  dirty: (field: string, value: boolean) => void;
  anchor: (anchor: ViewAnchor) => void;
  focusField?: string;
  formDestination?: Destination;
  preview?: boolean;
};

const titleText = (value: Json | undefined) => typeof value === "string" || typeof value === "number" ? String(value) : "";
const numberValue = (value: Json | undefined) => typeof value === "number" && Number.isFinite(value) ? value : 0;
const values = (value: Json | undefined) => Array.isArray(value) ? value : [];

export function Action({ label, colors, onPress, disabled, selected, primary, done, busy, chip, accessibilityLabel, accessibilityRole = "button",style,textStyle }:
  { label: string; colors: Colors; onPress: () => void; disabled?: boolean; selected?: boolean; primary?: boolean; done?: boolean; busy?: boolean; chip?: boolean; accessibilityLabel?: string; accessibilityRole?: "button" | "checkbox";style?:ViewStyle;textStyle?:TextStyle }) {
  const styles = formStyle(colors);
  const controlBox = controlBoxFor(colors);
  const inactive = disabled && !selected && !done;
  const action = primary ? styles.button : (chip || hasMaterial(colors) || isDesktop(colors)) ? styles.chip(Boolean(selected)) : border(colors);
  const labelStyle = primary ? styles.buttonText : chip ? styles.chipText(Boolean(selected)) : {color:colors.foreground};
  const stateText = done ? styles.doneText : inactive ? styles.disabledText : undefined;
  return (
    <MotionPressable disabled={disabled} accessibilityRole={accessibilityRole}
      pressedStyle={isDesktop(colors) ? {...desktopPanel(colors,"selected"), transform:[{translateY:1}]} : undefined}
      aria-checked={accessibilityRole === "checkbox" ? selected : undefined}
      accessibilityLabel={accessibilityLabel ?? label} accessibilityState={{ disabled, busy, selected, checked: accessibilityRole === "checkbox" ? selected : undefined }}
      onPress={onPress} style={[controlBox, {
        minWidth:controlBox.minHeight, maxWidth:"100%", alignItems:"center", justifyContent:"center", paddingHorizontal:sizeStep(colors,8,10,12),
        flexDirection:"row", gap:6, backgroundColor:selected ? colors.accentSoft ?? colors.surface2 : colors.surface0,
      }, action, style, done ? styles.doneButton : inactive ? styles.disabledButton : null ]}>
      {done || (selected && !primary) ? <Text accessible={false} style={[labelStyle,stateText,{fontSize:13,fontWeight:"700"}]}>✓</Text> : null}
      <Text style={[{fontSize:sizeStep(colors,12,13,15),fontWeight:"600",lineHeight:sizeStep(colors,16,18,21),textAlign:"center",flexShrink:1},labelStyle,textStyle,stateText]}>{label}</Text>
      {primary && colors.styleId==="editorial" && !done && !busy ? <Text accessible={false} style={[labelStyle,stateText]}>→</Text> : null}
    </MotionPressable>
  );
}

function Title({ value, colors, trailing }: { value: Json | undefined; colors: Colors; trailing?:ReactNode }) {
  const text = titleText(value);
  if (colors.windowCaption && text) return <WindowCaption colors={colors} title={text} trailing={trailing}/>;
  const label = text ? <Text selectable style={[heading(colors),{flexShrink:1}]}>{text}</Text> : null;
  return trailing ? <HeaderRow trailing={trailing}>{label}</HeaderRow> : label;
}

const nativeInputFloor = Platform.OS === "web" ? undefined : {minHeight:44};

function Caption({ children, colors }: { children: ReactNode; colors: Colors }) {
  return <Text selectable style={caption(colors)}>{children}</Text>;
}

function EditField({ fieldKey, value, label, save, context, componentId, validate, dateInput }: { dateInput?: boolean; fieldKey: string; value: string; label: string; save: (value: string) => Promise<boolean>; context: Context; componentId: string; validate?:(value:string)=>string|undefined }) {
  const [draft, setDraft] = useState(value);
  const initial = useRef(value);
  const dirty = draft !== initial.current;
  const invalid=validate?.(draft);
  const conflict = dirty && value !== initial.current;
  const saveLabel = conflict ? (context.ko?"내 값 유지":"Keep my value") : (context.ko?"저장":"Save");
  const localDirty = useRef(dirty);
  localDirty.current = dirty;
  const dirtyCallback = useRef(context.dirty);
  dirtyCallback.current = context.dirty;
  useEffect(() => {
    if (!localDirty.current) { initial.current = value; setDraft(value); }
  }, [value]);
  useEffect(() => { dirtyCallback.current(fieldKey, dirty); }, [fieldKey, dirty]);
  useEffect(() => () => { dirtyCallback.current(fieldKey, false); }, [fieldKey]);
  return (
    <View style={{gap:8}}>
      {dateInput ? <FieldControl field={{label,type:"date",options:[],required:false,hint:""}} value={draft} colors={context.colors} ko={context.ko} disabled={context.pending}
        autoFocus={context.focusField===fieldKey} onFocus={()=>context.anchor({componentId,field:fieldKey})} onChange={value=>setDraft(String(value))}/> :
      <TextInput accessibilityLabel={label} value={draft} autoFocus={context.focusField === fieldKey}
        editable={!context.pending} onFocus={() => context.anchor({ componentId, field: fieldKey })}
        onChangeText={setDraft} autoCapitalize="none"
        style={[{ ...input(context.colors),borderColor:invalid?context.colors.statusDanger:context.colors.border,minWidth:112 }, nativeInputFloor, { outlineStyle: "none" } as Record<string, unknown>]} />}
      {conflict ? <Text selectable style={{color:context.colors.statusWarning,fontSize:12,lineHeight:17}}>Latest value: {value}. Keep your input or use the latest value.</Text> : null}
      {invalid?<Text selectable style={{color:context.colors.statusDanger,fontSize:12,lineHeight:17}} accessibilityRole="alert">{invalid}</Text>:null}
      {dirty ? <View style={row}>
        <Action label={saveLabel} accessibilityLabel={context.ko?label+" "+saveLabel:saveLabel+(conflict?" for ":" ")+label} colors={context.colors} disabled={context.pending||Boolean(invalid)} primary
          onPress={() => { void save(draft).then(ok => { if (ok) { initial.current = draft; setDraft(draft); context.dirty(fieldKey, false); } }); }} />
        <Action label={conflict ? (context.ko?"최신 값 사용":"Use latest") : (context.ko?"되돌리기":"Reset")} colors={context.colors} disabled={context.pending}
          onPress={() => { initial.current = value; setDraft(value); }} />
      </View> : null}
    </View>
  );
}

function TodoItem({id,label,done,index,colors,disabled,onToggle}: {
  id:string; label:string; done:boolean; index:number; colors:Colors; disabled:boolean; onToggle:(id:string,done:boolean)=>void;
}) {
  const ledger=colors.styleId==="ledger", soft=colors.styleId==="soft";
  const styles = formStyle(colors), itemText = body(colors);
  return <MotionPressable accessibilityRole="checkbox" aria-checked={done} accessibilityState={{checked:done,disabled:disabled}}
      accessibilityLabel={label} disabled={disabled}
      onPress={()=>onToggle(id,!done)}
      style={[row,controlBoxFor(colors),{paddingHorizontal:soft?10:4,gap:sizeStep(colors,8,10,12),alignItems:"flex-start",flexWrap:"nowrap",
        ...(soft?{borderRadius:controlRadius(colors)}:ledger||index?divider(colors):{}),
        backgroundColor:soft?colors.surface0:"transparent"}]}>
      {ledger?<Text style={[caption(colors),numeric,{lineHeight:itemText.lineHeight}]}>{String(index+1).padStart(2,"0")}</Text>:null}
      <ChoiceIndicator styles={styles} selected={done} multiple lineHeight={Number(itemText.lineHeight)}/>
      <Text style={[itemText,{color:done?colors.foregroundMuted:colors.foreground,textDecorationLine:done?"line-through":"none",flex:1}]}>{label}</Text>
    </MotionPressable>;
}
const TodoRow = memo(TodoItem);

function Todo({ component, context }: { component: Component; context: Context }) {
  const { colors } = context;
  const items = values(component.props.items).map(record);
  const editable = component.editable?.includes("items") === true;
  const completed=items.filter(item => item.done === true).length;
  const allDone=items.length>0&&completed===items.length;
  const [pendingIds,setPendingIds] = useState<ReadonlySet<string>>(()=>new Set());
  // Guard a duplicate press synchronously, including before React commits the
  // disabled state. Distinct item edits are serialized by context.change.
  const saving = useRef(pendingIds);
  const latest = useRef(context);
  latest.current = context;
  const toggle = useMemo(() => async (itemId:string, value:boolean) => {
    const current = latest.current;
    if (saving.current.has(itemId) || (current.pending && !saving.current.size)) return;
    saving.current = new Set(saving.current).add(itemId);
    setPendingIds(saving.current);
    try {
      current.anchor({componentId:component.id});
      await current.change({componentId:component.id,prop:"items",itemId,field:"done",value});
    } finally {
      const remaining = new Set(saving.current);
      remaining.delete(itemId);
      saving.current = remaining;
      setPendingIds(remaining);
    }
  }, [component.id]);
  return <View style={controlStackFor(colors)}>
    <HeaderRow trailing={context.trailingAction}><Title value={component.props.title} colors={colors}/><StatusPill colors={colors} label={completed+" / "+items.length} tone="neutral"/></HeaderRow>
    <ProgressTrack colors={colors} value={completed} max={items.length} tone={allDone?"good":"info"}/>
    {!items.length ? <Caption colors={colors}>No items yet. Ask the agent to add tasks.</Caption> : null}
    <View style={{gap:colors.styleId==="soft"?6:0}}>{items.map((item,index)=>{
      const id = titleText(item.id);
      return <TodoRow key={id||index} id={id} label={titleText(item.text)} done={item.done===true} index={index}
        colors={colors} disabled={!editable || pendingIds.has(id) || (context.pending && !pendingIds.size)} onToggle={toggle}/>;
    })}</View>
  </View>;
}

const planStatuses = ["pending", "in-progress", "done"];
const planStatusLabel=(status:string)=>status==="in-progress"?"In progress":status==="done"?"Done":status==="pending"?"Pending":status;
function Plan({ component, context }: { component: Component; context: Context }) {
  const { colors } = context;
  const items = values(component.props.items).map(record);
  const editable = component.editable?.includes("items") === true;
  const [selected,setSelected]=useState(()=>items.find(item=>context.focusField===component.id+":"+titleText(item.id)+":date")?.id);
  const [dirty,setDirty]=useState(false);
  const tiled=colors.styleId==="soft" || hasMaterial(colors);
  const editContext={...context,dirty:(field:string,value:boolean)=>{setDirty(value);context.dirty(field,value);}};
  return <View style={controlStackFor(colors)}>
    <HeaderRow trailing={context.trailingAction}><Title value={component.props.title} colors={colors}/><StatusPill colors={colors} label={items.filter(item=>item.status==="done").length+" / "+items.length} tone="neutral"/></HeaderRow>
    {!items.length ? <Caption colors={colors}>No milestones yet. Ask the agent to add dates.</Caption> : null}
    <View>{items.map((item, index) => {
      const itemId = titleText(item.id);
      const status = titleText(item.status);
      const update = (field: string, value: Json) => context.change({ componentId: component.id, prop: "items", itemId, field, value });
      const expanded=selected===itemId;
      const pillTone=status==="done"?"good":status==="in-progress"?"info":"neutral";
      const pillShape=status==="done"?"check":status==="in-progress"?"active":"ring";
      return <View key={itemId || index} style={{
        ...(tiled?{marginBottom:6}:divider(colors)),
        backgroundColor:expanded?colors.accentSoft:tiled?colors.surface0:"transparent",
        ...(hasMaterial(colors)?materialPanel(colors,expanded):{}),
        borderRadius:expanded||tiled?controlRadius(colors):0,paddingVertical:sizeStep(colors,7,10,14),
        paddingHorizontal:expanded||tiled?10:2,gap:10}}>
        <MotionPressable accessibilityRole="button" accessibilityLabel={"Edit "+titleText(item.text)} accessibilityState={{expanded,disabled:!editable||dirty}} disabled={!editable||dirty}
          onPress={()=>{context.anchor({componentId:component.id});setSelected(previous=>previous===itemId?undefined:itemId);}} style={[row,{justifyContent:"space-between",flexWrap:"nowrap",minHeight:controlBoxFor(colors).minHeight}]}>
          <View style={{flex:1,minWidth:0,gap:3}}><Text style={heading(colors)}>{titleText(item.text)}</Text><Text style={[caption(colors),numeric]}>{titleText(item.date)||"No date"}</Text></View>
          <View style={{flexDirection:"row",alignItems:"center",gap:8,flexShrink:0}}>
            <StatusPill colors={colors} label={planStatusLabel(status)} tone={pillTone} shape={pillShape}/>
            {editable?<View style={{width:20,height:20,alignItems:"center",justifyContent:"center"}}><Text style={{color:colors.foregroundMuted,fontSize:14,lineHeight:16}}>{expanded?"▴":"▾"}</Text></View>:null}
          </View>
        </MotionPressable>
        {expanded&&editable?<MotionDisclosure style={{...divider(colors),paddingTop:10,gap:8}}>
        <Caption colors={colors}>Date (YYYY-MM-DD)</Caption>
        <EditField key={itemId} fieldKey={component.id + ":" + itemId + ":date"} componentId={component.id}
          label={"Date for " + titleText(item.text)} value={titleText(item.date)} validate={date=>!date||isIsoDate(date)?undefined:"Enter a valid date (YYYY-MM-DD)"} save={date => update("date", date)} context={editContext}/>
        <View style={row}>
          {Array.from(new Set([...planStatuses, status].filter(Boolean))).map(next => <Action key={next} label={planStatusLabel(next)} colors={colors}
            selected={next === status} disabled={!editable || context.pending} onPress={() => { context.anchor({componentId:component.id}); void update("status", next); }} />)}
        </View></MotionDisclosure>:null}
      </View>;
    })}</View>
  </View>;
}

function AddItem({component,context,label,create}:{component:Component;context:Context;label:string;create:(text:string)=>Json}) {
  const [text,setText]=useState("");
  const field=component.id+":new-item";
  const dirtyCallback=useRef(context.dirty);dirtyCallback.current=context.dirty;
  useEffect(()=>{dirtyCallback.current(field,text.length>0);},[field,text]);
  useEffect(()=>()=>dirtyCallback.current(field,false),[field]);
  return <View style={row}>
    <TextInput value={text} onChangeText={setText} editable={!context.pending} maxLength={3000} accessibilityLabel={label} placeholder={label} placeholderTextColor={context.colors.foregroundMuted} style={[input(context.colors),nativeInputFloor,{flex:1,minWidth:100}]}/>
    <Action label={context.ko?"＋ 추가":"＋ Add"} colors={context.colors} disabled={context.pending||!text.trim()} onPress={()=>{void context.change({componentId:component.id,prop:"items",value:[...values(component.props.items),create(text.trim())]}).then(ok=>{if(ok)setText("");});}}/>
  </View>;
}

function Kanban({component,context}:{component:Component;context:Context}) {
  const {colors}=context;
  const columns=values(component.props.columns).map(titleText),items=values(component.props.items).map(record);
  const editable=component.editable?.includes("items")===true;
  const [selected,setSelected]=useState<string>();
  const [available,setAvailable]=useState(0);
  const gutter=sizeStep(colors,8,12,16);
  const widths=spreadWidths(columns.map(()=>sizeStep(colors,156,176,204)),available,gutter);
  const [dirty,setDirty]=useState(false);
  const editContext={...context,dirty:(field:string,value:boolean)=>{setDirty(value);context.dirty(field,value);}};
  const item=items.find(row=>row.id===selected);
  const update=(field:string,value:Json)=>item?context.change({componentId:component.id,prop:"items",itemId:titleText(item.id),field,value}):Promise.resolve(false);
  return <View style={controlStackFor(colors)}>
    <Title colors={colors} value={component.props.title} trailing={context.trailingAction}/>
    <Caption colors={colors}>{items.length} cards. Select a card to edit or move it.</Caption>
    <ScrollView horizontal onLayout={event=>setAvailable(event.nativeEvent.layout.width)} showsHorizontalScrollIndicator={widths.reduce((total,width)=>total+width,0)+gutter*Math.max(0,widths.length-1)>available+1}><View style={{flexDirection:"row",gap:gutter}}>{columns.map((status,index)=>{
      const cards=items.filter(row=>row.status===status);
      return <View key={status} style={{...inset(colors),width:widths[index],gap:8}}>
        <View style={[row,{justifyContent:"space-between"}]}><Text selectable style={[heading(colors),{flex:1}]}>{status}</Text><StatusPill colors={colors} label={String(cards.length)}/></View>
        {cards.map(card=><MotionPressable key={titleText(card.id)} accessibilityRole="button" accessibilityState={{selected:selected===card.id,disabled:dirty&&selected!==card.id}} disabled={dirty&&selected!==card.id} accessibilityLabel={titleText(card.text)+", "+status} onPress={()=>{context.anchor({componentId:component.id});setSelected(titleText(card.id));}}
          style={{...border(colors),borderColor:selected===card.id?colors.accentBorder??colors.accent:colors.border,...(hasMaterial(colors)&&selected!==card.id?materialInset(colors):{backgroundColor:selected===card.id?colors.accentSoft??colors.surface2:colors.surface0}),padding:gutter,minHeight:sizeStep(colors,44,52,62),justifyContent:"center"}}><Text style={body(colors)}>{titleText(card.text)}</Text></MotionPressable>)}
        {!cards.length?<Caption colors={colors}>No cards</Caption>:null}
      </View>;
    })}</View></ScrollView>
    {editable?<AddItem component={component} context={context} label="New card title" create={text=>({id:operationId(),text,status:columns[0]})}/>:null}
    {item?<View style={{...inset(colors),gap:8}}>
      <Title colors={colors} value={item.text}/>
      {editable?<EditField key={selected} fieldKey={component.id+":"+selected+":text"} value={titleText(item.text)} label="Card title" save={text=>update("text",text)} context={editContext} componentId={component.id}/>:null}
      <Caption colors={colors}>Move to</Caption><View style={row}>{columns.map(status=><Action key={status} label={status} colors={colors} selected={status===item.status} disabled={!editable||context.pending||status===item.status} onPress={()=>{void update("status",status);}}/>)}</View>
    </View>:null}
  </View>;
}

function Schedule({component,context}:{component:Component;context:Context}) {
  const {colors,ko}=context;
  const events=values(component.props.items).map(record).map(item=>({id:titleText(item.id),date:titleText(item.date),title:titleText(item.text)}));
  const editable=component.editable?.includes("items")===true;
  const mobile=useMobileLayout();
  const initialMonth=titleText(component.props.month);
  const [view,setView]=useState({initialMonth, month:initialMonth});
  const month=view.month;
  function setMonth(month:string) { setView({initialMonth,month}); }
  const {day,selected,pickDay,pickEvent,setDay}=useEventSelection();
  const [editing,setEditing]=useState(false);
  const [dirtyFields,setDirtyFields]=useState<ReadonlySet<string>>(new Set());
  const editContext={...context,dirty:(field:string,value:boolean)=>{
    setDirtyFields(previous=>{
      if(previous.has(field)===value)return previous;
      const next=new Set(previous);
      if(value)next.add(field);else next.delete(field);
      return next;
    });
    context.dirty(field,value);
  }};
  const locked=context.pending||dirtyFields.size>0;
  const item=events.find(event=>event.id===selected);
  // Keep both drafts mounted while a saved date moves the event to another day.
  const visible=day?events.filter(event=>event.date===day || editing && event.id===selected):events;
  function browse(date?:string) {
    setEditing(false);
    pickDay(date);
  }
  function changeMonth(value:string) {
    browse();
    setMonth(value);
  }
  // A pane patch replaces the calendar, not the user's unfinished text fields.
  if(view.initialMonth!==initialMonth) {
    setMonth(initialMonth);
    if(dirtyFields.size) setDay(undefined);
    else browse();
  }
  const update=(field:string,value:Json)=>item?context.change({componentId:component.id,prop:"items",itemId:item.id,field,value}):Promise.resolve(false);
  const count=events.filter(event=>event.date.startsWith(month)).length;
  return <View style={controlStackFor(colors)}>
    <HeaderRow trailing={context.trailingAction}>
      <Title colors={colors} value={component.props.title}/>
      <StatusPill colors={colors} label={ko?"이달 일정 "+count+"개":count+" events this month"} tone="info"/>
    </HeaderRow>
    <View style={[row,{justifyContent:"space-between"}]}>
      <Action colors={colors} label="‹" accessibilityLabel={ko?"이전 달":"Previous month"} disabled={locked||shiftMonth(month,-1)===month} onPress={()=>changeMonth(shiftMonth(month,-1))}/>
      <Text selectable style={heading(colors)}>{month}</Text>
      <Action colors={colors} label="›" accessibilityLabel={ko?"다음 달":"Next month"} disabled={locked||shiftMonth(month,1)===month} onPress={()=>changeMonth(shiftMonth(month,1))}/>
    </View>
    <CalendarGrid month={month} events={events} selected={day} colors={colors} ko={ko} onPick={locked?undefined:browse}/>
    {day?<View style={[row,{justifyContent:"space-between"}]}>
      <Text selectable style={heading(colors)}>{day}</Text>
      <Action colors={colors} label={ko?"전체 일정":"All events"} disabled={locked} onPress={()=>browse()}/>
    </View>:null}
    {visible.map(event=><View key={event.id} style={{gap:8}}>
      <MotionPressable accessibilityRole="button" accessibilityLabel={event.date+" "+event.title} accessibilityState={{selected:event.id===selected,expanded:event.id===selected,disabled:locked}} disabled={locked}
        onPress={()=>{setEditing(false);pickEvent(event.id);setMonth(event.date.slice(0,7));context.anchor({componentId:component.id});}}
        style={[row,controlBoxFor(colors),{...border(colors),borderColor:event.id===selected?colors.accentBorder??colors.accent:colors.border,paddingHorizontal:10,
          ...(hasMaterial(colors)&&event.id!==selected?materialInset(colors):{backgroundColor:event.id===selected?colors.accentSoft??colors.surface2:colors.surface0})}]}>
        {!day||event.date!==day?<Text style={[caption(colors),numeric]}>{mobile&&event.date.slice(0,4)===month.slice(0,4)?event.date.slice(5):event.date}</Text>:null}
        <Text selectable={event.id===selected} numberOfLines={event.id===selected?undefined:mobile?2:1} style={[body(colors),{flex:1}]}>{event.title}</Text>
        <Text style={caption(colors)}>{event.id===selected?"▴":"▾"}</Text>
      </MotionPressable>
      {event.id===selected&&editable?<View style={controlStackFor(colors)}>
        <View style={row}>
          <Action colors={colors} disabled={locked} label={ko?editing?"편집 닫기":"일정 편집":editing?"Close editor":"Edit event"} onPress={()=>setEditing(!editing)}/>
        </View>
        {editing?<MotionDisclosure style={controlStackFor(colors)}>
          <EditField fieldKey={component.id+":"+selected+":text"} value={event.title} label={ko?"일정 제목":"Event title"} save={text=>update("text",text)} context={editContext} componentId={component.id}/>
          <EditField fieldKey={component.id+":"+selected+":date"} value={event.date} label={ko?"일정 날짜":"Event date (YYYY-MM-DD)"} dateInput
            validate={date=>isIsoDate(date)?undefined:ko?"유효한 날짜를 입력하세요.":"Enter a valid date (YYYY-MM-DD)."}
            save={async date=>{const ok=await update("date",date);if(ok){setMonth(date.slice(0,7));if(day)setDay(date);}return ok;}} context={editContext} componentId={component.id}/>
        </MotionDisclosure>:null}
      </View>:null}
    </View>)}
    {!visible.length?<Caption colors={colors}>{ko?"일정이 없습니다.":"No events scheduled."}</Caption>:null}
    {editable?<AddItem component={component} context={context} label={ko?"새 일정 제목":"New event title"} create={text=>({id:operationId(),text,date:day??month+"-01"})}/>:null}
  </View>;
}

function BarValue({text, colors, style, children}: {text:string; colors:Colors; style:ViewStyle; children:ReactNode}) {
  const [show,setShow]=useState(false);
  return <Pressable accessibilityRole="image" accessibilityLabel={text} tabIndex={0}
    onHoverIn={()=>setShow(true)} onHoverOut={()=>setShow(false)} onFocus={()=>setShow(true)} onBlur={()=>setShow(false)}
    style={[style,show?{zIndex:1}:null]}>
    {children}
    {show?<View pointerEvents="none" style={{position:"absolute",bottom:"100%",left:0,right:0,alignItems:"center"}}>
      <HoverTip colors={colors} text={text}/>
    </View>:null}
  </Pressable>;
}

function Chart({ component, colors, marks, trailing }: { trailing?:ReactNode; component: Component; colors: Colors; marks:string[] }) {
  const labels = values(component.props.labels), numbers = values(component.props.values).map(numberValue);
  const domain=barDomain(numbers);
  const [available,setAvailable]=useState(0);

  const unit=titleText(component.props.unit);
  const maxLabel=labels.reduce<number>((best,label)=>Math.max(best,estimateTextWidth(titleText(label))),44);
  const labelWidth=Math.min(Math.min(148,available*0.28),Math.max(44,maxLabel+12));
  const styleId=colors.styleId??"fieldwork";
  const maxNumber=Math.max(48,...numbers.map(n=>estimateTextWidth(displayValue(n))+12));
  const stacked=available<Math.max(300,labelWidth+maxNumber+120);
  return <View style={controlStackFor(colors)} onLayout={event=>setAvailable(event.nativeEvent.layout.width)}>
    <HeaderRow trailing={trailing}><Title value={component.props.title} colors={colors}/>{unit?<Caption colors={colors}>{unit}</Caption>:null}</HeaderRow>
    {!labels.length?<Caption colors={colors}>No data to display.</Caption>:null}
    <View style={{gap:styleId==="ledger"?0:sizeStep(colors,6,stacked?10:styleId==="fieldwork"?12:8,15)}}>{labels.map((label, index) => {
      const num = numbers[index] ?? 0;
      const markColor = seriesColor(colors, index);
      const bar=domain.bar(num);
      const point=num<0?bar.left:bar.left+bar.width;
      const ledger=styleId==="ledger";
      const fieldwork=styleId==="fieldwork";
      const editorial=styleId==="editorial";
      const { track: trackStyle, fill } = barStyle(styleId,bar);
      const extra=sizeStep(colors,-2,0,3);
      const track=<View style={{...trackStyle,height:trackStyle.height+extra,marginHorizontal:editorial?4:0,flex:stacked?undefined:1,minWidth:0,backgroundColor:ledger||editorial?"transparent":colors.accentSoft??colors.surface2,overflow:ledger||editorial?"visible":"hidden",justifyContent:"center"}}>
        {ledger&&[0,25,50,75,100].map(t=><View key={t} style={{position:"absolute",left:(t+"%") as `${number}%`,top:1,bottom:1,width:1,backgroundColor:colors.border,opacity:0.65}}/>)}
        {editorial?<View style={{height:1,backgroundColor:colors.border}}/>:null}
        <MotionFill percent={bar.width} left={bar.left} style={{top:fill.top,height:fill.height+extra,borderRadius:fill.borderRadius,position:"absolute",backgroundColor:markColor,...materialFill(colors)}}/>
        {ledger&&bar.width>0?<MotionFill left={point} style={{position:"absolute",top:2,height:12+extra,width:2,marginLeft:num<0?0:-2,backgroundColor:markColor}}/>:null}
        {editorial&&bar.width>0?<MotionFill left={point} style={{position:"absolute",top:1+extra/2,height:8,width:8,borderRadius:4,marginLeft:-4,backgroundColor:markColor}}/>:null}
        {domain.min<0&&domain.max>0?<View style={{position:"absolute",left:(domain.zero+"%") as `${number}%`,top:0,bottom:0,width:1,backgroundColor:colors.foregroundMuted}}/>:null}
      </View>;
      const labelText=<Text selectable style={[body(colors),{flex:stacked?1:undefined,width:stacked?undefined:labelWidth}]}>{titleText(label)}</Text>;
      const numberText=<Text selectable style={[body(colors),numeric,{fontWeight:fieldwork?"700":"600",minWidth:stacked?0:maxNumber,textAlign:"right"}]}>{displayValue(num)}</Text>;
      const style:ViewStyle=stacked?{gap:4}:ledger?{...row,...divider(colors),paddingVertical:6}:{flexDirection:"row",alignItems:"center",gap:12};
      return <BarValue key={index} text={marks[index]} colors={colors} style={style}>
        {stacked?<><View style={[row,{justifyContent:"space-between"}]}>{labelText}{numberText}</View>{track}</>:<>{labelText}{track}{numberText}</>}
      </BarValue>;
    })}</View>
  </View>;
}

function Comparison({ component, colors, marks, trailing }: { component: Component; colors: Colors; marks:string[]; trailing?:ReactNode }) {
  const items=values(component.props.rows).map(record);
  const domain=barDomain(items.map(item=>numberValue(item.value)));
  const styleId=colors.styleId??"fieldwork";
  const ledger=styleId==="ledger";
  const fieldwork=styleId==="fieldwork";
  const editorial=styleId==="editorial";
  const soft=styleId==="soft";
  return <View style={controlStackFor(colors)}>
    <Title value={component.props.title} colors={colors} trailing={trailing}/>
    {items.map((value, i) => {
      const item = record(value);
      const num = numberValue(item.value);
      const markColor = seriesColor(colors, i);
      const bar=domain.bar(num);
      const point=num<0?bar.left:bar.left+bar.width;
      const barHeight=(hasMaterial(colors)?9:soft?12:fieldwork?8:4)+sizeStep(colors,-1,0,2);
      const barRadius=hasMaterial(colors)?barHeight/2:soft?4:2;
      return <BarValue key={i} colors={colors} text={marks[i]} style={{gap:sizeStep(colors,4,6,9),...(ledger&&i?divider(colors):{}),paddingVertical:ledger?5:2}}>
        <View style={[row,{justifyContent:"space-between"}]}><Text selectable style={[body(colors),{flex:1}]}>{titleText(item.name)}</Text><Text selectable style={[heading(colors),numeric]}>{displayValue(item.value)}</Text></View>
        {ledger||editorial?<View style={{height:7,marginHorizontal:editorial?4:0,justifyContent:"center"}}>
          <View style={{height:1,backgroundColor:colors.border}}/>
          <MotionFill left={bar.left} percent={bar.width} style={{position:"absolute",height:3,top:2,backgroundColor:markColor}}/>
          {bar.width>0?(editorial
            ?<MotionFill left={point} style={{position:"absolute",height:7,width:7,borderRadius:3.5,top:0,marginLeft:-3.5,backgroundColor:markColor}}/>
            :<MotionFill left={point} style={{position:"absolute",height:7,top:0,width:2,marginLeft:num<0?0:-2,backgroundColor:markColor}}/>):null}
        </View>:<View style={{height:barHeight,backgroundColor:colors.accentSoft??colors.surface2,borderRadius:barRadius,overflow:"hidden"}}>
          <MotionFill left={bar.left} percent={bar.width} style={{position:"absolute",height:barHeight,backgroundColor:markColor,borderRadius:barRadius,...materialFill(colors)}}/>
        </View>}
      </BarValue>;
    })}
  </View>;
}

function ChoiceForm({ component, context, questions, bundled = false }: { component: Component; context: Context; questions?: Component; bundled?: boolean }) {
  const [sent, setSent] = useState(false), [sending,setSending] = useState(false);
  const { colors } = context;
  const styles=formStyle(colors);
  const {destination, picker, doneLabel, measureRow, actionStyle} = useDeliveryPicker(context,sending,context.trailingAction);
  const selected = titleText(component.props.selected);
  const options=values(component.props.options);
  const compact=colors.styleId!=="ledger"&&colors.styleId!=="editorial"&&options.length<=4&&options.every(option=>titleText(option).length<=24);
  const followUps = useFollowUps(questions,context,context.pending||sending,() => setSent(false));
  useEffect(() => { setSent(false); }, [selected,destination,followUps.key]);
  return <View style={controlStackFor(colors)}>
    <Title value={component.props.title} colors={colors}/>
    <View accessibilityRole="radiogroup" accessibilityLabel={titleText(component.props.title)} style={compact?styles.options:styles.list}>
      {options.map((option,index)=><ChoiceControl key={index} index={index} compact={compact}
        accessibilityLabel={titleText(option)} label={titleText(option)} multiple={false} selected={option===selected}
        disabled={context.pending||sending||!component.editable?.includes("selected")} colors={colors}
        onPress={()=>{context.anchor({componentId:component.id});void context.change({componentId:component.id,prop:"selected",value:option});}}/>)}
    </View>
    {followUps.picker}
    {!bundled ? <View style={styles.footer} onLayout={measureRow}>
      <Action label={sending ? (context.ko?"전달 중…":"Delivering…") : sent ? doneLabel : context.preview ? (context.ko?"전달 미리보기":"Preview delivery")
        : destination==="composer" ? (context.ko?"입력창에 추가":"Add to message") : (context.ko?"제출":"Submit")}
        colors={colors} style={actionStyle} done={sent} busy={sending} primary disabled={sending||!selected||context.pending||!destination||context.dirtyIds?.has(component.id)||sent}
        onPress={() => { if(destination) { setSending(true); void context.submit(component.id,followUps.selection,destination).then(setSent).finally(()=>setSending(false)); } }}/>
      {picker}
    </View> : null}
  </View>;
}

function Calculator({ component, context }: { component: Component; context: Context }) {
  const { colors } = context;
  const styles = formStyle(colors);
  const quantity = numberValue(component.props.quantity);
  const [preview, setPreview] = useState(quantity);
  const [saving, setSaving] = useState(false);
  const price = numberValue(component.props.unitPrice);
  const [dragging, setDragging] = useState(false);
  const [ceiling,setCeiling]=useState(()=>Math.max(10,Math.ceil(quantity/10)*10));
  useEffect(()=>{if(quantity>ceiling)setCeiling(Math.ceil(quantity/10)*10);},[quantity,ceiling]);
  const max=Math.max(ceiling,preview);
  const disabled = context.pending || saving || !component.editable?.includes("quantity");
  useEffect(() => { if (!saving && !dragging) setPreview(quantity); }, [quantity, saving, dragging]);
  async function change(value: number) {
    if (disabled) return;
    setSaving(true); setPreview(value);
    context.anchor({componentId:component.id});
    try { await context.change({componentId:component.id,prop:"quantity",value}); } finally { setSaving(false); }
  }
  return <View style={controlStackFor(colors)}>
    <Title value={component.props.title} colors={colors} trailing={context.trailingAction}/>
    <View style={{...styles.panel,...(colors.styleId==="aurora"?metricFinish(colors):{}),gap:sizeStep(colors,3,4,6)}}><Caption colors={colors}>Estimated total</Caption><Text selectable style={displayNumber(colors)}>{Number((preview*price).toFixed(8))}</Text><Caption colors={colors}>{preview} × {price} per unit</Caption></View>
    <Text selectable style={styles.label}>Quantity</Text>
    <View style={row}>
      <Action label="−" accessibilityLabel="Decrease quantity" colors={colors} disabled={disabled || dragging || preview <= 0} onPress={() => { void change(Math.max(0, preview - 1)); }}/>
      <Text selectable style={[heading(colors),numeric,{minWidth:40,textAlign:"center"}]}>{preview}</Text>
      <Action label="+" accessibilityLabel="Increase quantity" colors={colors} disabled={disabled || dragging} onPress={() => { void change(preview + 1); }}/>
    </View>
    <DragArea accessibilityRole="adjustable" accessibilityLabel="Quantity slider" accessibilityValue={{min:0,max,now:preview}}
      accessibilityActions={[{name:"increment"},{name:"decrement"}]}
      onAccessibilityAction={event => { if (!dragging) void change(event.nativeEvent.actionName === "increment" ? Math.min(max,preview+1) : Math.max(0,preview-1)); }}
      disabled={disabled}
      onStart={() => setDragging(true)}
      onPreview={({x}) => setPreview(sliderValue(x,max))}
      onCommit={({x}) => { setDragging(false); void change(sliderValue(x,max)); }}
      onCancel={() => { setDragging(false); setPreview(quantity); }}
      style={{minHeight:controlBoxFor(colors).minHeight,justifyContent:"center",marginHorizontal:sizeStep(colors,8,10,12)}}>
      <ValueTrack colors={colors} ratio={preview/max} disabled={disabled}/>
    </DragArea>
    <View style={[row,{justifyContent:"space-between"}]}><Caption colors={colors}>0</Caption><Caption colors={colors}>{max}</Caption></View>
  </View>;
}

export function useUiPreferences(){
  const {settings,uiLang,values} = usePluginPreferences();
  return {preferences:settings,ko:uiLang==="ko",paneLocation:values.paneLocation};
}

const windowTypes = new Set(["Tabs","Card","GuidedChoice","WeightedChoice","InputForm","QuickQuestions","Calculator","ChoiceForm","Form","Table"]);
const footerTypes = new Set(["GuidedChoice","WeightedChoice","Button","InputForm","ChoiceForm","Form","QuickQuestions"]);
function activeTab(component:Component, choices:ReadonlyMap<string,string>) {
  const labels = component.props.labels as string[];
  const selected = choices.get(component.id);
  return selected && labels.includes(selected) ? selected : labels[0];
}

// Return a path rather than an id: a referenced control may appear under
// several tabs, all of which stay mounted to retain their drafts.
function actionPath(roots:Component[], components:ReadonlyMap<string,Component>, attached:ReadonlySet<string>,
  tabs:ReadonlyMap<string,string>, suppressed?:ReadonlySet<string>) {
  let fallback:string[]|undefined, footer:string[]|undefined;
  function visit(component:Component, ancestors:string[]) {
    const {type,id,children}=component;
    if (attached.has(id) || ancestors.includes(id)) return;
    const path=[...ancestors,id];
    if (footerTypes.has(type) && !suppressed?.has(id) && (type!=="QuickQuestions" || values(component.props.prompts).length)) footer=path;
    if (!fallback && type!=="Column" && !(type==="Card" && !titleText(component.props.title))) fallback=path;
    if (type==="Tabs") {
      const index=(component.props.labels as string[]).indexOf(activeTab(component,tabs));
      const active=components.get(children?.[index]??"");
      if (active) visit(active,path);
    } else if (type==="Column" || type==="Card" || type==="Row") {
      for (const child of children??[]) {
        const item=components.get(child);
        if (item) visit(item,path);
      }
    }
  }
  for (const root of roots) visit(root,[]);
  return footer??fallback??[roots[0]?.id];
}

function SurfaceContent({ surface, context, onMeasure,compact=false,themeOverride,accentOverride,secondaryAccentOverride,componentThemesOverride,componentSizesOverride,trailingAction,disableBatch=false,externalBatch=false,onBatchReport }: {
  trailingAction?:ReactNode; componentSizesOverride?:ComponentSizes; surface: SurfaceView; context: Context; onMeasure?: (componentId: string, y: number) => void;compact?:boolean;themeOverride?:ThemeId;accentOverride?:AccentSetting;secondaryAccentOverride?:SecondaryAccentSetting;componentThemesOverride?:Partial<ComponentThemes>;
  disableBatch?: boolean; externalBatch?: boolean; onBatchReport?: (state: SegmentBatchState | null) => void;
}) {
  const mobile=useMobileLayout();
  const {preferences,ko}=useUiPreferences();
  const [showHistory,setShowHistory]=useState(false);
  const [tabs,setTabs]=useState<Map<string,string>>(()=>new Map());
  const [picked,setPicked]=useState<Record<string,Submission>>(() => surface.selections ?? {});
  const selections = useMemo(() => surface.selections ? { ...surface.selections, ...picked } : picked, [surface.selections, picked]);
  const selectRef = useRef(context.select);
  selectRef.current = context.select;
  const handleSelect = useMemo(() => (id: string, choice: Submission) => {
    setPicked(previous => ({ ...previous, [id]: { ...previous[id], ...choice } }));
    selectRef.current?.(id, choice);
  }, []);
  const saversRef = useRef(new Map<string, () => Promise<boolean>>());
  const registerSaver = useMemo(() => (id: string, save: (() => Promise<boolean>) | undefined) => {
    if (save) saversRef.current.set(id, save);
    else saversRef.current.delete(id);
  }, []);
  const flushDrafts = useMemo(() => async (ids: string[]) => {
    for (const id of ids) {
      const save = saversRef.current.get(id);
      if (save && !(await save())) return false;
    }
    return true;
  }, []);
  const activeSizes=componentSizesOverride??(preferences.status==="ready"?preferences.values.componentSizes:undefined);
  const activeTheme=themeOverride??(preferences.status==="ready"?preferences.values.theme:"fieldwork");
  const activeAccent=accentOverride??(preferences.status==="ready"?preferences.values.accent:"paseo");
  const activeSecondary=secondaryAccentOverride??(preferences.status==="ready"?preferences.values.secondaryAccent:"auto");
  const activeComponentThemes=componentThemesOverride??(preferences.status==="ready"?preferences.values.componentThemes:undefined);
  const paletteByTheme=useMemo(()=>{
    const entries = {} as Record<ThemeId, Colors>;
    for (const id of themeIds) {
      const palette = themeColors(context.colors, id, activeAccent, activeSecondary);
      entries[id] = (hasMaterial(palette) || isDesktop(palette)) && Platform.OS==="web" ? {...palette,webMaterial:true} : palette;
    }
    return entries;
  },[context.colors,activeAccent,activeSecondary]);
  const colorsFor = useMemo(() => {
    const cache = new Map<string,Colors>();
    return (type:string) => {
      const existing = cache.get(type);
      if (existing) return existing;
      const palette = paletteByTheme[resolveComponentTheme(type,activeTheme,activeComponentThemes)];
      const colors = withComponentSize(palette,resolveComponentSize(type,activeSizes));
      cache.set(type,colors);
      return colors;
    };
  }, [paletteByTheme,activeTheme,activeComponentThemes,activeSizes]);
  const rootRef = useRef<View>(null);
  const componentRefs = useRef(new Map<string, View>());
  const rootOffset = useRef(0);
  const dirtyIds = useMemo(() => pendingControls(surface.components, context.dirtyIds), [surface.components,context.dirtyIds]);
  const {components,roots,groups,attached,bundled,batch,inputs}=useMemo(()=>{
    const components=new Map(surface.components.map(component=>[component.id,component]));
    const childIds=new Set(surface.components.flatMap(component=>component.children??[]));
    const layout=submissionLayout(components);
    const groups=layout.groups;
    const attached=new Set(layout.attached);
    const bundled=new Set(layout.bundled??[]);
    const batch=disableBatch?undefined:layout.batch;
    if(disableBatch&&layout.batch){
      for(const id of layout.batch.targets)bundled.delete(id);
      if(layout.batch.questions)attached.delete(layout.batch.questions.id);
    }
    // Keep trailing note controls above the common action, not after its submit button.
    const inputs=new Map<string,string[]>();
    for(const {children} of surface.components) {
      children?.forEach((id,index)=>{
        const group=groups.get(id);
        if(!group?.fields.length)return;
        const trailing=children.slice(index+1).filter(child=>group.fields.includes(child)&&!attached.has(child));
        inputs.set(id,trailing);
        for(const child of trailing)attached.add(child);
      });
    }
    return {components,groups,attached,bundled,batch,inputs,roots:surface.components.filter(component=>!childIds.has(component.id))};
  },[surface.components,disableBatch]);

  const formDestination = preferences.status==="ready"&&!preferences.saving?preferences.values.formDestination:undefined;
  const surfaceBatchActive = Boolean(batch && !externalBatch);
  const baseContext: Context = {
    ...context, selections, select: handleSelect, colors: paletteByTheme[activeTheme], colorsFor, ko, dirtyIds,
    agentId: context.preview ? undefined : surface.agentId, formDestination,
  };
  const batchFollowUps = useFollowUps(batch?.questions, baseContext, context.pending, () => {});
  const batchReadiness = useMemo(() => batch
    ? evaluateBatch(components, groups, batch.targets, batch.fields, batch.questions, selections, dirtyIds)
    : undefined, [batch, components, groups, selections, dirtyIds]);
  const { incompleteFormIds, answeredIds } = useMemo(() => {
    const incomplete = new Set<string>(batchReadiness?.incompleteIds ?? []);
    const answered = new Set<string>(batchReadiness?.included ?? []);
    if (!disableBatch) {
      for (const [, group] of groups) {
        if (!group.targets?.length) continue;
        const r = evaluateBatch(components, groups, group.targets, group.fields, group.questions, selections, dirtyIds);
        for (const id of r.incompleteIds) incomplete.add(id);
        for (const id of r.included) answered.add(id);
      }
      if (!batch && externalBatch) {
        for (const c of surface.components) {
          if (!isQuestionItem(c) || bundled.has(c.id)) continue;
          const group = groups.get(c.id);
          const fields = isDecision(c) ? (group?.fields ?? c.props.fields as string[] ?? []) : [];
          const r = evaluateBatch(components, groups, [c.id], fields, group?.questions, selections, dirtyIds);
          for (const id of r.included) answered.add(id);
        }
      }
    }
    return { incompleteFormIds: incomplete, answeredIds: answered };
  }, [batchReadiness, disableBatch, externalBatch, groups, batch, bundled, surface.components, components, selections, dirtyIds]);

  // Report segment readiness to a parent MessageBatchCoordinator when multiple blocks exist in one reply.
  const reportRef = useRef(onBatchReport);
  reportRef.current = onBatchReport;
  const liveSurface = useRef({ surface, components, groups, batch, selections, dirtyIds, ko });
  liveSurface.current = { surface, components, groups, batch, selections, dirtyIds, ko };
  const segmentReport = useMemo<SegmentBatchState | null>(() => {
    if (!onBatchReport || disableBatch) return null;
    type UnitGroup = { kind: "batch" | "button" | "single"; id: string; targets: string[]; fields: string[]; questions?: Component };
    const unitGroups: UnitGroup[] = [];
    const seen = new Set<string>();
    function collectUnits(component: Component) {
      if (seen.has(component.id) || attached.has(component.id)) return;
      seen.add(component.id);
      const group = groups.get(component.id);
      if (component.type === "Button" && group?.targets?.length) {
        unitGroups.push({ kind: "button", id: component.id, targets: group.targets, fields: group.fields, questions: group.questions });
      } else if (!batch && isQuestionItem(component) && !bundled.has(component.id)) {
        const fields = isDecision(component) ? (group?.fields ?? component.props.fields as string[] ?? []) : [];
        unitGroups.push({ kind: "single", id: component.id, targets: [component.id], fields, questions: group?.questions });
      }
      for (const childId of component.children ?? []) {
        const child = components.get(childId);
        if (child) collectUnits(child);
      }
    }
    for (const root of roots) collectUnits(root);
    if (batch) unitGroups.push({ kind: "batch", id: BATCH_SUBMIT_ID, targets: batch.targets, fields: batch.fields, questions: batch.questions });
    if (!unitGroups.length) return null;

    let unitCount = 0;
    let answeredCount = 0;
    let followUpCount = 0;
    let blocked = false;
    let notice: string | undefined;
    const summary: BatchSummaryItem[] = [];
    const sigParts: unknown[] = [];

    for (const ug of unitGroups) {
      const r = evaluateBatch(components, groups, ug.targets, ug.fields, ug.questions, selections, dirtyIds);
      unitCount += r.total;
      answeredCount += r.answeredCount;
      followUpCount += r.followUpCount;
      summary.push(...r.summary);
      if (r.blocked) blocked = true;
      if (!notice) {
        if (r.incompleteIds.length) notice = ko ? "작성 중인 입력폼의 필수 항목을 모두 채워주세요." : "Complete required fields in started forms before sending.";
        else if (r.invalid) notice = ko ? "함께 전달할 입력이 올바르지 않거나 없습니다." : "An included input is invalid or unavailable.";
        else if (r.dirty) notice = ko ? "입력을 확인하거나 변경이 끝날 때까지 기다리세요." : "Check the input or wait for changes to finish.";
      }
      const fieldValues = ug.fields.map(fid => {
        const f = components.get(fid);
        return f ? [f.id, f.props.value] : null;
      });
      const targetValues = ug.targets.map(tid => {
        const c = components.get(tid);
        const itemFields = c && isDecision(c) ? (groups.get(tid)?.fields ?? c.props.fields as string[] ?? []) : [];
        return c ? [c.id, c.props.selected, c.props.answers, itemFields.map(fid => components.get(fid)?.props.value)] : null;
      });
      sigParts.push([ug.id, r.included, r.answers, r.promptIndices, fieldValues, targetValues]);
    }
    return {
      unitCount,
      answeredCount,
      summary,
      followUpCount,
      blocked,
      notice,
      signature: JSON.stringify(sigParts),
      build: () => {
        const cur = liveSurface.current;
        const messages: string[] = [];
        for (const ug of unitGroups) {
          const r = evaluateBatch(cur.components, cur.groups, ug.targets, ug.fields, ug.questions, cur.selections, cur.dirtyIds);
          if (r.answeredCount === 0) continue;
          if (ug.kind === "single") {
            const id = ug.targets[0];
            const choice = r.answers[id];
            const sel: Submission = {
              ...(choice?.optionId ? { optionId: choice.optionId } : {}),
              ...(choice?.weights ? { weights: choice.weights } : {}),
              ...(r.promptIndices?.length ? { promptIndices: r.promptIndices } : {}),
            };
            messages.push(submissionMessage(cur.surface.components, id, sel));
          } else {
            const sel: Submission = {
              included: r.included,
              ...(Object.keys(r.answers).length ? { answers: r.answers } : {}),
              ...(r.promptIndices?.length ? { promptIndices: r.promptIndices } : {}),
            };
            messages.push(submissionMessage(cur.surface.components, ug.id, sel));
          }
        }
        return messages;
      },
    };
  }, [onBatchReport, disableBatch, attached, groups, batch, bundled, components, roots, selections, dirtyIds, ko]);

  useEffect(() => {
    reportRef.current?.(segmentReport);
  }, [segmentReport]);
  useEffect(() => () => { reportRef.current?.(null); }, []);

  const suppressed = useMemo(() => {
    const set = new Set<string>(bundled);
    if (externalBatch) {
      for (const c of surface.components) {
        if (isQuestionItem(c) || (c.type === "Button" && groups.get(c.id)?.targets?.length)) set.add(c.id);
      }
    }
    return set;
  }, [bundled, externalBatch, surface.components, groups]);
  const path = trailingAction && !surfaceBatchActive ? actionPath(roots,components,attached,tabs,suppressed) : [];
  // Even a repeated sibling reference must consume this slot only once.
  let remainingAction=trailingAction;
  function renderNode(component: Component, visited: ReadonlySet<string>, visible=true, contained=false, stretch=false): ReactNode {
    if (visited.has(component.id)) return null;
    const next = new Set(visited); next.add(component.id);
    function render(child:Component, contained=false, stretch=false) {
      return renderNode(child,next,visible,contained,stretch);
    }
    const palette = colorsFor(component.type);
    const desktop = isDesktop(palette);
    const captioned = desktop && windowTypes.has(component.type) &&
      (component.type!=="Card" || !!titleText(component.props.title)) &&
      ![...visited].some(id=>{
        const parent=components.get(id);
        return parent && windowTypes.has(parent.type) && isDesktop(colorsFor(parent.type)) &&
          (parent.type!=="Card" || !!titleText(parent.props.title));
      });
    const colors = captioned ? {...palette,windowCaption:true} : palette;
    const trailing=visible && path.length===next.size && [...next].every((id,i)=>path[i]===id) ? remainingAction : undefined;
    if (trailing) remainingAction=undefined;
    const compContext = { ...context, trailingAction:trailing, selections, select: handleSelect, colors, colorsFor, ko, dirtyIds, agentId:context.preview?undefined:surface.agentId,
      formDestination };
    const isBundled = bundled.has(component.id) || (externalBatch && isQuestionItem(component));
    let content: ReactNode;
    switch (component.type) {
      case "RenderError": content = <RenderDiagnostic component={titleText(component.props.component)} context={compContext}/>; break;
      case "Todo": content = <Todo component={component} context={compContext}/>; break;
      case "Plan": content = <Plan component={component} context={compContext}/>; break;
      case "Kanban": content = <Kanban component={component} context={compContext}/>; break;
      case "Schedule": content = <Schedule component={component} context={compContext}/>; break;
      case "Diagram": content = <Diagram component={component} context={compContext}/>; break;
      case "Chart": case "Comparison": {
        const props=component.props;
        const marks=component.type==="Chart" ? values(props.labels).map((label,index)=>
          titleText(label)+": "+displayValue(values(props.values)[index])+(props.unit?" "+props.unit:""))
          : values(props.rows).map(record).map(item=>titleText(item.name)+": "+displayValue(item.value));
        content=<View style={controlStackFor(colors)}>
          {component.type==="Chart"?<Chart component={component} colors={colors} marks={marks} trailing={trailing}/>:<Comparison component={component} colors={colors} marks={marks} trailing={trailing}/>}
          <DataQuestion context={compContext} title={titleText(props.title)} target="" values={marks}/>
        </View>; break;
      }
      case "InputForm": content = <InputForm component={component} context={compContext} questions={groups.get(component.id)?.questions} bundled={isBundled} incomplete={incompleteFormIds.has(component.id)} registerSaver={registerSaver}/>; break;
      case "TextInput": case "TextArea": case "NumberInput": case "DatePicker":
      case "Checkbox": case "Select": case "MultiSelect": case "Slider":
        content = <StandaloneInput component={component} context={compContext}/>; break;
      case "Button": case "QuickQuestions": case "GuidedChoice": case "WeightedChoice":
        content = <DecisionControl component={component} context={compContext} components={components} groups={groups} group={groups.get(component.id)}
          inputs={inputs.get(component.id)?.map(id=>render(components.get(id)!,true))} bundled={isBundled} externalBatch={externalBatch} flushDrafts={flushDrafts}/>; break;
      case "Plot": case "DataView": case "Table": content = <Analytics component={component} context={compContext}/>; break;
      case "Tabs": {
        const active=activeTab(component,tabs);
        const labels=values(component.props.labels) as string[];
        let doneLabels: Set<string> | undefined;
        if (!disableBatch && answeredIds.size > 0) {
          const collectQuestions = (rootId: string) => {
            const found: string[] = [];
            const seenIds = new Set<string>();
            const walk = (id: string) => {
              if (seenIds.has(id) || attached.has(id)) return;
              seenIds.add(id);
              const node = components.get(id);
              if (!node) return;
              if (isQuestionItem(node)) found.push(node.id);
              for (const childId of node.children ?? []) walk(childId);
            };
            walk(rootId);
            return found;
          };
          const completed = new Set<string>();
          (component.children ?? []).forEach((childId, i) => {
            const tabQuestions = collectQuestions(childId);
            if (tabQuestions.length > 0 && tabQuestions.every(qid => answeredIds.has(qid))) completed.add(labels[i]);
          });
          if (completed.size) doneLabels = completed;
        }
        content=<Tabs component={component} colors={colors} active={active} trailingAction={trailing} doneLabels={doneLabels} ko={ko}
          onSelect={label=>setTabs(prev=>new Map(prev).set(component.id,label))}>
          {(component.children??[]).map((id,i)=>renderNode(components.get(id)!,next,visible && labels[i]===active))}
        </Tabs>;
        break;
      }
      case "ChoiceForm":
      case "Form": content = <ChoiceForm component={component} context={compContext} questions={groups.get(component.id)?.questions} bundled={isBundled}/>; break;
      case "Calculator": content = <Calculator component={component} context={compContext}/>; break;
      case "Metric": case "Badge": case "Callout": case "Progress": case "Timeline": case "Board": case "Calendar":
        content = <Visual component={component} colors={colors} ko={ko}/>; break;
      case "Text": content = <Text selectable style={body(colors)}>{titleText(component.props.text)}</Text>; break;
      case "Card":
      case "Row":
      case "Column": {
        const ledger = colors.styleId === "ledger";
        const metricColors = colorsFor("Metric");
        const ledgerMetrics = metricColors.styleId === "ledger";
        const isCard = component.type === "Card";
        const children=(component.children??[]).filter(id=>!attached.has(id));
        const first=components.get(children[0]);
        const metricRow=mobile && component.type==="Row" && children.every(id=>components.get(id)?.type==="Metric");
        const metricBasis=(count:number,index:number):ViewStyle["flexBasis"]=>{
          if(!mobile)return 124;
          return count%2===1 && index===0?"100%":"46%";
        };
        const badge=isCard && titleText(component.props.title) && first?.type==="Badge" ? first : undefined;
        content = <View style={component.type==="Row"?{flexDirection:"row",flexWrap:"wrap",gap:sizeStep(colors,8,12,16),alignItems:"stretch"}:
          {gap:sizeStep(colors,isCard?12:14,ledger?14:isCard?20:mobile?18:24,isCard?26:30)}}>
          {isCard && titleText(component.props.title) ?
            colors.windowCaption ? <WindowCaption colors={colors} title={titleText(component.props.title)} trailing={trailing}>{badge?render(badge,true):null}</WindowCaption> :
            <HeaderRow trailing={trailing} style={[headerBand(colors),ledger?{padding:sizeStep(colors,8,9,11),margin:-sizeStep(colors,9,10,11),marginBottom:0}:colors.styleId==="paseo"?{paddingBottom:8}:undefined]}>
              <Text selectable style={[sectionTitle(colors),{flexShrink:1}]}>{titleText(component.props.title)}</Text>
              {badge?<View style={{maxWidth:"100%"}}>{render(badge,true)}</View>:null}
            </HeaderRow> : null}
          {(() => {
            const grouped = component.type==="Row"?children.map(id=>[id]):groupSiblings(badge?children.slice(1):children,components);
            const isBundledQuestion = (item?: Component) => Boolean(item && isQuestionItem(item) && (bundled.has(item.id) || externalBatch));
            return grouped.map((group,index) => {
              const id=group[0];
              const child = components.get(id);
              if(!child)return null;
              if(component.type!=="Row" && bareControls.has(child.type))return <View key={id} style={controlStackFor(colors)}>
                {group.map(control=>render(components.get(control)!,true))}
              </View>;
              if(group.length>1) return <View key={id} style={ledgerMetrics?{}:{flexDirection:"row",flexWrap:"wrap",gap:sizeStep(colors,8,12,16)}}>
                {group.map((id,index)=><View key={id} style={ledgerMetrics?divider(metricColors):{flexGrow:1,flexBasis:metricBasis(group.length,index),minWidth:0}}>
                  {render(components.get(id)!,true)}
                </View>)}
              </View>;
              if(component.type==="Row"){
                const compactBadge=mobile&&child.type==="Badge";
                const flexBasis=child.type==="Metric"?metricBasis(metricRow?children.length:0,index):compactBadge?"auto":160;
                return <View key={id} style={{flexGrow:compactBadge?0:1,flexBasis,minWidth:0}}>{render(child,false,true)}</View>;
              }
              const prevChild = index > 0 ? components.get(grouped[index - 1][0]) : undefined;
              const framedContainer = (item?: Component) => item?.type === "Card" || item?.type === "Tabs";
              const separate = index > 0 && !framedContainer(child) && !framedContainer(prevChild) && (isBundledQuestion(child) || isBundledQuestion(prevChild));
              const separateStyle = separate ? { borderTopWidth: 1, borderTopColor: colors.border, paddingTop: sizeStep(colors, 14, 18, 22) } : undefined;
              if(component.type==="Card")return <View key={id} style={separateStyle}>{render(child,true)}</View>;
              return separate ? <View key={id} style={separateStyle}>{render(child)}</View> : render(child);
            });
          })()}
        </View>; break;
      }
      default: content = <Caption colors={colors}>Unsupported view: {component.type}</Caption>;
    }
    if (trailing && (!footerTypes.has(component.type) || suppressed.has(component.id)) && !["Todo","Plan","Tabs","Table","Schedule","Chart","Comparison","Kanban","Calculator"].includes(component.type)
      && !(component.type==="Card" && titleText(component.props.title))) {
      content=<HeaderRow trailing={trailing}><View style={{flex:1,minWidth:0}}>{content}</View></HeaderRow>;
    }
    const frame = desktop
      ? captioned || (!["Column","Row","Text","Metric","Badge","Callout","Tabs","Button"].includes(component.type) && !bareControls.has(component.type))
        ? section(colors) : undefined
      : hasMaterial(colors)
      ? (materialSection(component.type) ? section(colors,component.type) : undefined)
      : component.type==="Card" ? section(colors)
      : contained || bareControls.has(component.type) || ["Column","Row","Tabs","Text","Badge","Callout","Metric"].includes(component.type) || compact
        ? undefined : card(colors);
    return <View key={component.id} collapsable={onMeasure?false:undefined} ref={onMeasure?node => { if (node) componentRefs.current.set(component.id,node); else componentRefs.current.delete(component.id); }:undefined}
      onLayout={onMeasure?event => {
        const root = rootRef.current, node = componentRefs.current.get(component.id);
        const fallback = rootOffset.current + event.nativeEvent.layout.y;
        if (root && node) node.measureLayout(root,(_x,y) => onMeasure(component.id,rootOffset.current+y),() => onMeasure(component.id,fallback));
        else onMeasure(component.id,fallback);
      }:undefined}
      style={[frame,
        stretch?{flex:1}:undefined,showHistory&&surface.history?.highlight.includes(component.id)?{borderLeftColor:colors.accent,borderLeftWidth:3,paddingLeft:10}:undefined]}>
      {content}
    </View>;
  }
  const batchNotice = batchReadiness?.incompleteIds.length
    ? (ko ? "작성 중인 입력폼의 필수 항목을 모두 채워주세요." : "Complete required fields in started forms before sending.")
    : batchReadiness?.invalid
      ? (ko ? "함께 전달할 입력이 올바르지 않거나 없습니다." : "An included input is invalid or unavailable.")
      : batchReadiness?.dirty
        ? (ko ? "입력을 확인하거나 변경이 끝날 때까지 기다리세요." : "Check the input or wait for changes to finish.")
        : undefined;
  const batchSignature = surfaceBatchActive && batch && batchReadiness ? JSON.stringify([
    batchReadiness.included,
    batchReadiness.answers,
    batchReadiness.promptIndices,
    batch.targets.map(id => {
      const c = components.get(id);
      const itemFields = c && isDecision(c) ? (groups.get(id)?.fields ?? c.props.fields as string[] ?? []) : [];
      return c ? [c.id, c.props.selected, c.props.answers, itemFields.map(fid => components.get(fid)?.props.value)] : null;
    }),
  ]) : "";
  return <View ref={onMeasure?rootRef:undefined} collapsable={onMeasure?false:undefined} onLayout={onMeasure?event => { rootOffset.current=event.nativeEvent.layout.y; }:undefined} style={{gap:24}}>
    {roots.map(component => renderNode(component,new Set()))}
    {externalBatch && batch?.questions ? batchFollowUps.picker : null}
    {surfaceBatchActive && batch && batchReadiness ? (
      <BatchActionFooter
        context={{ ...baseContext, trailingAction }}
        total={batchReadiness.total}
        answeredCount={batchReadiness.answeredCount}
        summary={batchReadiness.summary}
        followUpCount={batchReadiness.followUpCount}
        blocked={batchReadiness.blocked}
        signature={batchSignature}
        notice={batchNotice}
        followUps={batchFollowUps.picker}
        onSubmit={async destination => {
          const saved = await flushDrafts(batchReadiness.included);
          if (!saved) return false;
          const payload: Submission = {
            included: batchReadiness.included,
            ...(Object.keys(batchReadiness.answers).length ? { answers: batchReadiness.answers } : {}),
            ...(batchReadiness.promptIndices?.length ? { promptIndices: batchReadiness.promptIndices } : {}),
          };
          return context.submit(BATCH_SUBMIT_ID, payload, destination);
        }}
      />
    ) : null}
    <HistoryBar surface={surface} context={{...context,ko,colors:paletteByTheme[activeTheme]}} expanded={showHistory} toggle={()=>setShowHistory(value=>!value)}/>
  </View>;
}



const MemoSurfaceContent = memo(SurfaceContent);
export { MemoSurfaceContent as SurfaceContent };
