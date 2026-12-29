import { memo, useMemo, useState, type ReactNode } from "react";
import { Platform, Pressable, Text, View } from "react-native";
import { ScrollView } from "@getpaseo/plugin/client/ui";
import {
  hasMaterial, materialInset, body, border, caption, displayValue, sourceValue, divider, headerBand, headerText,
  heading, numeric, stack, seriesColor, sizeSpace, sizedStyle, type Colors,
} from "./design";
import { controlBox, useMobileLayout } from "./presentation";
import { dataStyle } from "./data-styles";
import { estimateTextWidth, tableColumnWidths } from "./responsive";
import { plainText } from "../shared/markdown";
import { equalCells } from "./component-values";
import { DisplayText } from "./display-text";
import type { Dataset } from "../shared/dataset";

export type Sort = { column: number; descending: boolean };

type RowProps = {
  content: ReactNode; index: number; label: string; colors: Colors; active: boolean;
  toggle: (index:number)=>void; question?: ReactNode; width?: number;
};

function tableRow({content,index,label,colors,active,toggle,question,width}:RowProps) {
  return <View>
    <Pressable accessibilityRole="button" aria-expanded={active} accessibilityState={{ expanded: active, selected: active }}
      accessibilityLabel={label} onPress={() => toggle(index)}
      style={({ pressed }) => [
        Platform.OS === "web" ? undefined : { minHeight: 44, justifyContent: "center" },
        { backgroundColor: active || pressed ? colors.accentSoft ?? colors.surface2 : undefined },
      ]}>
      {content}
    </Pressable>
    {active ? <View style={{ padding: 8, width }}>{question}</View> : null}
  </View>;
}
const TableRow=memo(tableRow);

type Cells = Dataset["rows"][number];
type EditCell = (id:string, field:string, label:string, value:Cells[number])=>ReactNode;

function cellStyle(colors:Colors, mobile:boolean, width:number, right:boolean, index:number) {
  const style=dataStyle(colors.styleId,colors.size);
  const ledger=style.table==="grid";
  return {
    width,
    ...(Platform.OS === "web" ? { wordBreak: "keep-all", overflowWrap: "anywhere" } : {}),
    paddingHorizontal:sizeSpace(colors,mobile?4:ledger?6:8), paddingVertical:style.rowPadding,
    textAlign:right ? "right" as const : "left" as const,
    ...(ledger && index > 0 ? { borderLeftWidth: 1, borderLeftColor: colors.border } : {}),
  };
}

