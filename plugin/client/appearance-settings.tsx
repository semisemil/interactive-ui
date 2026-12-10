import { useEffect, useMemo, useState, useRef, type ReactNode } from "react";
import { useSettings, useTranslation, type PluginSurfaceProps } from "@getpaseo/plugin/client";
import { SettingsCard, SettingsSection, SettingsSelect, SettingsSwitch, TextInput } from "@getpaseo/plugin/client/ui";
import { Pressable, ScrollView, Text, View } from "react-native";
import {
  appearance,
  accentPresets,
  componentFamilies,
  contrastForeground,
  defaultComponentThemes,
  familyThemeIds,
  hexToRgb,
  rgbToHsl,
  hslToRgb,
  languageIds,
  paneLocationIds,
  parseColorInput,
  resolveUiLanguage,
  rgbToHex,
  themeColors,
  themeIds,
  type AccentSetting,
  type ComponentFamily,
  type ComponentThemes,
  type LanguageId,
  type PaneLocation,
  type Rgb,
  type ThemeId,
} from "./theme";
import { pluginMessages, settingsCopy, type SettingsCopy } from "./i18n";
import { body, caption, cardRadius, controlRadius, heading, input as inputStyle, numeric, seriesColor, type Colors } from "./design";
import { SurfaceContent } from "./surface-content";
import type { EditInput, SurfaceView, Json } from "../shared/surface";
import { DragArea } from "./drag-area";
import { sliderValue } from "./drag-math";
import { dataStyle } from "./data-styles";
import { sessionPreferences } from "../shared/session-mode";

type PreviewItem = { id: string; text?: string; date?: string; status?: string; done?: boolean };
type PreviewState = { revision: number; items: Record<string, Partial<PreviewItem>>; quantity: number;answers:Record<string,Json>;choice:string };
type PreviewEdit = Pick<EditInput, "componentId" | "prop" | "itemId" | "field" | "value">;

function usePluginPreferences() {
  const settings = useSettings(appearance);
  const { locale: hostLocale } = useTranslation(pluginMessages);
  const values = settings.status === "ready"
    ? settings.values
    : {
        theme: "fieldwork" as ThemeId,
        accent: "paseo" as AccentSetting,
        paneLocation: "explorer" as PaneLocation,
        language: "paseo" as LanguageId,
        formDestination: "send" as "send" | "composer",
        componentThemes: defaultComponentThemes,
      };
  const uiLang = resolveUiLanguage(values.language, hostLocale);
  const copy = settingsCopy[uiLang];
  const disabled = settings.status !== "ready" || settings.saving;

  function save(patch: Partial<typeof values>) {
    if (settings.status !== "ready") return;
    const next = {
      theme: patch.theme ?? values.theme,
      accent: patch.accent ?? values.accent,
      paneLocation: patch.paneLocation ?? values.paneLocation,
      language: patch.language ?? values.language,
      formDestination: patch.formDestination ?? values.formDestination,
      componentThemes: patch.componentThemes ?? values.componentThemes,
    };
    return settings.save(next, settings.revision);
  }

  return { settings, values, copy, disabled, save };
}

function SettingsErrors({ settings, colors }: { settings: ReturnType<typeof useSettings>; colors: Colors }) {
  return (
    <>
      {settings.status === "error" || settings.status === "invalid" ? <Text style={[body(colors), { color: colors.statusDanger }]}>{settings.error}</Text> : null}
      {settings.saveError ? <Text style={[body(colors), { color: colors.statusDanger }]}>{settings.saveError}</Text> : null}
    </>
  );
}

function SettingsColumns({ compact, controls, preview }: { compact: boolean; controls: ReactNode; preview: ReactNode }) {
  const [containerWidth, setContainerWidth] = useState(0);
  const wide = !compact && containerWidth >= 760;
  return (
    <View onLayout={event => setContainerWidth(event.nativeEvent.layout.width)}
      style={{ alignSelf: "stretch", flexShrink: 0, flexDirection: wide ? "row" : "column", alignItems: wide ? "flex-start" : "stretch", gap: 24 }}>
      <View style={{ flex: wide ? 1 : undefined, minWidth: 0, gap: 20 }}>{controls}</View>
      <View style={{ flex: wide ? 1.15 : undefined, minWidth: 0, gap: 16 }}>{preview}</View>
    </View>
  );
}

const maxPreviewHeight = 420;
function PreviewViewport({ children }: { children: ReactNode }) {
  const [contentHeight, setContentHeight] = useState(maxPreviewHeight);
  const height = Math.min(maxPreviewHeight, Math.max(1, Math.ceil(contentHeight)));
  return <View style={{ height, flexShrink: 0, overflow: "hidden" }}>
    <ScrollView testID="appearance-preview-scroll" style={{ flex: 1 }} nestedScrollEnabled
      keyboardShouldPersistTaps="handled" onContentSizeChange={(_, nextHeight) => setContentHeight(nextHeight)}>
      {children}
    </ScrollView>
  </View>;
}

