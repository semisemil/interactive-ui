import { useMemo, useState } from "react";
import type { PluginSurfaceProps } from "@getpaseo/plugin/client";
import { SettingsSection, SettingsSelect } from "@getpaseo/plugin/client/ui";
import { Platform, Pressable, Text, View, type ViewStyle } from "react-native";
import {
  componentGroups, componentThemeIds, componentThemeSetting, componentSizeSetting, updateComponentSize,
  hasComponentOverrides, resetComponentStyles, themeColors, themeIds, type ComponentGroup, type StyledComponent,
  type ComponentThemes, type ComponentSizes,
} from "./theme";
import type { SettingsCopy } from "./i18n";
import { body, caption, cardRadius, componentSizeIds, numeric, type Colors } from "./design";
import { AnswerRenderer, type SurfaceOverrides } from "./answer-renderer";
import { buildPreview, editPreview, type PreviewState } from "./appearance-preview";
import type { Edit } from "./surface-context";
import { usePluginPreferences } from "./preferences";
import { SettingsErrors, SettingsColumns, PreviewViewport, RadioMark, StyleCard, nativeTarget } from "./settings-controls";
import { useAccentEditor } from "./accent-editor";
import { Action } from "./presentation";

function ButtonPreview({colors,copy}:{colors:Colors;copy:SettingsCopy}) {
  const [active,setActive]=useState<"primary"|"secondary">();
  const palette={...colors,webMaterial:Platform.OS==="web"};
  return <View style={{flexDirection:"row",flexWrap:"wrap",gap:10,marginBottom:16}}>
    <Action colors={palette} label={copy.preview.primaryButton} primary done={active==="primary"} onPress={()=>setActive(active==="primary"?undefined:"primary")}/>
    <Action colors={palette} label={copy.preview.secondaryButton} selected={active==="secondary"} onPress={()=>setActive(active==="secondary"?undefined:"secondary")}/>
  </View>;
}

// Both tabs show the same examples, so a style change is directly comparable.
function AppearancePreview({ copy, colors, type, ...overrides }: SurfaceOverrides & {
  copy: SettingsCopy; colors: Colors; type?: StyledComponent;
}) {
  const surfaceId = type ? "components-preview" : "appearance-preview";
  const [state, setState] = useState<PreviewState>({ revision: 1, changes: {} });
  const preview = useMemo(() => buildPreview(copy, surfaceId, state, type), [copy, surfaceId, state, type]);

  async function change(edit: Edit) {
    if ("events" in edit) return false;
    setState(previous => editPreview(previous, preview, edit));
    return true;
  }

  return <PreviewViewport key={type}>
    <AnswerRenderer surface={preview} {...overrides} compact disableBatch={!type}
      context={{ colors, change, pending: false, preview: true, dirty: () => { }, anchor: () => { }, async submit() { return true; } }} />
  </PreviewViewport>;
}

export function ThemeSettings({ theme, layout }: PluginSurfaceProps) {
  const preferences = usePluginPreferences();
  const { settings, values, copy, disabled, save } = preferences;
  const selectedTheme = values.theme;
  const { controls, activeColors, effectiveAccent, effectiveSecondary } = useAccentEditor(theme.colors, preferences);

  return (
    <SettingsColumns compact={layout.compact} controls={() => <>
      <SettingsSection title={copy.themeSection}>
        <View accessibilityRole="radiogroup" style={{ flexDirection: "row", flexWrap: "wrap", gap: 4 }}>
          {themeIds.map(id => (
            <StyleCard key={id} id={id} compact={layout.compact} label={copy.themes[id].label}
              accessibilityLabel={copy.themes[id].label + ". " + copy.themes[id].summary}
              colors={themeColors(theme.colors, id, effectiveAccent, effectiveSecondary)} selected={id === selectedTheme} disabled={disabled}
              onPress={() => { if (id !== selectedTheme) save({ theme: id }); }} />
          ))}
        </View>
        <SettingsErrors settings={settings} colors={theme.colors} />
      </SettingsSection>

      {controls}
    </>} preview={
      <SettingsSection
        title={copy.previewSection}
        trailing={
          <Text style={[caption(activeColors), { color: activeColors.series[0], fontWeight: "600" }]}>
            {copy.themes[selectedTheme].label} / {effectiveAccent === "paseo" ? copy.followPaseoShort : effectiveAccent}
          </Text>
        }
      >
        {hasComponentOverrides(values.componentThemes, values.componentSizes) ? <Text style={caption(activeColors)}>{copy.previewOverrides}</Text> : null}
        <View style={{ borderWidth: 1, borderColor: activeColors.border, borderRadius: cardRadius(activeColors), backgroundColor: activeColors.surface0, padding: 12 }}>
          <ButtonPreview colors={activeColors} copy={copy}/>
          <AppearancePreview copy={copy} colors={theme.colors} themeOverride={selectedTheme} accentOverride={effectiveAccent}
            secondaryAccentOverride={effectiveSecondary} componentThemesOverride={values.componentThemes} componentSizesOverride={values.componentSizes} />
        </View>
      </SettingsSection>
    } />
  );
}

