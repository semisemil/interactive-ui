import { useEffect,useMemo,useRef,useState } from "react";
import { Text,View } from "react-native";
import { useRpc } from "@getpaseo/plugin/client";
import { datasetRpc } from "../shared/dataset";
import type { SurfaceView } from "../shared/surface";
import { Action,type Context } from "./surface-content";
import { body,caption,heading,row,stack } from "./design";
import { errorText } from "./surface-controller";
import { ExploreTable,useExplore,type Dataset,type Scalar } from "./explore-table";
import { Plot } from "./plot";
import type { PlotData,PlotKind } from "./plot-document";

type Component = SurfaceView["components"][number];
const kinds:PlotKind[]=["line","stacked","scatter","heatmap"];
const numeric=(value:Scalar):number|undefined=>{
  if(typeof value==="number")return Number.isFinite(value)?value:undefined;
  if(typeof value!=="string"||!value.trim()||!/^[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?$/i.test(value.trim()))return undefined;
  const result=Number(value);return Number.isFinite(result)?result:undefined;
};

export function Analytics({component,context}:{component:Component;context:Context}) {
  if(component.type==="DataView")return <FileData component={component} context={context}/>;
  if(component.type==="Plot") {
    const props=component.props;
    const data:PlotData={title:String(props.title??""),kind:props.kind as PlotKind,labels:props.labels as (string|number)[],series:props.series as PlotData["series"],unit:typeof props.unit==="string"?props.unit:undefined};
    return <Plot data={data} context={context}/>;
  }
  return <InlineTable component={component} context={context}/>;
}

function InlineTable({component,context}:{component:Component;context:Context}) {
  const matrix=JSON.stringify([component.props.columns,component.props.rows]);
  const data=useMemo(()=>({columns:component.props.columns as string[],rows:component.props.rows as Scalar[][]}),[matrix]);
  const explore=useExplore(data);
  return <ExploreTable component={component} data={data} explore={explore} context={context}/>;
}

function FileData({component,context}:{component:Component;context:Context}) {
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
  return <View style={stack}>
    <Text selectable style={heading(context.colors)}>{String(component.props.title??"Data")}</Text>
    <View style={{gap:4}}><Text selectable style={caption(context.colors)}>{ko?"파일: ":"File: "}{path}</Text><Text selectable style={caption(context.colors)}>{ko?"현재 대화의 작업 폴더에서 불러옵니다.":"Read this CSV or JSON file from the current agent's workspace."}</Text></View>
    <View style={row}><Action colors={context.colors} label={loading?ko?"불러오는 중…":"Loading…":visible&&visible.path===path?ko?"새로고침":"Refresh data":ko?"데이터 불러오기":"Load data"} disabled={loading||context.preview||!context.agentId||!path} onPress={()=>{void read();}}/></View>
    {context.preview?<Text selectable style={caption(context.colors)}>{ko?"미리보기에서는 파일을 읽지 않습니다.":"File loading is unavailable in a preview."}</Text>:!context.agentId?<Text selectable style={caption(context.colors)}>Open this view in an agent conversation to load the file.</Text>:null}
    {failure?<Text accessibilityRole="alert" style={[body(context.colors),{color:context.colors.statusDanger}]}>{ko?"파일을 불러오지 못했습니다: ":"Could not load "}{path}: {failure}</Text>:null}
    {stale?<Text accessibilityRole="alert" selectable style={[caption(context.colors),{color:context.colors.statusWarning}]}>{ko?"이전에 불러온 데이터입니다: "+visible!.path:"Showing previous data from "+visible!.path+". Load the file to update these results."}</Text>:null}
    {visible?<DatasetExplorer key={JSON.stringify([visible.agentId,visible.path,visible.data.columns])} component={component} data={visible.data} context={context}/>:null}
  </View>;
}

function DatasetExplorer({component,data,context}:{component:Component;data:Dataset;context:Context}) {
  const {ko}=context;
  const linkedFilter=typeof component.props.filter==="string"?component.props.filter:"";
  const explore=useExplore(data,linkedFilter);
  const xName=typeof component.props.x==="string"?component.props.x:data.columns[0];
  const x=data.columns.indexOf(xName);
  const selected=Array.isArray(component.props.series)?component.props.series as string[]:data.columns.filter((_,index)=>index!==x&&data.rows.some(values=>numeric(values[index])!==undefined)&&data.rows.every(values=>values[index]===null||values[index]===""||numeric(values[index])!==undefined));
  const indices=selected.map(name=>data.columns.indexOf(name));
  const requestedKind=component.props.kind??"line";
  const kind=kinds.includes(requestedKind as PlotKind)?requestedKind as PlotKind:"line";
  const missing=explore.rows.reduce((count,item)=>count+indices.filter(index=>numeric(item.values[index])===undefined).length,0);
  const numericX=kind==="scatter"&&explore.rows.every(item=>numeric(item.values[x])!==undefined);
  const plot:PlotData={title:String(component.props.title??"Data"),kind,labels:explore.rows.map(item=>numericX?numeric(item.values[x])!:typeof item.values[x]==="number"?item.values[x] as number:String(item.values[x]??"—")),series:selected.map((name,si)=>({name,values:explore.rows.map(item=>numeric(item.values[indices[si]])??null)}))};
  const error=x<0?(ko?"X축 열을 찾지 못했습니다: ":"X column not found: ")+xName:
    indices.some(index=>index<0)?(ko?"열을 찾지 못했습니다: ":"Series column not found: ")+selected[indices.findIndex(index=>index<0)]:
    !selected.length?ko?"숫자 열이 없습니다. 표시할 수치 열을 지정하세요.":"No numeric series found. Specify numeric column names.":undefined;
  return <View style={stack}>
    {linkedFilter?<Text selectable style={caption(context.colors)}>{ko?"연결된 필터: ":"Linked filter: "}{linkedFilter}</Text>:null}
    {error?<Text selectable style={[caption(context.colors),{color:context.colors.statusWarning}]}>{error}</Text>:null}
    <ExploreTable component={component} data={data} explore={explore} context={context} plot={error?undefined:<View style={stack}>
      <Text selectable style={caption(context.colors)}>{ko?"X축: "+xName+". 표의 검색, 필터, 정렬을 함께 적용합니다.":"X: "+xName+". Search, filters and sorting apply to both views."}</Text>
      {missing>0?<Text selectable style={caption(context.colors)}>{ko?"누락되거나 숫자가 아닌 값 "+missing+"개는 비워 둡니다.":missing+" missing or nonnumeric series values are shown as gaps."}</Text>:null}
      <Plot data={plot} context={context}/>
    </View>}/>
  </View>;
}
