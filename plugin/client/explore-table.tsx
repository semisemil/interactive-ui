import { useEffect,useMemo,useState,type ReactNode } from "react";
import { ScrollView,Text,TextInput,View } from "react-native";
import type { SurfaceView } from "../shared/surface";
import type { Dataset } from "../shared/dataset";
import { Action,type Context } from "./surface-content";
import { body,caption,heading,input,inset,numeric,row,stack,displayValue } from "./design";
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
      const order=av===bv?0:av===null?-1:bv===null?1:typeof av==="number"&&typeof bv==="number"?av-bv:String(av??"").localeCompare(String(bv??""),undefined,{numeric:true});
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
  const [selected,setSelected]=useState<number>();
  const [cell,setCell]=useState(0);
  const pageSize=10;
  const pages=Math.max(1,Math.ceil(explore.rows.length/pageSize));
  const currentPage=Math.min(page,pages-1);
  const visible=explore.rows.slice(currentPage*pageSize,(currentPage+1)*pageSize);
  const activeIndex=explore.rows.findIndex(item=>item.index===selected);
  const active=explore.rows[activeIndex];
  const activeColumn=data.columns[explore.column];
  const filtered=!!explore.query||!!explore.filter||!!explore.sort;
  const displayChart=!!plot&&!showRows;
  useEffect(()=>setPage(0),[explore.query,explore.filter,explore.column,explore.sort,explore.linkedFilter,data]);
  useEffect(()=>{setSelected(undefined);setCell(0);},[data]);
  function reset() {
    explore.setQuery(""); explore.setFilter(""); explore.setSort(undefined); explore.setColumn(0);
  }
  function inspect(index:number) {
    setSelected(explore.rows[index].index);
    setPage(Math.floor(index/pageSize));
  }
  const table={...component,type:"Table",props:{title:component.props.title,columns:data.columns,rows:visible.map(item=>item.values)}};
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
    {open||plot?tools:null}
    {open?<View style={{gap:8}}>
      <TextInput accessibilityLabel={ko?"전체 열 검색":"Search all columns"} placeholder={ko?"전체 열 검색":"Search all columns"} placeholderTextColor={colors.foregroundMuted} value={explore.query} onChangeText={explore.setQuery} style={input(colors)}/>
      <Text selectable style={caption(colors)}>{ko?"필터 열":"Filter column"}</Text>
      <ScrollView horizontal contentContainerStyle={{gap:6}}>{data.columns.map((label,index)=>
        <Action key={index} colors={colors} label={label} accessibilityLabel={(ko?"필터 열: ":"Filter column: ")+label} selected={index===explore.column} onPress={()=>explore.setColumn(index)}/>)}</ScrollView>
      <TextInput accessibilityLabel={(ko?"필터: ":"Filter ")+activeColumn} placeholder={(ko?"다음 열에 포함: ":"Contains in ")+activeColumn} placeholderTextColor={colors.foregroundMuted} value={explore.filter} onChangeText={explore.setFilter} style={input(colors)}/>
      {displayChart?<><Text selectable style={caption(colors)}>{ko?"열 정렬":"Sort by column"}</Text>
      <ScrollView horizontal contentContainerStyle={{gap:6}}>{data.columns.map((label,index)=>
        <Action key={index} colors={colors} label={label+(explore.sort?.column===index?(explore.sort.descending?" ↓":" ↑"):"")} accessibilityLabel={(ko?"정렬: ":"Sort by ")+label} selected={explore.sort?.column===index}
          onPress={()=>explore.toggleSort(index)}/>)}</ScrollView></>:null}
    </View>:null}
    {!visible.length?<Text selectable style={body(colors)}>{ko?"일치하는 행이 없습니다. 검색어나 필터를 바꿔 보세요.":"No matching rows. Change the search or filter."}</Text>:
      displayChart?plot:<Visual component={table} colors={colors} ko={ko} sorting={explore}/>}
    {!displayChart&&pages>1?<View style={[row,{justifyContent:"space-between"}]}>
      <Action colors={colors} label={ko?"이전 페이지":"Previous page"} disabled={currentPage===0} onPress={()=>{setSelected(undefined);setPage(currentPage-1);}}/>
      <Text selectable style={[caption(colors),numeric]}>{currentPage+1} / {pages}</Text>
      <Action colors={colors} label={ko?"다음 페이지":"Next page"} disabled={currentPage===pages-1} onPress={()=>{setSelected(undefined);setPage(currentPage+1);}}/>
    </View>:null}
    {!open&&!plot?tools:null}
    {!displayChart && (open||component.type==="DataView") && visible.length?<View style={{gap:6}}>
      <Text selectable style={caption(colors)}>{ko?"행 상세":"Inspect row"}</Text>
      <ScrollView horizontal contentContainerStyle={{gap:6}}>{visible.map(item=>
        <Action key={item.index} colors={colors} label={String(item.index+1)+": "+displayValue(item.values[0]).slice(0,36)} selected={selected===item.index}
          onPress={()=>{setSelected(item.index);setCell(0);}}/>)}</ScrollView>
      {active?<View style={{...inset(colors),gap:10}}>
        <View style={[row,{justifyContent:"space-between"}]}><Text selectable style={heading(colors)}>{ko?(active.index+1)+"행":"Row "+(active.index+1)}</Text>
          <Action colors={colors} label={ko?"상세 닫기":"Close details"} onPress={()=>setSelected(undefined)}/></View>
        <View style={row}><Action colors={colors} label={ko?"이전 행":"Previous row"} disabled={activeIndex===0} onPress={()=>inspect(activeIndex-1)}/>
          <Action colors={colors} label={ko?"다음 행":"Next row"} disabled={activeIndex===explore.rows.length-1} onPress={()=>inspect(activeIndex+1)}/></View>
        {data.columns.map((label,index)=><View key={index} style={[row,{alignItems:"center"}]}>
          <Action colors={colors} label={label} selected={cell===index} accessibilityLabel={(ko?"값 선택: ":"Select value: ")+label} onPress={()=>setCell(index)}/>
          <Text selectable style={[body(colors),{flexGrow:1,flexShrink:1}]}>{displayValue(active.values[index])}</Text></View>)}
        <DataQuestion title={String(component.props.title??"Data")} target={(ko?(active.index+1)+"행":"row "+(active.index+1))+", "+data.columns[cell]+" = "+displayValue(active.values[cell])} context={context}/>
      </View>:null}
    </View>:null}
  </View>;
}
