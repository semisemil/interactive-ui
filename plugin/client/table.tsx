import { useMemo, useState, type ReactNode } from "react";
import { Platform, Pressable, ScrollView, Text, View } from "react-native";
import {
  hasMaterial, materialInset, body, border, caption, controlRadius, displayValue, divider, headerBand, headerText,
  heading, numeric, row, stack, seriesColor, sizeSpace, sizedStyle, type Colors,
} from "./design";
import { controlBox, useMobileLayout } from "./presentation";
import { dataStyle } from "./data-styles";
import { estimateTextWidth, tableColumnWidths } from "./responsive";
import { plainText } from "../shared/markdown";
import { DisplayText } from "./display-text";
import type { Dataset } from "../shared/dataset";

export type Sort = { column: number; descending: boolean };

export function Table({ columns, rows, colors, literal, ko, sort, onSort, showCardSort, inspect }: Dataset & {
  colors: Colors;
  literal: boolean;
  ko?: boolean;
  sort?: Sort;
  onSort: (column: number) => void;
  showCardSort: boolean;
  inspect?: { selected: number; toggle: (index: number) => void; question: (index: number) => ReactNode };
}) {
  const visible = literal ? displayValue : (value: unknown) => plainText(displayValue(value));
  const Cell = literal ? Text : DisplayText;
  const mobile = useMobileLayout(), studio = colors.styleId === "studio";
  const pad = (n: number) => sizeSpace(colors, n);
  const [available, setAvailable] = useState(0);
  const style = dataStyle(colors.styleId, colors.size);
  const ledger = style.table === "grid", editorial = style.table === "document", soft = style.table === "cards", fieldwork = style.table === "rounded-header";
  const sortWidth = mobile ? 17 : 22;
  const { size } = colors;
  const { preferred, floors, numericColumn } = useMemo(() => {
    const preferred = columns.map((label, index) => {
      const header = estimateTextWidth(visible(label)) + sortWidth;
      const content = Math.max(header, ...rows.map(r => estimateTextWidth(visible(r[index]))));
      return sizeSpace({ size }, Math.min(220, Math.max(mobile ? 44 : 64, content + (mobile ? 12 : 20))));
    });
    const numericColumn = columns.map((_, index) => rows.length > 0 && rows.every(r => typeof r[index] === "number"));
    const floors = preferred.map((width, i) => numericColumn[i] ? width : Math.min(width,
      sizeSpace({ size }, Math.max(120, estimateTextWidth(visible(columns[i])) + sortWidth + 20))));
    return { preferred, floors, numericColumn };
  }, [columns, rows, sortWidth, mobile, size, literal]);
  const frameWidth = ledger || studio ? 2 : 0;
  const widths = tableColumnWidths(preferred, numericColumn, available - frameWidth, floors);
  const reflow = style.reflow && available > 0 && floors.reduce((a, b) => a + b, 0) > available - frameWidth;
  const headerStyle = {
    flexDirection: "row" as const,
    backgroundColor: studio ? colors.surface1 : fieldwork ? colors.surface2 : soft ? colors.accentSoft ?? colors.surface2 : "transparent",
    borderTopLeftRadius: fieldwork ? 6 : soft ? 10 : 0, borderTopRightRadius: fieldwork ? 6 : soft ? 10 : 0,
    borderBottomLeftRadius: soft ? 10 : 0, borderBottomRightRadius: soft ? 10 : 0,
    borderBottomWidth: soft ? 0 : editorial ? 2 : 1, borderBottomColor: editorial ? seriesColor(colors, 0) : colors.border,
    ...headerBand(colors),
  };
  const cellStyle = (index: number) => ({
    width: widths[index],
    ...(Platform.OS === "web" ? { wordBreak: "keep-all", overflowWrap: "anywhere" } : {}),
    paddingHorizontal: pad(mobile ? 4 : ledger ? 6 : 8), paddingVertical: style.rowPadding,
    textAlign: numericColumn[index] ? "right" as const : "left" as const,
    ...(ledger && index > 0 ? { borderLeftWidth: 1, borderLeftColor: colors.border } : {})
  });

  function tableRow(index: number, content: ReactNode) {
    if (!inspect) return <View key={index}>{content}</View>;
    const active = inspect.selected === index;
    return <View key={index}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: active, selected: active }}
        accessibilityLabel={(ko ? "행 선택: " : "Select row: ") + visible(rows[index][0])}
        onPress={() => inspect.toggle(index)}
        style={({ pressed }) => [
          Platform.OS === "web" ? undefined : { minHeight: 44, justifyContent: "center" },
          { backgroundColor: active || pressed ? colors.accentSoft ?? colors.surface2 : undefined },
        ]}>
        {content}
      </Pressable>
      {active ? <View style={{ padding: 8, width: available ? available - frameWidth : undefined }}>{inspect.question(index)}</View> : null}
    </View>;
  }
  const headers = reflow && !showCardSort ? null : columns.map((label, index) => {
    const active = sort?.column === index;
    const direction = active ? sort?.descending ? " ↓" : " ↑" : " ↕";
    const order = !active ? "" : sort?.descending ? (ko ? ", 내림차순" : ", descending") : (ko ? ", 오름차순" : ", ascending");
    return <Pressable key={index} accessibilityRole="button"
      accessibilityLabel={(ko ? "정렬: " : "Sort by ") + visible(label) + order}
      accessibilityState={{ selected: active }} onPress={() => onSort(index)}
      style={({ pressed }) => [
        reflow ? { maxWidth: "100%", paddingHorizontal: 8, borderRadius: controlRadius(colors), backgroundColor: colors.surface2 } : cellStyle(index),
        controlBox, { justifyContent: "center" },
        pressed || active ? { backgroundColor: colors.accentSoft ?? colors.surface1 } : undefined,
      ]}>
      <Cell style={[
        caption(colors),
        { fontWeight: "600", textAlign: numericColumn[index] ? "right" : "left", color: active ? colors.foreground : colors.foregroundMuted },
        ledger || colors.styleId === "paseo" ? headerText(colors) : null,
      ]}>
        {displayValue(label)}{direction}
      </Cell>
    </Pressable>;
  });
  return <View style={sizedStyle(colors, stack)} onLayout={event => setAvailable(event.nativeEvent.layout.width)}>
    {reflow && headers ? <View style={[row, { gap: 5 }]}>
      <Text style={caption(colors)}>{ko ? "정렬" : "Sort"}</Text>
      {headers}
    </View> : null}
    {reflow ? (
      <View style={studio ? { ...border(colors), backgroundColor: colors.surface0 } : { gap: soft ? 6 : 0 }}>
        {rows.map((cells, index) => {
          const card = studio ? { ...(index ? divider(colors) : {}), padding: pad(10) }
            : soft ? { ...(hasMaterial(colors) ? materialInset(colors) : { backgroundColor: colors.surface0 }), borderRadius: 10, padding: pad(10) }
            : index ? { ...divider(colors), paddingVertical: pad(10) } : { paddingBottom: pad(10) };
          return tableRow(index, <View style={{ ...card, gap: pad(5) }}>
            <Cell selectable style={[heading(colors), fieldwork ? { backgroundColor: colors.surface2, borderRadius: 6, padding: 6 } : undefined]}>
              {displayValue(cells[0])}
            </Cell>
            {columns.slice(1).map((label, i) => (
              <View key={i} style={{ flexDirection: "row", gap: 12, alignItems: "baseline", justifyContent: "space-between" }}>
                <Cell selectable style={[caption(colors), { width: "28%" }]}>{displayValue(label)}</Cell>
                <Cell selectable style={[body(colors), numeric, { textAlign: numericColumn[i + 1] ? "right" : "left", flex: 1, minWidth: 0 }]}>
                  {displayValue(cells[i + 1])}
                </Cell>
              </View>
            ))}
          </View>);
        })}
      </View>
    ) : (
      <ScrollView horizontal showsHorizontalScrollIndicator={widths.reduce((total, width) => total + width, frameWidth) > available + 1}>
        <View style={studio ? { ...border(colors), backgroundColor: colors.surface0, overflow: "hidden" }
          : ledger ? { borderWidth: 1, borderColor: colors.border, borderRadius: 2, overflow: "hidden" } : { gap: soft ? 6 : 0 }}>
          <View style={headerStyle}>{headers}</View>
          {rows.map((cells, index) => tableRow(index, <View style={{
            flexDirection: "row",
            ...(soft ? { backgroundColor: colors.surface1, borderRadius: 10, ...(hasMaterial(colors) ? materialInset(colors) : {}) }
              : index ? divider(colors) : {}),
          }}>
            {cells.map((cell, column) => <Cell selectable key={column}
              style={[body(colors), numeric, cellStyle(column), editorial && column === 0 ? { fontWeight: "700" } : undefined]}>
              {displayValue(cell)}
            </Cell>)}
          </View>))}
        </View>
      </ScrollView>
    )}
    {!rows.length ? <Text selectable style={caption(colors)}>No rows to display.</Text> : null}
  </View>;
}
