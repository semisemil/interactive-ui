import { useState } from "react";
import { useSettings, type PluginSurfaceProps } from "@getpaseo/plugin/client";
import { SettingsCard, SettingsSection, SettingsSelect } from "@getpaseo/plugin/client/ui";
import { Pressable, Text, View } from "react-native";
import { appearance, themeColors, themeIds, type ThemeId } from "./theme";
import { body, caption, cardRadius, controlRadius, heading, numeric, type Colors } from "./design";
import { SurfaceContent } from "./surface-content";
import type { Json, SurfaceView } from "../shared/surface";
import { record } from "./surface-controller";

const themeMeta: Record<ThemeId, { label: string; summary: string }> = {
  fieldwork: { label: "Fieldwork", summary: "Track bars and narrow table reflow" },
  ledger: { label: "Ledger", summary: "Calibrated ticks and crisp 2px corners" },
  paseo: { label: "Paseo", summary: "Host Paseo accent and quiet flat bars" },
};

const options = themeIds.map(id => ({ label: themeMeta[id].label, value: id }));

function initialPreview(): SurfaceView {
  return {
    agentId: "preview",
    surfaceId: "appearance-preview",
    title: "Theme preview",
    revision: 1,
    presentation: "inline",
    deleted: false,
    conflicts: [],
    updatedAt: "",
    components: [
      { id: "root", type: "Column", props: {}, children: ["m1", "m2", "chart", "comp", "plan", "note"] },
      { id: "m1", type: "Metric", props: { title: "Completed", value: "72.4%", note: "181 / 250", tone: "good" } },
      { id: "m2", type: "Metric", props: { title: "Response time", value: "190 ms", note: "Candidate build" } },
      { id: "chart", type: "Chart", props: { title: "Weekly throughput", labels: ["Mon", "Wed", "Thu"], values: [4, 7, 12], unit: "tasks" } },
      { id: "comp", type: "Comparison", props: { title: "Latency (ms)", rows: [{ name: "Baseline", value: 320 }, { name: "Candidate", value: 190 }] } },
      {
        id: "plan",
        type: "Plan",
        props: {
          title: "Milestones",
          items: [
            { id: "p1", text: "Design review", date: "2026-12-10", status: "done" },
            { id: "p2", text: "Release candidate", date: "2026-12-18", status: "in-progress" },
          ],
        },
        editable: ["items"],
      },
      { id: "note", type: "Callout", props: { title: "Review complete", text: "No blocking issues remain.", tone: "good" } },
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
        <Text style={[numeric, { color: colors.foreground, fontSize: 14, fontWeight: "600", lineHeight: 18 }]}>72.4%</Text>
        <View style={{ width: 28, height: 6, borderRadius: ledger ? 1 : 3, backgroundColor: colors.surface2 }} />
      </View>
      <View style={{ gap: 4 }}>
        {bars.map((pct, i) => (
          <View key={i} style={{ height: fieldwork ? 7 : ledger ? 7 : 5, backgroundColor: ledger ? "transparent" : colors.surface2, borderRadius: fieldwork ? 2 : ledger ? 0 : 1, justifyContent: "center" }}>
            {ledger && [0, 50, 100].map(t => (
              <View key={t} style={{ position: "absolute", left: (t + "%") as `${number}%`, top: 0, bottom: 0, width: 1, backgroundColor: colors.border, opacity: 0.7 }} />
            ))}
            <View style={{ position: "absolute", left: 0, width: (pct + "%") as `${number}%`, height: ledger ? 3 : fieldwork ? 7 : 5, backgroundColor: colors.accent, opacity: ledger ? 0.85 : 1, borderRadius: fieldwork ? 2 : ledger ? 0 : 1 }} />
            {ledger ? <View style={{ position: "absolute", left: (pct + "%") as `${number}%`, marginLeft: -2, top: 0, bottom: 0, width: 2, backgroundColor: colors.accent }} /> : null}
          </View>
        ))}
      </View>
    </View>
  );
}

export function AppearanceSettings({ theme }: PluginSurfaceProps) {
  const settings = useSettings(appearance);
  const selected: ThemeId = settings.status === "ready" ? settings.values.theme : "fieldwork";
  const [preview, setPreview] = useState<SurfaceView>(initialPreview);
  const activeColors = themeColors(theme.colors, selected);
  const disabled = settings.status !== "ready" || settings.saving;

  function choose(next: ThemeId) {
    if (settings.status === "ready" && next !== selected) {
      void settings.save({ theme: next }, settings.revision);
    }
  }

  return (
    <View style={{ gap: 20 }}>
      <SettingsSection title="Interactive UI appearance">
        <SettingsCard>
          <SettingsSelect
            label="Theme"
            hint="Applies to chat, work panes and gallery on this device."
            value={selected}
            options={options}
            disabled={disabled}
            onValueChange={value => { if (themeIds.includes(value as ThemeId)) choose(value as ThemeId); }}
          />
        </SettingsCard>
        {settings.status === "error" || settings.status === "invalid" ? <Text style={body(theme.colors)}>{settings.error}</Text> : null}
        {settings.saveError ? <Text style={body(theme.colors)}>{settings.saveError}</Text> : null}
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
          {themeIds.map(id => {
            const c = themeColors(theme.colors, id);
            const active = id === selected;
            return (
              <Pressable
                key={id}
                accessibilityRole="radio"
                accessibilityState={{ checked: active, disabled }}
                disabled={disabled}
                onPress={() => choose(id)}
                style={({ pressed }) => ({
                  flexGrow: 1,
                  flexBasis: 168,
                  minWidth: 148,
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
                  <Text style={[heading(c), { fontSize: 13, lineHeight: 18 }]}>{themeMeta[id].label}</Text>
                  <View style={{ width: 16, height: 16, borderRadius: 8, borderWidth: 1.5, borderColor: active ? c.accent : c.border, backgroundColor: active ? c.accent : "transparent", alignItems: "center", justifyContent: "center" }}>
                    {active ? <Text style={{ color: c.accentForeground, fontSize: 10, lineHeight: 11, fontWeight: "700" }}>✓</Text> : null}
                  </View>
                </View>
                <ThemeThumbnail id={id} colors={c} />
                <Text style={caption(c)}>{themeMeta[id].summary}</Text>
              </Pressable>
            );
          })}
        </View>
      </SettingsSection>

      <SettingsSection title={`Preview (${themeMeta[selected].label})`}>
        <View style={{ borderWidth: 1, borderColor: activeColors.border, borderRadius: cardRadius(activeColors), backgroundColor: activeColors.surface0, padding: 14, gap: 10 }}>
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
            <Text style={caption(activeColors)}>LIVE THEME PREVIEW</Text>
            <Text style={[caption(activeColors), { color: activeColors.accent, fontWeight: "600" }]}>{themeMeta[selected].label}</Text>
          </View>
          <SurfaceContent
            surface={preview}
            themeOverride={selected}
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
  );
}
