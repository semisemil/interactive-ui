import { useState } from "react";
import { Text, View } from "react-native";
import type { SurfaceView } from "../shared/surface";
import { useDeliveryPicker } from "./delivery-picker";
import type { Context } from "./surface-context";
import { Action } from "./presentation";
import { body, caption, divider, heading, inset, numeric, row } from "./design";

export function HistoryBar({ surface, context, expanded, toggle }: {
  surface: Pick<SurfaceView,"history"|"conflicts">; context: Context; expanded: boolean; toggle: () => void;
}) {
  const [all, setAll] = useState(false);
  const history = surface.history;
  if (!history?.entries.length || !context.navigate) return null;
  const { colors, ko, navigate } = context;
  const disabled = context.pending || !!context.dirtyIds?.size || !!surface.conflicts.length;
  const entries = all ? history.entries : history.entries.slice(0, 4);
  const count = history.entries.length;
  return <View style={{ gap: 8 }}>
    <View style={[row, { gap: 6 }]}>
      <Action colors={colors} label={ko ? "실행 취소" : "Undo"} disabled={disabled || !history.canUndo} onPress={() => { void navigate("undo"); }}/>
      <Action colors={colors} label={ko ? "다시 실행" : "Redo"} disabled={disabled || !history.canRedo} onPress={() => { void navigate("redo"); }}/>
      <Action colors={colors} label={(ko ? "변경 이력" : "History") + " (" + count + ")"} selected={expanded} onPress={toggle}/>
    </View>
    {expanded ? <MotionDisclosure style={{ ...inset(colors), gap: 10 }}>
      <Text selectable style={heading(colors)}>{ko ? "최근 변경점" : "Recent changes"}</Text>
      {entries.map(({ time, by, diffs, count, undone }, index) =>
        <View key={time + index} style={{ ...divider(colors), paddingTop: 8, gap: 5 }}>
          <View style={[row, { justifyContent: "space-between" }]}>
            <Text selectable style={caption(colors)}>
              {by === "agent" ? ko ? "에이전트" : "Agent" : ko ? "나" : "You"}
              {undone ? ko ? " (취소됨)" : " (undone)" : ""}
            </Text>
            <Text selectable style={[caption(colors), numeric]}>{new Date(time).toLocaleTimeString(ko ? "ko-KR" : "en-US", { hour: "2-digit", minute: "2-digit" })}</Text>
          </View>
          {diffs.length ? diffs.map(({ label, before, after }, i) =>
            <Text key={i} selectable style={body(colors)}>{label}: <Text style={{ color: colors.foregroundMuted }}>{before}</Text> → <Text style={{ fontWeight: "600" }}>{after}</Text></Text>
          ) : <Text selectable style={body(colors)}>{ko ? "화면 구성 변경" : "Layout changed"}</Text>}
          {count > diffs.length ? <Text selectable style={caption(colors)}>+{count - diffs.length}</Text> : null}
        </View>)}
      {count > 4 ? <View style={row}><Action colors={colors} label={all ? ko ? "접기" : "Show less" : ko ? "전체 이력" : "View all changes"} onPress={() => setAll(!all)}/></View> : null}
    </MotionDisclosure> : null}
  </View>;
}

export function RenderDiagnostic({ context, component, componentId, source, error, retry }: {
  context: Pick<Context, "colors" | "ko" | "pending" | "formDestination" | "ask" | "preview" | "blockNumber">;
  component?: string; componentId?: string; source?: string; error?: string; retry?: () => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const [requested, setRequested] = useState<Context["formDestination"]>();
  const { colors, ko, ask } = context;
  const {destination:formDestination,picker,doneLabel} = useDeliveryPicker(context);
  const title = component ? ko ? component + " 부분을 표시할 수 없습니다" : "Could not display " + component
    : ko ? "이 UI 블록을 표시할 수 없습니다" : "Could not display this UI block";
  const reason = component === "Table" || error?.includes("Table") ?
    ko ? "표 제목, 열 이름 배열, 각 행의 셀 개수를 확인해야 합니다." : "The table needs a title, column labels and one cell per column in each row."
    : component ? ko ? "다른 항목은 계속 사용할 수 있습니다." : "You can still use the rest of this view."
    : ko ? "아래에서 원문을 확인하거나 다시 시도할 수 있습니다." : "Review the source below or try rendering again.";
  const block = context.blockNumber ? ko ? `답변의 ${context.blockNumber}번째 UI 블록` : `UI block #${context.blockNumber}` : "";
  const target = component ? [block, `${component} (ID: ${componentId})`].filter(Boolean).join(" / ") : block;
  const question = [
    ko ? `${target}이 표시되지 않습니다. 이 부분만 수정해 주세요.`
      : `${target} failed to display. Please fix only this part.`,
    source && (ko ? "원문 시작: " : "Source prefix: ") + JSON.stringify(source.slice(0, 180)),
    error && (ko ? "오류: " : "Error: ") + JSON.stringify(error.slice(0, 240)),
  ].filter(Boolean).join("\n");
  return <View style={{ ...inset(colors), gap: 8, borderLeftColor: colors.statusWarning, borderLeftWidth: 3 }}>
    <Text selectable style={heading(colors)} accessibilityRole="alert">{title}</Text>
    <Text selectable style={body(colors)}>{reason}</Text>
    <View style={row}>
      {retry ? <Action label={ko ? "다시 표시" : "Retry display"} colors={colors} disabled={context.pending} onPress={retry}/> : null}
      {source ? <Action label={expanded ? ko ? "원문 접기" : "Hide source" : ko ? "원문 보기" : "Show source"} colors={colors} onPress={() => setExpanded(!expanded)}/> : null}
      {!context.preview && ask && formDestination ? <Action colors={colors} disabled={context.pending || requested===formDestination}
        label={requested===formDestination ? doneLabel : formDestination === "send" ? ko ? "AI에 수정 요청" : "Ask agent to fix" : ko ? "수정 요청을 입력창에 추가" : "Add fix request to message"}
        onPress={() => { void ask(question,formDestination).then(ok=>{if(ok)setRequested(formDestination);}); }}/> : null}
      {ask ? picker : null}
    </View>
    {expanded ? <View style={{ gap: 6 }}>
      {error ? <Text selectable style={caption(colors)}>{error}</Text> : null}
      <Text selectable style={body(colors)}>{source}</Text>
    </View> : null}
  </View>;
}
import { MotionDisclosure } from "./motion";
