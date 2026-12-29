import { useEffect,useMemo,useRef,useState } from "react";
import { plainText } from "../shared/markdown";
import { DisplayText } from "./display-text";
import {equalCells} from "./component-values";
import { Text,View } from "react-native";
import { useRpc } from "@getpaseo/plugin/client";
import { datasetRpc } from "../shared/dataset";
import { decimalNumber } from "../shared/decimal";
import type { RenderNode } from "../shared/answer-tree";
import type { Context } from "./surface-context";
import { Action, HeaderRow } from "./presentation";
import { body,caption,heading,row,stack,sizedStyle } from "./design";
import { errorText } from "./requests";
import { ExploreTable,useExplore,type Dataset,type Scalar } from "./explore-table";
import { Plot } from "./plot";
import { fitsPlotFrame, type PlotData, type PlotKind } from "./plot-document";

const kinds:PlotKind[]=["line","bar","stacked","scatter","heatmap"];

export function Analytics({component,context}:{component:RenderNode;context:Context}) {
  if(component.tag==="dataview")return <FileData component={component} context={context}/>;
  if(component.tag==="plot") {
    const props=component.props;
    const options=props.options as Pick<PlotData,"rule"|"focus">|undefined;
    const data:PlotData={title:String(props.title??""),kind:props.kind as PlotKind,labels:props.labels as (string|number)[],
      series:props.series as PlotData["series"],unit:typeof props.unit==="string"?props.unit:undefined,
      rule:options?.rule,focus:options?.focus};
    return <Plot data={data} context={context} trailing={context.trailingAction}/>;
  }
  return <InlineTable component={component} context={context}/>;
}

function InlineTable({component,context}:{component:RenderNode;context:Context}) {
  const columns=component.props.columns as string[], rows=component.props.rows as Scalar[][];
  const previous=useRef<Dataset | undefined>(undefined);
  const data=useMemo(()=>{
    const last=previous.current;
    if(last && equalCells(columns,last.columns) && rows.length===last.rows.length &&
      rows.every((row,index)=>equalCells(row,last.rows[index]))) return last;
    return previous.current={columns,rows};
  },[columns,rows]);
  const searchable=useMemo(()=>({
    columns:data.columns.map(plainText),
    rows:data.rows.map(row=>row.map(cell=>typeof cell==="string"?plainText(cell):cell)),
  }),[data]);
  const tables = context.inlineView?.tables;
  const explore=useExplore(searchable, "", tables?.get(component.id));
  const {query,column,filter,sort} = explore;
  useEffect(() => {
    tables?.set(component.id, {query,column,filter,sort});
  }, [tables,component.id,query,column,filter,sort]);
  return <ExploreTable component={component} data={data} explore={explore} context={context}/>;
}

function FileData({component,context}:{component:RenderNode;context:Context}) {
  const {ko}=context;
  const load=useRpc(datasetRpc);
  const [loaded,setLoaded]=useState<{data:Dataset;path:string;agentId:string}>();
  const [loading,setLoading]=useState(false);
  const [failure,setFailure]=useState<string>();
  const request=useRef(0);
  const path=String(component.props.path??"");
  useEffect(()=>{request.current++;setLoading(false);setFailure(undefined);},[path,context.agentId]);
  useEffect(()=>()=>{request.current++;},[]);
  const visible=loaded?.agentId===context.agentId?loaded:undefined;
  const stale=Boolean(visible&&(visible.path!==path||failure));
  async function read() {
    if(context.preview||!context.agentId||loading)return;
    const id=++request.current,agentId=context.agentId;
    setLoading(true);setFailure(undefined);
    try {
      const data=await load({agentId,path});
      if(request.current===id)setLoaded({data,path,agentId});
    } catch(error) {if(request.current===id)setFailure(errorText(error));}
    finally {if(request.current===id)setLoading(false);}
  }
  return <View style={sizedStyle(context.colors,stack)}>
    <HeaderRow trailing={context.trailingAction}>
      <View style={{flex:1,minWidth:0,gap:4}}>
        {!visible&&component.props.title?<DisplayText selectable style={heading(context.colors)}>{String(component.props.title)}</DisplayText>:null}
        <Text selectable style={caption(context.colors)}>{path}</Text>
      </View>
    </HeaderRow>
    <View style={sizedStyle(context.colors,row)}><Action colors={context.colors} label={loading?ko?"불러오는 중…":"Loading…":visible&&visible.path===path?ko?"새로고침":"Refresh data":ko?"데이터 불러오기":"Load data"} disabled={loading||context.preview||!context.agentId||!path} onPress={()=>{void read();}}/></View>
    {context.preview?<Text selectable style={caption(context.colors)}>{ko?"미리보기에서는 파일을 읽지 않습니다.":"File loading is unavailable in a preview."}</Text>:!context.agentId?<Text selectable style={caption(context.colors)}>Open this view in an agent conversation to load the file.</Text>:null}
    {failure?<Text accessibilityRole="alert" style={[body(context.colors),{color:context.colors.statusDanger}]}>{ko?"파일을 불러오지 못했습니다: ":"Could not load "}{path}: {failure}</Text>:null}
    {stale?<Text accessibilityRole="alert" selectable style={[caption(context.colors),{color:context.colors.statusWarning}]}>{ko?"이전에 불러온 데이터입니다: "+visible!.path:"Showing previous data from "+visible!.path+". Load the file to update these results."}</Text>:null}
    {visible?<DatasetExplorer key={JSON.stringify([visible.agentId,visible.path,visible.data.columns])} component={component} data={visible.data} context={context}/>:null}
  </View>;
}