function Thumbnail({ id, colors, family }: { id: ThemeId; colors: Colors; family?: ComponentFamily }) {
  const ledger = id === "ledger";
  const fieldwork = id === "fieldwork";
  const editorial = id === "editorial";
  const soft = id === "soft";
  const radius = soft ? 5 : ledger || editorial ? 0 : 2;
  const data = dataStyle(id);
  const frame = editorial
    ? { borderTopWidth: 1, borderTopColor: colors.border }
    : { borderWidth: 1, borderColor: colors.border, borderRadius: soft ? 8 : ledger ? 1 : 4 };
  const line = (width: number, color = colors.foregroundMuted) => (
    <View style={{ width: (width + "%") as `${number}%`, height: 1.5, borderRadius: radius, backgroundColor: color }} />
  );

  return (
    <View accessible={false} style={{ ...frame, backgroundColor: colors.surface0, height: 34, paddingHorizontal: 3, paddingVertical: 1, gap: 1, justifyContent: "center" }}>
      {family === "data" ? (
        <View style={{flexDirection:"row",gap:3,alignItems:"stretch"}}>
          <View style={{flex:2,gap:soft?2:1,...(ledger?{borderWidth:1,borderColor:colors.border,borderRadius:1}: {})}}>
            <View style={{flexDirection:"row",gap:2,padding:1,
              backgroundColor:data.table==="rounded-header"?colors.surface2:soft?colors.accentSoft??colors.surface2:colors.surface0,
              borderRadius:fieldwork||soft?3:0,borderBottomWidth:editorial?2:soft?0:1,
              borderColor:editorial?seriesColor(colors,0):colors.border}}>
              <View style={{flex:2}}>{line(75)}</View><View style={{flex:1,...(ledger?{borderLeftWidth:1,borderColor:colors.border}:{})}}>{line(85)}</View>
            </View>
            {[0,1,2].map(i=><View key={i} style={{flexDirection:"row",gap:2,padding:1,borderRadius:soft?3:0,
              backgroundColor:soft?colors.surface1:colors.surface0,borderBottomWidth:!soft&&i<2?1:0,borderColor:colors.border}}>
              <View style={{flex:2}}>{line(80,colors.foreground)}</View><View style={{flex:1,...(ledger?{borderLeftWidth:1,borderColor:colors.border}:{})}}>{line(70,colors.accentSecondary??colors.accent)}</View>
            </View>)}
          </View>
          <View style={{flex:1,gap:2}}>
            {[0,1,2].map(i=><View key={i} style={{flexDirection:"row",gap:2,alignItems:"center",
              ...(editorial?{borderLeftWidth:1,borderLeftColor:seriesColor(colors,0),paddingLeft:2}:soft?{backgroundColor:colors.surface1,borderRadius:3,padding:1}:{})}}>
              {!editorial?<View style={{width:fieldwork||soft?5:ledger?4:3,height:fieldwork||soft?5:ledger?4:3,
                borderRadius:ledger?1:3,borderWidth:fieldwork?1.5:0,borderColor:seriesColor(colors,0),backgroundColor:fieldwork?colors.surface0:seriesColor(colors,0)}}/>:null}
              <View style={{flex:1}}>{line(ledger?55:85,colors.foregroundMuted)}</View>
            </View>)}
          </View>
        </View>
      ) : family === "forms" ? (
        <View style={{gap:2,padding:1}}>
          <View style={{flexDirection:"row",gap:2}}>{[0,1].map(i=><View key={i} style={{width:16,height:3,borderRadius:soft?3:0,backgroundColor:i===0?colors.accent:colors.surface2}}/>)}</View>
          {[0,1].map(i=><View key={i} style={{gap:1}}>{line(45)}<View style={{height:6,borderWidth:editorial?0:1,borderBottomWidth:1,borderColor:colors.border,borderRadius:radius,backgroundColor:editorial?"transparent":colors.surface0}}/></View>)}
          <View style={{flexDirection:"row",gap:2}}>{[0,1,2].map(i=><View key={i} style={{width:10,height:5,borderRadius:soft?4:radius,backgroundColor:i===0?colors.accent:colors.surface2}}/>)}</View>
        </View>
      ) : family === "work" ? (
        [true, false, false].map((done, i) => (
          <View key={i} style={{ flexDirection: "row", alignItems: "center", gap: 3, paddingBottom: 1,
            borderBottomWidth: ledger || (id === "paseo" && i < 2) ? 1 : 0, borderColor: colors.border }}>
            <View style={{ width: fieldwork || soft ? 7 : 6, height: fieldwork || soft ? 7 : 6, borderWidth: 1, borderRadius: soft ? 5 : ledger || editorial ? 1 : 2,
              borderColor: done ? colors.accent : colors.border, backgroundColor: done ? colors.accent : colors.surface0, alignItems: "center", justifyContent: "center" }}>
              {done ? <Text style={{ color: colors.accentForeground, fontSize: 5, lineHeight: 6 }}>&#10003;</Text> : null}
            </View>
            <View style={{ flex: 1 }}>{line(i === 1 ? 65 : 90, done ? colors.foregroundMuted : colors.foreground)}</View>
          </View>
        ))
      ) : (
        <>
          {family !== "charts" ? (
            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
              <Text style={[numeric, { color: colors.foreground, fontSize: editorial ? 11 : 9, fontWeight: editorial ? "700" : "600", lineHeight: 11 }]}>72%</Text>
              <View style={{ width: 10, height: 2, borderRadius: radius, backgroundColor: colors.surface2 }} />
            </View>
          ) : null}
          {family === "summary" ? (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 2, padding: 2,
              ...(editorial ? { borderLeftWidth: 2, borderLeftColor: colors.accent } :
                ledger ? { borderTopWidth: 1, borderBottomWidth: 1, borderColor: colors.border } :
                { borderWidth: soft ? 0 : 1, borderColor: colors.border, borderRadius: soft ? 5 : 2, backgroundColor: soft ? colors.accentSoft ?? colors.surface2 : colors.surface1 }) }}>
              {!editorial ? <View style={{ width: fieldwork ? 5 : 4, height: fieldwork ? 5 : 4, borderRadius: 3, backgroundColor: id === "paseo" ? colors.foregroundMuted : colors.accent }} /> : null}
              <View style={{ flex: 1, gap: 2 }}>{line(80, colors.foreground)}{line(55)}</View>
            </View>
          ) : (
            <View style={{ gap: family === "charts" ? 3 : 1 }}>
              {[44, 86, 62].slice(0, family === "charts" ? 3 : 2).map((pct, index) => (
                <View key={pct} style={{ height: soft || fieldwork ? 5 : ledger || editorial ? 5 : 3,
                  backgroundColor: ledger || editorial ? colors.surface0 : colors.surface2, borderRadius: radius, justifyContent: "center" }}>
                  {ledger && [0, 50, 100].map(t => (
                    <View key={t} style={{ position: "absolute", left: (t + "%") as `${number}%`, top: 0, bottom: 0, width: 1, backgroundColor: colors.border }} />
                  ))}
                  {editorial ? <View style={{ height: 1, backgroundColor: colors.border }} /> : null}
                  <View style={{ position: "absolute", left: 0, width: (pct + "%") as `${number}%`,
                    height: ledger || editorial ? 2 : soft || fieldwork ? 5 : 3, backgroundColor: seriesColor(colors, index), borderRadius: radius }} />
                  {ledger || editorial ? <View style={{ position: "absolute", left: (pct + "%") as `${number}%`, marginLeft: -2,
                    width: editorial ? 4 : 2, height: 5, borderRadius: editorial ? 3 : 0, backgroundColor: seriesColor(colors, index) }} /> : null}
                </View>
              ))}
            </View>
          )}
        </>
      )}
    </View>
  );
}

