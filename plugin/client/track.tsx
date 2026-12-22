import {Fragment,useState} from "react";
import {Text,View} from "react-native";
import {frameFields,trackMark} from "../shared/coordinates";
import {decimalResult} from "../shared/decimal";
import type {Component,Json} from "../shared/surface";
import {body,caption,controlRadius,numeric,row,seriesColor,sizeStep} from "./design";
import {HeaderRow,Title} from "./presentation";
import type {Context} from "./surface-context";
import type {Cursor} from "./play";

export function Track({component,context,state,cursor,digits}:{component:Component;context:Context;state?:Record<string,Json>;cursor?:Cursor;digits?:number}) {
  const {colors,ko}=context, {props}=component;
  const min=Number(props.min), max=Number(props.max);
  const [width,setWidth]=useState(0);
  const x=(n:number)=>width*((n-min)/(max-min));
  const ink=seriesColor(colors,0), old=colors.foregroundMuted;
  const borderRadius=Math.min(controlRadius(colors),3);
  const tickCount=Number.isInteger(max-min)&&max-min>1&&max-min<=16?max-min:4;
  const labelFont=sizeStep(colors,11,12,14);
  let now,before;
  try{
    now=trackMark(props,state);
    if(cursor && cursor.at>0)before=trackMark(props,frameFields(cursor.frames[cursor.at-1]));
  }catch{
    return <Text accessibilityRole="alert" style={{color:colors.statusDanger}}>
      {ko?"범위와 좌표, 양 끝의 순서를 확인하세요.":"Check the range, coordinates and interval order."}
    </Text>;
  }
  function segment(a:number,b:number,top:number,height:number,color:string,id?:string) {
    const left=Math.min(x(a),x(b));
    return <View testID={id} style={{position:"absolute",left,top,height,width:Math.abs(x(a)-x(b)),backgroundColor:color,borderRadius}}/>;
  }
  const point=now.at!==undefined;
  const desired=digits && Math.ceil(body(colors).fontSize!*.7*digits)+(point?now.dir!==undefined?70:0:65);
  const reserve=desired && Math.min(width+32,desired);
  const stacked=!!desired && desired>width+32;
  const stats=now.at!==undefined?<View style={[row,{gap:5}]}>
    {before?.at!==undefined&&<Text style={[caption(colors),numeric]}>
      {before.at}{now.via!==undefined?" → "+now.via:""} →
    </Text>}
    <Text style={[body(colors),numeric,{fontWeight:"700"}]}>{now.at}</Text>
    {now.dir!==undefined&&<Text style={[caption(colors),{color:colors.foreground}]}>
      {now.dir===0?(ko?"정지":"Stopped"):now.dir>0?(ko?"오른쪽":"Right"):(ko?"왼쪽":"Left")}
    </Text>}
  </View>:stacked?<View style={{width:"100%",gap:2}}>
    {([["lower",ko?"시작":"Start",now.from],["upper",ko?"끝":"End",now.to],["",ko?"폭":"Span",decimalResult(["-",now.to,now.from])]] as const)
      .map(([id,label,n])=><View key={label} style={[row,{justifyContent:"space-between",flexWrap:"nowrap"}]}>
        <Text style={caption(colors)}>{label}</Text>
        <Text selectable testID={id?"iui-"+id:undefined} style={[id?body(colors):caption(colors),numeric,
          {flexShrink:1,fontWeight:id?"700":"400",textAlign:"right"}]}>{n}</Text>
      </View>)}
  </View>:<View style={[row,{gap:5}]}>
    <Text selectable testID="iui-lower" style={[body(colors),numeric,{fontWeight:"700"}]}>{now.from}</Text>
    <Text style={caption(colors)}>–</Text>
    <Text selectable testID="iui-upper" style={[body(colors),numeric,{fontWeight:"700"}]}>{now.to}</Text>
    <Text style={[caption(colors),numeric]}>{ko?"폭 ":"Span "}{decimalResult(["-",now.to,now.from])}</Text>
  </View>;
  const prev=before?.at;
  const previousInterval=before?.from!==undefined?before:undefined;
  const stackedTitle=colors.windowCaption||Array.isArray(props.titleChoices);
  const title=<Title value={props.title} choices={props.titleChoices} colors={colors} trailing={stackedTitle?context.trailingAction:undefined}/>;
  const axis=point?18:22;
  return <View style={{gap:3}}>
    {stackedTitle?<>{title}{stats}</>:<HeaderRow trailing={context.trailingAction}>{title}
      {reserve?<View style={{flexGrow:1,minWidth:reserve,maxWidth:"100%",alignItems:"flex-end"}}>{stats}</View>:stats}
    </HeaderRow>}
    <View style={{marginHorizontal:16,height:axis+labelFont+16}} onLayout={event=>setWidth(event.nativeEvent.layout.width)}>
      <View style={{position:"absolute",left:0,right:0,top:axis-1,height:2,backgroundColor:colors.border}}/>
      {Array.from({length:tickCount+1},(_,i)=>{
        const value=i===0?min:i===tickCount?max:min+(max-min)*(i/tickCount);
        const label=String(Number(value.toPrecision(10)));
        const left=x(value),available=width/tickCount;
        const labelWidth=Math.min(Math.max(28,label.length*labelFont*.64+4),width/2+14);
        const labelLeft=Math.min(width+14-labelWidth,Math.max(-14,left-labelWidth/2));
        const show=i===0||i===tickCount||available>Math.max(22,(label.length+1)*labelFont*.6);
        return <Fragment key={i}>
          <View testID={"iui-tick-"+value} style={{position:"absolute",left:left-1,top:axis-3,width:2,height:8,backgroundColor:old}}/>
          {show&&<Text numberOfLines={1} style={[numeric,{fontSize:labelFont,color:old,position:"absolute",top:axis+6,
            width:labelWidth,left:labelLeft,textAlign:labelLeft===-14&&labelWidth>28?"left":
              labelLeft+labelWidth===width+14&&labelWidth>28?"right":"center"}]}>{label}</Text>}
        </Fragment>;
      })}
      {now.at!==undefined?<>{prev!==undefined&&<>
        {segment(prev,now.via??now.at,axis-3,5,old)}
        {now.via!==undefined&&<>
          {segment(now.via,now.at,axis+1,4,ink)}
          <View testID="iui-waypoint" style={{position:"absolute",left:x(now.via)-2,top:axis-7,width:4,height:14,backgroundColor:ink}}/>
        </>}
        <View testID="iui-prior" style={{position:"absolute",left:x(prev)-5,top:axis-5,width:10,height:10,
          backgroundColor:colors.surface0,borderRadius:5,borderColor:old,borderWidth:2}}/>
      </>}
        <View testID="iui-marker" style={{position:"absolute",left:x(now.at)-7,top:axis-7,width:14,height:14,
          borderRadius:7,backgroundColor:ink,borderColor:colors.surface0,borderWidth:1}}>
          {!!now.dir&&<Text testID={now.dir>0?"iui-right":"iui-left"} style={{
            position:"absolute",left:now.dir>0?Math.min(6,width-x(now.at)):Math.max(-15,-9-x(now.at)),top:-15,width:22,fontSize:18,lineHeight:18,fontWeight:"800",color:colors.foreground}}>
            {now.dir>0?"→":"←"}</Text>}
        </View>
      </>:<>
        {previousInterval&&segment(previousInterval.from,previousInterval.to,5,5,old,"iui-prior-span")}
        {segment(now.from,now.to,axis-5,10,ink,"iui-span")}
        {[now.from,now.to].map((value,i)=><View key={i} style={{position:"absolute",top:axis-8,left:x(value)-1,
          width:2,height:16,backgroundColor:ink}}/>)}
      </>}
    </View>
    {previousInterval && now.from!==undefined && <View style={[row,{gap:8}]}>
      <Text selectable style={[caption(colors),numeric]}>{ko?"직전 ":"Previous "}{previousInterval.from} – {previousInterval.to}</Text>
      {previousInterval.to>previousInterval.from && previousInterval.from<=now.from && now.to<=previousInterval.to &&
        <View style={{flex:1,minWidth:56,height:6,borderRadius,backgroundColor:colors.border}}>
          <View testID="iui-span-detail" style={{height:6,borderRadius,backgroundColor:ink,
            left:`${(now.from-previousInterval.from)/(previousInterval.to-previousInterval.from)*100}%`,
            width:`${(now.to-now.from)/(previousInterval.to-previousInterval.from)*100}%`}}/>
        </View>}
    </View>}
  </View>;
}
