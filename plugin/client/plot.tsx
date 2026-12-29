import { useEffect, useMemo, useState } from "react";
import { Text, View } from "react-native";
import { ScrollView } from "@getpaseo/plugin/client/ui";
import type { Context } from "./surface-context";
import { Action, HeaderRow } from "./presentation";
import { body, border, caption, displayValue, sourceValue, heading, inset, numeric, row, seriesColor, stack, sizeSpace, sizedStyle, sizeStep } from "./design";
import { DataQuestion } from "./data-question";
import { DisplayText } from "./display-text";
import { DataFrame } from "./data-frame";
import { marksPerFrame, plotDocument, type PlotData } from "./plot-document";

export function Plot({data,context,originalValue,xLabel,trailing}:{data:PlotData;context:Context;xLabel?:string;trailing?:Context["trailingAction"];originalValue?:(row:number,series:number)=>string|undefined}) {
  const {colors,ko,hidden}=context;
  const literal=!!originalValue;
  const Label=literal?Text:DisplayText;
  const minHeight=sizeSpace(colors,180);
  const [width,setWidth]=useState(0);
  const [selected,remember]=useState<{row:number;series:number;label:string|number;name:string}>();
  function setSelected({row,series}:{row:number;series:number}){
    remember({row,series,label:data.labels[row],name:data.series[series].name});
  }
  const [failure,setFailure]=useState<string>();
  const [height,setHeight]=useState<number>();
  // Series emphasis is visual only; changing it must not seek the inspector.
  const focus=typeof data.focus==="string"
    ? data.series.findIndex(series=>series.name===data.focus) : -1;
  const {signature,lengthsMatch,valid}=useMemo(()=>{
    const signature=JSON.stringify({...data,focus:undefined});
    const lengthsMatch=data.series.every(series=>series.values.length===data.labels.length&&series.values.every(value=>value===null||Number.isFinite(value)));
    const valid=data.labels.length>0&&lengthsMatch&&data.series.some(series=>series.values.some(value=>value!==null));
    return {signature,lengthsMatch,valid};
  },[data]);
  useEffect(()=>{setFailure(undefined);},[signature]);
  // Keep a matching index for duplicate labels. Follow moved points by name,
  // and clamp removed ones to a valid neighbour rather than resetting both axes.
  const active=selected ? {
    row:data.labels[selected.row]===selected.label ? selected.row : data.labels.indexOf(selected.label),
    series:data.series[selected.series]?.name===selected.name ? selected.series : data.series.findIndex(s=>s.name===selected.name),
  } : {row:0,series:0};
  if(selected && valid && (active.row!==selected.row || active.series!==selected.series)){
    if(active.row<0)active.row=Math.min(selected.row,data.labels.length-1);
    if(active.series<0)active.series=Math.min(selected.series,data.series.length-1);
    setSelected(active);
  }
  // Page dense matrices, never silently sample or drop points. The inspector
  // uses full-dataset coordinates; the frame only sees its visible window.
  const dense=data.kind==="heatmap"||data.kind==="stacked";
  const capacity=data.kind==="bar"
    ? ((width||320)-sizeSpace(colors,62)-sizeSpace(colors,22))/(sizeSpace(colors,18)*data.series.length)
    : (width||320)/(dense?sizeSpace(colors,12):sizeStep(colors,2.5,3,3.5));
  const size=Math.max(1,Math.floor(Math.min(capacity,marksPerFrame/data.series.length)));
  const offset=Math.max(0,Math.floor(active.row/size)*size);
  const end=Math.min(data.labels.length,offset+size);
  const paged=data.labels.length>size;
  // Keep the same zero and scale across pages, even if a page has only gains.
  const domain=useMemo(()=>{
    if(!paged||data.kind!=="bar")return;
    let low=0,high=0;
    for(const {values} of data.series)for(const value of values){
      if(value===null)continue;
      low=Math.min(low,value);
      high=Math.max(high,value);
    }
    return [low,high] as const;
  },[signature,paged]);
  const plot=useMemo(()=>{
    if(!valid||!width)return;
    const window:PlotData=paged?{...data,barDomain:domain,
      labels:data.labels.slice(offset,end),series:data.series.map(s=>({name:s.name,values:s.values.slice(offset,end)}))}:data;
    return window.series.some(s=>s.values.some(v=>v!==null))?plotDocument(window,colors,width,ko,literal):undefined;
  },[signature,colors,width,valid,offset,end,paged,ko,literal,focus,domain]);
  const series=data.series[active.series];
  const value=series?.values[active.row]??originalValue?.(active.row,active.series);
  const format=literal?sourceValue:displayValue;
  const target=format(data.labels[active.row])+", "+series?.name+" = "+format(value)+(data.unit?" "+data.unit:"");
  const selection=useMemo(()=>({row:active.row-offset,series:active.series}),[active.row,offset,active.series]);
  const kinds={line:"선 그래프",bar:"묶은 막대",stacked:"누적 막대",scatter:"산점도",heatmap:"히트맵"};
  const ownHeader=!!(xLabel || data.title || trailing || !valid);
  const kindLabel=<Label selectable style={caption(colors)}>{ko?kinds[data.kind]:data.kind}{data.unit?" / "+data.unit:""}
        {data.rule!==undefined?" · "+(ko?"기준 ":"Rule ")+displayValue(data.rule):""}</Label>
  return <View style={sizedStyle(colors,stack)}>
    {ownHeader?<HeaderRow trailing={trailing}>
      {xLabel||data.title?<Label selectable style={[xLabel?caption(colors):heading(colors),{flexShrink:1}]}>{xLabel?(ko?"X축: ":"X: ")+xLabel:data.title}</Label>:null}
      {kindLabel}
    </HeaderRow>:null}
    {!valid?<Text selectable accessibilityRole="alert" style={[body(colors),{color:colors.statusDanger}]}>{lengthsMatch?
      ko?"표시할 수치가 없습니다.":"No numeric values to plot.":ko?"계열 길이와 축 길이가 다릅니다.":"Each series must have one value per label."}</Text>:<>
      <ScrollView horizontal contentContainerStyle={{gap:sizeSpace(colors,8),alignItems:"center"}}>{data.series.map((item,index)=>
        <View key={index} style={[row,{gap:5}]}>
          {data.kind!=="heatmap"?<View style={{height:focus===index?sizeStep(colors,4,6,8):sizeStep(colors,2,3,4),width:sizeSpace(colors,16),backgroundColor:seriesColor(colors,index)}}/>:null}
          {data.series.length>1?<Action compact colors={colors} label={item.name} literal={literal} selected={active.series===index} onPress={()=>setSelected({...active,series:index})}/>:
            <Label selectable style={caption(colors)}>{item.name}</Label>}
        </View>)}{!ownHeader && kindLabel}</ScrollView>
      {data.kind==="heatmap"?<Text selectable style={caption(colors)}>{ko?"음수는 경고색, 양수는 강조색이며 진할수록 절댓값이 큽니다.":"Negative and positive values use different colors. Darker cells have greater magnitude."}</Text>:null}
      <View onLayout={event=>setWidth(event.nativeEvent.layout.width)} style={{...border(colors),backgroundColor:colors.styleId==="glass"?"transparent":colors.surface0,overflow:"hidden",minHeight}}>
        {plot&&!failure&&!hidden?<DataFrame html={plot.html} autoHeight={{min:minHeight,max:1400}} height={height} onHeight={setHeight}
          content={plot.content} selection={selection} onFailure={setFailure} onSelect={message=>{
            if(typeof message!=="object"||!message)return;
            const point=message as {row?:unknown;series?:unknown};
            if(typeof point.row!=="number"||typeof point.series!=="number"||!Number.isInteger(point.row)||!Number.isInteger(point.series)||point.row<0||point.series<0||point.row>=end-offset||point.series>=data.series.length)return;
            setSelected({row:offset+point.row,series:point.series});
          }}/>:null}
        {width&&!plot?<Text selectable style={caption(colors)}>{ko?"이 구간에는 값이 없습니다.":"No values in this window."}</Text>:null}
        {failure?<Text selectable accessibilityRole="alert" style={[caption(colors),{padding:12,color:colors.statusDanger}]}>{ko?"차트를 그리지 못했습니다. 아래에서 값을 확인하세요.":"Chart unavailable. Use the values below."} {failure}</Text>:null}
      </View>
      {paged?<View style={row}>
        <Action compact colors={colors} label={ko?"이전 구간":"Previous range"} disabled={!offset} onPress={()=>setSelected({...active,row:offset-size})}/>
        <Text selectable style={[caption(colors),numeric]}>{offset+1}–{end} / {data.labels.length}</Text>
        <Action compact colors={colors} label={ko?"다음 구간":"Next range"} disabled={end===data.labels.length} onPress={()=>setSelected({...active,row:end})}/>
      </View>:null}
      <View style={[colors.narrow || colors.styleId==="aurora"?undefined:inset(colors),{paddingVertical:sizeSpace(colors,6)}]}>
        <DataQuestion title={data.title} target={target} literal={literal} context={context} navigation={<View style={{...row,flexWrap:"nowrap",gap:6}}>
          <Action compact colors={colors} label="‹" accessibilityLabel={ko?"이전 값":"Previous value"} style={{paddingVertical:0}} textStyle={{fontSize:sizeStep(colors,18,20,22)}}
            disabled={active.row===0} onPress={()=>setSelected({...active,row:active.row-1})}/>
          <Text selectable style={[caption(colors),numeric]}>{active.row+1} / {data.labels.length}</Text>
          <Action compact colors={colors} label="›" accessibilityLabel={ko?"다음 값":"Next value"} style={{paddingVertical:0}} textStyle={{fontSize:sizeStep(colors,18,20,22)}}
            disabled={active.row===data.labels.length-1} onPress={()=>setSelected({...active,row:active.row+1})}/>
        </View>}/>
      </View>
    </>}
  </View>;
}