function StyleCard({ label, accessibilityLabel, id, colors, family, selected, disabled, onPress }: {
  label: string; accessibilityLabel?: string; id: ThemeId; colors: Colors; family?: ComponentFamily;
  selected: boolean; disabled: boolean; onPress: () => void;
}) {
  return (
    <Pressable accessibilityRole="radio" accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ checked: selected, disabled }} disabled={disabled} onPress={onPress}
      style={({ pressed }) => ({
        flexBasis: 80, minWidth: 76, flexShrink: 1, padding: 4, gap: 2,
        borderWidth: 1, borderColor: selected ? seriesColor(colors, 0) : colors.border, borderRadius: 6,
        backgroundColor: selected || pressed ? colors.accentSoft ?? colors.surface2 : colors.surface1, opacity: disabled ? 0.6 : 1,
      })}>
      <Thumbnail id={id} colors={colors} family={family} />
      <View style={{ flexDirection: "row", alignItems: "center", gap: 2 }}>
        <Text numberOfLines={1} style={{ flex: 1, minWidth: 0, color: colors.foreground, fontSize: 10, lineHeight: 13, fontWeight: selected ? "700" : "500" }}>{label}</Text>
        <View style={{ width: 9, height: 9, borderRadius: 5, borderWidth: 1,
          borderColor: selected ? seriesColor(colors, 0) : colors.border, backgroundColor: selected ? seriesColor(colors, 0) : colors.surface1,
          alignItems: "center", justifyContent: "center" }}>
          {selected ? <Text style={{ color: contrastForeground(seriesColor(colors, 0)), fontSize: 7, lineHeight: 8, fontWeight: "700" }}>&#10003;</Text> : null}
        </View>
      </View>
    </Pressable>
  );
}

function ChannelSlider({ label, ariaLabel, value, tint, colors, disabled, onPreview, onChange, onCancel }: {
  label: string; ariaLabel: string; value: number; tint: string; colors: Colors; disabled: boolean;
  onPreview: (next: number) => void; onChange: (next: number) => void; onCancel: () => void;
}) {
  const pct = `${value / 255 * 100}%` as `${number}%`;
  return <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
    <Text style={[caption(colors), numeric, { width: 14, fontWeight: "600", color: colors.foreground }]}>{label}</Text>
    <DragArea accessibilityRole="adjustable" accessibilityLabel={ariaLabel} accessibilityValue={{ min: 0, max: 255, now: value }}
      accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
      onAccessibilityAction={event => { if (!disabled) onChange(Math.max(0, Math.min(255, value + (event.nativeEvent.actionName === "increment" ? 8 : -8)))); }}
      disabled={disabled} onPreview={({x}) => onPreview(sliderValue(x,255))} onCommit={({x}) => onChange(sliderValue(x,255))}
      onCancel={onCancel} style={{ flex: 1, minHeight: 28 }}>
      <View style={{ height: 6, borderRadius: 3, backgroundColor: colors.surface2 }}>
        <View style={{ height: 6, borderRadius: 3, width: pct, backgroundColor: tint }} />
        <View style={{ position: "absolute", left: pct, top: -5, marginLeft: -8, width: 16, height: 16, borderRadius: 8, backgroundColor: tint, borderWidth: 2, borderColor: colors.surface0 }} />
      </View>
    </DragArea>
    <Text style={[caption(colors), numeric, { width: 30, textAlign: "right" }]}>{value}</Text>
  </View>;
}