function DatasetExplorer({component,data,context}:{component:RenderNode;data:Dataset;context:Context}) {
  const {ko}=context;
  const linkedFilter=typeof component.props.filter==="string"?component.props.filter:"";
  const explore=useExplore(data,linkedFilter);
  const xName=typeof component.props.x==="string"?component.props.x:data.columns[0];
  const seriesNames=Array.isArray(component.props.series)?component.props.series as string[]:undefined;
  const seriesKey=JSON.stringify(seriesNames);
  // Column inference depends on the loaded file, never on which rows match a filter.
  const {x,selected,indices}=useMemo(()=>{
    const columnIndex=new Map(data.columns.map((name,index)=>[name,index]));
    const x=columnIndex.get(xName)??-1;
    const selected=seriesNames??data.columns.filter((_,index)=>
      index!==x && data.rows.some(values=>decimalNumber(values[index])!==undefined) &&
      data.rows.every(values=>values[index]===null||values[index]===""||decimalNumber(values[index])!==undefined));
    return {x,selected,indices:selected.map(name=>columnIndex.get(name)??-1)};
  },[data,xName,seriesKey]);
  const requestedKind=component.props.kind??"line";
  const kind=kinds.includes(requestedKind as PlotKind)?requestedKind as PlotKind:"line";
  const title=String(component.props.title??"Data");
  const {plot,fits,missing,inexact,inexactX}=useMemo(()=>{
    const scatterX=kind==="scatter"?explore.rows.map(item=>decimalNumber(item.values[x])):undefined;
    const labels=scatterX?.every(value=>typeof value==="number")?scatterX:explore.rows.map(({values})=>
      typeof values[x]==="number"?values[x]:String(values[x]??"—"));
    let missing=0, inexact=0;
    const fits=fitsPlotFrame(labels,selected);
    const series=!fits?[]:selected.map((name,si)=>({
      name,values:explore.rows.map(({values})=>{
        const number=decimalNumber(values[indices[si]]);
        if(typeof number==="number")return number;
        if(number==="inexact")inexact++;else missing++;
        return null;
      }),
    }));
    return {plot:{title,kind,labels,series},fits,missing,inexact,inexactX:scatterX?.includes("inexact")};
  },[explore.rows,x,selected,indices,kind,title]);
  function originalValue(row:number, series:number) {
    const cell=explore.rows[row]?.values[indices[series]];
    return decimalNumber(cell)==="inexact"?String(cell):undefined;
  }
  const error=x<0?(ko?"X축 열을 찾지 못했습니다: ":"X column not found: ")+xName:
    indices.some(index=>index<0)?(ko?"열을 찾지 못했습니다: ":"Series column not found: ")+selected[indices.findIndex(index=>index<0)]:
    !fits ? ko?"차트에 표시할 계열이나 라벨이 너무 많아 원본 표를 표시합니다.":"The series or labels are too large for one chart. Showing the original table.":
    inexact && missing+inexact===plot.labels.length*plot.series.length ? ko?"정밀도 손실 없이 그릴 수 있는 값이 없어 원본을 표로 표시합니다.":"No values can be plotted without losing precision. The table shows the original values.":
    !selected.length?ko?"숫자 열이 없습니다. 표시할 수치 열을 지정하세요.":"No numeric series found. Specify numeric column names.":undefined;
  return <View style={sizedStyle(context.colors,stack)}>
    {linkedFilter?<Text selectable style={caption(context.colors)}>{ko?"연결된 필터: ":"Linked filter: "}{linkedFilter}</Text>:null}
    {error?<Text selectable style={[caption(context.colors),{color:context.colors.statusWarning}]}>{error}</Text>:null}
    <ExploreTable component={component} data={data} explore={explore} context={context} plot={error?undefined:<View style={sizedStyle(context.colors,stack)}>
      {inexactX?<Text selectable style={[caption(context.colors),{color:context.colors.statusWarning}]}>{ko?"정밀도 손실을 피하려고 X축을 숫자 간격 대신 원본 라벨 순서로 표시합니다.":"To avoid losing precision, the X axis uses the original labels in row order instead of numeric spacing."}</Text>:null}
      {inexact>0?<Text selectable style={[caption(context.colors),{color:context.colors.statusWarning}]}>{ko?"정밀도 손실을 막기 위해 값 "+inexact+"개를 그래프에서 제외했습니다. 표에서 원본을 확인하세요.":inexact+" values omitted to avoid losing precision. See the table for the original values."}</Text>:null}
      {missing>0?<Text selectable style={caption(context.colors)}>{ko?"누락되거나 숫자가 아닌 값 "+missing+"개는 비워 둡니다.":missing+" missing or nonnumeric series values are shown as gaps."}</Text>:null}
      <Plot data={plot} context={context} originalValue={originalValue} xLabel={xName}/>
    </View>}/>
  </View>;
}
