import { useRef, type ReactNode } from "react";
import { Platform, View, type HostInstance, type ViewStyle } from "react-native";
import type { RenderNode } from "../shared/answer-tree";
import { plainText } from "../shared/markdown";
import type { Context } from "./surface-context";
import { DisplayText } from "./display-text";
import { MotionPressable } from "./motion";
import { HeaderRow, StatusGlyph, Title, WithTrailingAction, controlBoxFor, type PillShape } from "./presentation";
import {
  body, caption, cardRadius, controlRadius, desktopPadding, desktopPanel, hasMaterial, heading, isDesktop,
  materialPanel, numeric, sizeSpace, sizeStep, type Colors,
} from "./design";
import { contrastForeground } from "./theme";
import { titleText } from "./component-values";

const collapsedPanel: ViewStyle = Platform.OS === "web"
  ? { display: "none" }
  : { height: 0, overflow: "hidden", opacity: 0 };

function detailsContainer(colors: Colors, insideWindow:boolean): ViewStyle {
  const pad = (value: number) => sizeSpace(colors, value);
  if (isDesktop(colors)) return insideWindow ? {gap:pad(8)} : { ...desktopPanel(colors, "group"), paddingHorizontal: desktopPadding(colors), gap: pad(8) };
  const spacing = { paddingHorizontal: pad(colors.narrow ? 10 : 12), gap: pad(8) };
  if (hasMaterial(colors)) return { ...materialPanel(colors), borderRadius: cardRadius(colors), ...spacing };
  if (colors.styleId === "editorial" || colors.styleId === "paseo") {
    return { borderTopWidth: 1, borderTopColor: colors.border, gap: pad(8) };
  }
  if (colors.styleId === "ledger") return { borderWidth: 1, borderColor: colors.border, ...spacing, paddingHorizontal: pad(10) };
  if (colors.styleId === "soft") return { backgroundColor: colors.surface1, borderRadius: cardRadius(colors), ...spacing };
  return { borderWidth: 1, borderColor: colors.border, borderRadius: cardRadius(colors), backgroundColor: colors.surface1, ...spacing };
}

export function DetailsView({
  node, colors, insideWindow, expanded, onToggle, trailingAction, children,
}: {
  node: RenderNode; colors: Colors; insideWindow:boolean; expanded: boolean; onToggle: () => void;
  trailingAction?: ReactNode; children: ReactNode;
}) {
  const focused = useRef<HostInstance | null>(null);
  const title = titleText(node.props.title);
  const control = controlBoxFor(colors);
  const desktop = isDesktop(colors);
  function toggleDetails() {
    if (expanded) focused.current?.blur();
    onToggle();
  }
  const toggle = (
    <MotionPressable
      accessibilityRole="button"
      accessibilityLabel={plainText(title)}
      accessibilityState={{ expanded }}
      aria-expanded={expanded}
      onPress={toggleDetails}
      {...(Platform.OS === "web" && {
        // Capture Space before PressResponder starts a press; leave Enter to Pressable.
        onKeyDownCapture(event: React.KeyboardEvent) {
          if (event.key !== " ") return;
          event.preventDefault();
          event.stopPropagation();
        },
        onKeyUpCapture(event: React.KeyboardEvent) {
          if (event.key !== " ") return;
          event.preventDefault();
          event.stopPropagation();
          toggleDetails();
        },
      })}
      pressedStyle={desktop ? desktopPanel(colors, "selected") : { opacity: 0.78 }}
      style={[
        control,
        {
          flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: sizeStep(colors, 6, 8, 10),
          paddingVertical: 0,
          ...(desktop ? { paddingHorizontal: sizeSpace(colors, 12) } : {}),
        },
        desktop ? desktopPanel(colors, expanded ? "selected" : "button") : undefined,
      ]}
    >
      <DisplayText accessible={false} style={{ color: colors.foregroundMuted, fontSize: sizeStep(colors, 11, 12, 14), fontWeight: "700", width: 14, textAlign: "center" }}>
        {expanded ? "\u25be" : "\u25b8"}
      </DisplayText>
      <DisplayText style={[heading(colors), { fontSize: sizeStep(colors, 13, 14, 16), fontWeight: "500", flex: 1, minWidth: 0 }]}>{title}</DisplayText>
    </MotionPressable>
  );

  return (
    <View style={detailsContainer(colors,insideWindow)}>
      {trailingAction ? <HeaderRow trailing={trailingAction}>{toggle}</HeaderRow> : toggle}
      <View
        collapsable={false}
        onFocus={event => { focused.current = event.target; }}
        onBlur={() => { focused.current = null; }}
        style={expanded ? { gap: sizeStep(colors, 8, 10, 12), paddingTop: sizeStep(colors, 2, 4, 6) } : collapsedPanel}
        pointerEvents={expanded ? "auto" : "none"}
        accessibilityElementsHidden={!expanded}
        importantForAccessibility={expanded ? "auto" : "no-hide-descendants"}
      >
        {children}
      </View>
    </View>
  );
}

type StepStatus = "pending" | "active" | "done" | "warn" | "bad";
type StepRowItem = { title: string; detail?: string; status?: StepStatus };

function statusVisual(status: StepStatus): { tone: string; shape: PillShape } {
  switch (status) {
    case "done": return { tone: "good", shape: "check" };
    case "active": return { tone: "info", shape: "active" };
    case "warn": return { tone: "warn", shape: "active" };
    case "bad": return { tone: "bad", shape: "active" };
    default: return { tone: "neutral", shape: "ring" };
  }
}