function InAppColorPicker({ hex, colors, disabled, copy, onPreview, onCommit, onCancel }: {
  hex: string; colors: Colors; disabled: boolean; copy: SettingsCopy;
  onPreview: (hex: string) => void; onCommit: (hex: string) => void; onCancel: () => void;
}) {
  const current = rgbToHsl(hexToRgb(hex) ?? { r: 101, g: 201, b: 186 });
  const hueRef = useRef(current.h);
  const dragKind = useRef<"hue" | "plane" | null>(null);
  const hueAnchor = useRef(current);
  if (!dragKind.current && current.s > 0.01) hueRef.current = current.h;
  const hue = hueRef.current;
  const colorAt = (h: number, s: number, l: number) => rgbToHex(hslToRgb({ h, s, l }));
  const hueAt = (x: number) => {
    const h = Math.min(359.99, x * 360);
    hueRef.current = h;
    const anchor = dragKind.current === "hue" ? hueAnchor.current : current;
    return colorAt(h, anchor.s > 0.01 ? anchor.s : 0.7, anchor.l > 0.02 && anchor.l < 0.98 ? anchor.l : 0.5);
  };
  const plane = (x: number, y: number) => colorAt(hueRef.current, x, 1-y);
  const cells = useMemo(() => Array.from({length: 12}, (_, y) => Array.from({length: 18}, (_, x) => colorAt(hue, x/17, 1-y/11))), [hue]);
  return <View style={{ gap: 8 }}>
    <Text style={caption(colors)}>{copy.colorHue}</Text>
    <DragArea disabled={disabled} accessibilityRole="adjustable" accessibilityLabel={copy.colorHue}
      accessibilityValue={{min:0,max:359,now:Math.round(hue)}}
      accessibilityActions={[{name:"increment"},{name:"decrement"}]}
      onAccessibilityAction={event => { if (!disabled) onCommit(hueAt(((hue+(event.nativeEvent.actionName==="increment"?10:-10)+360)%360)/360)); }}
      onStart={()=>{dragKind.current="hue";hueAnchor.current=current;}}
      onPreview={({x})=>onPreview(hueAt(x))} onCommit={({x})=>{const hex=hueAt(x);dragKind.current=null;onCommit(hex);}}
      onCancel={()=>{dragKind.current=null;onCancel();}}
      style={{height:24}}>
      <View style={{ flexDirection: "row", height: 18, borderRadius: 4, overflow: "hidden" }}>
        {Array.from({length:36},(_,i)=><View key={i} style={{flex:1,backgroundColor:colorAt(i*10,1,0.5)}}/>)}
      </View>
      <View style={{position:"absolute",left:`${hue/360*100}%`,marginLeft:-4,width:8,height:24,borderWidth:2,borderColor:colors.foreground,borderRadius:3}}/>
    </DragArea>
    <Text style={caption(colors)}>{copy.colorSaturationLightness}</Text>
    <DragArea disabled={disabled} accessibilityLabel={copy.colorSaturationLightness}
      onStart={()=>{dragKind.current="plane";}}
      onPreview={({x,y})=>onPreview(plane(x,y))} onCommit={({x,y})=>{const hex=plane(x,y);dragKind.current=null;onCommit(hex);}}
      onCancel={()=>{dragKind.current=null;onCancel();}}
      style={{height:132,borderRadius:5,overflow:"hidden"}}>
      <View style={{flex:1}}>{cells.map((line,y)=><View key={y} style={{flex:1,flexDirection:"row"}}>{line.map((color,x)=><View key={x} style={{flex:1,backgroundColor:color}}/>)}</View>)}</View>
      <View style={{position:"absolute",left:`${current.s*100}%`,top:`${(1-current.l)*100}%`,marginLeft:-6,marginTop:-6,width:12,height:12,borderRadius:6,borderWidth:2,borderColor:contrastForeground(hex),backgroundColor:hex}}/>
    </DragArea>
  </View>;
}