// Fresh projections contain fresh arrays. Compare only the visible row, its
// stable edit target and the layout shared by every row, never event source.
const RowCells=memo(function RowCells({cells,first,columns,colors,mobile,reflow,widths,numericColumn,literal,itemId,fields,editCell}:{
  cells:Cells; first:boolean; columns:string[]; colors:Colors; mobile:boolean; reflow:boolean;
  widths:number[]; numericColumn:boolean[]; literal:boolean; itemId?:string; fields?:string[]; editCell?:EditCell;
}) {
  const format=literal?sourceValue:displayValue;
  const Cell=literal?Text:DisplayText;
  const style=dataStyle(colors.styleId,colors.size).table;
  const soft=style==="cards";
  function editor(column:number) {
    const field=fields?.[column-columns.length+fields.length];
    if(field && itemId && editCell)return editCell(itemId,field,columns[column]+": "+cells[0],cells[column]);
  }
  if(reflow){
    const pad=(n:number)=>sizeSpace(colors,n);
    const card=colors.styleId==="studio" ? { ...(!first ? divider(colors) : {}), padding: pad(10) }
      : soft ? { ...(hasMaterial(colors) ? materialInset(colors) : { backgroundColor: colors.surface0 }), borderRadius: 10, padding: pad(10) }
      : first ? {paddingBottom:pad(10)} : {...divider(colors),paddingVertical:pad(10)};
    return <View style={{ ...card, gap: pad(5) }}>
      <Cell selectable style={[heading(colors), style==="rounded-header" ? { backgroundColor: colors.surface2, borderRadius: 6, padding: 6 } : undefined]}>
        {format(cells[0])}
      </Cell>
      {columns.slice(1).map((label, i) => (
        <View key={i} style={{ flexDirection: "row", gap: 12, alignItems: "baseline", justifyContent: "space-between" }}>
          <Cell selectable style={[caption(colors), { width: "28%" }]}>{displayValue(label)}</Cell>
          {editor(i+1) ?? <Cell selectable style={[body(colors), numeric, { textAlign: numericColumn[i + 1] ? "right" : "left", flex: 1, minWidth: 0 }]}>
            {format(cells[i + 1])}
          </Cell>}
        </View>
      ))}
    </View>;
  }
  return <View style={{
    flexDirection: "row",
    ...(soft ? { backgroundColor: colors.surface1, borderRadius: 10, ...(hasMaterial(colors) ? materialInset(colors) : {}) }
      : first ? {} : divider(colors)),
  }}>
    {cells.map((cell,column)=>{
      const input=editor(column);
      if(input)return <View key={column} style={{width:widths[column],justifyContent:"center"}}>{input}</View>;
      return <Cell selectable key={column}
        style={[body(colors),numeric,cellStyle(colors,mobile,widths[column],numericColumn[column],column),style==="document" && !column ? {fontWeight:"700"} : undefined]}>
        {format(cell)}
      </Cell>;
    })}
  </View>;
},(a,b)=>a.first===b.first && a.colors===b.colors && a.mobile===b.mobile && a.reflow===b.reflow &&
  a.literal===b.literal && a.itemId===b.itemId && a.editCell===b.editCell && equalCells(a.cells,b.cells) &&
  equalCells(a.columns,b.columns) && equalCells(a.widths,b.widths) && equalCells(a.numericColumn,b.numericColumn) &&
  (a.fields===b.fields || !!a.fields && !!b.fields && equalCells(a.fields,b.fields)));

