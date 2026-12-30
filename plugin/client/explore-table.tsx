import { useCallback,useEffect,useMemo,useState,type ReactNode } from "react";
import { Platform,Text,TextInput,View } from "react-native";
import type { RenderNode } from "../shared/answer-tree";
import type { Dataset } from "../shared/dataset";
import { DisplayText } from "./display-text";
import { compareDecimalText } from "../shared/decimal";
import { copyText, Icon, Select } from "@getpaseo/plugin/client/ui";
import { MotionPressable } from "./motion";
import { Action, WindowCaption, controlBoxFor } from "./presentation";
import type { Context, TableFilters } from "./surface-context";
import { body,caption,desktopTitle,heading,input,numeric,row,stack,sourceValue,sizedStyle,sizeSpace } from "./design";
import { DataQuestion } from "./data-question";
import { Table, type Sort } from "./table";

export type { Dataset } from "../shared/dataset";
export type Scalar = Dataset["rows"][number][number];


function match(value:Scalar|undefined,query:string) {
  // A numeric cell is searchable both as written and with grouping commas.
  if(typeof value==="number" && !query.includes(","))return String(value).includes(query);
  return sourceValue(value).toLocaleLowerCase().includes(query);
}

export function useExplore(data:Dataset, linkedFilter="", initial?: TableFilters) {
  const [query,setQuery]=useState(initial?.query ?? "");
  const [column,setColumn]=useState(initial?.column);
  const [filter,setFilter]=useState(initial?.filter ?? "");
  const [sort,setSort]=useState<Sort | undefined>(initial?.sort);
  const rows=useMemo(()=>{
    const linked=linkedFilter.toLocaleLowerCase(), search=query.toLocaleLowerCase(), field=filter.toLocaleLowerCase();
    const result:{index:number;values:Scalar[]}[]=[];
    data.rows.forEach((values,index)=>{
      if(linked && !values.some(value=>match(value,linked)))return;
      if(search && !values.some(value=>match(value,search)))return;
      if(field && column!==undefined && !match(values[column],field))return;
      result.push({index,values});
    });
    let collator:Intl.Collator|undefined;
    if(sort)result.sort((a,b)=>{
      const av=a.values[sort.column],bv=b.values[sort.column];
      const order=av===bv?0:av===null?-1:bv===null?1:typeof av==="number"&&typeof bv==="number"?av-bv:
        compareDecimalText(String(av),String(bv)) ?? (collator??=new Intl.Collator(undefined,{numeric:true})).compare(String(av),String(bv));
      return (sort.descending?-order:order)||a.index-b.index;
    });
    return result;
  },[data,linkedFilter,query,column,filter,sort]);
  const toggleSort=useCallback((index:number)=>{
    setSort(previous=>previous?.column===index?(previous.descending?undefined:{column:index,descending:true}):{column:index,descending:false});
  },[]);
  return {columns:data.columns,rows,linkedFilter,query,setQuery,column,setColumn,filter,setFilter,sort,setSort,toggleSort};
}

