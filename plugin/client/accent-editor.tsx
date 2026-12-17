import { useEffect, useMemo, useState, useRef } from "react";
import { SettingsCard, SettingsSection, SettingsSwitch, TextInput } from "@getpaseo/plugin/client/ui";
import { Pressable, Text, View } from "react-native";
import {
  accentPresets, contrastForeground, hexToRgb, rgbToHsl, hslToRgb, parseColorInput, rgbToHex, themeColors,
  type AccentSetting, type SecondaryAccentSetting, type Rgb,
} from "./palette";
import type { SettingsCopy } from "./i18n";
import { body, caption, controlRadius, input as inputStyle, numeric, type Colors } from "./design";
import { DragArea } from "./drag-area";
import { sliderValue } from "./drag-math";
import type { usePluginPreferences } from "./preferences";
import { nativeTarget } from "./settings-controls";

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
      disabled={disabled} onPreview={({ x }) => onPreview(sliderValue(x, 255))} onCommit={({ x }) => onChange(sliderValue(x, 255))}
      onCancel={onCancel} style={{ flex: 1, minHeight: nativeTarget ?? 28, justifyContent: "center" }}>
      <View style={{ height: 6, borderRadius: 3, backgroundColor: colors.surface2 }}>
        <View style={{ height: 6, borderRadius: 3, width: pct, backgroundColor: tint }} />
        <View style={{
        position: "absolute", left: pct, top: -5, marginLeft: -8, width: 16, height: 16, borderRadius: 8, backgroundColor: tint, borderWidth: 2, borderColor: colors.surface0 }} />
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
  const plane = (x: number, y: number) => colorAt(hueRef.current, x, 1 - y);
  const cells = useMemo(() => Array.from({ length: 12 }, (_, y) => Array.from({ length: 18 }, (_, x) => colorAt(hue, x / 17, 1 - y / 11))), [hue]);
  return <View style={{ gap: 8 }}>
    <Text style={caption(colors)}>{copy.colorHue}</Text>
    <DragArea disabled={disabled} accessibilityRole="adjustable" accessibilityLabel={copy.colorHue}
      accessibilityValue={{ min: 0, max: 359, now: Math.round(hue) }}
      accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
      onAccessibilityAction={event => { if (!disabled) onCommit(hueAt(((hue + (event.nativeEvent.actionName === "increment" ? 10 : -10) + 360) % 360) / 360)); }}
      onStart={() => { dragKind.current = "hue"; hueAnchor.current = { ...current, h: hue }; }}
      onPreview={({ x }) => onPreview(hueAt(x))} onCommit={({ x }) => { const hex = hueAt(x); dragKind.current = null; onCommit(hex); }}
      onCancel={() => { hueRef.current = hueAnchor.current.h; dragKind.current = null; onCancel(); }}
      style={{ height: 24, minHeight: nativeTarget, justifyContent: "center" }}>
      <View style={{ flexDirection: "row", height: 18, borderRadius: 4, overflow: "hidden" }}>
        {Array.from({ length: 36 }, (_, i) => <View key={i} style={{ flex: 1, backgroundColor: colorAt(i * 10, 1, 0.5) }} />)}
      </View>
      <View style={{
        position: "absolute", left: `${hue / 360 * 100}%`, marginLeft: -8 * hue / 360, width: 8, height: 24,
        borderWidth: 2, borderColor: contrastForeground(colorAt(hue, 1, 0.5)), borderRadius: 3,
      }} />
    </DragArea>
    <Text style={caption(colors)}>{copy.colorSaturationLightness}</Text>
    <DragArea disabled={disabled} accessibilityLabel={copy.colorSaturationLightness}
      onStart={() => { dragKind.current = "plane"; }}
      onPreview={({ x, y }) => onPreview(plane(x, y))} onCommit={({ x, y }) => { const hex = plane(x, y); dragKind.current = null; onCommit(hex); }}
      onCancel={() => { dragKind.current = null; onCancel(); }}
      style={{ height: 132, borderRadius: 5, overflow: "hidden" }}>
      <View style={{ flex: 1 }}>
        {cells.map((line, y) => <View key={y} style={{ flex: 1, flexDirection: "row" }}>
          {line.map((color, x) => <View key={x} style={{ flex: 1, backgroundColor: color }} />)}
        </View>)}
      </View>
      <View style={{ position: "absolute", left: `${current.s * 100}%`, top: `${(1 - current.l) * 100}%`,
        marginLeft: -12 * current.s, marginTop: -12 * (1 - current.l), width: 12, height: 12,
        borderRadius: 6, borderWidth: 2, borderColor: contrastForeground(hex), backgroundColor: hex,
      }} />
    </DragArea>
  </View>;
}

type Hex = `#${string}`;