// Both tabs show the same examples, so a style change is directly comparable.
function buildPreview(copy: SettingsCopy, state: PreviewState, surfaceId: string, family?: ComponentFamily): SurfaceView {
  const p = copy.preview;
  const todos = [
    { id: "t1", text: p.todo1, done: true },
    { id: "t2", text: p.todo2, done: false },
  ];
  const milestones = [
    { id: "p1", text: p.milestone1, date: "2026-12-10", status: "done" },
    { id: "p2", text: p.milestone2, date: "2026-12-18", status: "in-progress" },
  ];
  const components: SurfaceView["components"] = [
    { id: "root", type: "Column", props: {}, children: ["summary", "charts", "data", "work", "forms"] },
    { id: "summary", type: "Card", props: { title: copy.families.summary.label }, children: ["m1", "m2", "progress", "badge", "note"] },
    { id: "m1", type: "Metric", props: { title: p.goalLabel, value: "72%", note: p.goalNote, tone: "good" } },
    { id: "m2", type: "Metric", props: { title: p.budgetLabel, value: p.budgetValue, note: p.budgetNote } },
    { id: "progress", type: "Progress", props: { title: p.progressTitle, value: 18, max: 25 } },
    { id: "badge", type: "Badge", props: { text: p.budgetNote, tone: "good" } },
    { id: "note", type: "Callout", props: { title: p.readyTitle, text: p.readyBody, tone: "good" } },
    { id: "charts", type: "Card", props: { title: copy.families.charts.label }, children: ["chart", "comp"] },
    { id: "chart", type: "Chart", props: { title: p.weeklyChart, labels: p.chartDays, values: [4, 7, 12], unit: p.chartUnit } },
    { id: "comp", type: "Comparison", props: { title: p.teamSpend, rows: [{ name: p.teamA, value: 320 }, { name: p.teamB, value: 190 }] } },
    { id: "data", type: "Card", props: { title: copy.families.data.label }, children: ["table", "timeline"] },
    { id: "table", type: "Table", props: { title: p.tableTitle, columns: p.tableCols, rows: p.tableRows } },
    { id: "timeline", type: "Timeline", props: { title: p.timelineTitle, items: [
      { time: p.timelineTimes[0], title: p.timelineEvents[0][0], text: p.timelineEvents[0][1] },
      { time: p.timelineTimes[1], title: p.timelineEvents[1][0], text: p.timelineEvents[1][1] },
    ] } },
    { id: "work", type: "Card", props: { title: copy.families.work.label }, children: ["todo", "plan", "calculator"] },
    { id: "todo", type: "Todo", props: { title: p.todoTitle, items: todos.map(item => ({ ...item, ...state.items[item.id] })) }, editable: ["items"] },
    { id: "plan", type: "Plan", props: { title: p.milestones, items: milestones.map(item => ({ ...item, ...state.items[item.id] })) }, editable: ["items"] },
    { id: "calculator", type: "Calculator", props: { title: p.calculatorTitle, quantity: state.quantity, unitPrice: 12 }, editable: ["quantity"] },
    {id:"forms",type:"Card",props:{title:copy.families.forms.label},children:["form-tabs"]},
    {id:"form-tabs",type:"Tabs",props:{title:p.form.tabsTitle,labels:[p.form.inputTab,p.form.choiceTab]},children:["input-form","quick-choice"]},
    {id:"input-form",type:"InputForm",props:{title:p.form.title,fields:[
      {id:"name",label:p.form.name,type:"text",required:true},
      {id:"note",label:p.form.note,type:"textarea"},
      {id:"rollout",label:p.form.singleChoice,type:"select",options:p.form.singleOptions},
      {id:"features",label:p.form.choice,type:"multiselect",options:p.form.options},
      {id:"approved",label:p.form.approved,type:"checkbox"},
    ],answers:state.answers,submitLabel:p.form.submit},editable:["answers"]},
    {id:"quick-choice",type:"ChoiceForm",props:{title:p.form.choice,options:p.form.options,selected:state.choice||p.form.options[0]},editable:["selected"]},
  ];
  const children = family ? components.find(component => component.id === family)?.children ?? [] : undefined;
  const selectedIds = new Set(children);
  function includeChildren(id:string) {
    for(const child of components.find(component=>component.id===id)?.children??[]) {
      if(!selectedIds.has(child)){selectedIds.add(child);includeChildren(child);}
    }
  }
  children?.forEach(includeChildren);
  const visibleComponents = children
    ? [{ id: "root", type: "Column", props: {}, children }, ...components.filter(component => selectedIds.has(component.id))]
    : components;
  return {
    agentId: "preview",
    surfaceId,
    title: p.title,
    revision: state.revision,
    presentation: "inline",
    deleted: false,
    conflicts: [],
    updatedAt: "",
    components: visibleComponents,
  };
}

function useAppearancePreview(copy: SettingsCopy, surfaceId: string, family?: ComponentFamily) {
  const [state, setState] = useState<PreviewState>({ revision: 1, items: {}, quantity: 4,answers:{},choice:"" });
  const preview = useMemo(() => buildPreview(copy, state, surfaceId, family), [copy, state, surfaceId, family]);

  async function change(edit: PreviewEdit): Promise<boolean> {
    const { componentId, prop, itemId, field, value } = edit;
    if(componentId==="input-form"&&prop==="answers"&&value&&typeof value==="object"&&!Array.isArray(value)) {
      setState(previous=>({...previous,revision:previous.revision+1,answers:value}));return true;
    }
    if(componentId==="quick-choice"&&prop==="selected"&&typeof value==="string") {
      setState(previous=>({...previous,revision:previous.revision+1,choice:value}));return true;
    }
    if (componentId === "calculator" && prop === "quantity" && typeof value === "number" && Number.isFinite(value) && value >= 0) {
      setState(previous => ({ ...previous, revision: previous.revision + 1, quantity: value }));
      return true;
    }
    if (prop !== "items") return false;
    const patch: Partial<PreviewItem> = {};
    if (componentId === "todo" && (itemId === "t1" || itemId === "t2") && field === "done" && typeof value === "boolean") {
      patch.done = value;
    } else if (componentId === "plan" && (itemId === "p1" || itemId === "p2") && typeof value === "string") {
      if (field === "date") patch.date = value;
      else if (field === "status") patch.status = value;
      else return false;
    } else return false;
    const id = itemId;
    setState(previous => ({
      ...previous,
      revision: previous.revision + 1,
      items: { ...previous.items, [id]: { ...previous.items[id], ...patch } },
    }));
    return true;
  }

  return { preview, change };
}