export function Table({ columns, rows, colors, literal, ko, sort, onSort, inspect, headerActions, editCell, fields, itemIds }: Dataset & {
  headerActions?: ReactNode;
  fields?: string[];
  itemIds?: string[];
  editCell?: EditCell;
  colors: Colors;
  literal: boolean;
  ko?: boolean;
  sort?: Sort;
  onSort: (column: number) => void;
  inspect?: { selected: number; toggle: (index: number) => void; question: ReactNode };
}) {
  const visible = literal ? sourceValue : (value: unknown) => plainText(displayValue(value));
  const Cell = literal ? Text : DisplayText;
  const mobile = useMobileLayout(), studio = colors.styleId === "studio";
  const pad = (n: number) => sizeSpace(colors, n);
  const [available, setAvailable] = useState(0);
  const [actionWidth, setActionWidth] = useState(0);
  const style = dataStyle(colors.styleId, colors.size);
  const ledger = style.table === "grid", editorial = style.table === "document", soft = style.table === "cards", fieldwork = style.table === "rounded-header";
  // Keep column widths stable when the sort arrow moves between headings.
  const sortWidth = mobile ? 17 : 22;
  const { size } = colors;
  const { preferred, floors, numericColumn } = useMemo(() => {
    const minimum=columns.map((_,index)=>{
      const field=fields?.[index-columns.length+fields.length];
      return field==="date" ? 184 : field==="status" ? 144 : field==="done" ? 44 : 0;
    });
    const preferred = columns.map((label, index) => {
      const header = estimateTextWidth(visible(label)) + sortWidth;
      const content = Math.max(header, ...rows.map(r => estimateTextWidth(visible(r[index]))));
      return Math.max(minimum[index],sizeSpace({ size }, Math.min(220, Math.max(mobile ? 44 : 64, content + (mobile ? 12 : 20)))));
    });
    const numericColumn = columns.map((_, index) => rows.length > 0 && rows.every(r => typeof r[index] === "number"));
    const floors = preferred.map((width, i) => numericColumn[i] ? width : Math.max(minimum[i], Math.min(width,
      sizeSpace({ size }, Math.max(120, estimateTextWidth(visible(columns[i])) + sortWidth + 20)))));
    return { preferred, floors, numericColumn };
  }, [columns, rows, sortWidth, mobile, size, literal, fields]);
  const frameWidth = ledger || studio ? 2 : 0;
  const widths = useMemo(()=>tableColumnWidths(preferred, numericColumn, available - frameWidth, floors),
    [preferred, numericColumn, available, frameWidth, floors]);
  const reflow = rows.length > 0 && style.reflow && available > 0 && floors.reduce((a, b) => a + b, 0) > available - frameWidth;
  const headerStyle = {
    flexDirection: "row" as const,
    backgroundColor: studio ? colors.surface1 : fieldwork ? colors.surface2 : soft ? colors.accentSoft ?? colors.surface2 : "transparent",
    borderTopLeftRadius: fieldwork ? 6 : soft ? 10 : 0, borderTopRightRadius: fieldwork ? 6 : soft ? 10 : 0,
    borderBottomLeftRadius: soft ? 10 : 0, borderBottomRightRadius: soft ? 10 : 0,
    borderBottomWidth: soft ? 0 : editorial ? 2 : 1, borderBottomColor: editorial ? seriesColor(colors, 0) : colors.border,
    ...headerBand(colors),
  };
  const contents=useMemo(()=>rows.map((cells,index)=>
    <RowCells key={itemIds?.[index] ?? index} cells={cells} first={index===0} columns={columns} colors={colors} mobile={mobile} reflow={reflow}
      widths={widths} numericColumn={numericColumn} literal={literal} itemId={itemIds?.[index]} fields={fields} editCell={editCell}/>),
    [rows,columns,colors,mobile,reflow,widths,numericColumn,literal,itemIds,fields,editCell]);
  const page=!inspect ? contents : contents.map((content,index)=>{
    const active=inspect.selected===index;
    return <TableRow key={itemIds?.[index] ?? index} content={content} index={index} colors={colors} active={active}
      label={(ko ? "행 선택: " : "Select row: ") + visible(rows[index][0])}
      toggle={inspect.toggle} question={active ? inspect.question : undefined}
      width={available ? available-frameWidth : undefined}/>;
  });
  // Only use spare space in a left-aligned heading. Never resize data columns
  // or put actions inside a sort button or a horizontally scrolling header.
  const last=columns.length-1;
  const inlineActions=!!headerActions && actionWidth>0 && last>=0 && !reflow && !numericColumn[last] &&
    widths.reduce((total,width)=>total+width,frameWidth)<=available+1 &&
    widths[last]>=actionWidth+pad(estimateTextWidth(visible(columns[last]))+sortWidth+24);
  const actions=headerActions && <View style={{alignSelf:inlineActions?"center":"flex-end",maxWidth:"100%"}}
    onLayout={event=>setActionWidth(event.nativeEvent.layout.width)}>{headerActions}</View>;
  const headers = reflow ? null : columns.map((label, index) => {
    const active = sort?.column === index;
    const direction = !active ? "" : sort?.descending ? " ↓" : " ↑";
    const order = !active ? "" : sort?.descending ? (ko ? ", 내림차순" : ", descending") : (ko ? ", 오름차순" : ", ascending");
    return <Pressable key={index} accessibilityRole="button"
      accessibilityLabel={(ko ? "정렬: " : "Sort by ") + visible(label) + order}
      accessibilityState={{ selected: active }} onPress={() => onSort(index)}
      style={({ pressed }) => [
        cellStyle(colors,mobile,widths[index],numericColumn[index],index), controlBox, { justifyContent: "center" },
        inlineActions && index===last ? {width:widths[index]-actionWidth} : null,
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
    {!inlineActions && actions}
    {reflow ? (
      <View style={studio ? { ...border(colors), backgroundColor: colors.surface0 } : { gap: soft ? 6 : 0 }}>
        {page}
      </View>
    ) : (
      <ScrollView horizontal showsHorizontalScrollIndicator={widths.reduce((total, width) => total + width, frameWidth) > available + 1}>
        <View style={studio ? { ...border(colors), backgroundColor: colors.surface0, overflow: "hidden" }
          : ledger ? { borderWidth: 1, borderColor: colors.border, borderRadius: 2, overflow: "hidden" } : { gap: soft ? 6 : 0 }}>
          <View style={headerStyle}>{headers}{inlineActions && actions}</View>
          {page}
        </View>
      </ScrollView>
    )}
  </View>;
}
