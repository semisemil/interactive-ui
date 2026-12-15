import { useEffect, useMemo, useState, useRef, type ReactNode } from "react";
import { useSettings, useTranslation, type PluginSurfaceProps } from "@getpaseo/plugin/client";
import { SettingsCard, SettingsSection, SettingsSelect, SettingsSwitch, TextInput } from "@getpaseo/plugin/client/ui";
import { Pressable, ScrollView, Text, View, type ViewStyle } from "react-native";
import {
  appearance,
  accentPresets,
  componentGroups,
  componentThemeIds,
  componentThemeSetting,
  styledComponents,
  contrastForeground,
  defaultComponentThemes,
  hexToRgb,
  rgbToHsl,
  hslToRgb,
  languageIds,
  paneLocationIds,
  parseColorInput,
  resetComponentThemes,
  resolveUiLanguage,
  rgbToHex,
  themeColors,
  themeIds,
  type AccentSetting,
  type SecondaryAccentSetting,
  type ComponentGroup,
  type StyledComponent,
  type ComponentThemes,
  type ComponentSizes,
  type LanguageId,
  type PaneLocation,
  type Rgb,
  type ThemeId,
} from "./theme";
import { pluginMessages, settingsCopy, type SettingsCopy } from "./i18n";
import { body, caption, cardRadius, controlRadius, heading, input as inputStyle, numeric, seriesColor, type Colors } from "./design";
import { SurfaceContent } from "./surface-content";
import { DragArea } from "./drag-area";
import { sliderValue } from "./drag-math";
import { buildPreview, editPreview, type PreviewEdit, type PreviewState } from "./appearance-preview";
import { defaultProactiveUi, sessionPreferences } from "../shared/session-mode";
import { datasetPreferences, defaultFileMiB, maximumFileMiB } from "../shared/dataset";