export function ThemeSettings({ theme, layout }: PluginSurfaceProps) {
  const { settings, values, copy, disabled, save } = usePluginPreferences();
  const { theme: selectedTheme, accent: selectedAccent } = values;

  const { preview, change: changePreview } = useAppearancePreview(copy, "appearance-preview");
  const [customDraft, setCustomDraft] = useState<`#${string}`>(() =>
    selectedAccent === "paseo" ? (parseColorInput(theme.colors.accent) ?? "#65C9BA") : selectedAccent,
  );
  const [colorText, setColorText] = useState<string>(customDraft);
  const [colorInvalid, setColorInvalid] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);

  useEffect(() => {
    if (selectedAccent !== "paseo") {
      setCustomDraft(selectedAccent);
      setColorText(selectedAccent);
      setColorInvalid(false);
    }
  }, [selectedAccent]);

  const followPaseo = selectedAccent === "paseo";
  const effectiveAccent: AccentSetting = followPaseo ? "paseo" : customDraft;
  const activeColors = themeColors(theme.colors, selectedTheme, effectiveAccent);
  const colorDisabled = disabled || followPaseo;
  const displayedHex = followPaseo ? parseColorInput(theme.colors.accent) ?? "#65C9BA" : customDraft;
  const rgb: Rgb = hexToRgb(displayedHex) ?? { r: 101, g: 201, b: 186 };

  function previewCustomHex(raw: string) {
    const parsed = parseColorInput(raw);
    if (!parsed) return;
    setCustomDraft(parsed);
    setColorText(parsed);
    setColorInvalid(false);
  }

  function applyCustomHex(raw: string) {
    const parsed = parseColorInput(raw);
    if (!parsed) return;
    setCustomDraft(parsed);
    setColorText(parsed);
    setColorInvalid(false);
    if (parsed !== selectedAccent) save({ accent: parsed });
  }

  function updateChannel(channel: keyof Rgb, value: number, commit: boolean) {
    const nextHex = rgbToHex({ ...rgb, [channel]: value });
    if (commit) applyCustomHex(nextHex);
    else previewCustomHex(nextHex);
  }

  function cancelColorDrag() {
    if (selectedAccent !== "paseo") previewCustomHex(selectedAccent);
  }

  function onColorTextChange(text: string) {
    setColorText(text);
    const parsed = parseColorInput(text);
    if (parsed) {
      setCustomDraft(parsed);
      setColorInvalid(false);
    } else {
      setColorInvalid(text.trim().length > 0);
    }
  }

  function commitColorText() {
    if (colorDisabled) return;
    const parsed = parseColorInput(colorText);
    if (parsed) {
      applyCustomHex(parsed);
    } else {
      setCustomDraft(selectedAccent);
      if (!colorText.trim()) setColorText(selectedAccent);
    }
  }

  return (
    <SettingsColumns compact={layout.compact} controls={<>
      <SettingsSection title={copy.themeSection}>
        <View accessibilityRole="radiogroup" style={{ flexDirection: "row", flexWrap: "wrap", gap: 4 }}>
          {themeIds.map(id => (
            <StyleCard key={id} id={id} label={copy.themes[id].label}
              accessibilityLabel={copy.themes[id].label + ". " + copy.themes[id].summary}
              colors={themeColors(theme.colors, id, effectiveAccent)} selected={id === selectedTheme} disabled={disabled}
              onPress={() => { if (id !== selectedTheme) save({ theme: id }); }} />
          ))}
        </View>
        <SettingsErrors settings={settings} colors={theme.colors} />
      </SettingsSection>

      <SettingsSection title={copy.accentSection}>
        <SettingsCard>
          <SettingsSwitch
            label={copy.followPaseoLabel}
            hint={copy.followPaseoHint}
            value={followPaseo}
            disabled={disabled}
            onValueChange={checked => {
              if (checked) {
                save({ accent: "paseo" });
              } else {
                const fallback = parseColorInput(customDraft) ?? parseColorInput(theme.colors.accent) ?? "#65C9BA";
                setCustomDraft(fallback);
                setColorText(fallback);
                setColorInvalid(false);
                save({ accent: fallback });
              }
            }}
          />
        </SettingsCard>

        <View style={{ borderWidth: 1, borderColor: activeColors.border, borderRadius: 10, backgroundColor: activeColors.surface1, padding: 12, gap: 10 }}>
          <View style={{ opacity: colorDisabled ? 0.55 : 1, gap: 10 }}>
            <Text style={[caption(activeColors), { fontWeight: "600" }]}>{copy.colorPresets}</Text>
            <View accessibilityRole="radiogroup" accessibilityLabel={copy.colorPresets}
              style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6 }}>
              {accentPresets.map(hex => {
                const selected = displayedHex === hex;
                return (
                  <Pressable key={hex} accessibilityRole="radio" accessibilityLabel={copy.presetColorLabel(hex)}
                    accessibilityState={{ checked: selected, disabled: colorDisabled }}
                    disabled={colorDisabled} onPress={() => applyCustomHex(hex)}
                    style={({ pressed }) => ({
                      width: 30, height: 30, borderRadius: 7, borderWidth: selected ? 2 : 1,
                      borderColor: selected ? activeColors.foreground : activeColors.border,
                      backgroundColor: hex, opacity: pressed ? 0.78 : 1,
                      alignItems: "center", justifyContent: "center",
                    })}>
                    {selected ? <Text style={{ color: contrastForeground(hex), fontSize: 12, fontWeight: "700" }}>&#10003;</Text> : null}
                  </Pressable>
                );
              })}
            </View>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={copy.openColorPicker}
                accessibilityState={{ disabled: colorDisabled, expanded: pickerOpen }}
                disabled={colorDisabled}
                onPress={() => setPickerOpen(open=>!open)}
                style={({ pressed }) => ({
                  width: 40,
                  height: 40,
                  borderRadius: controlRadius(activeColors),
                  backgroundColor: displayedHex,
                  borderWidth: 1,
                  borderColor: activeColors.border,
                  alignItems: "center",
                  justifyContent: "center",
                  opacity: pressed ? 0.8 : 1,
                })}
              >
                <Text style={{ color: contrastForeground(displayedHex), fontSize: 10, fontWeight: "700" }}>{copy.pickButton}</Text>
              </Pressable>
              <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
                <TextInput
                  accessibilityLabel={copy.colorInputLabel}
                  value={followPaseo ? displayedHex : colorText}
                  editable={!colorDisabled}
                  placeholder={copy.colorInputPlaceholder}
                  placeholderTextColor={activeColors.foregroundMuted}
                  autoCapitalize="characters"
                  autoCorrect={false}
                  onChangeText={onColorTextChange}
                  onBlur={commitColorText}
                  style={[
                    inputStyle(activeColors),
                    numeric,
                    { borderColor: !followPaseo && colorInvalid ? activeColors.statusDanger : activeColors.border },
                  ]}
                />
                <Text style={[caption(activeColors), numeric, !followPaseo && colorInvalid ? { color: activeColors.statusDanger } : undefined]}>
                  {!followPaseo && colorInvalid ? copy.colorInvalidHint : `rgb(${rgb.r}, ${rgb.g}, ${rgb.b})`}
                </Text>
              </View>
            </View>
            {pickerOpen ? <InAppColorPicker hex={displayedHex} colors={activeColors} disabled={colorDisabled} copy={copy} onPreview={previewCustomHex} onCommit={applyCustomHex} onCancel={cancelColorDrag}/> : null}
            <View style={{ gap: 3 }}>
              <ChannelSlider label="R" ariaLabel={copy.channelAriaLabel("R")} value={rgb.r} tint="#EF4444" colors={activeColors} disabled={colorDisabled} onPreview={v => updateChannel("r", v, false)} onChange={v => updateChannel("r", v, true)} onCancel={cancelColorDrag} />
              <ChannelSlider label="G" ariaLabel={copy.channelAriaLabel("G")} value={rgb.g} tint="#22C55E" colors={activeColors} disabled={colorDisabled} onPreview={v => updateChannel("g", v, false)} onChange={v => updateChannel("g", v, true)} onCancel={cancelColorDrag} />
              <ChannelSlider label="B" ariaLabel={copy.channelAriaLabel("B")} value={rgb.b} tint="#3B82F6" colors={activeColors} disabled={colorDisabled} onPreview={v => updateChannel("b", v, false)} onChange={v => updateChannel("b", v, true)} onCancel={cancelColorDrag} />
            </View>
          </View>
        </View>
      </SettingsSection>

    </>} preview={
      <SettingsSection
        title={copy.previewSection}
        trailing={
          <Text style={[caption(activeColors), { color: activeColors.series[0], fontWeight: "600" }]}>
            {copy.themes[selectedTheme].label} / {followPaseo ? copy.followPaseoShort : customDraft}
          </Text>
        }
      >
        <View style={{ borderWidth: 1, borderColor: activeColors.border, borderRadius: cardRadius(activeColors), backgroundColor: activeColors.surface0, padding: 12 }}>
          <PreviewViewport><SurfaceContent
            surface={preview}
            themeOverride={selectedTheme}
            accentOverride={effectiveAccent}
            componentThemesOverride={defaultComponentThemes}
            compact
            context={{
              colors: theme.colors,
              pending: false,
              dirty: () => {},
              anchor: () => {},
              change: changePreview,
              preview:true,
              async submit() { return true; },
            }}
          /></PreviewViewport>
        </View>
      </SettingsSection>
    } />
  );
}

