import { useEffect,useMemo,useState,type ReactNode } from "react";
import { ScrollView,Text,TextInput,View } from "react-native";
import type { SurfaceView } from "../shared/surface";
import type { Dataset } from "../shared/dataset";
import { compareDecimalText } from "../shared/decimal";
import { Action,type Context } from "./surface-content";
import { body,caption,heading,input,numeric,row,stack,displayValue } from "./design";
import { DataQuestion } from "./data-question";
import { Visual } from "./visuals";

export type { Dataset } from "../shared/dataset";
export type Scalar = Dataset["rows"][number][number];


const match=(value:Scalar|undefined,query:string)=>displayValue(value).toLocaleLowerCase().includes(query.toLocaleLowerCase())||String(value??"").toLocaleLowerCase().includes(query.toLocaleLowerCase());

export function useExplore(data:Dataset,linkedFilter="") {
  const [query,setQuery]=useState("");
  const [column,setColumn]=useState(0);
  const [filter,setFilter]=useState("");
  const [sort,setSort]=useState<{column:number;descending:boolean}>();
  const rows=useMemo(()=>{
    const result=data.rows.map((values,index)=>({index,values})).filter(item=>
      (!linkedFilter||item.values.some(value=>match(value,linkedFilter)))&&
      (!query||item.values.some(value=>match(value,query)))&&(!filter||match(item.values[column],filter)));
    if(sort)result.sort((a,b)=>{
      const av=a.values[sort.column],bv=b.values[sort.column];
      const order=av===bv?0:av===null?-1:bv===null?1:typeof av==="number"&&typeof bv==="number"?av-bv:
        compareDecimalText(String(av),String(bv)) ?? String(av).localeCompare(String(bv),undefined,{numeric:true});
      return (sort.descending?-order:order)||a.index-b.index;
    });
    return result;
  },[data,linkedFilter,query,column,filter,sort]);
  function toggleSort(index:number) {
    setSort(previous=>previous?.column===index?(previous.descending?undefined:{column:index,descending:true}):{column:index,descending:false});
  }
  return {rows,linkedFilter,query,setQuery,column,setColumn,filter,setFilter,sort,setSort,toggleSort};
}

