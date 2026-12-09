import { useEffect, useMemo, useState } from "react";
import { useSettings, useTranslation, type PluginSurfaceProps } from "@getpaseo/plugin/client";
import { SettingsCard, SettingsSection, SettingsSelect, SettingsSwitch, TextInput } from "@getpaseo/plugin/client/ui";
import { Pressable, Text, View } from "react-native";
import {
  appearance,
  contrastForeground,
  hexToRgb,
  languageIds,
  paneLocationIds,
  parseColorInput,
  resolveUiLanguage,
  rgbToHex,
  themeColors,
  themeIds,
  type AccentSetting,
  type LanguageId,
  type PaneLocation,
  type Rgb,
  type ThemeId,
} from "./theme";
import { pluginMessages, settingsCopy, type SettingsCopy } from "./i18n";
import { body, caption, cardRadius, controlRadius, heading, input as inputStyle, numeric, type Colors } from "./design";
import { SurfaceContent } from "./surface-content";
import type { Json, SurfaceView } from "../shared/surface";
import { record } from "./surface-controller";
import { openNativeColorPicker, supportsNativeColorPicker } from "./web";

const SPLIT_MIN_WIDTH = 780;

function initialPreview(copy: SettingsCopy["preview"]): SurfaceView {
  return {
    agentId: "preview",
    surfaceId: "appearance-preview",
    title: copy.title,
    revision: 1,
    presentation: "inline",
    deleted: false,
    conflicts: [],
    updatedAt: "",
    components: [
      { id: "root", type: "Column", props: {}, children: ["m1", "m2", "chart", "comp", "plan", "note"] },
      { id: "m1", type: "Metric", props: { title: copy.completed, value: "72.4%", note: "181 / 250", tone: "good" } },
      { id: "m2", type: "Metric", props: { title: copy.responseTime, value: "190 ms", note: copy.candidateBuild } },
      { id: "chart", type: "Chart", props: { title: copy.weeklyThroughput, labels: [...copy.throughputDays], values: [4, 7, 12], unit: copy.throughputUnit } },
      { id: "comp", type: "Comparison", props: { title: copy.latency, rows: [{ name: copy.baseline, value: 320 }, { name: copy.candidate, value: 190 }] } },
      {
        id: "plan",
        type: "Plan",
        props: {
          title: copy.milestones,
          items: [
            { id: "p1", text: copy.designReview, date: "2026-12-10", status: "done" },
            { id: "p2", text: copy.releaseCandidate, date: "2026-12-18", status: "in-progress" },
          ],
        },
        editable: ["items"],
      },
      { id: "note", type: "Callout", props: { title: copy.reviewComplete, text: copy.reviewCompleteBody, tone: "good" } },
    ],
  };
}

function ThemeThumbnail({ id, colors }: { id: ThemeId; colors: Colors }) {
  const bars = [42, 86, 64];
  const ledger = id === "ledger";
  const fieldwork = id === "fieldwork";
  const r = cardRadius(colors);
  return (
    <View style={{ backgroundColor: colors.surface0, borderWidth: 1, borderColor: colors.border, borderRadius: r, padding: 8, gap: 6 }}>
      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "baseline" }}>
        <Text style={[numeric, { color: colors.foreground, fontSize: 13, fontWeight: "600", lineHeight: 17 }]}>72.4%</Text>
        <View style={{ width: 24, height: 5, borderRadius: ledger ? 1 : 3, backgroundColor: colors.surface2 }} />
      </View>
      <View style={{ gap: 4 }}>
        {bars.map((pct, i) => (
          <View key={i} style={{ height: fieldwork ? 6 : ledger ? 6 : 5, backgroundColor: ledger ? "transparent" : colors.surface2, borderRadius: fieldwork ? 2 : ledger ? 0 : 1, justifyContent: "center" }}>
            {ledger && [0, 50, 100].map(t => (
              <View key={t} style={{ position: "absolute", left: (t + "%") as `${number}%`, top: 0, bottom: 0, width: 1, backgroundColor: colors.border, opacity: 0.7 }} />
            ))}
            <View style={{ position: "absolute", left: 0, width: (pct + "%") as `${number}%`, height: ledger ? 3 : fieldwork ? 6 : 5, backgroundColor: colors.accent, opacity: ledger ? 0.85 : 1, borderRadius: fieldwork ? 2 : ledger ? 0 : 1 }} />
            {ledger ? <View style={{ position: "absolute", left: (pct + "%") as `${number}%`, marginLeft: -2, top: 0, bottom: 0, width: 2, backgroundColor: colors.accent }} /> : null}
          </View>
        ))}
      </View>
    </View>
  );
}