function usePluginPreferences() {
  const settings = useSettings(appearance);
  const { locale: hostLocale } = useTranslation(pluginMessages);
  const values = settings.status === "ready"
    ? settings.values
    : {
        theme: "fieldwork" as ThemeId,
        accent: "paseo" as AccentSetting,
        secondaryAccent: "auto" as SecondaryAccentSetting,
        paneLocation: "explorer" as PaneLocation,
        language: "paseo" as LanguageId,
        formDestination: "send" as "send" | "composer",
        componentThemes: defaultComponentThemes,
        componentSizes: undefined as ComponentSizes | undefined,
      };
  const uiLang = resolveUiLanguage(values.language, hostLocale);
  const copy = settingsCopy[uiLang];
  const disabled = settings.status !== "ready" || settings.saving;

  function save(patch: Partial<typeof values>) {
    if (settings.status !== "ready") return;
    // An explicit undefined clears the last override; an omitted key preserves it.
    const sizes = Object.hasOwn(patch,"componentSizes") ? patch.componentSizes : values.componentSizes;
    const next = {
      theme: patch.theme ?? values.theme,
      accent: patch.accent ?? values.accent,
      secondaryAccent: patch.secondaryAccent ?? values.secondaryAccent,
      paneLocation: patch.paneLocation ?? values.paneLocation,
      language: patch.language ?? values.language,
      formDestination: patch.formDestination ?? values.formDestination,
      componentThemes: patch.componentThemes ?? values.componentThemes,
      ...(sizes ? {componentSizes:sizes} : {}),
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

function SettingsColumns({ compact, controls, preview }: { compact: boolean; controls: (stacked: boolean, width: number) => ReactNode; preview: ReactNode }) {
  const [containerWidth, setContainerWidth] = useState(0);
  const wide = !compact && containerWidth >= 760;
  return (
    <View onLayout={event => setContainerWidth(event.nativeEvent.layout.width)}
      style={{ alignSelf: "stretch", flexShrink: 0, flexDirection: wide ? "row" : "column", alignItems: wide ? "flex-start" : "stretch", gap: 24 }}>
      <View style={{ flex: wide ? 1 : undefined, minWidth: 0, gap: 20 }}>{controls(!wide, containerWidth)}</View>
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

function Thumbnail({ id, colors }: { id: ThemeId; colors: Colors }) {
  const ledger = id === "ledger";
  const fieldwork = id === "fieldwork";
  const editorial = id === "editorial";
  const soft = id === "soft";
  const radius = soft ? 5 : ledger || editorial ? 0 : 2;
  const frame = editorial
    ? { borderTopWidth: 1, borderTopColor: colors.border }
    : { borderWidth: 1, borderColor: colors.border, borderRadius: soft ? 8 : ledger ? 1 : 4 };
  const line = (width: number, color = colors.foregroundMuted) => (
    <View style={{ width: (width + "%") as `${number}%`, height: 1.5, borderRadius: radius, backgroundColor: color }} />
  );

  return (
    <View accessible={false} style={{ ...frame, backgroundColor: colors.surface0, height: 34, paddingHorizontal: 3, paddingVertical: 1, gap: 1, justifyContent: "center" }}>
        <View style={{gap:3}}>
          {ledger?[0,1,2].map(i=><View key={i} style={{flexDirection:"row",justifyContent:"space-between",paddingVertical:2,borderBottomWidth:1,borderColor:colors.border}}>
            {line(38)}{line(22,i===0?seriesColor(colors,0):colors.foreground)}
          </View>):<View style={{flexDirection:"row",gap:3}}>
            {["72%","38"].map((value,i)=>{
              const bg=soft?(i?colors.secondarySoft:colors.primarySoft):fieldwork?(i?colors.surface2:colors.highlight):"transparent";
              return <View key={value} style={{flex:1,backgroundColor:bg,borderRadius:radius,padding:3,gap:2,alignItems:soft?"center":"flex-start"}}>
                <Text style={[numeric,{color:bg&&bg!=="transparent"?contrastForeground(bg):colors.foreground,fontSize:editorial?11:9,fontWeight:"700",lineHeight:11}]}>{value}</Text>
                {line(58,fieldwork&&!i?contrastForeground(bg!):colors.foregroundMuted)}
              </View>;
            })}
          </View>}
          <View style={{height:soft?4:2,backgroundColor:colors.surface2,borderRadius:radius}}>{line(72,seriesColor(colors,0))}</View>
        </View>

    </View>
  );
}

function StyleCard({ label, accessibilityLabel, id, colors, selected, disabled, onPress }: {
  label: string; accessibilityLabel?: string; id: ThemeId; colors: Colors;
  selected: boolean; disabled: boolean; onPress: () => void;
}) {
  return (
    <Pressable accessibilityRole="radio" accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ checked: selected, disabled }} disabled={disabled} onPress={onPress}
      style={({ pressed }) => ({
        flexBasis: 88, minWidth: 82, flexShrink: 1, padding: 5, gap: 5,
        borderWidth: 1, borderColor: selected ? seriesColor(colors, 0) : colors.border, borderRadius: 6,
        backgroundColor: selected || pressed ? colors.accentSoft ?? colors.surface2 : colors.surface1, opacity: disabled ? 0.6 : 1,
      })}>
      <Thumbnail id={id} colors={colors} />
      <View style={{ flexDirection: "row", alignItems: "center", gap: 2 }}>
        <Text numberOfLines={1} style={{ flex: 1, minWidth: 0, color: colors.foreground, fontSize: 12, lineHeight: 16, fontWeight: selected ? "700" : "500" }}>{label}</Text>
        <View style={{ width: 12, height: 12, borderRadius: 6, borderWidth: 1,
          borderColor: selected ? seriesColor(colors, 0) : colors.border, backgroundColor: selected ? seriesColor(colors, 0) : colors.surface1,
          alignItems: "center", justifyContent: "center" }}>
          {selected ? <Text style={{ color: contrastForeground(seriesColor(colors, 0)), fontSize: 9, lineHeight: 10, fontWeight: "700" }}>&#10003;</Text> : null}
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
function useAppearancePreview(copy: SettingsCopy, surfaceId: string, type?: StyledComponent) {
  const [state, setState] = useState<PreviewState>({revision:1, changes:{}});
  const preview = useMemo(() => buildPreview(copy,surfaceId,state,type), [copy,surfaceId,state,type]);

  async function change(edit: PreviewEdit) {
    setState(previous => editPreview(previous, preview, edit));
    return true;
  }

  return {preview, change};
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
    <SettingsColumns compact={layout.compact} controls={() => <>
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
  const { theme: baseTheme, accent } = values;
  const [pending, setPending] = useState<ComponentThemes | null>(null);
  const [selected, setSelected] = useState<StyledComponent>("Metric");
  const colors = themeColors(theme.colors, "paseo", accent);
  const themes = pending ?? values.componentThemes;
  const pick = componentThemeSetting(selected, themes);
  const hasOverrides = styledComponents.some(type => componentThemeSetting(type, themes) !== "inherit");
  const { preview, change } = useAppearancePreview(copy, "components-preview", selected);
  const groups = Object.keys(componentGroups) as ComponentGroup[];
  const activeGroup = groups.find(group => componentGroups[group].some(type => type === selected))!;
  const locked = disabled || pending !== null;
  const inherited = copy.componentsInherit(copy.themes[baseTheme].label);

  async function updateThemes(next: ComponentThemes) {
    setPending(next);
    try {
      await save({componentThemes: next});
    } finally {
      setPending(null);
    }
  }

  const items = (tileWidth?: ViewStyle["flexBasis"]) => componentGroups[activeGroup].map(type => {
    const current = type === selected;
    const value = componentThemeSetting(type, themes);
    return <Pressable key={type} accessibilityRole="button" accessibilityLabel={copy.components[type]}
      accessibilityState={{selected:current}} onPress={() => setSelected(type)}
      style={({pressed}): ViewStyle => ({
        ...(tileWidth ? {flexGrow:1, flexBasis:tileWidth, gap:2} : {flexDirection:"row", alignItems:"center", gap:8}),
        minHeight:44, paddingHorizontal:12, paddingVertical:8, borderRadius:8,
        backgroundColor:current ? colors.accentSoft : pressed ? colors.surface2 : "transparent",
      })}>
      <Text style={[body(colors), !tileWidth && {flex:1}, {fontWeight:current?"700":"500", color:current?colors.accentInk:colors.foreground}]}>{copy.components[type]}</Text>
      <Text style={[caption(colors), value!=="inherit" && {fontWeight:"600",color:colors.foreground}]}>
        {value==="inherit" ? copy.componentsDefault : copy.themes[value].label}
      </Text>
    </Pressable>;
  });

  return <SettingsColumns compact={layout.compact} controls={(stacked, width) =>
    <SettingsSection title={copy.componentsSection} trailing={hasOverrides ? (
      <Pressable accessibilityRole="button" disabled={locked} onPress={() => void updateThemes(resetComponentThemes(themes))}
        style={({pressed}) => ({opacity: locked || pressed ? 0.6 : 1, paddingVertical:4})}>
        <Text style={[caption(colors), {color:colors.accentInk, fontWeight:"600"}]}>{copy.componentsReset}</Text>
      </Pressable>
    ) : undefined}>
      <View style={{backgroundColor:colors.surface1,borderRadius:12,paddingHorizontal:12}}>
        {stacked ? <>
          <SettingsSelect label={copy.groupLabel} value={activeGroup}
            options={groups.map(group => ({label:copy.groups[group],value:group}))}
            onValueChange={value => { if (Object.hasOwn(componentGroups,value)) setSelected(componentGroups[value as ComponentGroup][0]); }}/>
          <View style={{flexDirection:"row",flexWrap:"wrap",gap:4,paddingBottom:8}}>
            {items(width < 460 && componentGroups[activeGroup].length === 4 ? "48%" : 104)}
          </View>
        </> : groups.map((group,index) => {
          const open = group === activeGroup;
          const pinned = componentGroups[group].filter(type => componentThemeSetting(type,themes)!=="inherit").length;
          return <View key={group} style={{borderTopWidth:index?1:0,borderColor:colors.border}}>
            <Pressable accessibilityRole="button" accessibilityLabel={copy.groups[group]}
              accessibilityState={{expanded:open}} aria-expanded={open}
              onPress={() => { if(!open) setSelected(componentGroups[group][0]); }}
              style={({pressed}) => ({minHeight:44,flexDirection:"row",alignItems:"center",gap:8,opacity:pressed?0.7:1})}>
              <Text style={[body(colors),{flex:1,fontWeight:"600"}]}>{copy.groups[group]}</Text>
              {pinned>0?<Text style={[caption(colors),numeric,{color:colors.accentInk}]}>{copy.customCount(pinned)}</Text>:null}
              <Text style={{fontSize:18,color:colors.foregroundMuted,width:16,textAlign:"center",transform:[{rotate:open?"90deg":"0deg"}]}}>›</Text>
            </Pressable>
            {open?<View style={{paddingBottom:8,paddingLeft:4,gap:2}}>{items()}</View>:null}
          </View>;
        })}
      </View>
    </SettingsSection>
  } preview={
    <SettingsSection title={copy.componentsPreviewSection}>
      <View style={{gap:16}}>
        <View style={{flexDirection:"row",flexWrap:"wrap",alignItems:"baseline",gap:8}}>
          <Text style={{color:colors.foreground,fontSize:20,lineHeight:27,fontWeight:"700"}}>{copy.components[selected]}</Text>
          {selected!==copy.components[selected]?<Text style={caption(colors)}>{selected}</Text>:null}
        </View>
        <View accessibilityRole="radiogroup" accessibilityLabel={copy.components[selected]} style={{flexDirection:"row",flexWrap:"wrap",gap:6}}>
          {componentThemeIds.map(value => {
            const checked = value === pick;
            const label = value === "inherit" ? copy.componentsDefault : copy.themes[value].label;
            return <Pressable key={value} accessibilityRole="radio" accessibilityLabel={value==="inherit"?inherited:label}
              aria-checked={checked} accessibilityState={{checked,disabled:locked}} disabled={locked}
              onPress={() => { if (!checked) void updateThemes({...themes,byType:{...themes.byType,[selected]:value}}); }}
              style={({pressed}) => ({
                flexDirection:"row",alignItems:"center",gap:8,flexBasis:"30%",flexGrow:1,minWidth:94,minHeight:42,
                paddingHorizontal:10,paddingVertical:8,borderWidth:1,borderRadius:8,
                borderColor:checked?colors.accentInk:colors.border,
                backgroundColor:checked?colors.accentSoft:pressed?colors.surface2:colors.surface1,
                opacity:locked&&!checked?0.6:1,
              })}>
              <View style={{height:14,width:14,borderRadius:7,borderWidth:checked?4:1,borderColor:checked?colors.accentInk:colors.foregroundMuted}}/>
              <Text style={[body(colors),{flexShrink:1,fontWeight:checked?"700":"500"}]}>{label}</Text>
            </Pressable>;
          })}
        </View>
        <SettingsErrors settings={settings} colors={colors}/>
        <View style={{gap:8}}>
          <View style={{flexDirection:"row",alignItems:"center",justifyContent:"space-between",flexWrap:"wrap",gap:4}}>
            <Text style={caption(colors)}>{copy.previewSection}</Text>
            <Text style={[caption(colors),{fontWeight:"600",color:colors.foreground}]}>{pick==="inherit"?inherited:copy.themes[pick].label}</Text>
          </View>
          <View style={{borderWidth:1,borderColor:colors.border,borderRadius:12,padding:12,backgroundColor:colors.surface0}}>
            <PreviewViewport key={selected}>
              <SurfaceContent surface={preview} themeOverride={baseTheme} accentOverride={accent} componentThemesOverride={themes}
                compact context={{colors:theme.colors,pending:false,dirty:()=>{},anchor:()=>{},change,preview:true,async submit(){return true;}}}/>
            </PreviewViewport>
          </View>
        </View>
      </View>
    </SettingsSection>
  }/>;
}

const fileSizeOptions = Array.from({ length: maximumFileMiB }, (_, index) => ({
  label: (index + 1) + " MiB", value: String(index + 1),
}));

export function GeneralSettings({ theme }: PluginSurfaceProps) {
  const { settings, values, copy, disabled, save } = usePluginPreferences();
  const sessions=useSettings(sessionPreferences);
  const files = useSettings(datasetPreferences);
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
          <SettingsSelect label={copy.defaultProtocolLabel} hint={copy.defaultProtocolHint}
            value={sessions.status==="ready"?sessions.values.defaultProtocol:""}
            options={[{label:"OpenUI",value:"openui"},{label:"A2UI",value:"a2ui"}]}
            disabled={sessions.status!=="ready"||sessions.saving}
            onValueChange={value=>{if(sessions.status==="ready"&&(value==="openui"||value==="a2ui"))void sessions.save({...sessions.values,defaultProtocol:value},sessions.revision);}}/>
        </SettingsCard>
      </SettingsSection>
      <SettingsSection title={copy.proactiveSection}>
        <SettingsCard>
          <SettingsSwitch label={copy.proactiveLabel} hint={copy.proactiveHint}
            value={sessions.status==="ready"?sessions.values.proactiveUi:defaultProactiveUi}
            disabled={sessions.status!=="ready"||sessions.saving}
            onValueChange={checked=>{
              if(sessions.status==="ready")
                void sessions.save({...sessions.values,proactiveUi:checked},sessions.revision);
            }}/>
        </SettingsCard>
        <SettingsErrors settings={sessions} colors={theme.colors}/>
      </SettingsSection>
      <SettingsSection title={copy.filesSection}>
        <SettingsCard>
          <SettingsSelect
            label={copy.fileLimitLabel}
            hint={copy.fileLimitHint(defaultFileMiB)}
            value={files.status === "ready" ? String(files.values.maxFileMiB) : ""}
            options={fileSizeOptions}
            disabled={files.status !== "ready" || files.saving}
            onValueChange={value => {
              if (files.status === "ready") void files.save({ maxFileMiB: Number(value) }, files.revision);
            }}
          />
        </SettingsCard>
        {files.status === "ready" && files.values.maxFileMiB > defaultFileMiB ? (
          <Text accessibilityRole="alert" style={[body(theme.colors), { color: theme.colors.statusWarning }]}>{copy.fileLimitWarning}</Text>
        ) : null}
        <SettingsErrors settings={files} colors={theme.colors} />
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