// Keep typed text (including invalid input) separate from transient drag previews.
function useColorSlot(saved: AccentSetting | SecondaryAccentSetting) {
  const automatic = saved === "paseo" || saved === "auto";
  const [text, setText] = useState<string>(automatic ? "" : saved);
  const [pickerOpen, setPickerOpen] = useState(false);
  const parsed = parseColorInput(text);
  useEffect(() => {
    if (!automatic) setText(saved);
  }, [saved]);
  return { text, setText, parsed, pickerOpen, setPickerOpen, automatic, invalid: !parsed && Boolean(text.trim()) };
}

function Swatch({ color, colors }: { color: string; colors: Colors }) {
  return <View style={{ width: 16, height: 16, borderRadius: 5, backgroundColor: color, borderWidth: 1, borderColor: colors.border }} />;
}

export function useAccentEditor(host: Colors, preferences: ReturnType<typeof usePluginPreferences>) {
  const { values, copy, disabled, save } = preferences;
  const { theme: selectedTheme, accent, secondaryAccent } = values;
  const primary = useColorSlot(accent);
  const secondary = useColorSlot(secondaryAccent);
  const [slot, setSlot] = useState<"primary" | "secondary">("primary");
  const [dragHex, setDragHex] = useState<Hex>();
  const isSecondary = slot === "secondary";
  const editor = isSecondary ? secondary : primary;
  const { pickerOpen, setPickerOpen, automatic } = editor;
  const colorDisabled = disabled || automatic;
  const colorInvalid = !automatic && !dragHex && editor.invalid;
  const effectiveAccent = accent === "paseo" ? accent : (!isSecondary && dragHex) || primary.parsed || accent;
  const effectiveSecondary = secondaryAccent === "auto" ? secondaryAccent : (isSecondary && dragHex) || secondary.parsed || secondaryAccent;
  const activeColors = themeColors(host, selectedTheme, effectiveAccent, effectiveSecondary);
  const primaryHex = parseColorInput(activeColors.accent) ?? "#65C9BA";
  const secondaryHex = effectiveSecondary === "auto" ? activeColors.accentSecondary : effectiveSecondary;
  const displayedHex = isSecondary ? secondaryHex : primaryHex;
  const rgb: Rgb = hexToRgb(displayedHex) ?? { r: 101, g: 201, b: 186 };

  function previewCustomHex(raw: string) {
    setDragHex(parseColorInput(raw) ?? undefined);
  }

  function applyCustomHex(raw: string) {
    const parsed = parseColorInput(raw);
    if (!parsed) return;
    setDragHex(undefined);
    editor.setText(parsed);
    if (isSecondary) {
      if (parsed !== secondaryAccent) save({ secondaryAccent: parsed });
    } else if (parsed !== accent) save({ accent: parsed });
  }

  function updateChannel(channel: keyof Rgb, value: number, commit: boolean) {
    const nextHex = rgbToHex({ ...rgb, [channel]: value });
    if (commit) applyCustomHex(nextHex);
    else previewCustomHex(nextHex);
  }

  function cancelColorDrag() {
    setDragHex(undefined);
  }

  function commitColorText() {
    if (colorDisabled) return;
    if (editor.parsed) applyCustomHex(editor.parsed);
    else if (!editor.text.trim()) editor.setText(displayedHex);
  }

  const controls = (
    <SettingsSection title={copy.accentSection}>
      <View accessibilityRole="radiogroup" accessibilityLabel={copy.accentSection}
        style={{ flexDirection: "row", gap: 4, padding: 4, borderRadius: 10, backgroundColor: activeColors.surface2 }}>
        {(["primary", "secondary"] as const).map(id => {
          const selected = id === slot;
          const label = id === "primary" ? copy.primaryColor : copy.secondaryColor;
          return <Pressable key={id} accessibilityRole="radio" accessibilityLabel={label} aria-checked={selected}
            accessibilityState={{ checked: selected }} onPress={() => { cancelColorDrag(); setSlot(id); }}
            style={({ pressed }) => ({
              flex: 1, minWidth: 0, minHeight: nativeTarget ?? 40, paddingHorizontal: 6, flexDirection: "row", gap: 8,
              alignItems: "center", justifyContent: "center", borderRadius: 7, borderWidth: 1,
              borderColor: selected ? activeColors.border : "transparent",
              backgroundColor: selected ? activeColors.surface0 : pressed ? activeColors.surface1 : "transparent"
            })}>
            <Swatch color={id === "primary" ? primaryHex : secondaryHex} colors={activeColors} />
            <Text style={[body(activeColors), { flexShrink: 1, fontWeight: selected ? "700" : "500" }]}>{label}</Text>
          </Pressable>;
        })}
      </View>
      <SettingsCard>
        <SettingsSwitch
          label={isSecondary ? copy.autoSecondary : copy.followPaseoLabel}
          hint={isSecondary ? copy.secondaryHint : copy.followPaseoHint}
          value={automatic}
          disabled={disabled}
          onValueChange={checked => {
            cancelColorDrag();
            if (checked) save(isSecondary ? { secondaryAccent: "auto" } : { accent: "paseo" });
            else applyCustomHex(editor.parsed ?? displayedHex);
          }}
        />
      </SettingsCard>

      <View key={slot} style={{ borderWidth: 1, borderColor: activeColors.border, borderRadius: 10, backgroundColor: activeColors.surface1, padding: 12, gap: 10 }}>
        <View style={{ opacity: colorDisabled ? 0.55 : 1, gap: 10 }}>
          <Text style={[caption(activeColors), { fontWeight: "600" }]}>{copy.colorPresets}</Text>
          <View accessibilityRole="radiogroup" accessibilityLabel={copy.colorPresets}
            style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6 }}>
            {accentPresets.map(hex => {
              const selected = displayedHex === hex;
              return (
                <Pressable key={hex} accessibilityRole="radio" accessibilityLabel={copy.presetColorLabel(hex)}
                  aria-checked={selected} accessibilityState={{ checked: selected, disabled: colorDisabled }}
                  disabled={colorDisabled} onPress={() => applyCustomHex(hex)}
                  style={({ pressed }) => ({
                    width: nativeTarget ?? 30, height: nativeTarget ?? 30, borderRadius: 7, borderWidth: selected ? 2 : 1,
                    borderColor: pressed ? activeColors.accentInk : selected ? activeColors.accentBorder ?? activeColors.border : activeColors.border,
                    backgroundColor: hex, transform: pressed ? [{ translateY: 1 }, { scale: 0.98 }] : undefined,
                    alignItems: "center", justifyContent: "center",
                  })}>
                  {selected ? <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: contrastForeground(hex) }} /> : null}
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
              onPress={() => setPickerOpen(open => !open)}
              style={({ pressed }) => ({
                width: nativeTarget ?? 40,
                height: nativeTarget ?? 40,
                borderRadius: controlRadius(activeColors),
                backgroundColor: displayedHex,
                borderWidth: 1,
                borderColor: pressed ? activeColors.accentInk : activeColors.border,
                alignItems: "center",
                justifyContent: "center",
                transform: pressed ? [{ translateY: 1 }, { scale: 0.98 }] : undefined,
              })}
            >
              <Text style={{ color: contrastForeground(displayedHex), fontSize: 10, fontWeight: "700" }}>{copy.pickButton}</Text>
            </Pressable>
            <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
              <TextInput
                accessibilityLabel={copy.colorInputLabel}
                value={automatic || dragHex ? displayedHex : editor.text}
                editable={!colorDisabled}
                placeholder={copy.colorInputPlaceholder}
                placeholderTextColor={activeColors.foregroundMuted}
                autoCapitalize="characters"
                autoCorrect={false}
                onChangeText={editor.setText}
                onBlur={commitColorText}
                style={[
                  inputStyle(activeColors),
                  nativeTarget && { minHeight: nativeTarget },
                  numeric,
                  { borderColor: colorInvalid ? activeColors.statusDanger : activeColors.border },
                ]}
              />
              <Text style={[caption(activeColors), numeric, colorInvalid ? { color: activeColors.statusDanger } : undefined]}>
                {colorInvalid ? copy.colorInvalidHint : `rgb(${rgb.r}, ${rgb.g}, ${rgb.b})`}
              </Text>
            </View>
          </View>
          {pickerOpen ? <InAppColorPicker hex={displayedHex} colors={activeColors} disabled={colorDisabled} copy={copy} onPreview={previewCustomHex} onCommit={applyCustomHex} onCancel={cancelColorDrag} /> : null}
          <View style={{ gap: 3 }}>
            {(["r", "g", "b"] as const).map((channel, i) => {
              const label = channel.toUpperCase();
              return <ChannelSlider key={channel} label={label} ariaLabel={copy.channelAriaLabel(label)} value={rgb[channel]}
                tint={["#EF4444", "#22C55E", "#3B82F6"][i]} colors={activeColors} disabled={colorDisabled}
                onPreview={value => updateChannel(channel, value, false)} onChange={value => updateChannel(channel, value, true)}
                onCancel={cancelColorDrag} />;
            })}
          </View>
          {isSecondary && !colorInvalid && secondaryHex !== activeColors.accentSecondary ?
            <View style={{ gap: 5 }}>
              {[[copy.selectedSwatch, secondaryHex], [copy.renderedSwatch, activeColors.accentSecondary]].map(([label, hex]) =>
                <View key={label} style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
                  <Swatch color={hex} colors={activeColors} />
                  <Text style={[caption(activeColors), { flex: 1 }]}>{label}</Text>
                  <Text style={[caption(activeColors), numeric, { color: activeColors.foreground }]}>{hex}</Text>
                </View>)}
            </View> : null}
        </View>
      </View>
    </SettingsSection>
  );
  return { controls, activeColors, effectiveAccent, effectiveSecondary };
}
