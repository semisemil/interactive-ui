import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from "react";
import { Platform, Text, View } from "react-native";
import type { BatchSummaryItem } from "../shared/choices";
import { isDesktop, hasMaterial, caption, card, controlRadius, row, sizeStep, type Colors } from "./design";
import { useDeliveryPicker } from "./delivery-picker";
import { useFormDelivery, type Destination } from "./form-delivery";
import { Action, useUiPreferences, type Context } from "./surface-content";
import { chromeColors, resolveComponentSize, resolveComponentTheme, withComponentSize } from "./theme";
import { errorText } from "./surface-controller";

export type SegmentBatchState = {
  unitCount: number;
  answeredCount: number;
  summary: BatchSummaryItem[];
  followUpCount: number;
  blocked: boolean;
  notice?: string;
  signature: string;
  build: () => string[];
};

export type MessageBatchBridge = {
  active: boolean;
  report: (segmentId: number, state: SegmentBatchState | null) => void;
};

export const MessageBatchContext = createContext<MessageBatchBridge | null>(null);

export function useMessageBatch() {
  return useContext(MessageBatchContext);
}

export function BatchActionFooter({
  context,
  total,
  answeredCount,
  summary = [],
  followUpCount = 0,
  blocked,
  signature,
  customLabel,
  notice,
  followUps,
  inputs,
  framed = false,
  onSubmit,
}: {
  context: Pick<Context, "colors" | "colorsFor" | "formDestination" | "ko" | "pending" | "preview" | "trailingAction">;
  total: number;
  answeredCount: number;
  summary?: BatchSummaryItem[];
  followUpCount?: number;
  blocked: boolean;
  signature: string;
  customLabel?: string;
  notice?: string;
  followUps?: ReactNode;
  inputs?: ReactNode[];
  framed?: boolean;
  onSubmit: (destination: Destination) => Promise<boolean>;
}) {
  const ko = context.ko === true;
  const t = (en: string, korean: string) => ko ? korean : en;
  const actionColors = context.colorsFor ? context.colorsFor("Button") : context.colors;
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState("");
  const [error, setError] = useState("");
  const locked = useRef(false);
  const completed = useRef("");
  const { destination: delivery, picker, doneLabel, measureRow, actionStyle } = useDeliveryPicker({ ...context, colors: actionColors }, sending, context.trailingAction);
  const disabled = context.pending || sending;
  const requestKey = JSON.stringify([signature, delivery, context.preview]);
  const done = sent === requestKey && requestKey !== "";

  async function submit() {
    if (!delivery || disabled || blocked || answeredCount === 0 || locked.current || completed.current === requestKey) return;
    locked.current = true;
    setSending(true);
    setError("");
    try {
      const ok = await onSubmit(delivery);
      if (ok) {
        completed.current = requestKey;
        setSent(requestKey);
      } else {
        setError(t(
          "Delivery did not complete. Your selections are kept. Check the conversation before retrying if delivery is uncertain.",
          "전달이 완료되지 않았습니다. 선택은 유지됩니다. 전달 여부가 불확실하면 대화를 확인한 뒤 다시 시도하세요.",
        ));
      }
    } catch {
      setError(t(
        "Delivery could not be confirmed. Check the conversation before retrying.",
        "전달 여부를 확인할 수 없습니다. 다시 시도하기 전에 대화를 확인하세요.",
      ));
    } finally {
      locked.current = false;
      setSending(false);
    }
  }

  const allAnswered = total > 0 && answeredCount === total;
  const defaultLabel = context.preview
    ? t("Preview delivery", "전달 미리보기")
    : delivery === "composer"
      ? (allAnswered || answeredCount === 0
        ? t("Add all to message", "모두 입력창에 추가")
        : t(`Add ${answeredCount} answers`, `선택한 ${answeredCount}개 입력창에 추가`))
      : (allAnswered || answeredCount === 0
        ? t("Send all", "모두 전달")
        : t(`Send ${answeredCount} answers`, `선택한 ${answeredCount}개 전달`));
  const label = customLabel
    ? (answeredCount > 0 && answeredCount < total ? `${customLabel} (${answeredCount}/${total})` : customLabel)
    : defaultLabel;
  const progress = allAnswered
    ? t(`All ${total} answered`, `${total} / ${total} 답변 완료`)
    : t(`${answeredCount} of ${total} answered`, `${answeredCount} / ${total} 답변됨`);

  const pillRadius = Math.min(6, controlRadius(actionColors));
  const pillStyle = {
    maxWidth: "100%" as const,
    backgroundColor: framed ? actionColors.surface2 : actionColors.surface1,
    borderWidth: 1,
    borderColor: actionColors.border,
    borderRadius: pillRadius,
    paddingHorizontal: sizeStep(actionColors, 6, 7, 9),
    paddingVertical: sizeStep(actionColors, 1, 2, 3),
  };

  const content = (
    <View style={{
      gap: sizeStep(actionColors, 6, 8, 10),
      ...(!framed ? { borderTopWidth: 1, borderTopColor: actionColors.border, paddingTop: sizeStep(actionColors, 10, 12, 14) } : {}),
    }}>
      {followUps}
      {inputs}
      <View style={[row, { gap: sizeStep(actionColors, 5, 6, 8), alignItems: "center" }]}>
        <Text selectable accessibilityLiveRegion="polite" style={[caption(actionColors), { fontWeight: "600", color: allAnswered ? actionColors.foreground : actionColors.foregroundMuted }]}>{progress}</Text>
        {summary.map((item, index) => (
          <View key={item.id + ":" + index} style={pillStyle}>
            <Text selectable numberOfLines={1} style={[caption(actionColors), { fontSize: sizeStep(actionColors, 11, 11.5, 12.5), lineHeight: sizeStep(actionColors, 15, 16, 18) }]}>
              {item.label ? <Text style={{ color: actionColors.foregroundMuted }}>{item.label}: </Text> : null}
              <Text style={{ color: actionColors.foreground, fontWeight: "600" }}>{item.value}</Text>
            </Text>
          </View>
        ))}
        {followUpCount > 0 ? (
          <View style={pillStyle}>
            <Text selectable numberOfLines={1} style={[caption(actionColors), { fontSize: sizeStep(actionColors, 11, 11.5, 12.5), lineHeight: sizeStep(actionColors, 15, 16, 18), color: actionColors.foregroundMuted }]}>
              {ko ? `후속 질문 +${followUpCount}` : `+${followUpCount} follow-up${followUpCount > 1 ? "s" : ""}`}
            </Text>
          </View>
        ) : null}
      </View>
      {notice ? <Text selectable accessibilityRole="alert" style={{ ...caption(actionColors), color: actionColors.statusWarning }}>{notice}</Text> : null}
      {error ? <Text selectable accessibilityRole="alert" style={{ ...caption(actionColors), color: actionColors.statusDanger }}>{error}</Text> : null}
      <View style={[row, { paddingTop: sizeStep(actionColors, 2, 3, 4) }]} onLayout={measureRow}>
        <Action
          label={sending ? t("Delivering…", "전달 중…") : done && !customLabel ? doneLabel : label}
          colors={actionColors}
          style={actionStyle}
          primary
          busy={sending}
          done={done}
          disabled={disabled || blocked || !delivery || answeredCount === 0 || done}
          onPress={() => { void submit(); }}
        />
        {picker}
      </View>
      {done && customLabel ? <Text selectable accessibilityLiveRegion="polite" style={caption(actionColors)}>{doneLabel}</Text> : null}
    </View>
  );

  if (!framed) return content;
  return <View style={{ ...card(actionColors), gap: sizeStep(actionColors, 8, 10, 12) }}>{content}</View>;
}

