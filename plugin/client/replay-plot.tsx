import {useMemo,useState} from "react";
import {Text,View} from "react-native";
import {samplePlot,type SampledPlot} from "../shared/coordinates";
import {decimalResult} from "../shared/decimal";
import type { RenderNode } from "../shared/answer-tree";
import {body,caption,controlRadius,numeric,row,seriesColor,sizeStep,type Colors} from "./design";
import {DragArea} from "./drag-area";
import {Title} from "./presentation";
import type {Cursor} from "./play";
import type {Context} from "./surface-context";

type ChartProps={data:SampledPlot;component:RenderNode;cursor:Cursor;context:Context};
const short=(n:number)=>String(Number(n.toPrecision(7)));

export function ReplayPlot({component,cursor,context}:Omit<ChartProps,"data">) {
  const {props}=component;
  // RPC edits replace props even for a pure cursor change. Sample only when
  // the trajectory or the expressions change, never from a mutable history.
  const signature=JSON.stringify([props.kind,props.labels,props.series,(props.options as {flows?:unknown}).flows]);
  const data=useMemo(()=>{
    try{return samplePlot(props,cursor.frames);}catch{return undefined;}
  },[cursor.frames,signature]);
  if(!data)return <Text accessibilityRole="alert" style={{color:context.colors.statusDanger}}>
    {context.ko?"시점, 계열 값과 수량 합계를 확인하세요.":"Check axis labels, series values and counts."}
  </Text>;
  return props.kind==="units"?<Units data={data} component={component} cursor={cursor} context={context}/>:
    <Trajectory data={data} component={component} cursor={cursor} context={context}/>;
}

function valueLabel(n:number,unit:string) {
  return short(n)+(unit?(unit==="%"?"":"\u00a0")+unit:"");
}

function Units({data:{series,labels,flows},cursor:{at},component:{props},context:{colors,ko}}:ChartProps) {
  const total=series.reduce((sum,s)=>sum+s.values[at],0);
  const scale=Math.max(1,Math.ceil(total/160)), size=sizeStep(colors,10,12,15);
  const unit=String(props.unit), radius=Math.min(controlRadius(colors),3);
  const options=props.options as {focus?:string};
  return <View style={{gap:6}}>
    <View style={[row,{justifyContent:"space-between",rowGap:2}]}>
      <Title colors={colors} value={props.title}/>
      <View style={[row,{gap:6}]}>
        <Text style={[caption(colors),numeric]}>{labels[at]} · {ko?"합계":"Total"}</Text>
        <Text testID="iui-total" style={[body(colors),numeric,{fontWeight:"700"}]}>{total}{unit?"\u00a0"+unit:""}</Text>
      </View>
    </View>
    {series.map(({name,values},s)=>{
      const n=values[at], ink=seriesColor(colors,s);
      const groups=at && flows?flows.filter(flow=>flow.to===name).map(flow=>({from:flow.from,count:flow.values[at-1]})):[{from:"",count:n}];
      const focus=options.focus===name;
      return <View key={s} style={{gap:4}}>
        <View style={[row,{columnGap:7,rowGap:1}]}>
          <Text testID={focus?"iui-focused-series":undefined} style={[body(colors),{color:ink,fontWeight:"700",textDecorationLine:focus?"underline":"none"}]}>{name}</Text>
          <Text testID={"iui-count-"+s} style={[body(colors),numeric,{fontWeight:"700"}]}>{n}</Text>
          {at>0&&!!flows&&groups.map(({from,count},i)=><Text key={i} testID={"iui-flow-"+s+"-"+i}
            style={[caption(colors),numeric]}>{from+" "+series.find(row=>row.name===from)!.values[at-1]+" → "+name+" "+count}</Text>)}
        </View>
        <View style={[row,{gap:2,minHeight:size}]}>
          {groups.map(({from,count},i)=>Array.from({length:Math.ceil(count/scale)},(_,j)=>
            <View key={i+"-"+j} testID={"iui-unit-"+s} style={{width:size,height:size,borderRadius:radius,
              marginLeft:i&&j===0?5:0,backgroundColor:colors.border,overflow:"hidden"}}>
              <View style={{height:size,width:size*Math.min(1,(count-j*scale)/scale),backgroundColor:ink,
                ...(from?{borderBottomWidth:3,borderBottomColor:seriesColor(colors,series.findIndex(row=>row.name===from))}:{})}}/>
            </View>))}
          {!n&&<View style={{width:size,height:1,backgroundColor:colors.border}}/>}
        </View>
      </View>;
    })}
    {scale>1&&<Text style={caption(colors)}>{ko?"한 칸 = ":"Each full tile = "}{scale}{unit?" "+unit:""}</Text>}
  </View>;
}

// Render in logical points. Keep a single y domain for the full trajectory;
// a muted path is future context, not an accumulation of cursor visits.
function stroke(x0:number,y0:number,x1:number,y1:number,color:string,opacity:number,key:string) {
  const length=Math.hypot(x1-x0,y1-y0);
  const style={position:"absolute" as const,backgroundColor:color,
    top:(y0+y1)/2-1,left:(x0+x1-length)/2,height:2,width:length,
    transform:[{rotate:Math.atan2(y1-y0,x1-x0)+"rad"}]};
  return {past:<View key={key} style={{...style,opacity}}/>,
    future:<View key={key} style={{...style,opacity:.27*opacity}}/>};
}