function ChannelSlider({
  label,
  value,
  tint,
  colors,
  disabled,
  onChange,
}: {
  label: string;
  value: number;
  tint: string;
  colors: Colors;
  disabled: boolean;
  onChange: (next: number) => void;
}) {
  const [trackWidth, setTrackWidth] = useState(0);
  const pct = `${Math.max(0, Math.min(100, (value / 255) * 100))}%` as `${number}%`;
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
      <Text style={[caption(colors), numeric, { width: 14, fontWeight: "600", color: colors.foreground }]}>{label}</Text>
      <Pressable
        accessibilityRole="adjustable"
        accessibilityLabel={`${label} channel`}
        accessibilityValue={{ min: 0, max: 255, now: value }}
        accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
        onAccessibilityAction={event => {
          const step = event.nativeEvent.actionName === "increment" ? 8 : -8;
          onChange(Math.max(0, Math.min(255, value + step)));
        }}
        disabled={disabled}
        onLayout={event => setTrackWidth(event.nativeEvent.layout.width)}
        onPress={event => {
          if (trackWidth <= 0) return;
          const ratio = Math.max(0, Math.min(1, event.nativeEvent.locationX / trackWidth));
          onChange(Math.round(ratio * 255));
        }}
        style={{ flex: 1, minHeight: 28, justifyContent: "center" }}
      >
        <View pointerEvents="none" style={{ height: 6, borderRadius: 3, backgroundColor: colors.surface2 }}>
          <View style={{ height: 6, borderRadius: 3, width: pct, backgroundColor: tint }} />
          <View style={{ position: "absolute", left: pct, top: -5, marginLeft: -8, width: 16, height: 16, borderRadius: 8, backgroundColor: tint, borderWidth: 2, borderColor: colors.surface0 }} />
        </View>
      </Pressable>
      <Text style={[caption(colors), numeric, { width: 30, textAlign: "right" }]}>{value}</Text>
    </View>
  );
}

