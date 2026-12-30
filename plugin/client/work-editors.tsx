import { plainText } from "../shared/markdown";
import { DisplayText } from "./display-text";
import { createContext, memo, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { Platform, Text, TextInput, View } from "react-native";
import { ScrollView } from "@getpaseo/plugin/client/ui";
import type { Context } from "./surface-context";
import { useCommitted, useDirtyFields } from "./edit-state";
import { operationId } from "./requests";
import { values, record, titleText } from "./component-values";
import { Table } from "./table";
import { CopyTable, useExplore, type Scalar } from "./explore-table";
import type { RecordColumns } from "../shared/records";
import type { RenderNode } from "../shared/answer-tree";
import type { Json } from "../shared/surface";
import {
  hasMaterial, materialPanel, materialInset, body, border, controlRadius, caption, divider, heading, input,
  inset, numeric, row, sizeStep, type Colors,
} from "./design";
import { MotionPressable, MotionDisclosure } from "./motion";
import { Action, Title, Caption, controlBoxFor, controlStackFor, HeaderRow, WithTrailingAction, useMobileLayout, ProgressTrack, StatusPill } from "./presentation";
import { spreadWidths } from "./responsive";
import { ChoiceIndicator, FieldControl } from "./field-controls";
import { QuickBoard } from "./quick-board";
import { CalendarGrid, shiftMonth, useEventSelection } from "./calendar-grid";
import { isIsoDate } from "../shared/date";
import { formStyle } from "./form-styles";

const nativeInputFloor = Platform.OS === "web" ? undefined : { minHeight: 44 };

type EditorProps = { component: RenderNode; context: Context };

// Keep an item open while any of its fields is dirty, even if a sibling finishes saving.
function useItemEditor(context: Context) {
  const { dirtyFields, setDirty } = useDirtyFields();
  const editContext: Context = {
    ...context,
    dirty(field, value) {
      setDirty(field, value);
      context.dirty(field, value);
    },
  };
  return { editContext, dirty: dirtyFields.size > 0 };
}

function useFieldDirty(key: string, dirty: boolean, report: Context["dirty"]) {
  const current = useRef(report);
  current.current = report;
  useEffect(() => { current.current(key, dirty); }, [key, dirty]);
  useEffect(() => () => current.current(key, false), [key]);
}

function EditField({ fieldKey, value, label, save, context, componentId, validate, dateInput }: {
  fieldKey: string; value: string; label: string; componentId: string;
  context: Pick<Context,"colors"|"ko"|"pending"|"focusField"|"anchor"|"dirty">;
  save: (value: string) => Promise<boolean>; validate?: (value: string) => string | undefined; dateInput?: boolean;
}) {
  // The saved value can be identical after normalization. Dropping the local
  // edit must update the cell even when its row does not render again.
  const [edit, setEdit] = useState<{ initial: string; draft: string }>();
  const draft = edit?.draft ?? value;
  const dirty = !!edit;
  const invalid = validate?.(draft);
  const conflict = dirty && value !== edit.initial;
  const saveLabel = conflict ? (context.ko ? "내 값 유지" : "Keep my value") : (context.ko ? "저장" : "Save");
  function setDraft(next: string) {
    setEdit(current => {
      const initial = current?.initial ?? value;
      return next === initial ? undefined : { initial, draft: next };
    });
  }
  useFieldDirty(fieldKey, dirty, context.dirty);
  const focus = {
    autoFocus: context.focusField === fieldKey,
    onFocus: () => context.anchor({ componentId, field: fieldKey }),
  };
  return (
    <View style={{ gap: 8 }}>
      {dateInput ? (
        <FieldControl {...focus} field={{ label, type: "date", options: [], required: false, hint: "" }}
          value={draft} colors={context.colors} ko={context.ko} disabled={context.pending}
          onChange={value => setDraft(String(value))} />
      ) : (
        <TextInput {...focus} accessibilityLabel={plainText(label)} value={draft} editable={!context.pending}
          onChangeText={setDraft} autoCapitalize="none"
          style={[
            { ...input(context.colors), borderColor: invalid ? context.colors.statusDanger : context.colors.border, minWidth: 112 },
            nativeInputFloor, { outlineStyle: "none" } as Record<string, unknown>,
          ]} />
      )}
      {conflict ? <Text selectable style={{ color: context.colors.statusWarning, fontSize: 12, lineHeight: 17 }}>Latest value: {value}. Keep your input or use the latest value.</Text> : null}
      {invalid ? <Text selectable style={{ color: context.colors.statusDanger, fontSize: 12, lineHeight: 17 }} accessibilityRole="alert">{invalid}</Text> : null}
      {dirty ? <View style={row}>
        <Action label={saveLabel} colors={context.colors} disabled={context.pending || Boolean(invalid)} primary
          accessibilityLabel={context.ko ? label + " " + saveLabel : saveLabel + (conflict ? " for " : " ") + label}
          onPress={async () => {
            if (!await save(draft)) return;
            setEdit(current => current === edit ? undefined : current);
          }} />
        <Action label={conflict ? (context.ko ? "최신 값 사용" : "Use latest") : (context.ko ? "되돌리기" : "Reset")} colors={context.colors} disabled={context.pending}
          onPress={() => setEdit(undefined)} />
      </View> : null}
    </View>
  );
}

function CheckRow({ id, label, done, index, colors, disabled, onToggle }: {
  id: string; label: string; done: boolean; index: number; colors: Colors; disabled: boolean; onToggle: (id: string, done: boolean) => void;
}) {
  const ledger = colors.styleId === "ledger", soft = colors.styleId === "soft";
  const styles = formStyle(colors), itemText = body(colors);
  return <MotionPressable accessibilityRole="checkbox" aria-checked={done} accessibilityState={{ checked: done, disabled }}
    accessibilityLabel={plainText(label)} disabled={disabled}
    onPress={() => onToggle(id, !done)}
    style={[row, controlBoxFor(colors), {
      paddingHorizontal: soft ? 10 : 4, gap: sizeStep(colors, 8, 10, 12), alignItems: "flex-start", flexWrap: "nowrap",
      ...(soft ? { borderRadius: controlRadius(colors) } : ledger || index ? divider(colors) : {}),
      backgroundColor: soft ? colors.surface0 : "transparent"
    }]}>
    {ledger ? <DisplayText style={[caption(colors), numeric, { lineHeight: itemText.lineHeight }]}>{String(index + 1).padStart(2, "0")}</DisplayText> : null}
    <ChoiceIndicator styles={styles} selected={done} multiple lineHeight={Number(itemText.lineHeight)} />
    <DisplayText style={[itemText, { color: done ? colors.foregroundMuted : colors.foreground, textDecorationLine: done ? "line-through" : "none", flex: 1 }]}>{label}</DisplayText>
  </MotionPressable>;
}
const BooleanRow = memo(CheckRow);

export function EditableRecords(props:EditorProps) {
  const {props:values}=props.component;
  const columns = values.columns as RecordColumns | undefined;
  if(columns?.headers)return <EditableTable {...props} headers={columns.headers} edit={columns.edit}/>;
  const month=columns?.month ?? values.month;
  if(month)return <DatedGrid {...props} initialMonth={String(month)} />;
  const edit=columns?.edit ?? ["date","status"];
  return edit.length===1 && edit[0]==="done" ? <CheckRows {...props}/>
    : <RecordRows {...props} edit={edit} statuses={columns?.statuses}/>;
}

// A save disables the editors, not the labels and layout of every row.
type CellContext=Pick<Context,"colors"|"ko"|"pending"|"focusField"|"anchor"|"dirty"|"change">;
const TableEditor=createContext<CellContext | null>(null);

function TableInput({componentId,itemId,field,label,value,editable}:{
  componentId:string;itemId:string;field:string;label:string;value:Scalar;editable:boolean;
}) {
  const editor=useContext(TableEditor)!;
  const save=(value:Json)=>editor.change({componentId,prop:"items",itemId,field,value});
  const disabled=!editable || editor.pending;
  const mark=useMemo(()=>field==="done" && <ChoiceIndicator styles={formStyle(editor.colors)} selected={!!value} multiple lineHeight={20}/>,
    [field,editor.colors,value]);
  if(field==="done")return <MotionPressable accessibilityRole="checkbox" accessibilityLabel={plainText(label)}
    aria-checked={!!value} accessibilityState={{checked:!!value,disabled}}
    disabled={disabled} onPress={()=>{editor.anchor({componentId});void save(!value);}}
    style={[controlBoxFor(editor.colors),{justifyContent:"center",alignItems:"center",minWidth:44}]}>
    {mark}
  </MotionPressable>;
  return <EditField fieldKey={componentId+":"+itemId+":"+field} componentId={componentId} context={editor} label={label}
    value={String(value)} dateInput={field==="date"} save={save}/>;
}

function EditableTable({component,context,headers,edit}:EditorProps & {headers:string[];edit:RecordColumns["edit"]}){
  const {colors,ko,pending,focusField}=context;
  const items=component.props.items as Scalar[][];
  // These are validated scalar rows, including hidden IDs. Reuse the sort
  // and column measurements when a different control changes the answer.
  const signature=JSON.stringify([headers,edit,items]);
  const data=useMemo(()=>({columns:headers,fields:edit,items,rows:items.map(row=>row.slice(1))}),[signature]);
  const {rows,sort,toggleSort}=useExplore(data);
  const editable=component.editable?.includes("items")===true;
  const componentId=component.id;
  const latest=useCommitted(context);
  const editor=useMemo<CellContext>(()=>({
    colors,ko,pending,focusField,
    anchor:target=>latest.current.anchor(target),
    dirty:(key,value)=>latest.current.dirty(key,value),
    change:edit=>latest.current.change(edit),
  }),[colors,ko,pending,focusField]);
  const editCell=useCallback((itemId:string,field:string,label:string,value:Scalar)=>
    editable || field==="done" ? <TableInput key={componentId+":"+itemId+":"+field} componentId={componentId}
      itemId={itemId} field={field} label={label} value={value} editable={editable}/> : null,[componentId,editable]);
  const table=useMemo(()=><Table columns={data.columns} fields={data.fields} rows={rows.map(row=>row.values)}
    itemIds={rows.map(row=>String(data.items[row.index][0]))} editCell={editCell}
    sort={sort} onSort={toggleSort} colors={colors} ko={ko} literal={false}/>,
    [data,rows,editCell,sort,toggleSort,colors,ko]);
  return <View style={controlStackFor(colors)}>
    <HeaderRow trailing={<View style={{flexDirection:"row",alignItems:"center"}}>
      <CopyTable columns={data.columns} rows={rows} colors={colors} ko={ko}/>
      {context.trailingAction}
    </View>}><Title value={component.props.title} colors={colors}/></HeaderRow>
    <TableEditor.Provider value={editor}>{table}</TableEditor.Provider>
  </View>;
}

function CheckRows({ component, context }: EditorProps) {
  const { colors } = context;
  const items = values(component.props.items).map(record);
  const editable = component.editable?.includes("items") === true;
  const completed = items.filter(item => item.done === true).length;
  const allDone = items.length > 0 && completed === items.length;
  const [pendingIds, setPendingIds] = useState<ReadonlySet<string>>(() => new Set());
  // Guard a duplicate press synchronously, including before React commits the
  // disabled state. Distinct item edits are serialized by context.change.
  const saving = useRef(pendingIds);
  const latest = useRef(context);
  latest.current = context;
  const toggle = useMemo(() => async (itemId: string, value: boolean) => {
    const current = latest.current;
    if (saving.current.has(itemId) || (current.pending && !saving.current.size)) return;
    saving.current = new Set(saving.current).add(itemId);
    setPendingIds(saving.current);
    try {
      current.anchor({ componentId: component.id });
      await current.change({ componentId: component.id, prop: "items", itemId, field: "done", value });
    } finally {
      const remaining = new Set(saving.current);
      remaining.delete(itemId);
      saving.current = remaining;
      setPendingIds(remaining);
    }
  }, [component.id]);
  return <View style={controlStackFor(colors)}>
    <HeaderRow trailing={context.trailingAction}>
      <Title value={component.props.title} colors={colors} />
      <StatusPill colors={colors} label={completed + " / " + items.length} tone="neutral" />
    </HeaderRow>
    <ProgressTrack colors={colors} value={completed} max={items.length} tone={allDone ? "good" : "info"} />
    {!items.length ? <Caption colors={colors}>No records yet.</Caption> : null}
    <View style={{ gap: colors.styleId === "soft" ? 6 : 0 }}>{items.map((item, index) => {
      const id = titleText(item.id);
      return <BooleanRow key={id || index} id={id} label={titleText(item.text)} done={item.done === true} index={index}
        colors={colors} disabled={!editable || pendingIds.has(id) || (context.pending && !pendingIds.size)} onToggle={toggle} />;
    })}</View>
  </View>;
}

function statusKey(status: string) {
  const key = status.trim().toLowerCase();
  return key === "in progress" ? "in-progress" : key;
}
const statusLabel = (status: string) => status === "in-progress" ? "In progress" : status === "done" ? "Done" : status === "pending" ? "Pending" : status;
function RecordRows({ component, context, edit, statuses }: EditorProps & RecordColumns) {
  const { colors, ko } = context;
  const items = values(component.props.items).map(record);
  const editable = component.editable?.includes("items") === true;
  const [selected,setSelected] = useState(() => items.find(item =>
    context.focusField?.startsWith(component.id + ":" + item.id + ":"))?.id);
  const { dirty, editContext } = useItemEditor(context);
  const tiled = colors.styleId === "soft" || hasMaterial(colors);
  const hasStatus=edit.includes("status"), hasDate=edit.includes("date"), hasCheck=edit.includes("done");
  const count=items.filter(item=>hasCheck ? item.done : statusKey(titleText(item.status))==="done").length;
  const options=statuses ?? ["pending","in-progress","done"];
  const progress=hasCheck || hasStatus && options.some(option=>statusKey(option)==="done");
  return <View style={controlStackFor(colors)}>
    <HeaderRow trailing={context.trailingAction}>
      <Title value={component.props.title} colors={colors} />
      <StatusPill colors={colors} label={progress ? count+" / "+items.length : String(items.length)} tone="neutral" />
    </HeaderRow>
    {!items.length ? <Caption colors={colors}>{ko?"항목이 없습니다.":"No records yet."}</Caption> : null}
    {items.map(item=>{
      const itemId=titleText(item.id), name=titleText(item.text), status=titleText(item.status);
      const key=statusKey(status);
      // Only default options have aliases. Custom values must round-trip exactly.
      const active=!statuses && options.includes(key) ? key : status;
      const update=(field:string,value:Json)=>context.change({componentId:component.id,prop:"items",itemId,field,value});
      const expanded=selected===itemId;
      const prefix=component.id+":"+itemId+":";
      return <View key={itemId} style={{
        ...(tiled ? { marginBottom: 6 } : divider(colors)),
        backgroundColor: expanded ? colors.accentSoft : tiled ? colors.surface0 : "transparent",
        ...(hasMaterial(colors) ? materialPanel(colors, expanded) : {}),
        borderRadius: expanded || tiled ? controlRadius(colors) : 0, paddingVertical: sizeStep(colors, 7, 10, 14),
        paddingHorizontal: expanded || tiled ? 10 : 2, gap: 10
      }}>
        <MotionPressable accessibilityRole="button" aria-expanded={expanded} accessibilityLabel={"Edit "+plainText(name)}
          accessibilityState={{ expanded, disabled: !editable || dirty }} disabled={!editable || dirty}
          onPress={() => { context.anchor({componentId:component.id}); setSelected(expanded?undefined:itemId); }}
          style={[row,{justifyContent:"space-between",minHeight:controlBoxFor(colors).minHeight}]}>
          <View style={{flex:1,minWidth:0,gap:3}}>
            <DisplayText style={heading(colors)}>{name}</DisplayText>
            {hasDate ? <DisplayText style={[caption(colors),numeric]}>{titleText(item.date)||"No date"}</DisplayText> : null}
          </View>
          {hasCheck ? <ChoiceIndicator styles={formStyle(colors)} selected={!!item.done} multiple lineHeight={20}/> : null}
          {hasStatus ? <StatusPill colors={colors} label={statuses?status:statusLabel(active)}
            tone={key==="done"?"good":key==="in-progress"?"info":"neutral"}/> : null}
          <DisplayText style={caption(colors)}>{expanded?"▴":"▾"}</DisplayText>
        </MotionPressable>
        {expanded && editable ? <MotionDisclosure style={{ ...divider(colors), paddingTop: 10, gap: 8 }}>
          <EditField fieldKey={prefix+"text"} componentId={component.id} label={ko?"제목":"Title"} value={name}
            context={editContext} save={text=>update("text",text)} />
          {edit.map(field=>field==="date" ? <View key={field}>
            <Caption colors={colors}>Date (YYYY-MM-DD)</Caption>
            <EditField fieldKey={prefix+field} componentId={component.id} label={"Date for "+name}
              value={titleText(item.date)} context={editContext}
              validate={date=>!date||isIsoDate(date)?undefined:"Enter a valid date (YYYY-MM-DD)"}
              save={date=>update(field,date)} />
          </View> : field==="done" ? <BooleanRow key={field} id={itemId} label={name} done={!!item.done}
            colors={colors} index={0} disabled={context.pending} onToggle={(_,next)=>void update(field,next)} />
            : <View key={field} style={row}>
              {Array.from(new Set([...options,active].filter(Boolean))).map(next=><Action key={next}
                label={statuses?next:statusLabel(next)} colors={colors} selected={next===active}
                disabled={context.pending} onPress={()=>{if(next!==active)void update(field,next);}} />)}
            </View>)}
        </MotionDisclosure> : null}
      </View>;
    })}
  </View>;
}

function AddItem({ component, context, label, create }: EditorProps & { label: string; create: (text: string) => Json }) {
  const [text, setText] = useState("");
  useFieldDirty(component.id + ":new-item", text.length > 0, context.dirty);
  return <View style={row}>
    <TextInput value={text} onChangeText={setText} editable={!context.pending} maxLength={3000}
      accessibilityLabel={plainText(label)} placeholder={plainText(label)} placeholderTextColor={context.colors.foregroundMuted}
      style={[input(context.colors), nativeInputFloor, { flex: 1, minWidth: 100 }]} />
    <Action label={context.ko ? "＋ 추가" : "＋ Add"} colors={context.colors} disabled={context.pending || !text.trim()}
      onPress={async () => {
        const value = [...values(component.props.items), create(text.trim())];
        if (await context.change({ componentId: component.id, prop: "items", value })) setText("");
      }} />
  </View>;
}

export function Kanban(props: EditorProps) {
  return props.component.props.quick ? <QuickBoard {...props}/> : <BoardEditor {...props}/>;
}

function BoardEditor({ component, context }: EditorProps) {
  const { colors } = context;
  const columns = values(component.props.columns).map(titleText), items = values(component.props.items).map(record);
  const editable = component.editable?.includes("items") === true;
  const [selected, setSelected] = useState<string>();
  const [available, setAvailable] = useState(0);
  const gutter = sizeStep(colors, 8, 12, 16);
  const widths = spreadWidths(columns.map(() => sizeStep(colors, 156, 176, 204)), available, gutter);
  const totalWidth = widths.reduce((total, width) => total + width, 0) + gutter * Math.max(0, widths.length - 1);
  const { dirty, editContext } = useItemEditor(context);
  const item = items.find(row => row.id === selected);
  const update = (field: string, value: Json) => item ? context.change({ componentId: component.id, prop: "items", itemId: titleText(item.id), field, value }) : Promise.resolve(false);
  const title = titleText(component.props.title).trim();
  return <View style={controlStackFor(colors)}>
    {title ? <Title colors={colors} value={title} trailing={context.trailingAction} /> : null}
    <WithTrailingAction trailing={title ? undefined : context.trailingAction}>
      <Caption colors={colors}>{items.length} cards. Select a card to edit or move it.</Caption>
    </WithTrailingAction>
    <ScrollView horizontal onLayout={event => setAvailable(event.nativeEvent.layout.width)} showsHorizontalScrollIndicator={totalWidth > available + 1}>
      <View style={{ flexDirection: "row", gap: gutter }}>
        {columns.map((status, index) => {
          const cards = items.filter(row => row.status === status);
          return <View key={status} style={{ ...inset(colors), width: widths[index], gap: 8 }}>
            <View style={[row, { justifyContent: "space-between" }]}>
              <DisplayText selectable style={[heading(colors), { flex: 1 }]}>{status}</DisplayText>
              <StatusPill colors={colors} label={String(cards.length)} />
            </View>
            {cards.map(card => {
              const active = selected === card.id, disabled = dirty && !active;
              const text = titleText(card.text);
              return <MotionPressable key={titleText(card.id)} accessibilityRole="button" aria-expanded={active}
                accessibilityState={{ selected: active, disabled }} disabled={disabled} accessibilityLabel={plainText(text) + ", " + plainText(status)}
                onPress={() => { context.anchor({ componentId: component.id }); setSelected(titleText(card.id)); }}
                style={{
                  ...border(colors), borderColor: active ? colors.accentBorder ?? colors.accent : colors.border,
                  ...(hasMaterial(colors) && !active ? materialInset(colors) : {
                    backgroundColor: active ? colors.accentSoft ?? colors.surface2 : colors.surface0,
                  }),
                  padding: gutter, minHeight: sizeStep(colors, 44, 52, 62), justifyContent: "center",
                }}>
                <DisplayText style={body(colors)}>{text}</DisplayText>
              </MotionPressable>;
            })}
            {!cards.length ? <Caption colors={colors}>No cards</Caption> : null}
          </View>;
        })}
      </View>
    </ScrollView>
    {editable ? <AddItem component={component} context={context} label="New card title" create={text => ({ id: operationId(), text, status: columns[0] })} /> : null}
    {item ? <View style={{ ...inset(colors), gap: 8 }}>
      <Title colors={colors} value={item.text} />
      {editable ? <EditField key={selected} fieldKey={component.id + ":" + selected + ":text"} value={titleText(item.text)}
        label="Card title" save={text => update("text", text)} context={editContext} componentId={component.id} /> : null}
      <Caption colors={colors}>Move to</Caption>
      <View style={row}>
        {columns.map(status => <Action key={status} label={status} colors={colors} selected={status === item.status}
          disabled={!editable || context.pending || status === item.status} onPress={() => { void update("status", status); }} />)}
      </View>
    </View> : null}
  </View>;
}

function DatedGrid({ component, context, initialMonth }: EditorProps & {initialMonth:string}) {
  const { colors, ko } = context;
  const events = values(component.props.items).map(record).map(item => ({ id: titleText(item.id), date: titleText(item.date), title: titleText(item.text) }));
  const editable = component.editable?.includes("items") === true;
  const mobile = useMobileLayout();
  const [view, setView] = useState({ initialMonth, month: initialMonth });
  const month = view.month;
  function setMonth(month: string) { setView({ initialMonth, month }); }
  const { day, selected, pickDay, pickEvent, setDay } = useEventSelection();
  const [editing, setEditing] = useState(false);
  const { dirty, editContext } = useItemEditor(context);
  const locked = context.pending || dirty;
  const item = events.find(event => event.id === selected);
  // Keep both drafts mounted while a saved date moves the event to another day.
  const visible = day ? events.filter(event => event.date === day || editing && event.id === selected) : events;
  function browse(date?: string) {
    setEditing(false);
    pickDay(date);
  }
  function changeMonth(value: string) {
    browse();
    setMonth(value);
  }
  // A pane patch replaces the calendar, not the user's unfinished text fields.
  if (view.initialMonth !== initialMonth) {
    setMonth(initialMonth);
    if (dirty) setDay(undefined);
    else browse();
  }
  const update = (field: string, value: Json) => item ? context.change({ componentId: component.id, prop: "items", itemId: item.id, field, value }) : Promise.resolve(false);
  const count = events.filter(event => event.date.startsWith(month)).length;
  return <View style={controlStackFor(colors)}>
    <HeaderRow trailing={context.trailingAction}>
      <Title colors={colors} value={component.props.title} />
      <StatusPill colors={colors} label={ko ? "이달 일정 " + count + "개" : count + " events this month"} tone="info" />
    </HeaderRow>
    <View style={[row, { justifyContent: "space-between" }]}>
      <Action colors={colors} label="‹" accessibilityLabel={ko ? "이전 달" : "Previous month"} disabled={locked || shiftMonth(month, -1) === month} onPress={() => changeMonth(shiftMonth(month, -1))} />
      <DisplayText selectable style={heading(colors)}>{month}</DisplayText>
      <Action colors={colors} label="›" accessibilityLabel={ko ? "다음 달" : "Next month"} disabled={locked || shiftMonth(month, 1) === month} onPress={() => changeMonth(shiftMonth(month, 1))} />
    </View>
    <CalendarGrid month={month} events={events} selected={day} colors={colors} ko={ko} onPick={locked ? undefined : browse} />
    {day ? <View style={[row, { justifyContent: "space-between" }]}>
      <DisplayText selectable style={heading(colors)}>{day}</DisplayText>
      <Action colors={colors} label={ko ? "전체 일정" : "All events"} disabled={locked} onPress={() => browse()} />
    </View> : null}
    {visible.map(event => <View key={event.id} style={{ gap: 8 }}>
      <MotionPressable accessibilityRole="button" aria-expanded={event.id===selected} accessibilityLabel={event.date + " " + plainText(event.title)}
        accessibilityState={{ selected: event.id === selected, expanded: event.id === selected, disabled: locked }} disabled={locked}
        onPress={() => { setEditing(false); pickEvent(event.id); setMonth(event.date.slice(0, 7)); context.anchor({ componentId: component.id }); }}
        style={[row, controlBoxFor(colors), {
          ...border(colors), borderColor: event.id === selected ? colors.accentBorder ?? colors.accent : colors.border, paddingHorizontal: 10,
          ...(hasMaterial(colors) && event.id !== selected ? materialInset(colors) : { backgroundColor: event.id === selected ? colors.accentSoft ?? colors.surface2 : colors.surface0 })
        }]}>
        {!day || event.date !== day ? <DisplayText style={[caption(colors), numeric]}>{mobile && event.date.slice(0, 4) === month.slice(0, 4) ? event.date.slice(5) : event.date}</DisplayText> : null}
        <DisplayText selectable={event.id === selected} numberOfLines={event.id === selected ? undefined : mobile ? 2 : 1} style={[body(colors), { flex: 1 }]}>{event.title}</DisplayText>
        <DisplayText style={caption(colors)}>{event.id === selected ? "▴" : "▾"}</DisplayText>
      </MotionPressable>
      {event.id === selected && editable ? <View style={controlStackFor(colors)}>
        <View style={row}>
          <Action colors={colors} disabled={locked} label={ko ? editing ? "편집 닫기" : "일정 편집" : editing ? "Close editor" : "Edit event"} onPress={() => setEditing(!editing)} />
        </View>
        {editing ? <MotionDisclosure style={controlStackFor(colors)}>
          <EditField fieldKey={component.id + ":" + selected + ":text"} value={event.title} label={ko ? "일정 제목" : "Event title"}
            save={text => update("text", text)} context={editContext} componentId={component.id} />
          <EditField fieldKey={component.id + ":" + selected + ":date"} value={event.date} label={ko ? "일정 날짜" : "Event date (YYYY-MM-DD)"} dateInput
            validate={date => isIsoDate(date) ? undefined : ko ? "유효한 날짜를 입력하세요." : "Enter a valid date (YYYY-MM-DD)."}
            context={editContext} componentId={component.id}
            save={async date => {
              if (!await update("date", date)) return false;
              setMonth(date.slice(0, 7));
              if (day) setDay(date);
              return true;
            }} />
        </MotionDisclosure> : null}
      </View> : null}
    </View>)}
    {!visible.length ? <Caption colors={colors}>{ko ? "일정이 없습니다." : "No events scheduled."}</Caption> : null}
    {editable ? <AddItem component={component} context={context} label={ko ? "새 일정 제목" : "New event title"} create={text => ({ id: operationId(), text, date: day ?? month + "-01" })} /> : null}
  </View>;
}