export function StepsView({
  node, context, localFocus, onLocalFocus,
}: {
  node: RenderNode; context: Context; localFocus?: number; onLocalFocus: (index: number) => void;
}) {
  const { colors, trailingAction } = context;
  const items = (Array.isArray(node.props.items) ? node.props.items : []) as StepRowItem[];
  const bound = Boolean(node.binding && node.editable?.includes("current"));
  const hasCurrent = typeof node.props.current === "number";
  const mode = bound ? "controlled" : hasCurrent ? "readonly" : "free";
  // -1 means explicitly cleared; only untouched lists follow the active status.
  const activeIndex = mode !== "free" ? node.props.current as number
    : localFocus !== undefined && localFocus < items.length ? localFocus
    : items.findIndex(item => item.status === "active");
  const interactive = mode === "controlled" || mode === "free";
  const stepDisabled = context.pending || (mode === "controlled" && node.props.disabled === true);
  const control = controlBoxFor(colors);
  const desktop = isDesktop(colors);
  const title = titleText(node.props.title).trim();
  const badgeRadius = desktop ? (colors.styleId === "winxp" ? 3 : 0) : colors.styleId === "ledger" ? 2 : 11;

  function selectStep(index: number) {
    if (mode === "controlled") void context.change({ componentId: node.id, prop: "current", value: index });
    else if (mode === "free") onLocalFocus(index === activeIndex ? -1 : index);
  }

  return (
    <View style={{ gap: sizeStep(colors, 8, 10, 12), minWidth: 0 }}>
      {title ? <Title value={title} colors={colors} trailing={trailingAction}/> : null}
      <View style={{ gap: sizeStep(colors, 2, 3, 4), minWidth: 0 }}>
        {items.map((item, index) => {
          const selected = activeIndex === index;
          const badge = item.status
            ? (() => {
                const { tone, shape } = statusVisual(item.status);
                return (
                  <View style={{ width: 22, height: 22, alignItems: "center", justifyContent: "center" }}>
                    <StatusGlyph colors={colors} tone={tone} shape={shape}/>
                  </View>
                );
              })()
            : (
              <View style={{
                width: 22, height: 22, borderRadius: badgeRadius, alignItems: "center", justifyContent: "center",
                backgroundColor: selected ? colors.accent : colors.surface2,
                borderWidth: 1, borderColor: selected ? colors.accentBorder ?? colors.accent : colors.border,
                ...(desktop ? desktopPanel(colors, selected ? "selected" : "well") : {}),
              }}>
                <DisplayText accessible={false} style={{
                  ...numeric, fontSize: sizeStep(colors, 11, 12, 13), fontWeight: "700",
                  color: selected ? (desktop ? colors.foreground : contrastForeground(colors.accent)) : colors.foregroundMuted,
                }}>{String(index + 1)}</DisplayText>
              </View>
            );

          const rowContent = (
            <View style={{ flexDirection: "row", alignItems: "flex-start", gap: sizeStep(colors, 8, 10, 12), flex: 1, minWidth: 0 }}>
              <View style={{ width: 22, alignItems: "center", alignSelf: "stretch" }}>
                {badge}
                {index < items.length - 1 ? (
                  <View accessible={false} style={{
                    width: 1.5, flex: 1, minHeight: 8, marginTop: 4,
                    backgroundColor: selected ? colors.accentBorder ?? colors.accent : colors.border,
                  }}/>
                ) : null}
              </View>
              <View style={{ flex: 1, minWidth: 0, gap: 2, paddingTop: 1 }}>
                <DisplayText selectable={!interactive} style={[body(colors), { fontWeight: selected ? "700" : "600", color: colors.foreground }]}>
                  {item.title}
                </DisplayText>
                {item.detail ? (
                  <DisplayText selectable={!interactive} style={caption(colors)}>{item.detail}</DisplayText>
                ) : null}
              </View>
            </View>
          );

          const rowStyle: ViewStyle = {
            minHeight: control.minHeight,
            borderRadius: controlRadius(colors),
            paddingHorizontal: sizeStep(colors, 3, 4, 6),
            paddingVertical: sizeStep(colors, 3, 4, 6),
            backgroundColor: selected ? (colors.accentSoft ?? colors.surface2) : "transparent",
            borderWidth: 1,
            borderColor: selected ? (colors.accentBorder ?? colors.border) : "transparent",
            ...(selected && desktop ? desktopPanel(colors, "selected") : {}),
          };

          const step = !interactive ? <View style={rowStyle}>{rowContent}</View> : (
            <MotionPressable
              disabled={stepDisabled}
              accessibilityRole="button"
              accessibilityLabel={`${index + 1}. ${plainText(item.title)}`}
              accessibilityState={{ selected, disabled: stepDisabled }}
              pressedStyle={desktop ? desktopPanel(colors, "selected") : { opacity: 0.8 }}
              onPress={() => selectStep(index)}
              style={[rowStyle, stepDisabled && !context.pending ? { opacity: 0.55 } : undefined]}
            >
              {rowContent}
            </MotionPressable>
          );
          return <WithTrailingAction key={index} trailing={!title && index === 0 ? trailingAction : undefined}>
            {step}
          </WithTrailingAction>;
        })}
      </View>
    </View>
  );
}