export function AppearanceSettings({ theme, layout }: PluginSurfaceProps) {
  const settings = useSettings(appearance);
  const { locale } = useTranslation(pluginMessages);
  const selectedTheme: ThemeId = settings.status === "ready" ? settings.values.theme : "fieldwork";
  const selectedAccent: AccentSetting = settings.status === "ready" ? settings.values.accent : "paseo";
  const selectedPaneLocation: PaneLocation = settings.status === "ready" ? settings.values.paneLocation : "explorer";
  const selectedLanguage: LanguageId = settings.status === "ready" ? settings.values.language : "paseo";

  const uiLanguage = resolveUiLanguage(selectedLanguage, locale);
  const copy = settingsCopy[uiLanguage];
  const [preview, setPreview] = useState<SurfaceView>(() => initialPreview(copy.preview));
  const [containerWidth, setContainerWidth] = useState(0);
  const [customDraft, setCustomDraft] = useState<`#${string}`>(() =>
    selectedAccent === "paseo" ? (parseColorInput(theme.colors.accent) ?? "#65C9BA") : selectedAccent,
  );
  const [colorText, setColorText] = useState<string>(customDraft);
  const [colorInvalid, setColorInvalid] = useState(false);

  useEffect(() => {
    setPreview(initialPreview(settingsCopy[uiLanguage].preview));
  }, [uiLanguage]);

  useEffect(() => {
    if (selectedAccent !== "paseo") {
      setCustomDraft(selectedAccent);
      setColorText(selectedAccent);
      setColorInvalid(false);
    }
  }, [selectedAccent]);

  const themeOptions = useMemo(
    () => themeIds.map(id => ({ label: copy.themes[id].label, value: id })),
    [copy],
  );
  const paneLocationOptions = useMemo(
    () => paneLocationIds.map(id => ({ label: copy.paneLocations[id], value: id })),
    [copy],
  );
  const languageOptions = useMemo(
    () => languageIds.map(id => ({ label: copy.languages[id], value: id })),
    [copy],
  );

  const followPaseo = selectedAccent === "paseo";
  const effectiveAccent: AccentSetting = followPaseo ? "paseo" : customDraft;
  const activeColors = themeColors(theme.colors, selectedTheme, effectiveAccent);
  const disabled = settings.status !== "ready" || settings.saving;
  const split = !layout.compact && containerWidth >= SPLIT_MIN_WIDTH;
  const rgb: Rgb = hexToRgb(customDraft) ?? { r: 101, g: 201, b: 186 };

  function save(patch: Partial<{ theme: ThemeId; accent: AccentSetting; paneLocation: PaneLocation; language: LanguageId }>) {
    if (settings.status !== "ready") return;
    const next = {
      theme: patch.theme ?? selectedTheme,
      accent: patch.accent ?? selectedAccent,
      paneLocation: patch.paneLocation ?? selectedPaneLocation,
      language: patch.language ?? selectedLanguage,
    };
    if (
      next.theme === selectedTheme &&
      next.accent === selectedAccent &&
      next.paneLocation === selectedPaneLocation &&
      next.language === selectedLanguage
    ) return;
    void settings.save(next, settings.revision);
  }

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
    save({ accent: parsed });
  }

  function updateChannel(channel: keyof Rgb, value: number) {
    const nextHex = rgbToHex({ ...rgb, [channel]: value });
    setCustomDraft(nextHex);
    setColorText(nextHex);
    setColorInvalid(false);
    save({ accent: nextHex });
  }

  function onColorTextChange(text: string) {
    setColorText(text);
    const parsed = parseColorInput(text);
    if (parsed) {
      setCustomDraft(parsed);
      setColorInvalid(false);
      save({ accent: parsed });
    } else {
      setColorInvalid(text.trim().length > 0);
    }
  }

  const previewTitle = copy.previewSection(
    copy.themes[selectedTheme].label,
    followPaseo ? copy.followPaseoShort : customDraft,
  );

  return (
    <View
      onLayout={event => setContainerWidth(event.nativeEvent.layout.width)}
      style={{
        flexDirection: split ? "row" : "column",
        alignItems: split ? "flex-start" : "stretch",
        gap: 20,
      }}
    >
      <View style={split ? { flex: 1, minWidth: 320, maxWidth: 460, gap: 20 } : { gap: 20 }}>
        <SettingsSection title={copy.appearanceSection}>
          <SettingsCard>
            <SettingsSelect
              label={copy.themeLabel}
              hint={copy.themeHint}
              value={selectedTheme}
              options={themeOptions}
              disabled={disabled}
              onValueChange={value => { if (themeIds.includes(value as ThemeId)) save({ theme: value as ThemeId }); }}
            />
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

          {settings.status === "error" || settings.status === "invalid" ? <Text style={body(theme.colors)}>{settings.error}</Text> : null}
          {settings.saveError ? <Text style={body(theme.colors)}>{settings.saveError}</Text> : null}

          {!followPaseo ? (
            <View style={{ borderWidth: 1, borderColor: activeColors.border, borderRadius: cardRadius(activeColors), backgroundColor: activeColors.surface1, padding: 12, gap: 12 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={supportsNativeColorPicker ? copy.pickColor : customDraft}
                  disabled={disabled || !supportsNativeColorPicker}
                  onPress={() => openNativeColorPicker(customDraft, previewCustomHex, applyCustomHex)}
                  style={({ pressed }) => ({
                    width: 40,
                    height: 40,
                    borderRadius: controlRadius(activeColors),
                    backgroundColor: customDraft,
                    borderWidth: 1,
                    borderColor: activeColors.border,
                    alignItems: "center",
                    justifyContent: "center",
                    opacity: pressed ? 0.8 : 1,
                  })}
                >
                  {supportsNativeColorPicker ? (
                    <Text style={{ color: contrastForeground(customDraft), fontSize: 10, fontWeight: "700" }}>{copy.pickColor}</Text>
                  ) : null}
                </Pressable>
                <View style={{ flex: 1, gap: 3 }}>
                  <TextInput
                    accessibilityLabel={copy.colorPlaceholder}
                    value={colorText}
                    editable={!disabled}
                    placeholder={copy.colorPlaceholder}
                    placeholderTextColor={activeColors.foregroundMuted}
                    autoCapitalize="characters"
                    autoCorrect={false}
                    onChangeText={onColorTextChange}
                    style={[
                      inputStyle(activeColors),
                      numeric,
                      { borderColor: colorInvalid ? activeColors.statusDanger : activeColors.border },
                    ]}
                  />
                  <Text style={[caption(activeColors), numeric, colorInvalid ? { color: activeColors.statusDanger } : undefined]}>
                    {colorInvalid ? copy.colorInvalid : `rgb(${rgb.r}, ${rgb.g}, ${rgb.b})`}
                  </Text>
                </View>
              </View>
              <View style={{ gap: 4 }}>
                <ChannelSlider label="R" value={rgb.r} tint="#EF4444" colors={activeColors} disabled={disabled} onChange={v => updateChannel("r", v)} />
                <ChannelSlider label="G" value={rgb.g} tint="#22C55E" colors={activeColors} disabled={disabled} onChange={v => updateChannel("g", v)} />
                <ChannelSlider label="B" value={rgb.b} tint="#3B82F6" colors={activeColors} disabled={disabled} onChange={v => updateChannel("b", v)} />
              </View>
            </View>
          ) : null}

          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
            {themeIds.map(id => {
              const c = themeColors(theme.colors, id, effectiveAccent);
              const active = id === selectedTheme;
              return (
                <Pressable
                  key={id}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: active, disabled }}
                  disabled={disabled}
                  onPress={() => save({ theme: id })}
                  style={({ pressed }) => ({
                    flexGrow: 1,
                    flexBasis: split ? 116 : 160,
                    minWidth: split ? 104 : 144,
                    padding: 10,
                    gap: 8,
                    borderWidth: active ? 1.5 : 1,
                    borderColor: active ? c.accent : c.border,
                    borderRadius: controlRadius(c),
                    backgroundColor: active || pressed ? c.surface2 : c.surface1,
                    opacity: disabled ? 0.6 : 1,
                  })}
                >
                  <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
                    <Text style={[heading(c), { fontSize: 13, lineHeight: 18 }]}>{copy.themes[id].label}</Text>
                    <View style={{ width: 16, height: 16, borderRadius: 8, borderWidth: 1.5, borderColor: active ? c.accent : c.border, backgroundColor: active ? c.accent : "transparent", alignItems: "center", justifyContent: "center" }}>
                      {active ? <Text style={{ color: c.accentForeground, fontSize: 10, lineHeight: 11, fontWeight: "700" }}>✓</Text> : null}
                    </View>
                  </View>
                  <ThemeThumbnail id={id} colors={c} />
                  <Text style={caption(c)}>{copy.themes[id].summary}</Text>
                </Pressable>
              );
            })}
          </View>
        </SettingsSection>

        <SettingsSection title={copy.layoutSection}>
          <SettingsCard>
            <SettingsSelect
              label={copy.paneLocationLabel}
              hint={copy.paneLocationHint}
              value={selectedPaneLocation}
              options={paneLocationOptions}
              disabled={disabled}
              onValueChange={value => { if (paneLocationIds.includes(value as PaneLocation)) save({ paneLocation: value as PaneLocation }); }}
            />
            <SettingsSelect
              label={copy.languageLabel}
              hint={copy.languageHint}
              value={selectedLanguage}
              options={languageOptions}
              disabled={disabled}
              onValueChange={value => { if (languageIds.includes(value as LanguageId)) save({ language: value as LanguageId }); }}
            />
          </SettingsCard>
        </SettingsSection>
      </View>

      <View style={split ? { flex: 1.15, minWidth: 340 } : undefined}>
        <SettingsSection title={previewTitle}>
          <View style={{ borderWidth: 1, borderColor: activeColors.border, borderRadius: cardRadius(activeColors), backgroundColor: activeColors.surface0, padding: 14, gap: 10 }}>
            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
              <Text style={caption(activeColors)}>{copy.previewBanner}</Text>
              <Text style={[caption(activeColors), { color: activeColors.accent, fontWeight: "600" }]}>{copy.themes[selectedTheme].label}</Text>
            </View>
            <SurfaceContent
              surface={preview}
              themeOverride={selectedTheme}
              accentOverride={effectiveAccent}
              compact
              context={{
                colors: theme.colors,
                pending: false,
                dirty: () => {},
                anchor: () => {},
                async change(edit) {
                  setPreview(previous => ({
                    ...previous,
                    revision: previous.revision + 1,
                    components: previous.components.map(component => {
                      if (component.id !== edit.componentId) return component;
                      let value: Json = edit.value;
                      const old = component.props[edit.prop];
                      if (edit.itemId && edit.field && Array.isArray(old)) {
                        value = old.map(item => record(item).id === edit.itemId ? { ...record(item), [edit.field!]: edit.value } : item);
                      }
                      return { ...component, props: { ...component.props, [edit.prop]: value } };
                    }),
                  }));
                  return true;
                },
                async submit() { return true; },
              }}
            />
          </View>
        </SettingsSection>
      </View>
    </View>
  );
}