type MessageSummary = {
  active: boolean;
  total: number;
  answeredCount: number;
  summary: BatchSummaryItem[];
  followUpCount: number;
  blocked: boolean;
  notice?: string;
  signature: string;
};

const emptySummary: MessageSummary = { active: false, total: 0, answeredCount: 0, summary: [], followUpCount: 0, blocked: false, signature: "" };

function summarizeSegments(entries: ReadonlyMap<number, SegmentBatchState>): MessageSummary {
  const ordered = [...entries.entries()].filter(([, state]) => state.unitCount > 0).sort(([a], [b]) => a - b);
  if (ordered.length < 2) return emptySummary;
  let total = 0;
  let answeredCount = 0;
  let followUpCount = 0;
  let blocked = false;
  let notice: string | undefined;
  const summary: BatchSummaryItem[] = [];
  const signatures: [number, string][] = [];
  for (const [id, state] of ordered) {
    total += state.unitCount;
    answeredCount += state.answeredCount;
    followUpCount += state.followUpCount;
    for (const item of state.summary) summary.push({ ...item, id: id + ":" + item.id });
    if (state.blocked) blocked = true;
    if (!notice && state.notice) notice = state.notice;
    signatures.push([id, state.signature]);
  }
  return { active: true, total, answeredCount, summary, followUpCount, blocked, notice, signature: JSON.stringify(signatures) };
}