export function ComponentThemeSettings({ theme, layout }: PluginSurfaceProps) {
  const { settings, values, copy, disabled, save } = usePluginPreferences();
  const { theme: baseTheme, accent } = values;
  type ComponentStyles = { componentThemes: ComponentThemes; componentSizes?: ComponentSizes };
  const [pending, setPending] = useState<ComponentStyles | null>(null);
  const [selected, setSelected] = useState<StyledComponent>("Metric");
  const colors = themeColors(theme.colors, baseTheme, accent, values.secondaryAccent);
  const { componentThemes: themes, componentSizes: sizes } = pending ?? values;
  const size = componentSizeSetting(selected, sizes);
  const pick = componentThemeSetting(selected, themes);
  const hasOverrides = hasComponentOverrides(themes, sizes);
  const groups = Object.keys(componentGroups) as ComponentGroup[];
  const activeGroup = groups.find(group => componentGroups[group].some(type => type === selected))!;
  const locked = disabled || pending !== null;
  const inherited = copy.componentsInherit(copy.themes[baseTheme].label);

  async function updateStyles(next: ComponentStyles) {
    setPending(next);
    try {
      await save(next);
    } finally {
      setPending(null);
    }
  }

  const items = (tileWidth?: ViewStyle["flexBasis"]) => componentGroups[activeGroup].map(type => {
    const current = type === selected;
    const value = componentThemeSetting(type, themes);
    const itemSize = componentSizeSetting(type, sizes);
    return <Pressable key={type} accessibilityRole="button"
      accessibilityLabel={itemSize === "normal" ? copy.components[type] : copy.sizeLabel(copy.components[type], copy.sizes[itemSize])}
      accessibilityState={{ selected: current }} onPress={() => setSelected(type)}
      style={({ pressed }): ViewStyle => ({
        ...(tileWidth ? { flexGrow: 1, flexBasis: tileWidth, gap: 2 } : { flexDirection: "row", alignItems: "center", gap: 8 }),
        minHeight: 44, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8,
        backgroundColor: current ? colors.accentSoft : pressed ? colors.surface2 : "transparent",
      })}>
      <Text style={[body(colors), !tileWidth && { flex: 1 }, { fontWeight: current ? "700" : "500", color: current ? colors.accentInk : colors.foreground }]}>{copy.components[type]}</Text>
      <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 5 }}>
        <Text style={[caption(colors), value !== "inherit" && { fontWeight: "600", color: colors.foreground }]}>
          {value === "inherit" ? copy.componentsDefault : copy.themes[value].label}
        </Text>
        {itemSize !== "normal" ? <Text style={[caption(colors), {
          fontSize: 11, fontWeight: "600", color: colors.accentInk,
          backgroundColor: colors.surface0, paddingHorizontal: 5, borderRadius: 4
        }]}>{copy.sizes[itemSize]}</Text> : null}
      </View>
    </Pressable>;
  });

  return <SettingsColumns compact={layout.compact} controls={(stacked, width) =>
    <SettingsSection title={copy.componentsSection} trailing={hasOverrides ? (
      <Pressable accessibilityRole="button" disabled={locked} onPress={() => void updateStyles(resetComponentStyles(themes))}
        style={({ pressed }) => ({ minHeight: nativeTarget, minWidth: nativeTarget, justifyContent: "center", opacity: locked || pressed ? 0.6 : 1, paddingVertical: 4 })}>
        <Text style={[caption(colors), { color: colors.accentInk, fontWeight: "600" }]}>{copy.componentsReset}</Text>
      </Pressable>
    ) : undefined}>
      <View style={{ backgroundColor: colors.surface1, borderRadius: 12, paddingHorizontal: 12 }}>
        {stacked ? <>
          <SettingsSelect label={copy.groupLabel} value={activeGroup}
            options={groups.map(group => ({ label: copy.groups[group], value: group }))}
            onValueChange={value => { if (Object.hasOwn(componentGroups, value)) setSelected(componentGroups[value as ComponentGroup][0]); }} />
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 4, paddingBottom: 8 }}>
            {items(activeGroup === "input" ? width < 460 ? "48%" : "31%" : 104)}
          </View>
        </> : groups.map((group, index) => {
          const open = group === activeGroup;
          const pinned = componentGroups[group].filter(type => componentThemeSetting(type, themes) !== "inherit" || componentSizeSetting(type, sizes) !== "normal").length;
          return <View key={group} style={{ borderTopWidth: index ? 1 : 0, borderColor: colors.border }}>
            <Pressable accessibilityRole="button" accessibilityLabel={copy.groups[group]}
              accessibilityState={{ expanded: open }} aria-expanded={open}
              onPress={() => { if (!open) setSelected(componentGroups[group][0]); }}
              style={({ pressed }) => ({ minHeight: 44, flexDirection: "row", alignItems: "center", gap: 8, opacity: pressed ? 0.7 : 1 })}>
              <Text style={[body(colors), { flex: 1, fontWeight: "600" }]}>{copy.groups[group]}</Text>
              {pinned > 0 ? <Text style={[caption(colors), numeric, { color: colors.accentInk }]}>{copy.customCount(pinned)}</Text> : null}
              <Text style={{ fontSize: 18, color: colors.foregroundMuted, width: 16, textAlign: "center", transform: [{ rotate: open ? "90deg" : "0deg" }] }}>›</Text>
            </Pressable>
            {open ? <View style={{ paddingBottom: 8, paddingLeft: 4, gap: 2 }}>{items()}</View> : null}
          </View>;
        })}
      </View>
    </SettingsSection>
  } preview={
    <SettingsSection title={copy.componentsPreviewSection}>
      <View style={{ gap: 16 }}>
        <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "baseline", gap: 8 }}>
          <Text style={{ color: colors.foreground, fontSize: 20, lineHeight: 27, fontWeight: "700" }}>{copy.components[selected]}</Text>
          {selected !== copy.components[selected] ? <Text style={caption(colors)}>{selected}</Text> : null}
        </View>
        <View accessibilityRole="radiogroup" accessibilityLabel={copy.components[selected]} style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
          {componentThemeIds.map(value => {
            const checked = value === pick;
            const label = value === "inherit" ? copy.componentsDefault : copy.themes[value].label;
            return <Pressable key={value} accessibilityRole="radio" accessibilityLabel={value === "inherit" ? inherited : label}
              aria-checked={checked} accessibilityState={{ checked, disabled: locked }} disabled={locked}
              onPress={() => { if (!checked) void updateStyles({ componentThemes: { ...themes, byType: { ...themes.byType, [selected]: value } }, componentSizes: sizes }); }}
              style={({ pressed }) => ({
                flexDirection: "row", alignItems: "center", gap: 8, flexBasis: value === "inherit" ? "100%" : layout.compact ? "48%" : "23%", flexGrow: 1, minWidth: 100, minHeight: nativeTarget ?? 42,
                paddingHorizontal: 10, paddingVertical: 8, borderWidth: 1, borderRadius: 8,
                borderColor: checked ? colors.accentInk : colors.border,
                backgroundColor: checked ? colors.accentSoft : pressed ? colors.surface2 : colors.surface1,
                opacity: locked && !checked ? 0.6 : 1,
              })}>
              <RadioMark colors={colors} checked={checked} />
              <Text style={[body(colors), { flexShrink: 1, fontWeight: checked ? "700" : "500" }]}>{label}</Text>
            </Pressable>;
          })}
        </View>
        <View style={{ gap: 6 }}>
          <Text style={[caption(colors), { fontWeight: "600" }]}>{copy.sizeSection}</Text>
          <View accessibilityRole="radiogroup" accessibilityLabel={copy.sizeSection}
            style={{ flexDirection: "row", gap: 4, padding: 4, borderRadius: 10, backgroundColor: colors.surface2 }}>
            {componentSizeIds.map(value => {
              const checked = size === value;
              const label = copy.sizes[value];
              return <Pressable key={value} accessibilityRole="radio" accessibilityLabel={copy.sizeLabel(copy.components[selected], label)}
                aria-checked={checked} accessibilityState={{ checked, disabled: locked }} disabled={locked}
                onPress={() => { if (!checked) void updateStyles({ componentThemes: themes, componentSizes: updateComponentSize(sizes, selected, value) }); }}
                style={({ pressed }) => ({
                  flex: 1, minWidth: 0, minHeight: nativeTarget ?? 40, paddingHorizontal: 4, paddingVertical: 6, borderRadius: 7,
                  justifyContent: "center", alignItems: "center", borderWidth: 1, borderColor: checked ? colors.accentBorder : "transparent",
                  backgroundColor: checked ? colors.surface0 : pressed ? colors.surface1 : "transparent"
                })}>
                <Text style={[caption(colors), {
                  textAlign: "center", color: checked ? colors.accentInk : colors.foreground,
                  fontWeight: checked ? "700" : "500", fontSize: value === "compact" ? 12 : value === "normal" ? 13 : 15
                }]}>{label}</Text>
              </Pressable>;
            })}
          </View>
        </View>
        <SettingsErrors settings={settings} colors={colors} />
        <View style={{ gap: 8 }}>
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 4 }}>
            <Text style={caption(colors)}>{copy.previewSection}</Text>
            <Text style={[caption(colors), { fontWeight: "600", color: colors.foreground }]}>{pick === "inherit" ? inherited : copy.themes[pick].label}</Text>
          </View>
          <View style={{ borderWidth: 1, borderColor: colors.border, borderRadius: 12, padding: 12, backgroundColor: colors.surface0 }}>
            <AppearancePreview copy={copy} colors={theme.colors} type={selected} themeOverride={baseTheme} accentOverride={accent}
              secondaryAccentOverride={values.secondaryAccent} componentThemesOverride={themes} componentSizesOverride={sizes ?? {}} />
          </View>
        </View>
      </View>
    </SettingsSection>
  } />;
}
