import { useSettings, useTranslation } from "@getpaseo/plugin/client";
import { pluginMessages } from "./i18n";
import { resolveUiLanguage } from "./theme";
import { appearance,contrastForeground,resolveComponentTheme,themeColors,themeIds,type AccentSetting,type ComponentThemes,type ThemeId } from "./theme";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Pressable, ScrollView, Text, TextInput, View, type ViewStyle, type TextStyle } from "react-native";
import { operationId, record } from "./surface-controller";
import type { EditInput, Json, Submission, SurfaceView } from "../shared/surface";
import { body, border, card, controlRadius, section, sectionTitle, caption, displayNumber, displayValue, divider, heading, input, inset, numeric, row, seriesColor, stack as column, type Colors } from "./design";
import { controlBox, controlStack, useMobileLayout, ProgressTrack, StatusPill } from "./presentation";
import { DragArea } from "./drag-area";
import { sliderValue } from "./drag-math";
import { barDomain } from "./chart-domain";
import { bareControls, estimateTextWidth, spreadWidths, groupSiblings } from "./responsive";
import { Visual } from "./visuals";
import { HoverTip } from "./hover-tip";
import { FieldControl } from "./field-controls";
import { CalendarGrid, shiftMonth, useEventSelection } from "./calendar-grid";
import { Diagram } from "./diagram";
import { isIsoDate } from "../shared/date";
import { InputForm, StandaloneInput, Tabs } from "./form-controls";
import type { Destination } from "./form-delivery";
import { useDeliveryPicker } from "./delivery-picker";
import { DecisionControl, useFollowUps } from "./decisions";
import { submissionLayout } from "../shared/choices";
import { pendingControls } from "../shared/controls";
import { Analytics } from "./analytics";
import { DataQuestion } from "./data-question";
import { HistoryBar, RenderDiagnostic } from "./feedback";
import { formStyle } from "./form-styles";

type Component = SurfaceView["components"][number];
type Edit = Omit<EditInput, "agentId" | "surfaceId" | "operationId" | "expectedRevision">;
export type ViewAnchor = { componentId: string; field?: string };

export type Context = {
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

export function Action({ label, colors, onPress, disabled, selected, primary, accessibilityLabel, accessibilityRole = "button",style,textStyle }:
  { label: string; colors: Colors; onPress: () => void; disabled?: boolean; selected?: boolean; primary?: boolean; accessibilityLabel?: string; accessibilityRole?: "button" | "checkbox";style?:ViewStyle;textStyle?:TextStyle }) {
  return (
    <Pressable disabled={disabled} accessibilityRole={accessibilityRole}
      aria-checked={accessibilityRole === "checkbox" ? selected : undefined}
      accessibilityLabel={accessibilityLabel ?? label} accessibilityState={{ disabled, selected, checked: accessibilityRole === "checkbox" ? selected : undefined }}
      onPress={onPress} style={({ pressed }) => ({
        ...border(colors), ...controlBox, borderColor:primary?colors.accent:selected?colors.accentBorder??colors.accent:colors.border,
        minWidth:controlBox.minHeight, maxWidth:"100%", alignItems:"center", justifyContent:"center", paddingHorizontal:10,
        backgroundColor: primary ? colors.accent : selected || pressed ? colors.accentSoft ?? colors.surface2 : colors.surface0,
        ...style,
        opacity: disabled && !selected ? 0.5 : pressed ? 0.8 : 1,
      })}>
      <Text style={{ color: primary ? colors.accentForeground : colors.foreground, fontSize: 13, fontWeight: "600",...textStyle }}>{selected&&!primary?<Text style={{fontSize:12}}>✓  </Text>:null}{label}</Text>
    </Pressable>
  );
}

function Title({ value, colors }: { value: Json | undefined; colors: Colors }) {
  const text = titleText(value);
  return text ? <Text selectable style={heading(colors)}>{text}</Text> : null;
}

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
        style={[{ ...input(context.colors),borderColor:invalid?context.colors.statusDanger:context.colors.border,minWidth:112 }, { outlineStyle: "none" } as Record<string, unknown>]} />}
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