export function CopyTable({columns,rows,colors,ko,ink=colors.foreground}:Pick<ReturnType<typeof useExplore>,"columns"|"rows"> &
  Pick<Context,"colors"|"ko"> & {ink?:string}) {
  const [status,setStatus]=useState<"idle"|"busy"|"copied"|"failed">("idle");
  useEffect(()=>{
    if(status==="idle" || status==="busy")return;
    const timer=setTimeout(()=>setStatus("idle"),2000);
    return ()=>clearTimeout(timer);
  },[status]);
  function cell(value:Scalar) {
    const text=String(value??"");
    return /[\t\r\n"]/.test(text)?'"'+text.replaceAll('"','""')+'"':text;
  }
  async function copy() {
    setStatus("busy");
    try {
      const lines=[columns.map(cell).join("\t")];
      for(const {values} of rows)lines.push(values.map(cell).join("\t"));
      await copyText(lines.join("\n"));
      setStatus("copied");
    } catch {
      setStatus("failed");
    }
  }
  const label=status==="copied"?(ko?"표 복사 완료":"Table copied"):status==="failed"?(ko?"표 복사 실패. 다시 시도":"Copy failed. Retry"):(ko?"표 복사":"Copy table");
  const control=controlBoxFor(colors);
  return <MotionPressable accessibilityRole="button" accessibilityLabel={label} accessibilityLiveRegion="polite"
    disabled={status==="busy"} onPress={copy} style={[control,{minWidth:control.minHeight,alignItems:"center",justifyContent:"center"}]}>
    <Icon name={status==="copied"?"Check":status==="failed"?"TriangleAlert":"Copy"} size={16} color={ink}/>
  </MotionPressable>;
}

export function ExploreTable({component,data,explore,context,plot}:{
  component:RenderNode;data:Dataset;explore:ReturnType<typeof useExplore>;context:Context;plot?:ReactNode;
}) {
  const {colors,ko}=context;
  const [open,setOpen]=useState(false);
  const [showRows,setShowRows]=useState(false);
  const [page,setPage]=useState(0);
  const [columnPage,setColumnPage]=useState(0);
  const [selected,setSelected]=useState<number>();
  const pageSize=10;
  const pages=Math.max(1,Math.ceil(explore.rows.length/pageSize));
  const currentPage=Math.min(page,pages-1);
  const visible=useMemo(()=>explore.rows.slice(currentPage*pageSize,(currentPage+1)*pageSize),[explore.rows,currentPage]);
  // Page the rendered controls, never the underlying search or sort. Keep
  // the row identifier in view when navigating to later columns.
  const pageWidth=100;
  const columnPages=Math.max(1,Math.ceil(data.columns.length/pageWidth));
  const currentColumnPage=Math.min(columnPage,columnPages-1);
  const start=currentColumnPage*pageWidth;
  const end=Math.min(start+pageWidth,data.columns.length);
  const indices=useMemo(()=>{
    const page=Array.from({length:end-start},(_,i)=>start+i);
    if(start)page.unshift(0);
    return page;
  },[start,end]);
  // Exploration uses plain text; the table must keep the original styled
  // cells. On a single column page rows can retain their original identities.
  const columns=useMemo(()=>indices.map(i=>explore.columns[i]),[indices,explore.columns]);
  const headers=useMemo(()=>indices.map(i=>data.columns[i]),[indices,data.columns]);
  const rows=useMemo(()=>visible.map(item=>indices.length===data.columns.length && !start
    ? data.rows[item.index] : indices.map(i=>data.rows[item.index][i])),[visible,indices,data,start]);
  const {column,sort}=explore;
  const activeColumn=column===undefined?undefined:explore.columns[column];
  const hasColumn=activeColumn!==undefined;
  const filtered=!!explore.query||!!explore.filter||!!sort;
  const displayChart=!!plot&&!showRows;
  useEffect(()=>setPage(0),[explore.query,explore.filter,explore.column,explore.sort,explore.linkedFilter,data]);
  useEffect(()=>setSelected(undefined),[data,columnPage]);
  function reset() {
    explore.setQuery(""); explore.setFilter(""); explore.setSort(undefined); explore.setColumn(undefined);
  }
  function question(index:number) {
    const item=visible[index];
    const label=sourceValue(item.values[0]);
    const values=indices.map(i=>i===0?explore.columns[0]+" = "+label:label+", "+explore.columns[i]+" = "+sourceValue(item.values[i]));
    return <DataQuestion key={item.index} literal title={String(component.props.title??"Data")} context={context}
      target={label} values={values} labels={columns}/>;
  }
  const toggle=useMemo(()=>(index:number)=>{
    const id=visible[index].index;
    setSelected(previous=>previous===id?undefined:id);
  },[visible]);
  const inspectable=!!context.ask;
  const selectedIndex=visible.findIndex(item=>item.index===selected);
  // Keep the open question's delivery context live without rebuilding an idle table.
  const activeQuestion=inspectable && !displayChart && selectedIndex>=0 ? question(selectedIndex) : undefined;
  const {toggleSort}=explore;
  const count=ko?explore.rows.length+" / "+data.rows.length+"행":explore.rows.length+" of "+data.rows.length+" rows";
  const title=String(component.props.title??"").trim();
  const gap=sizeSpace(colors,4);
  const control=controlBoxFor(colors);
  const filterInputStyle=[input(colors),control,{flex:1,minWidth:0}];
  const inline={flexDirection:"row",alignItems:"center",gap} as const;
  const filterLabel=hasColumn?(ko?"필터 해제":"Remove filter"):(ko?"필터":"Filter");
  const sortLabel=ko?"정렬":"Sort";
  const sortValue=sort?sort.column+(sort.descending?":desc":":asc"):"";
  // Retain off-page selections when paging through a wide dataset.
  const filterColumns=column!==undefined&&!indices.includes(column)?[column,...indices]:indices;
  const sortColumns=sort&&!indices.includes(sort.column)?[sort.column,...indices]:indices;
  // The trigger already shows the active direction as an icon.
  const sortOptions=open?sortColumns.flatMap(index=>{
    const label=explore.columns[index],asc=index+":asc",desc=index+":desc";
    return [
      asc===sortValue?{value:asc,label,description:ko?"오름차순":"Ascending"}:{value:asc,label:label+" ↑"},
      desc===sortValue?{value:desc,label,description:ko?"내림차순":"Descending"}:{value:desc,label:label+" ↓"},
    ];
  }):[];
  const disclosure=open?(ko?"접기 ▴":"Collapse ▴"):(ko?"탐색 ▾":"Explore ▾");
  const windowTitle=colors.windowCaption && title;
  const ink=windowTitle?desktopTitle(colors).color:colors.foreground;
  const tools=useMemo(()=><View style={[inline,{marginLeft:"auto",flexShrink:1}]}>
    <Text selectable style={[caption(colors),numeric,{flexShrink:1},windowTitle?{color:ink}:null]}>{count}</Text>
    <MotionPressable accessibilityRole="button" accessibilityLabel={disclosure} accessibilityState={{expanded:open}} aria-expanded={open}
      onPress={()=>setOpen(!open)} style={[control,{minWidth:Platform.OS==="web"?32:44,alignItems:"center",justifyContent:"center",paddingHorizontal:sizeSpace(colors,6),
        backgroundColor:filtered?colors.accentSoft??colors.surface2:undefined}]}>
      <Text style={[caption(colors),{color:filtered?colors.accentInk??colors.accent:ink}]}>{disclosure}</Text>
    </MotionPressable>
    {!displayChart && <CopyTable columns={explore.columns} rows={explore.rows} colors={colors} ko={ko} ink={ink}/>}
  </View>,[colors,count,disclosure,filtered,ink,open,windowTitle,displayChart,explore.columns,explore.rows,ko]);
  const compact=!title && component.tag==="table" && !plot && columnPages===1;
  const headerActions=useMemo(()=>compact ?
    <View style={inline}>{tools}{context.trailingAction}</View> : null,
    [compact,tools,context.trailingAction,gap]);
  const table=useMemo(()=><Table headerActions={headerActions} literal={component.tag==="dataview"} columns={headers} rows={rows} colors={colors} ko={ko}
    sort={sort && {...sort,column:indices.indexOf(sort.column)}} onSort={column=>toggleSort(indices[column])}
    inspect={inspectable?{selected:selectedIndex,toggle,question:activeQuestion}:undefined}/>,
    [headerActions,component.tag,headers,rows,colors,ko,sort,indices,toggleSort,inspectable,selectedIndex,toggle,activeQuestion]);
  return <View testID="explore-table" style={sizedStyle(colors,stack)}>
    {(!compact || open) && <View style={{gap}}>
      {compact ? null : windowTitle?<WindowCaption colors={colors} title={windowTitle} trailing={context.trailingAction}>{tools}</WindowCaption>:<View style={inline}>
        <View style={{flex:1,minWidth:0}}>{title?<DisplayText selectable style={heading(colors)}>{title}</DisplayText>:null}</View>
        {plot?<Action colors={colors} label={displayChart?(ko?"표 보기":"table"):(ko?"차트 보기":"chart")} onPress={()=>setShowRows(displayChart)}/>:null}
        {tools}
        {component.tag==="table"?context.trailingAction:null}
      </View>}
      {open?<View style={[inline,{flexWrap:hasColumn?"wrap":"nowrap"}]}>
        <View style={[inline,{flexGrow:1,flexShrink:1,flexBasis:hasColumn?196:0,minWidth:0}]}>
          <TextInput accessibilityLabel={ko?"전체 열 검색":"Search all columns"} placeholder={ko?"검색":"Search"}
            placeholderTextColor={colors.foregroundMuted} value={explore.query} onChangeText={explore.setQuery} style={filterInputStyle}/>
          <View style={{maxWidth:hasColumn?"45%":"60%",minWidth:0}}>
            <Select icon={sort?sort.descending?"ArrowDown":"ArrowUp":"ArrowUpDown"} title={sortLabel} value={sortValue}
              options={[{value:"",label:sort?(ko?"기본 순서":"Original order"):sortLabel},...sortOptions]} onValueChange={({value})=>{
                const [index,direction]=value.split(":");
                explore.setSort(value?{column:Number(index),descending:direction==="desc"}:undefined);
              }}/>
          </View>
        </View>
        <View style={[inline,hasColumn?{flexGrow:1,flexShrink:1,flexBasis:210,minWidth:0}:{maxWidth:"46%"}]}>
          <View style={{maxWidth:hasColumn?"45%":"100%",flexShrink:1,minWidth:0}}>
            <Select icon="ListFilter" title={ko?"필터 열":"Filter column"} value={String(column??"")}
              options={[{value:"",label:filterLabel},...filterColumns.map(index=>({value:String(index),label:explore.columns[index]}))]}
              onValueChange={({value})=>{
                if(!value)explore.setFilter("");
                explore.setColumn(value?Number(value):undefined);
              }}/>
          </View>
          {hasColumn?<TextInput accessibilityLabel={(ko?"필터: ":"Filter ")+activeColumn} placeholder={(ko?"포함: ":"Contains: ")+activeColumn}
            placeholderTextColor={colors.foregroundMuted} value={explore.filter} onChangeText={explore.setFilter} style={filterInputStyle}/>:null}
          {filtered?<MotionPressable accessibilityRole="button" accessibilityLabel={ko?"필터 초기화":"Clear filters"} onPress={reset}
            style={[control,{minWidth:control.minHeight,justifyContent:"center",alignItems:"center"}]}>
            <Icon name="RotateCcw" color={colors.foreground} size={16}/>
          </MotionPressable>:null}
        </View>
      </View>:null}
    </View>}
    {columnPages>1&&(!displayChart||open)?<View style={[row,{justifyContent:"space-between"}]}>
      <Action colors={colors} label={ko?"이전 열":"Previous columns"} disabled={!start} onPress={()=>setColumnPage(currentColumnPage-1)}/>
      <Text selectable style={[caption(colors),numeric]}>{start+1}–{end} / {data.columns.length}{ko?"열":" columns"}</Text>
      <Action colors={colors} label={ko?"다음 열":"Next columns"} disabled={end===data.columns.length} onPress={()=>setColumnPage(currentColumnPage+1)}/>
    </View>:null}
    {displayChart ? (visible.length ? plot : null) : table}
    {!visible.length && <Text selectable style={body(colors)}>
      {explore.query || explore.filter
        ? ko?"일치하는 행이 없습니다. 검색어나 필터를 바꿔 보세요.":"No matching rows. Change the search or filter."
        : ko?"표시할 행이 없습니다.":"No rows to display."}
    </Text>}
    {!displayChart&&pages>1?<View style={[row,{justifyContent:"space-between"}]}>
      <Action colors={colors} label={ko?"이전 페이지":"Previous page"} disabled={currentPage===0} onPress={()=>{setSelected(undefined);setPage(currentPage-1);}}/>
      <Text selectable style={[caption(colors),numeric]}>{currentPage+1} / {pages}</Text>
      <Action colors={colors} label={ko?"다음 페이지":"Next page"} disabled={currentPage===pages-1} onPress={()=>{setSelected(undefined);setPage(currentPage+1);}}/>
    </View>:null}
  </View>;
}