export function MessageBatchCoordinator({
  agentId,
  colors: hostColors,
  children,
}: {
  agentId: string;
  colors: Colors;
  children: ReactNode;
}) {
  const delivery = useFormDelivery(agentId);
  const { ko, preferences } = useUiPreferences();
  const saved = preferences.status === "ready" ? preferences.values : undefined;
  // Cross-block delivery has no SurfaceContent parent to resolve Button overrides.
  const theme = resolveComponentTheme("Button", saved?.theme ?? "fieldwork", saved?.componentThemes);
  const palette = chromeColors(hostColors, saved, theme);
  const colors = withComponentSize(
    (hasMaterial(palette) || isDesktop(palette)) && Platform.OS === "web" ? { ...palette, webMaterial: true } : palette,
    resolveComponentSize("Button", saved?.componentSizes),
  );
  const entriesRef = useRef(new Map<number, SegmentBatchState>());
  const [summary, setSummary] = useState<MessageSummary>(emptySummary);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string>();
  const busy = useRef(false);

  const report = useCallback((segmentId: number, state: SegmentBatchState | null) => {
    const map = entriesRef.current;
    if (state && state.unitCount > 0) map.set(segmentId, state);
    else map.delete(segmentId);
    const next = summarizeSegments(map);
    setSummary(previous => (
      previous.active === next.active &&
      previous.total === next.total &&
      previous.answeredCount === next.answeredCount &&
      previous.followUpCount === next.followUpCount &&
      previous.blocked === next.blocked &&
      previous.notice === next.notice &&
      previous.signature === next.signature &&
      JSON.stringify(previous.summary) === JSON.stringify(next.summary)
    ) ? previous : next);
  }, []);

  const bridge = useMemo<MessageBatchBridge>(() => ({ active: summary.active, report }), [summary.active, report]);

  const handleSubmit = useCallback(async (destination: Destination) => {
    if (busy.current) return false;
    busy.current = true;
    setPending(true);
    setFailure(undefined);
    try {
      const ordered = [...entriesRef.current.entries()]
        .filter(([, state]) => state.unitCount > 0)
        .sort(([a], [b]) => a - b);
      const parts: string[] = [];
      for (const [, state] of ordered) parts.push(...state.build());
      if (!parts.length) return false;
      const warning = await delivery.deliver(parts.join("\n\n"), destination);
      setFailure(warning);
      return true;
    } catch (error) {
      setFailure(errorText(error));
      return false;
    } finally {
      busy.current = false;
      setPending(false);
    }
  }, [delivery]);

  const formDestination = preferences.status === "ready" && !preferences.saving ? preferences.values.formDestination : undefined;

  return (
    <MessageBatchContext.Provider value={bridge}>
      {children}
      {summary.active ? (
        <View style={{ gap: 8 }}>
          <BatchActionFooter
            framed
            context={{ colors, ko, pending, formDestination }}
            total={summary.total}
            answeredCount={summary.answeredCount}
            summary={summary.summary}
            followUpCount={summary.followUpCount}
            blocked={summary.blocked}
            signature={summary.signature}
            notice={summary.notice}
            onSubmit={handleSubmit}
          />
          {failure ? <Text selectable accessibilityRole="alert" style={{ color: colors.statusDanger }}>{failure}</Text> : null}
        </View>
      ) : null}
    </MessageBatchContext.Provider>
  );
}