export function ExploreTable({component,data,explore,context,plot}:{
  component:SurfaceView["components"][number];data:Dataset;explore:ReturnType<typeof useExplore>;context:Context;plot?:ReactNode;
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
  const visible=explore.rows.slice(currentPage*pageSize,(currentPage+1)*pageSize);
  // Page the rendered controls, never the underlying search or sort. Keep
  // the row identifier in view when navigating to later columns.
  const pageWidth=100;
  const columnPages=Math.max(1,Math.ceil(data.columns.length/pageWidth));
  const currentColumnPage=Math.min(columnPage,columnPages-1);
  const start=currentColumnPage*pageWidth;
  const end=Math.min(start+pageWidth,data.columns.length);
  const indices=Array.from({length:end-start},(_,i)=>start+i);
  if(start)indices.unshift(0);
  const columns=indices.map(i=>data.columns[i]);
  const activeColumn=data.columns[explore.column];
  const filtered=!!explore.query||!!explore.filter||!!explore.sort;
  const displayChart=!!plot&&!showRows;
  useEffect(()=>setPage(0),[explore.query,explore.filter,explore.column,explore.sort,explore.linkedFilter,data]);
  useEffect(()=>setSelected(undefined),[data,columnPage]);
  function reset() {
    explore.setQuery(""); explore.setFilter(""); explore.setSort(undefined); explore.setColumn(0);
  }
  function question(index:number) {
    const item=visible[index];
    const label=displayValue(item.values[0]);
    const values=indices.map(i=>i===0?data.columns[0]+" = "+label:label+", "+data.columns[i]+" = "+displayValue(item.values[i]));
    return <DataQuestion key={item.index} title={String(component.props.title??"Data")} context={context}
      target={label} values={values} labels={columns}/>;
  }
  const table={...component,type:"Table",props:{columns,rows:visible.map(item=>indices.map(i=>item.values[i]))}};
  const sorting={
    sort:explore.sort && {...explore.sort,column:indices.indexOf(explore.sort.column)},
    toggleSort:(column:number)=>explore.toggleSort(indices[column]),
  };
  const count=ko?explore.rows.length+" / "+data.rows.length+"행":explore.rows.length+" of "+data.rows.length+" rows";
  const tools=<View style={[row,{justifyContent:"space-between"}]}>
    <View style={row}>
      {plot?<><Action colors={colors} label={ko?"차트":"Chart"} selected={displayChart} onPress={()=>setShowRows(false)}/>
        <Action colors={colors} label={ko?"표":"Table"} selected={!displayChart} onPress={()=>setShowRows(true)}/></>:null}
      <Action colors={colors} label={open?ko?"도구 접기":"Close data tools":ko?"데이터 탐색":"Explore data"} selected={open} onPress={()=>setOpen(!open)}/>
      {filtered?<Action colors={colors} label={ko?"초기화":"Clear filters"} onPress={reset}/>:null}
    </View>
    {open||plot||filtered||pages>1?<Text selectable style={[caption(colors),numeric]}>{count}</Text>:null}
  </View>;
  return <View style={stack}>
    {component.type==="Table"?<Text selectable style={heading(colors)}>{String(component.props.title)}</Text>:null}
    {tools}
    {columnPages>1&&(!displayChart||open)?<View style={[row,{justifyContent:"space-between"}]}>
      <Action colors={colors} label={ko?"이전 열":"Previous columns"} disabled={!start} onPress={()=>setColumnPage(currentColumnPage-1)}/>
      <Text selectable style={[caption(colors),numeric]}>{start+1}–{end} / {data.columns.length}{ko?"열":" columns"}</Text>
      <Action colors={colors} label={ko?"다음 열":"Next columns"} disabled={end===data.columns.length} onPress={()=>setColumnPage(currentColumnPage+1)}/>
    </View>:null}
    {open?<View style={{gap:8}}>
      <TextInput accessibilityLabel={ko?"전체 열 검색":"Search all columns"} placeholder={ko?"전체 열 검색":"Search all columns"} placeholderTextColor={colors.foregroundMuted} value={explore.query} onChangeText={explore.setQuery} style={input(colors)}/>
      <Text selectable style={caption(colors)}>{ko?"필터 열":"Filter column"}</Text>
      <ScrollView horizontal contentContainerStyle={{gap:6}}>{indices.map(index=>
        <Action key={index} colors={colors} label={data.columns[index]} accessibilityLabel={(ko?"필터 열: ":"Filter column: ")+data.columns[index]} selected={index===explore.column} onPress={()=>explore.setColumn(index)}/>)}</ScrollView>
      <TextInput accessibilityLabel={(ko?"필터: ":"Filter ")+activeColumn} placeholder={(ko?"다음 열에 포함: ":"Contains in ")+activeColumn} placeholderTextColor={colors.foregroundMuted} value={explore.filter} onChangeText={explore.setFilter} style={input(colors)}/>
      {displayChart?<><Text selectable style={caption(colors)}>{ko?"열 정렬":"Sort by column"}</Text>
      <ScrollView horizontal contentContainerStyle={{gap:6}}>{indices.map(index=>
        <Action key={index} colors={colors} label={data.columns[index]+(explore.sort?.column===index?(explore.sort.descending?" ↓":" ↑"):"")} accessibilityLabel={(ko?"정렬: ":"Sort by ")+data.columns[index]} selected={explore.sort?.column===index}
          onPress={()=>explore.toggleSort(index)}/>)}</ScrollView></>:null}
    </View>:null}
    {!visible.length?<Text selectable style={body(colors)}>{ko?"일치하는 행이 없습니다. 검색어나 필터를 바꿔 보세요.":"No matching rows. Change the search or filter."}</Text>:
      displayChart?plot:<Visual component={table} colors={colors} ko={ko} sorting={sorting} inspect={context.ask?{
        selected:visible.findIndex(item=>item.index===selected),
        toggle:index=>setSelected(visible[index].index===selected?undefined:visible[index].index),
        question,
      }:undefined}/>}
    {!displayChart&&pages>1?<View style={[row,{justifyContent:"space-between"}]}>
      <Action colors={colors} label={ko?"이전 페이지":"Previous page"} disabled={currentPage===0} onPress={()=>{setSelected(undefined);setPage(currentPage-1);}}/>
      <Text selectable style={[caption(colors),numeric]}>{currentPage+1} / {pages}</Text>
      <Action colors={colors} label={ko?"다음 페이지":"Next page"} disabled={currentPage===pages-1} onPress={()=>{setSelected(undefined);setPage(currentPage+1);}}/>
    </View>:null}
  </View>;
}