export function ComponentThemeSettings({ theme, layout }: PluginSurfaceProps) {
  const { settings, values, copy, disabled, save } = usePluginPreferences();
  const { theme: baseTheme, accent: selectedAccent } = values;
  const [pendingThemes, setPendingThemes] = useState<ComponentThemes | null>(null);
  const componentThemes = pendingThemes ?? values.componentThemes;
  const activeColors = themeColors(theme.colors, baseTheme, selectedAccent);

  const [previewFamily, setPreviewFamily] = useState<ComponentFamily>(componentFamilies[0]);
  const { preview, change: changePreview } = useAppearancePreview(copy, "components-preview", previewFamily);
  const familyTheme = componentThemes[previewFamily];
  const previewThemeLabel = familyTheme === "inherit"
    ? copy.componentsInherit(copy.themes[baseTheme].label)
    : copy.themes[familyTheme].label;

  const hasOverrides = componentFamilies.some(family => componentThemes[family] !== "inherit");
  async function updateThemes(next: ComponentThemes) {
    setPendingThemes(next);
    try {
      await save({ componentThemes: next });
    } finally {
      setPendingThemes(null);
    }
  }

  return (
    <SettingsColumns compact={layout.compact} controls={<>
      <SettingsSection
        title={copy.componentsSection}
        trailing={hasOverrides ? (
          <Pressable
            accessibilityRole="button"
            disabled={disabled || pendingThemes !== null}
            onPress={() => void updateThemes(defaultComponentThemes)}
            style={({ pressed }) => ({ opacity: disabled ? 0.5 : pressed ? 0.7 : 1, paddingVertical: 2, paddingHorizontal: 4 })}
          >
            <Text style={[caption(activeColors), { color: activeColors.series[0], fontWeight: "600" }]}>{copy.componentsReset}</Text>
          </Pressable>
        ) : undefined}
      >
        <View style={{ gap: 14 }}>
          {componentFamilies.map(family => (
            <View key={family} style={{ gap: 5 }}>
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ selected: previewFamily === family }}
                onPress={() => setPreviewFamily(family)}
                style={({ pressed }) => ({
                  minHeight: 30, flexDirection: "row", alignItems: "center", justifyContent: "space-between",
                  paddingHorizontal: 7, paddingVertical: 4, borderRadius: 4, borderLeftWidth: 2,
                  borderLeftColor: previewFamily === family ? activeColors.series[0] : activeColors.border,
                  backgroundColor: previewFamily === family || pressed ? activeColors.accentSoft : activeColors.surface0,
                })}>
                <Text style={[heading(activeColors), { flex: 1, fontSize: 13, lineHeight: 18,
                  color: previewFamily === family ? activeColors.series[0] : activeColors.foreground }]}>
                  {copy.families[family].label}
                </Text>
                {previewFamily === family ? <Text style={[caption(activeColors), { fontSize: 10, lineHeight: 14 }]}>{copy.previewSection}</Text> : null}
              </Pressable>
              <View accessibilityRole="radiogroup" accessibilityLabel={copy.families[family].label}
                style={{ flexDirection: "row", flexWrap: "wrap", gap: 4 }}>
                {familyThemeIds.map(value => {
                  const id = value === "inherit" ? baseTheme : value;
                  const label = value === "inherit" ? copy.componentsDefault : copy.themes[id].label;
                  return <StyleCard key={value} label={label}
                    accessibilityLabel={value === "inherit" ? copy.componentsInherit(copy.themes[id].label) : label}
                    id={id} colors={themeColors(theme.colors, id, selectedAccent)} family={family}
                    selected={componentThemes[family] === value} disabled={disabled || pendingThemes !== null}
                    onPress={() => {
                      setPreviewFamily(family);
                      if (componentThemes[family] !== value) void updateThemes({ ...componentThemes, [family]: value });
                    }} />;
                })}
              </View>
            </View>
          ))}
        </View>
        <SettingsErrors settings={settings} colors={theme.colors} />
      </SettingsSection>

    </>} preview={
      <SettingsSection title={copy.componentsPreviewSection}>
        <View style={{ borderWidth: 1, borderColor: activeColors.border, borderRadius: cardRadius(activeColors), backgroundColor: activeColors.surface0, padding: 12, gap: 12 }}>
          <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 6,
            borderBottomWidth: 1, borderBottomColor: activeColors.border, paddingBottom: 9 }}>
            <Text style={[heading(activeColors), { flexShrink: 1 }]}>{copy.families[previewFamily].label}</Text>
            <View style={{ backgroundColor: activeColors.accentSoft, borderRadius: 5, paddingHorizontal: 7, paddingVertical: 3 }}>
              <Text style={[caption(activeColors), { color: activeColors.foreground, fontWeight: "600" }]}>{previewThemeLabel}</Text>
            </View>
          </View>
          <PreviewViewport><SurfaceContent
            surface={preview}
            themeOverride={baseTheme}
            accentOverride={selectedAccent}
            componentThemesOverride={componentThemes}
            compact
            context={{
              colors: theme.colors,
              pending: false,
              dirty: () => {},
              anchor: () => {},
              change: changePreview,
              preview:true,
              async submit() { return true; },
            }}
          /></PreviewViewport>
        </View>
      </SettingsSection>
    } />
  );
}