function Todo({ component, context }: { component: Component; context: Context }) {
  const { colors } = context;
  const items = values(component.props.items).map(record);
  const editable = component.editable?.includes("items") === true;
  const completed=items.filter(item => item.done === true).length;
  const allDone=items.length>0&&completed===items.length;
  const ledger=colors.styleId==="ledger", soft=colors.styleId==="soft", editorial=colors.styleId==="editorial";
  const size=soft?22:ledger?16:18;
  return <View style={column}>
    <View style={[row,{justifyContent:"space-between"}]}><Title value={component.props.title} colors={colors}/><StatusPill colors={colors} label={completed+" / "+items.length} tone="neutral"/></View>
    <ProgressTrack colors={colors} value={completed} max={items.length} tone={allDone?"good":"info"}/>
    {!items.length ? <Caption colors={colors}>No items yet. Ask the agent to add tasks.</Caption> : null}
    <View style={{gap:soft?6:0}}>{items.map((item,index)=><Pressable key={titleText(item.id)||index} accessibilityRole="checkbox" aria-checked={item.done===true} accessibilityState={{checked:item.done===true,disabled:context.pending||!editable}}
      accessibilityLabel={titleText(item.text)} disabled={context.pending||!editable}
      onPress={()=>{context.anchor({componentId:component.id});void context.change({componentId:component.id,prop:"items",itemId:titleText(item.id),field:"done",value:item.done!==true});}}
      style={({pressed})=>[row,controlBox,{paddingHorizontal:soft?10:4,gap:10,
        ...(soft?{borderRadius:16}:ledger||index?divider(colors):{}),
        backgroundColor:pressed?colors.accentSoft:soft?colors.surface0:"transparent"}]}>
      {ledger?<Text style={[caption(colors),numeric]}>{String(index+1).padStart(2,"0")}</Text>:null}
      <View style={{width:size,height:size,borderRadius:soft?12:ledger||editorial?1:6,borderWidth:1.5,
        borderColor:item.done?seriesColor(colors,0):colors.foregroundMuted,backgroundColor:item.done?seriesColor(colors,0):colors.surface0,alignItems:"center",justifyContent:"center"}}>
        {item.done?<Text style={{color:contrastForeground(seriesColor(colors,0)),fontSize:11,lineHeight:13,fontWeight:"700"}}>✓</Text>:null}
      </View>
      <Text style={[body(colors),{color:item.done?colors.foregroundMuted:colors.foreground,textDecorationLine:item.done?"line-through":"none",flex:1}]}>{titleText(item.text)}</Text>
    </Pressable>)}</View>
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
  const editContext={...context,dirty:(field:string,value:boolean)=>{setDirty(value);context.dirty(field,value);}};
  return <View style={column}>
    <View style={[row,{justifyContent:"space-between"}]}><Title value={component.props.title} colors={colors}/><StatusPill colors={colors} label={items.filter(item=>item.status==="done").length+" / "+items.length} tone="neutral"/></View>
    {!items.length ? <Caption colors={colors}>No milestones yet. Ask the agent to add dates.</Caption> : null}
    <View>{items.map((item, index) => {
      const itemId = titleText(item.id);
      const status = titleText(item.status);
      const update = (field: string, value: Json) => context.change({ componentId: component.id, prop: "items", itemId, field, value });
      const expanded=selected===itemId;
      const pillTone=status==="done"?"good":status==="in-progress"?"info":"neutral";
      const pillShape=status==="done"?"check":status==="in-progress"?"active":"ring";
      return <View key={itemId || index} style={{...(colors.styleId==="soft"?{marginBottom:6}:divider(colors)),backgroundColor:expanded?colors.accentSoft:colors.styleId==="soft"?colors.surface0:"transparent",borderRadius:expanded||colors.styleId==="soft"?controlRadius(colors):0,paddingVertical:10,paddingHorizontal:expanded||colors.styleId==="soft"?10:2,gap:10}}>
        <Pressable accessibilityRole="button" accessibilityLabel={"Edit "+titleText(item.text)} accessibilityState={{expanded,disabled:!editable||dirty}} disabled={!editable||dirty}
          onPress={()=>{context.anchor({componentId:component.id});setSelected(previous=>previous===itemId?undefined:itemId);}} style={[row,{justifyContent:"space-between",flexWrap:"nowrap"}]}>
          <View style={{flex:1,minWidth:0,gap:3}}><Text style={heading(colors)}>{titleText(item.text)}</Text><Text style={[caption(colors),numeric]}>{titleText(item.date)||"No date"}</Text></View>
          <View style={{flexDirection:"row",alignItems:"center",gap:8,flexShrink:0}}>
            <StatusPill colors={colors} label={planStatusLabel(status)} tone={pillTone} shape={pillShape}/>
            {editable?<View style={{width:20,height:20,alignItems:"center",justifyContent:"center"}}><Text style={{color:colors.foregroundMuted,fontSize:14,lineHeight:16}}>{expanded?"▴":"▾"}</Text></View>:null}
          </View>
        </Pressable>
        {expanded&&editable?<View style={{...divider(colors),paddingTop:10,gap:8}}>
        <Caption colors={colors}>Date (YYYY-MM-DD)</Caption>
        <EditField key={itemId} fieldKey={component.id + ":" + itemId + ":date"} componentId={component.id}
          label={"Date for " + titleText(item.text)} value={titleText(item.date)} validate={date=>!date||isIsoDate(date)?undefined:"Enter a valid date (YYYY-MM-DD)"} save={date => update("date", date)} context={editContext}/>
        <View style={row}>
          {Array.from(new Set([...planStatuses, status].filter(Boolean))).map(next => <Action key={next} label={planStatusLabel(next)} colors={colors}
            selected={next === status} disabled={!editable || context.pending} onPress={() => { context.anchor({componentId:component.id}); void update("status", next); }} />)}
        </View></View>:null}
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
    <TextInput value={text} onChangeText={setText} editable={!context.pending} maxLength={3000} accessibilityLabel={label} placeholder={label} placeholderTextColor={context.colors.foregroundMuted} style={{...input(context.colors),flex:1,minWidth:100}}/>
    <Action label={context.ko?"＋ 추가":"＋ Add"} colors={context.colors} disabled={context.pending||!text.trim()} onPress={()=>{void context.change({componentId:component.id,prop:"items",value:[...values(component.props.items),create(text.trim())]}).then(ok=>{if(ok)setText("");});}}/>
  </View>;
}

function Kanban({component,context}:{component:Component;context:Context}) {
  const {colors}=context;
  const columns=values(component.props.columns).map(titleText),items=values(component.props.items).map(record);
  const editable=component.editable?.includes("items")===true;
  const [selected,setSelected]=useState<string>();
  const [available,setAvailable]=useState(0);
  const widths=spreadWidths(columns.map(()=>176),available,12);
  const [dirty,setDirty]=useState(false);
  const editContext={...context,dirty:(field:string,value:boolean)=>{setDirty(value);context.dirty(field,value);}};
  const item=items.find(row=>row.id===selected);
  const update=(field:string,value:Json)=>item?context.change({componentId:component.id,prop:"items",itemId:titleText(item.id),field,value}):Promise.resolve(false);
  return <View style={column}>
    <Title colors={colors} value={component.props.title}/>
    <Caption colors={colors}>{items.length} cards. Select a card to edit or move it.</Caption>
    <ScrollView horizontal onLayout={event=>setAvailable(event.nativeEvent.layout.width)} showsHorizontalScrollIndicator={widths.reduce((total,width)=>total+width,0)+12*Math.max(0,widths.length-1)>available+1}><View style={{flexDirection:"row",gap:12}}>{columns.map((status,index)=>{
      const cards=items.filter(row=>row.status===status);
      return <View key={status} style={{...inset(colors),width:widths[index],gap:8}}>
        <View style={[row,{justifyContent:"space-between"}]}><Text selectable style={[heading(colors),{flex:1}]}>{status}</Text><StatusPill colors={colors} label={String(cards.length)}/></View>
        {cards.map(card=><Pressable key={titleText(card.id)} accessibilityRole="button" accessibilityState={{selected:selected===card.id,disabled:dirty&&selected!==card.id}} disabled={dirty&&selected!==card.id} accessibilityLabel={titleText(card.text)+", "+status} onPress={()=>{context.anchor({componentId:component.id});setSelected(titleText(card.id));}}
          style={({pressed})=>({...border(colors),borderColor:selected===card.id?colors.accentBorder??colors.accent:colors.border,backgroundColor:pressed||selected===card.id?colors.accentSoft??colors.surface2:colors.surface0,padding:12,minHeight:52,justifyContent:"center"})}><Text style={body(colors)}>{titleText(card.text)}</Text></Pressable>)}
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
  return <View style={controlStack}>
    <View style={[row,{justifyContent:"space-between"}]}>
      <Title colors={colors} value={component.props.title}/>
      <StatusPill colors={colors} label={ko?"이달 일정 "+count+"개":count+" events this month"} tone="info"/>
    </View>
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
      <Pressable accessibilityRole="button" accessibilityLabel={event.date+" "+event.title} accessibilityState={{selected:event.id===selected,expanded:event.id===selected,disabled:locked}} disabled={locked}
        onPress={()=>{setEditing(false);pickEvent(event.id);setMonth(event.date.slice(0,7));context.anchor({componentId:component.id});}}
        style={({pressed})=>[row,controlBox,{...border(colors),borderColor:event.id===selected?colors.accentBorder??colors.accent:colors.border,paddingHorizontal:10,
          backgroundColor:pressed||event.id===selected?colors.accentSoft??colors.surface2:colors.surface0}]}>
        {!day||event.date!==day?<Text style={[caption(colors),numeric]}>{mobile&&event.date.slice(0,4)===month.slice(0,4)?event.date.slice(5):event.date}</Text>:null}
        <Text selectable={event.id===selected} numberOfLines={event.id===selected?undefined:mobile?2:1} style={[body(colors),{flex:1}]}>{event.title}</Text>
        <Text style={caption(colors)}>{event.id===selected?"▴":"▾"}</Text>
      </Pressable>
      {event.id===selected&&editable?<View style={controlStack}>
        <View style={row}>
          <Action colors={colors} disabled={locked} label={ko?editing?"편집 닫기":"일정 편집":editing?"Close editor":"Edit event"} onPress={()=>setEditing(!editing)}/>
        </View>
        {editing?<View style={controlStack}>
          <EditField fieldKey={component.id+":"+selected+":text"} value={event.title} label={ko?"일정 제목":"Event title"} save={text=>update("text",text)} context={editContext} componentId={component.id}/>
          <EditField fieldKey={component.id+":"+selected+":date"} value={event.date} label={ko?"일정 날짜":"Event date (YYYY-MM-DD)"} dateInput
            validate={date=>isIsoDate(date)?undefined:ko?"유효한 날짜를 입력하세요.":"Enter a valid date (YYYY-MM-DD)."}
            save={async date=>{const ok=await update("date",date);if(ok){setMonth(date.slice(0,7));if(day)setDay(date);}return ok;}} context={editContext} componentId={component.id}/>
        </View>:null}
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

function Chart({ component, colors, marks }: { component: Component; colors: Colors; marks:string[] }) {
  const labels = values(component.props.labels), numbers = values(component.props.values).map(numberValue);
  const domain=barDomain(numbers);
  const [available,setAvailable]=useState(0);

  const unit=titleText(component.props.unit);
  const maxLabel=labels.reduce<number>((best,label)=>Math.max(best,estimateTextWidth(titleText(label))),44);
  const labelWidth=Math.min(Math.min(148,available*0.28),Math.max(44,maxLabel+12));
  const styleId=colors.styleId??"fieldwork";
  const maxNumber=Math.max(48,...numbers.map(n=>estimateTextWidth(displayValue(n))+12));
  const stacked=available<Math.max(300,labelWidth+maxNumber+120);
  const vertical=styleId==="fieldwork"&&labels.length>=2&&labels.length<=8&&domain.min>=0&&
    available>=labels.length*(Math.max(maxLabel,maxNumber)+12);
  return <View style={column} onLayout={event=>setAvailable(event.nativeEvent.layout.width)}>
    <View style={[row,{justifyContent:"space-between"}]}><Title value={component.props.title} colors={colors}/>{unit?<Caption colors={colors}>{unit}</Caption>:null}</View>
    {!labels.length?<Caption colors={colors}>No data to display.</Caption>:null}
    {vertical?<View style={{flexDirection:"row",gap:10}}>
      {labels.map((label,i)=>{
        const value=numbers[i]??0;
        const percent=domain.bar(value).width;
        return <BarValue key={i} colors={colors} text={marks[i]} style={{flex:1,alignItems:"center",gap:6}}>
          <View style={{height:118,width:"100%",alignItems:"center",justifyContent:"flex-end",borderBottomWidth:1,borderBottomColor:colors.border}}>
            <Text selectable style={[body(colors),numeric,{fontWeight:"700",marginBottom:5}]}>{displayValue(value)}</Text>
            <View style={{height:percent*0.88,width:"70%",maxWidth:64,borderTopLeftRadius:6,borderTopRightRadius:6,backgroundColor:seriesColor(colors,i)}}/>
          </View>
          <Text selectable style={caption(colors)}>{titleText(label)}</Text>
        </BarValue>;
      })}
    </View>:<View style={{gap:styleId==="ledger"?0:stacked?10:8}}>{labels.map((label, index) => {
      const num = numbers[index] ?? 0;
      const markColor = seriesColor(colors, index);
      const bar=domain.bar(num);
      const point=num<0?bar.left:bar.left+bar.width;
      const ledger=styleId==="ledger";
      const fieldwork=styleId==="fieldwork";
      const editorial=styleId==="editorial";
      const soft=styleId==="soft";
      const trackHeight=fieldwork?12:ledger?16:soft?18:editorial?10:6;
      const trackRadius=soft?999:fieldwork?3:ledger||editorial?0:2;
      const track=<View style={{height:trackHeight,marginHorizontal:editorial?4:0,flex:stacked?undefined:1,minWidth:0,backgroundColor:ledger||editorial?"transparent":colors.accentSoft??colors.surface2,borderRadius:trackRadius,overflow:ledger||editorial?"visible":"hidden",justifyContent:"center"}}>
        {ledger&&[0,25,50,75,100].map(t=><View key={t} style={{position:"absolute",left:(t+"%") as `${number}%`,top:1,bottom:1,width:1,backgroundColor:colors.border,opacity:0.65}}/>)}
        {editorial?<View style={{height:1,backgroundColor:colors.border}}/>:null}
        <View style={{position:"absolute",left:(bar.left+"%") as `${number}%`,top:ledger?5:editorial?3:0,height:ledger?6:editorial?4:trackHeight,width:(bar.width+"%") as `${number}%`,backgroundColor:markColor,borderRadius:soft?999:fieldwork?3:ledger?1:editorial?0:2}}/>
        {ledger&&bar.width>0?<View style={{position:"absolute",left:(point+"%") as `${number}%`,top:2,height:12,width:2,marginLeft:num<0?0:-2,backgroundColor:markColor}}/>:null}
        {editorial&&bar.width>0?<View style={{position:"absolute",left:(point+"%") as `${number}%`,top:1,height:8,width:8,borderRadius:4,marginLeft:-4,backgroundColor:markColor}}/>:null}
        {domain.min<0&&domain.max>0?<View style={{position:"absolute",left:(domain.zero+"%") as `${number}%`,top:0,bottom:0,width:1,backgroundColor:colors.foregroundMuted}}/>:null}
      </View>;
      const labelText=<Text selectable style={[body(colors),{flex:stacked?1:undefined,width:stacked?undefined:labelWidth}]}>{titleText(label)}</Text>;
      const numberText=<Text selectable style={[body(colors),numeric,{fontWeight:"600",minWidth:stacked?0:maxNumber,textAlign:"right"}]}>{displayValue(num)}</Text>;
      const style:ViewStyle=stacked?{gap:4}:ledger?{...row,...divider(colors),paddingVertical:6}:{flexDirection:"row",alignItems:"center",gap:12};
      return <BarValue key={index} text={marks[index]} colors={colors} style={style}>
        {stacked?<><View style={[row,{justifyContent:"space-between"}]}>{labelText}{numberText}</View>{track}</>:<>{labelText}{track}{numberText}</>}
      </BarValue>;
    })}</View>}
  </View>;
}

function Comparison({ component, colors, marks }: { component: Component; colors: Colors; marks:string[] }) {
  const items=values(component.props.rows).map(record);
  const domain=barDomain(items.map(item=>numberValue(item.value)));
  const styleId=colors.styleId??"fieldwork";
  const ledger=styleId==="ledger";
  const fieldwork=styleId==="fieldwork";
  const editorial=styleId==="editorial";
  const soft=styleId==="soft";
  return <View style={column}>
    <Title value={component.props.title} colors={colors}/>
    {items.map((value, i) => {
      const item = record(value);
      const num = numberValue(item.value);
      const markColor = seriesColor(colors, i);
      const bar=domain.bar(num);
      const point=num<0?bar.left:bar.left+bar.width;
      const barHeight=soft?12:fieldwork?8:4;
      const barRadius=soft?999:2;
      return <BarValue key={i} colors={colors} text={marks[i]} style={{gap:6,...(ledger&&i?divider(colors):{}),paddingVertical:ledger?5:2}}>
        <View style={[row,{justifyContent:"space-between"}]}><Text selectable style={[body(colors),{flex:1}]}>{titleText(item.name)}</Text><Text selectable style={[heading(colors),numeric]}>{displayValue(item.value)}</Text></View>
        {ledger||editorial?<View style={{height:7,marginHorizontal:editorial?4:0,justifyContent:"center"}}>
          <View style={{height:1,backgroundColor:colors.border}}/>
          <View style={{position:"absolute",height:3,top:2,left:(bar.left+"%") as `${number}%`,width:(bar.width+"%") as `${number}%`,backgroundColor:markColor}}/>
          {bar.width>0?(editorial
            ?<View style={{position:"absolute",height:7,width:7,borderRadius:3.5,top:0,left:(point+"%") as `${number}%`,marginLeft:-3.5,backgroundColor:markColor}}/>
            :<View style={{position:"absolute",height:7,top:0,width:2,left:(point+"%") as `${number}%`,marginLeft:num<0?0:-2,backgroundColor:markColor}}/>):null}
        </View>:<View style={{height:barHeight,backgroundColor:colors.accentSoft??colors.surface2,borderRadius:barRadius,overflow:"hidden"}}>
          <View style={{position:"absolute",height:barHeight,left:(bar.left+"%") as `${number}%`,width:(bar.width+"%") as `${number}%`,backgroundColor:markColor,borderRadius:barRadius}}/>
        </View>}
      </BarValue>;
    })}
  </View>;
}

function ChoiceForm({ component, context, questions }: { component: Component; context: Context; questions?: Component }) {
  const [sent, setSent] = useState(false);
  const { colors } = context;
  const styles=formStyle(colors);
  const {destination, picker, doneLabel} = useDeliveryPicker(context);
  const selected = titleText(component.props.selected);
  const options=values(component.props.options);
  const compact=options.length<=4&&options.every(option=>titleText(option).length<=24);
  const followUps = useFollowUps(questions,context,context.pending,() => setSent(false));
  useEffect(() => { setSent(false); }, [selected,destination,followUps.key]);
  return <View style={controlStack}>
    <Title value={component.props.title} colors={colors}/>
    <View style={compact?{flexDirection:"row",flexWrap:"wrap",gap:8}:{gap:6}}>
      {options.map((option,index)=><Pressable key={index} accessibilityRole="radio" aria-checked={option===selected} accessibilityState={{checked:option===selected,disabled:context.pending||!component.editable?.includes("selected")}} disabled={context.pending||!component.editable?.includes("selected")}
        onPress={()=>{context.anchor({componentId:component.id});void context.change({componentId:component.id,prop:"selected",value:option});}}
        style={({pressed})=>[row,controlBox,styles.choice(option===selected),{opacity:pressed?0.8:1,...(compact?{flexGrow:1,flexBasis:112,minWidth:0}:{})}]}>
        <View style={{width:18,height:18,borderRadius:9,borderWidth:1,borderColor:option===selected?styles.choiceText(true).color:colors.foregroundMuted,alignItems:"center",justifyContent:"center"}}>{option===selected?<View style={{width:10,height:10,borderRadius:5,backgroundColor:styles.choiceText(true).color}}/>:null}</View><Text style={[styles.choiceText(option===selected),{flex:1}]}>{titleText(option)}</Text>
      </Pressable>)}
    </View>
    {followUps.picker}
    <View style={row}>
      <Action label={sent ? doneLabel : context.preview ? (context.ko?"전달 미리보기":"Preview delivery")
        : destination==="composer" ? (context.ko?"입력창에 추가":"Add to message") : (context.ko?"제출":"Submit")}
        colors={colors} style={styles.button} textStyle={styles.buttonText} primary disabled={!selected||context.pending||!destination||context.dirtyIds?.has(component.id)||sent}
        onPress={() => { if(destination) void context.submit(component.id,followUps.selection,destination).then(setSent); }}/>
      {picker}
    </View>
  </View>;
}

function Calculator({ component, context }: { component: Component; context: Context }) {
  const { colors } = context;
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
  return <View style={controlStack}>
    <Title value={component.props.title} colors={colors}/>
    <View style={{...inset(colors),gap:4}}><Caption colors={colors}>Estimated total</Caption><Text selectable style={displayNumber(colors)}>{Number((preview*price).toFixed(8))}</Text><Caption colors={colors}>{preview} × {price} per unit</Caption></View>
    <Caption colors={colors}>Quantity</Caption>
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
      style={{minHeight:controlBox.minHeight,justifyContent:"center"}}>
      <View pointerEvents="none" style={{height:6,borderRadius:3,backgroundColor:colors.accentSoft??colors.border}}><View style={{height:6,borderRadius:3,backgroundColor:seriesColor(colors,0),width:(Math.max(0,Math.min(100,preview/max*100))+"%") as `${number}%`}}/><View style={{position:"absolute",left:(Math.max(0,Math.min(100,preview/max*100))+"%") as `${number}%`,top:-7,marginLeft:-10,width:20,height:20,borderRadius:10,backgroundColor:seriesColor(colors,0),borderColor:colors.surface0,borderWidth:2}}/></View>
    </DragArea>
    <View style={[row,{justifyContent:"space-between"}]}><Caption colors={colors}>0</Caption><Caption colors={colors}>{max}</Caption></View>
  </View>;
}

export function useUiPreferences(){
  const preferences=useSettings(appearance);
  const {locale}=useTranslation(pluginMessages);
  const ko=resolveUiLanguage(preferences.status==="ready"?preferences.values.language:"paseo",locale)==="ko";
  const paneLocation=preferences.status==="ready"?preferences.values.paneLocation:"explorer" as const;
  return {preferences,ko,paneLocation};
}

export function SurfaceContent({ surface, context, onMeasure,compact=false,themeOverride,accentOverride,componentThemesOverride }: { surface: SurfaceView; context: Context; onMeasure?: (componentId: string, y: number) => void;compact?:boolean;themeOverride?:ThemeId;accentOverride?:AccentSetting;componentThemesOverride?:Partial<ComponentThemes> }) {
  const mobile=useMobileLayout();
  const {preferences,ko}=useUiPreferences();
  const [showHistory,setShowHistory]=useState(false);
  const activeTheme=themeOverride??(preferences.status==="ready"?preferences.values.theme:"fieldwork");
  const activeAccent=accentOverride??(preferences.status==="ready"?preferences.values.accent:"paseo");
  const activeComponentThemes=componentThemesOverride??(preferences.status==="ready"?preferences.values.componentThemes:undefined);
  const paletteByTheme=useMemo(()=>{
    const entries = {} as Record<ThemeId, Colors>;
    for (const id of themeIds) entries[id] = themeColors(context.colors, id, activeAccent);
    return entries;
  },[context.colors,activeAccent]);
  const colorsFor=(type:string)=>paletteByTheme[resolveComponentTheme(type,activeTheme,activeComponentThemes)];
  const rootRef = useRef<View>(null);
  const componentRefs = useRef(new Map<string, View>());
  const rootOffset = useRef(0);
  const dirtyIds = useMemo(() => pendingControls(surface.components, context.dirtyIds), [surface.components,context.dirtyIds]);
  const {components,roots,groups,attached,inputs}=useMemo(()=>{
    const components=new Map(surface.components.map(component=>[component.id,component]));
    const childIds=new Set(surface.components.flatMap(component=>component.children??[]));
    const {groups,attached}=submissionLayout(components);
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
    return {components,groups,attached,inputs,roots:surface.components.filter(component=>!childIds.has(component.id))};
  },[surface.components]);
  function render(component: Component, visited: ReadonlySet<string>, contained=false, stretch=false): ReactNode {
    if (visited.has(component.id)) return null;
    const next = new Set(visited); next.add(component.id);
    const colors = colorsFor(component.type);
    const compContext = { ...context, selections:surface.selections, colors, ko, dirtyIds, agentId:context.preview?undefined:surface.agentId,
      formDestination:preferences.status==="ready"&&!preferences.saving?preferences.values.formDestination:undefined };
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
        content=<View style={column}>
          {component.type==="Chart"?<Chart component={component} colors={colors} marks={marks}/>:<Comparison component={component} colors={colors} marks={marks}/>}
          <DataQuestion context={compContext} title={titleText(props.title)} target="" values={marks}/>
        </View>; break;
      }
      case "InputForm": content = <InputForm component={component} context={compContext} questions={groups.get(component.id)?.questions}/>; break;
      case "TextInput": case "TextArea": case "NumberInput": case "DatePicker":
      case "Checkbox": case "Select": case "MultiSelect": case "Slider":
        content = <StandaloneInput component={component} context={compContext}/>; break;
      case "Button": case "QuickQuestions": case "GuidedChoice": case "WeightedChoice":
        content = <DecisionControl component={component} context={compContext} components={components} group={groups.get(component.id)}
          inputs={inputs.get(component.id)?.map(id=>render(components.get(id)!,next,true))}/>; break;
      case "Plot": case "DataView": case "Table": content = <Analytics component={component} context={compContext}/>; break;
      case "Tabs": content = <Tabs component={component} colors={colors}>{(component.children??[]).map(id => render(components.get(id)!,next))}</Tabs>; break;
      case "ChoiceForm":
      case "Form": content = <ChoiceForm component={component} context={compContext} questions={groups.get(component.id)?.questions}/>; break;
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
        content = <View style={component.type==="Row"?{flexDirection:"row",flexWrap:"wrap",gap:12,alignItems:"stretch"}:
          {gap:ledger?14:isCard?20:mobile?18:24}}>
          {isCard && titleText(component.props.title) ?
            <View style={[row,{justifyContent:"space-between"},ledger?{backgroundColor:colors.surface2,padding:9,margin:-10,marginBottom:0}:undefined]}>
              <Text selectable style={[sectionTitle(colors),{flexShrink:1}]}>{titleText(component.props.title)}</Text>
              {badge?render(badge,next,true):null}
            </View> : null}
          {(component.type==="Row"?children.map(id=>[id]):groupSiblings(badge?children.slice(1):children,components)).map((group,index) => {
            const id=group[0];
            const child = components.get(id);
            if(!child)return null;
            if(component.type!=="Row" && bareControls.has(child.type))return <View key={id} style={controlStack}>
              {group.map(control=>render(components.get(control)!,next,true))}
            </View>;
            if(group.length>1) return <View key={id} style={ledgerMetrics?{}:{flexDirection:"row",flexWrap:"wrap",gap:12}}>
              {group.map((id,index)=><View key={id} style={ledgerMetrics?divider(metricColors):{flexGrow:1,flexBasis:metricBasis(group.length,index),minWidth:0}}>
                {render(components.get(id)!,next,true)}
              </View>)}
            </View>;
            if(component.type==="Row"){
              const compactBadge=mobile&&child.type==="Badge";
              const flexBasis=child.type==="Metric"?metricBasis(metricRow?children.length:0,index):compactBadge?"auto":160;
              return <View key={id} style={{flexGrow:compactBadge?0:1,flexBasis,minWidth:0}}>{render(child,next,false,true)}</View>;
            }
            if(component.type==="Card")return <View key={id}>{render(child,next,true)}</View>;
            return render(child,next);
          })}
        </View>; break;
      }
      default: content = <Caption colors={colors}>Unsupported view: {component.type}</Caption>;
    }
    return <View key={component.id} collapsable={onMeasure?false:undefined} ref={onMeasure?node => { if (node) componentRefs.current.set(component.id,node); else componentRefs.current.delete(component.id); }:undefined}
      onLayout={onMeasure?event => {
        const root = rootRef.current, node = componentRefs.current.get(component.id);
        const fallback = rootOffset.current + event.nativeEvent.layout.y;
        if (root && node) node.measureLayout(root,(_x,y) => onMeasure(component.id,rootOffset.current+y),() => onMeasure(component.id,fallback));
        else onMeasure(component.id,fallback);
      }:undefined}
      style={[component.type==="Card"?section(colors):contained||bareControls.has(component.type)||["Column","Row","Text","Badge","Callout","Metric"].includes(component.type)||compact?undefined:card(colors),
        stretch?{flex:1}:undefined,showHistory&&surface.history?.highlight.includes(component.id)?{borderLeftColor:colors.accent,borderLeftWidth:3,paddingLeft:10}:undefined]}>
      {content}
    </View>;
  }
  return <View ref={onMeasure?rootRef:undefined} collapsable={onMeasure?false:undefined} onLayout={onMeasure?event => { rootOffset.current=event.nativeEvent.layout.y; }:undefined} style={{gap:24}}>
    {roots.map(component => render(component,new Set()))}
    <HistoryBar surface={surface} context={{...context,ko,colors:colorsFor("Text")}} expanded={showHistory} toggle={()=>setShowHistory(value=>!value)}/>
  </View>;
}