function Trajectory({data,component:{props},cursor,context:{colors,ko}}:ChartProps) {
  const {labels,series}=data, {at,seek}=cursor;
  const events=props.kind==="events",unit=String(props.unit);
  const {rule,focus}=props.options as {rule?:number;focus?:string};
  const [width,setWidth]=useState(0);
  const lane=sizeStep(colors,20,24,28);
  const height=events?series.length*lane:sizeStep(colors,102,126,156);
  const domain=useMemo(()=>{
    const all=series.flatMap(s=>s.values);
    if(rule!==undefined)all.push(rule);
    return [Math.min(...all),Math.max(...all)];
  },[data,rule]);
  const [low,high]=domain, m=Math.max(Math.abs(low),Math.abs(high))||1;
  const y=(v:number)=>high===low?height/2:7+(height-14)*((high/m-v/m)/(high/m-low/m));
  const capacity=Math.max(events?16:32,Math.min(96,Math.floor(width/(events?10:5))));
  const slots=Math.min(labels.length,capacity);
  const start=Math.max(0,Math.min(at-Math.floor(slots/2),labels.length-slots)), end=start+slots-1;
  // Both edge dots belong to the hit area, including their outer halves.
  const pad=8, inner=Math.max(1,width-2*pad);
  const x=(i:number)=>slots===1?width/2:pad+inner*((i-start)/(slots-1));
  const index=(ratio:number)=>start+Math.round(Math.max(0,Math.min(1,(ratio*width-pad)/inner))*(slots-1));
  const tickEvery=Math.max(1,Math.ceil((slots-1)*38/Math.max(1,width)));
  const coincident=(i:number)=>events && series.filter(s=>s.values[i]===1).length>1;
  const current=series.filter(s=>s.values[at]===1);
  const cursorColor=colors.accentInk??colors.foreground;
  const gap=(i:number)=>Math.abs(decimalResult(["-",series[0].values[i],series[1].values[i]]));
  const dotSize=events?Math.max(5,Math.min(lane/2,width/Math.max(1,slots)-2)):6;
  // The window can pan on a long trajectory. Within a window the cursor
  // merely switches between existing elements, preserving painter order,
  // exact segment opacity and point hit boxes on web and native.
  const geometry=useMemo(()=>{
    const visible=Array.from({length:slots},(_,i)=>i+start);
    const axes=events?<View style={{maxWidth:"35%"}}>{series.map(({name},s)=>
      <Text key={s} numberOfLines={1} testID={focus===name?"iui-focused-series":undefined}
        accessibilityLabel={focus===name?name+(ko?", 선택됨":", selected"):undefined}
        style={[caption(colors),{height:lane,lineHeight:lane,color:seriesColor(colors,s),fontWeight:"700",textDecorationLine:focus===name?"underline":"none"}]}>{name}</Text>)}
    </View>:<View style={{height,justifyContent:high===low?"center":"space-between",maxWidth:"26%"}}>
      <Text numberOfLines={1} style={[caption(colors),numeric]}>{short(high)}</Text>
      {low!==high&&<Text numberOfLines={1} style={[caption(colors),numeric]}>{short(low)}</Text>}
    </View>;
    const grid=<>
      {events&&!!focus&&<View style={{position:"absolute",top:lane*series.findIndex(s=>s.name===focus)+1,
        left:0,right:0,height:lane-2,backgroundColor:cursorColor,opacity:.1,borderRadius:3}}/>}
      {events?series.map((_,s)=><View key={s} style={{position:"absolute",left:0,right:0,height:1,
        top:lane*(s+.5),backgroundColor:colors.border}}/>):
        [0,.5,1].map(f=><View key={f} style={{position:"absolute",height:1,backgroundColor:colors.border,top:7+(height-14)*f,left:0,right:0}}/>)}
      {rule!==undefined&&<View testID="iui-rule" style={{position:"absolute",top:y(rule)-1,height:2,left:0,right:0,backgroundColor:colors.statusWarning}}/>}
      {events && visible.map(i=>coincident(i)&&<View key={i} testID={"iui-coincident-"+i} style={{position:"absolute",top:0,left:x(i)-dotSize/2-1,
        width:dotSize+2,height,backgroundColor:colors.statusWarning,opacity:.22,borderRadius:3}}/>)}
    </>;
    const ticks=visible.filter(i=>i===start||i===end||((i-start)%tickEvery===0 && end-i>=tickEvery)).map(i=>{
      const label=(active:boolean)=><Text key={i} numberOfLines={1} style={[caption(colors),numeric,{position:"absolute",top:height+1,
        width:36,left:x(i)-18,textAlign:"center",fontWeight:active?"700":"400",color:active?colors.foreground:colors.foregroundMuted}]}>{labels[i]}</Text>;
      return {i,normal:label(false),active:label(true)};
    });
    const plots=series.map(({name,values},s)=>{
      const ink=seriesColor(colors,s), strong=!focus||focus===name;
      const lines=events ? [] : visible.slice(1).map(i=>stroke(x(i-1),y(values[i-1]),x(i),y(values[i]),ink,strong?1:.62,"seg"+i));
      const points=visible.map(i=>{
        if(events && !values[i])return null;
        const cx=x(i),cy=events?lane*(s+.5):y(values[i]);
        const dot=(size:number,borderWidth:number,opacity:number)=><View key={i} testID={(events?"iui-event-":"iui-point-")+s+"-"+i}
          style={{position:"absolute",left:cx-size/2,top:cy-size/2,width:size,height:size,borderRadius:s%2&&!events?1:size/2,
            backgroundColor:ink,borderWidth,borderColor:colors.surface0,opacity}}/>;
        const opacity=events && !strong ? .6 : 1;
        const past=dot(dotSize,0,opacity);
        return {past,future:events?past:dot(dotSize,0,.38),active:dot(dotSize+3,1,opacity)};
      });
      return {lines,points};
    });
    return {axes,grid,ticks,plots};
  },[data,width,start,colors,ko,events,focus,rule]);
  return <View style={{gap:4}}>
    <View style={[row,{justifyContent:"space-between",rowGap:2}]}>
      <Title value={props.title} colors={colors}/>
      <View style={[row,{gap:6,maxWidth:"100%"}]}>
        <Text testID="iui-coordinate" style={[body(colors),numeric,{fontWeight:"700",flexShrink:1}]}>{labels[at]}</Text>
        {events&&<Text style={[caption(colors),{flexShrink:1,color:current.length?colors.foreground:colors.foregroundMuted}]}>
          {current.length?current.map(s=>s.name).join(" + "):"—"}</Text>}
        {!events&&rule!==undefined&&<Text style={[caption(colors),numeric]}>
          {ko?"기준 ":"Rule "}{valueLabel(rule,unit)}
        </Text>}
      </View>
    </View>
    <View style={{flexDirection:"row",gap:6,marginRight:12,marginBottom:1}}>
      {geometry.axes}
      <View onLayout={e=>setWidth(e.nativeEvent.layout.width)} style={{flex:1,minWidth:0}}>
        <DragArea style={{height:height+21}} disabled={labels.length===1}
          accessibilityRole="adjustable" accessibilityLabel={ko?"그래프 위치":"Chart position"}
          accessibilityValue={{min:1,max:labels.length,now:at+1,text:labels[at]}}
          accessibilityActions={[{name:"increment"},{name:"decrement"}]}
          onAccessibilityAction={e=>seek(at+(e.nativeEvent.actionName==="increment"?1:-1))}
          onKeyDown={e=>{
            if(e.key==="ArrowRight")seek(at+1);
            else if(e.key==="ArrowLeft")seek(at-1);
            else if(e.key==="Home")seek(0);
            else if(e.key==="End")seek(labels.length-1);
            else return;
            e.preventDefault();
          }} onStart={cursor.pause} onPreview={p=>{if(slots===labels.length)cursor.scrub(index(p.x));}}
          onCancel={()=>cursor.scrub()} onCommit={p=>seek(index(p.x))}>
          <View style={{height:height+21}}>
            {geometry.grid}
            {geometry.ticks.map(t=>t.i===at?t.active:t.normal)}
            <View testID="iui-cursor" style={{position:"absolute",left:x(at)-1,top:0,height,width:2,backgroundColor:cursorColor}}/>
            {geometry.plots.map(({lines,points},s)=>
              <View key={s} style={{position:"absolute",left:0,top:0,right:0,height}}>
                {lines.map((line,i)=>i+start<at?line.past:line.future)}
                {points.map((point,i)=>point && (i+start===at?point.active:i+start<at?point.past:point.future))}
              </View>)}
          </View>
        </DragArea>
      </View>
    </View>
    {!events&&<View style={[row,{columnGap:14,rowGap:3}]}>
      {series.map(({name,values},s)=><View key={s} testID={name===focus?"iui-focused-series":undefined} style={[row,{gap:4}]}>
        <View style={{width:8,height:8,borderRadius:s%2?1:4,backgroundColor:seriesColor(colors,s)}}/>
        <Text style={[caption(colors),{textDecorationLine:name===focus?"underline":"none"}]}>{name}</Text>
        <Text testID={"iui-series-"+s} style={[body(colors),numeric,{fontWeight:name===focus?"800":"600"}]}>{valueLabel(values[at],unit)}</Text>
        {rule!==undefined&&at>0&&((values[at-1]<rule&&values[at]>=rule)||(values[at-1]>rule&&values[at]<=rule))&&
          <Text testID="iui-crossing" style={caption(colors)}>{values[at-1]<rule?"↑":"↓"} {valueLabel(rule,unit)}</Text>}
      </View>)}
      {series.length===2&&<Text testID="iui-gap" style={[caption(colors),numeric]}>
        {ko?"차이 ":"Gap "}{at>0?short(gap(at-1))+" → ":""}{short(gap(at))}
      </Text>}
    </View>}
  </View>;
}