export function GeneralSettings({ theme }: PluginSurfaceProps) {
  const { settings, values, copy, disabled, save } = usePluginPreferences();
  const sessions=useSettings(sessionPreferences);
  const paneLocationOptions = useMemo(() => paneLocationIds.map(id => ({ label: copy.paneLocations[id], value: id })), [copy]);
  const languageOptions = useMemo(() => languageIds.map(id => ({ label: copy.languages[id], value: id })), [copy]);

  return (
    <View style={{ gap: 24 }}>
      <SettingsSection title={copy.languageSection}>
        <SettingsCard>
          <SettingsSelect
            label={copy.languageLabel}
            hint={copy.languageHint}
            value={values.language}
            options={languageOptions}
            disabled={disabled}
            onValueChange={value => { if (languageIds.includes(value as LanguageId)) save({ language: value as LanguageId }); }}
          />
        </SettingsCard>
        <SettingsErrors settings={settings} colors={theme.colors} />
      </SettingsSection>
      <SettingsSection title={copy.sessionSection}>
        <SettingsCard>
          <SettingsSelect label={copy.defaultModeLabel} hint={copy.defaultModeHint}
            value={sessions.status==="ready"?sessions.values.defaultMode:""}
            options={[{label:copy.modeChat,value:"inline"},{label:copy.modePanels,value:"panels"}]}
            disabled={sessions.status!=="ready"||sessions.saving}
            onValueChange={value=>{if(sessions.status==="ready"&&(value==="inline"||value==="panels"))void sessions.save({...sessions.values,defaultMode:value},sessions.revision);}}/>
        </SettingsCard>
        <SettingsErrors settings={sessions} colors={theme.colors}/>
      </SettingsSection>
      <SettingsSection title={copy.formSection}>
        <SettingsCard>
          <SettingsSelect label={copy.formDestinationLabel} hint={copy.formDestinationHint}
            value={values.formDestination}
            options={[{label:copy.formSend,value:"send"},{label:copy.formComposer,value:"composer"}]}
            disabled={disabled} onValueChange={value => {if(value==="send"||value==="composer")save({formDestination:value});}}/>
        </SettingsCard>
      </SettingsSection>
      <SettingsSection title={copy.panelSection}>
        <SettingsCard>
          <SettingsSelect
            label={copy.paneLocationLabel}
            hint={copy.paneLocationHint}
            value={values.paneLocation}
            options={paneLocationOptions}
            disabled={disabled}
            onValueChange={value => { if (paneLocationIds.includes(value as PaneLocation)) save({ paneLocation: value as PaneLocation }); }}
          />
        </SettingsCard>
      </SettingsSection>

    </View>
  );
}
