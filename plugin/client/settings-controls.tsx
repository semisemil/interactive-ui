import { useState, type ReactNode } from "react";
import type { useSettings } from "@getpaseo/plugin/client";
import { Platform, Pressable, ScrollView, Text, View } from "react-native";
import { contrastForeground, type ThemeId } from "./theme";
import { isDesktop, desktopBar, desktopPanel, hasMaterial, metricFinish, body, numeric, seriesColor, type Colors } from "./design";

// Preserve compact web controls while giving native controls a 44pt hit area.
export const nativeTarget = Platform.OS === "web" ? undefined : 44;

export function SettingsErrors({ settings, colors }: { settings: ReturnType<typeof useSettings>; colors: Colors }) {
  return (
    <>
      {settings.status === "error" || settings.status === "invalid" ? <Text style={[body(colors), { color: colors.statusDanger }]}>{settings.error}</Text> : null}
      {settings.saveError ? <Text style={[body(colors), { color: colors.statusDanger }]}>{settings.saveError}</Text> : null}
    </>
  );
}

export function SettingsColumns({ compact, controls, preview }: { compact: boolean; controls: (stacked: boolean, width: number) => ReactNode; preview: ReactNode }) {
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
export function PreviewViewport({ children }: { children: ReactNode }) {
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
  const radius = soft ? 3 : ledger || editorial ? 0 : 2;
  const frame = editorial
    ? { borderTopWidth: 1, borderTopColor: colors.border }
    : { borderWidth: 1, borderColor: colors.border, borderRadius: soft ? 6 : ledger ? 1 : 4 };
  const line = (width: number, color = colors.foregroundMuted) => (
    <View style={{ width: (width + "%") as `${number}%`, height: 1.5, borderRadius: radius, backgroundColor: color }} />
  );

  if (isDesktop(colors)) {
    const c = { ...colors, webMaterial: Platform.OS === "web" };
    return <View accessible={false} style={{ ...desktopPanel(c, "window"), height: 34, padding: 3, gap: 4 }}>
      <View style={{ ...desktopBar(c, 3), paddingVertical: 4 }}>{line(45, "#FFFFFF")}</View>
      <View style={{ ...desktopPanel(c, "well"), flex: 1, padding: 3 }}>{line(67)}</View>
    </View>;
  }
  if (hasMaterial(colors)) {
    const palette = { ...colors, webMaterial: Platform.OS === "web" };
    return <View accessible={false} style={{ height: 34, padding: 4, flexDirection: "row", gap: 4 }}>
      {[0, 1].map(i => <View key={i} style={{
        ...metricFinish(palette, i === 0 ? seriesColor(colors, 0) : undefined), flex: 1, borderRadius: id === "glass" ? 12 : 5,
        alignItems: id === "glass" ? "center" : "flex-start", justifyContent: "center", gap: 4, paddingHorizontal: 5
      }}>
        {line(42, seriesColor(colors, i))}{line(75)}
      </View>)}
    </View>;
  }
  if (id === "studio") return (
    <View accessible={false} style={{ ...frame, backgroundColor: colors.surface0, height: 34, padding: 4, gap: 3 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
        <View style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: colors.accentInk }} />
        {line(46, colors.foreground)}
      </View>
      <View style={{ flex: 1, flexDirection: "row", gap: 3 }}>
        {[60, 38].map(width => <View key={width} style={{ ...frame, flex: 1, justifyContent: "center", paddingHorizontal: 3, gap: 2, backgroundColor: colors.surface1 }}>
          {line(width, colors.foreground)}{line(78)}
        </View>)}
      </View>
    </View>
  );

  return (
    <View accessible={false} style={{ ...frame, backgroundColor: colors.surface0, height: 34, paddingHorizontal: 3, paddingVertical: 1, gap: 1, justifyContent: "center" }}>
      <View style={{ gap: 3 }}>
        {ledger ? [0, 1, 2].map(i => <View key={i} style={{ flexDirection: "row", justifyContent: "space-between", paddingVertical: 2, borderBottomWidth: 1, borderColor: colors.border }}>
          {line(38)}{line(22, i === 0 ? seriesColor(colors, 0) : colors.foregroundMuted)}
        </View>) : <View style={{ flexDirection: "row", gap: 3 }}>
          {["72%", "38"].map((value, i) => {
            const bg = soft ? (i ? colors.secondarySoft : colors.primarySoft) : fieldwork ? (i ? colors.surface2 : colors.highlight) : "transparent";
            return <View key={value} style={{ flex: 1, backgroundColor: bg, borderRadius: radius, padding: 3, gap: 2, alignItems: soft ? "center" : "flex-start" }}>
              <Text style={[numeric, { color: bg && bg !== "transparent" ? contrastForeground(bg) : colors.foreground, fontSize: editorial ? 11 : 9, fontWeight: "700", lineHeight: 11 }]}>{value}</Text>
              {line(58, fieldwork && !i ? contrastForeground(bg!) : colors.foregroundMuted)}
            </View>;
          })}
        </View>}
        <View style={{ height: soft ? 4 : 2, backgroundColor: colors.surface2, borderRadius: radius }}>{line(72, seriesColor(colors, 0))}</View>
      </View>

    </View>
  );
}

export function RadioMark({ colors, checked }: { colors: Colors; checked: boolean }) {
  return <View style={{
    width: 16, height: 16, borderRadius: 8, borderWidth: checked ? 1.5 : 1,
    borderColor: checked ? colors.accentInk : colors.foregroundMuted, alignItems: "center", justifyContent: "center"
  }}>
    {checked ? <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: colors.accentInk }} /> : null}
  </View>;
}

export function StyleCard({ label, accessibilityLabel, id, colors, compact, selected, disabled, onPress }: {
  label: string; accessibilityLabel?: string; id: ThemeId; colors: Colors; compact: boolean;
  selected: boolean; disabled: boolean; onPress: () => void;
}) {
  return (
    <Pressable accessibilityRole="radio" accessibilityLabel={accessibilityLabel ?? label}
      aria-checked={selected} accessibilityState={{ checked: selected, disabled }} disabled={disabled} onPress={onPress}
      style={({ pressed }) => ({
        flexBasis: compact ? "48%" : "23%", minWidth: 96, flexGrow: 1, padding: 6, gap: 5,
        borderWidth: 1, borderColor: selected ? seriesColor(colors, 0) : colors.border, borderRadius: 6,
        backgroundColor: selected || pressed ? colors.accentSoft ?? colors.surface2 : colors.surface1, opacity: disabled ? 0.6 : 1,
      })}>
      <Thumbnail id={id} colors={colors} />
      <View style={{ flexDirection: "row", alignItems: "center", gap: 2 }}>
        <Text numberOfLines={1} style={{ flex: 1, minWidth: 0, color: colors.foreground, fontSize: 12, lineHeight: 16, fontWeight: selected ? "700" : "500" }}>{label}</Text>
        <RadioMark colors={colors} checked={selected} />
      </View>
    </Pressable>
  );
}
