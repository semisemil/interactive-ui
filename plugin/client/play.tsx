import {readTarget} from "../shared/model-path";
import {useMemo, useState} from "react";
import {Text, View} from "react-native";
import type {z} from "zod";
import type { RenderNode } from "../shared/answer-tree";
import type { Json } from "../shared/surface";
import {editableArrays,type playback,type PlayFrame} from "../shared/play";
import {caption, controlRadius, materialFill, numeric, row, seriesColor, sizeStep, type Colors} from "./design";
import {MotionBar} from "./motion";
import type {Context,ControlBinding} from "./surface-context";

type Playback = z.infer<typeof playback>;

function Bars({values,order,focus,low,high,colors,height}:{values:number[];order:number[];focus:number[];low:number;high:number;colors:Colors;height:number}) {
  const [width,setWidth]=useState(0);
  const slot=width/values.length, scale=Math.max(-low,high)||1;
  const margin=sizeStep(colors,20,24,27);
  const range=height-(low<0?margin:6)-(high>0 || low===0?margin:6);
  const unit=range/((high/scale-low/scale)||1);
  const zero=(low<0?margin:6)-low/scale*unit;
  const fontSize=slot<36?12:sizeStep(colors,13,15,17);
  const keys=order.map(id=>String.fromCharCode(65+id));
  const labels=values.map((v,i)=>String(v)+(values.indexOf(v)===values.lastIndexOf(v)?"":keys[i]));
  const legend=width>0 && labels.some(s=>s.length*fontSize*.64+3>slot);
  const radius=colors.styleId==="soft"?10:controlRadius(colors);
  return <View style={{minWidth:0}}>
    <View accessibilityRole="image" accessibilityLabel={values.join(", ")} testID="iui-play-bars"
      onLayout={event=>setWidth(event.nativeEvent.layout.width)} style={{height,overflow:"hidden"}}>
      <View style={{height:1,position:"absolute",bottom:zero,left:0,right:0,backgroundColor:colors.border}}/>
      {width>0 && order.map((id,i)=>{
        const delta=values[i]/scale*unit, active=focus[0]===i, peer=!active && focus.includes(i);
        const color=active?seriesColor(colors,0):peer?colors.statusWarning:seriesColor(colors,1);
        const corners=delta<0?{borderBottomLeftRadius:radius,borderBottomRightRadius:radius}
          :{borderTopLeftRadius:radius,borderTopRightRadius:radius};
        return <MotionBar key={id} left={i*slot} bottom={zero+Math.min(0,delta)} height={Math.abs(delta)}
          style={{position:"absolute",left:0,width:slot,alignItems:"center",zIndex:active?2:peer?1:0}}>
          <View testID={"iui-play-bar-"+id} style={{width:"72%",maxWidth:98,height:"100%",backgroundColor:color,
            opacity:active||peer?1:.64,...corners,...materialFill(colors)}}/>
          <Text numberOfLines={1} style={[numeric,{position:"absolute",...(delta<0?{top:"100%"}:{bottom:"100%"}),
            fontSize,lineHeight:margin-1,color:colors.foreground,fontWeight:active?"800":"600",textDecorationLine:active?"underline":"none"}]}>
            {legend?keys[i]:labels[i]}
          </Text>
        </MotionBar>;
      })}
    </View>
    {legend && <Text selectable style={[caption(colors),numeric,{textAlign:"center"}]}>{values.map((n,i)=>keys[i]+":\u00a0"+n).join("\u2003")}</Text>}
  </View>;
}

function DefaultViews({frame,scales,colors,height}:{frame:PlayFrame;scales:Map<string,{low:number;high:number}>;colors:Colors;height:number}) {
  const lists=editableArrays(frame.state);
  const rest=Object.entries(frame.state).filter(([key])=>!lists.some(([name])=>name===key));
  return <View style={{gap:4}}>
    {lists.map(([key,values])=>{
      const order=frame.orders[key];
      return <View key={key}>
        {lists.length>1 && <Text style={caption(colors)}>{key}</Text>}
        <Bars values={values} order={order?.length===values.length?order:values.map((_,i)=>i)}
          focus={frame.focus?.field===key?frame.focus.indices:[]} {...scales.get(key)!} colors={colors} height={height}/>
      </View>;
    })}
    {!!rest.length && <View style={[row,{gap:12}]}>
      {rest.map(([key,value])=><View key={key} style={[row,{gap:6,minWidth:0,maxWidth:"100%"}]}>
        <Text style={caption(colors)}>{key}</Text>
        <Text selectable style={[numeric,{color:colors.foreground,fontWeight:"700",flexShrink:1}]}>
          {value && typeof value==="object"?JSON.stringify(value):String(value)}
        </Text>
      </View>)}
    </View>}
  </View>;
}

export type Cursor={frames:readonly PlayFrame[];at:number;seek:(at:number)=>void;pause:()=>void;scrub:(at?:number)=>void};
// Resolve the transition against the current tree, persisting only the
// declared field. Pane writes use the same revision path as gesture edits.
function saveFrame(node:RenderNode,context:Context,patch:Record<string,Json>) {
  if(!node.binding)throw Error("Unbound playback");
  const value=readTarget(patch,node.binding);
  if(context.input)context.input(node,value,true);
  else void context.change({componentId:node.id,prop:"playback",value});
}

export function cursorFor(node:RenderNode,context:Context): Cursor | undefined {
  const {frames,id,props}=node;
  if(!frames)return;
  const state=props.playback as Playback;
  const last=frames.length-1;
  const position=node.children.find(child=>typeof child!=="string" && child.props.command==="position");
  const control=typeof position==="object"?position.props.onChange:undefined;
  function pause(){context.events?.play(id,false);}
  function seek(at:number) {
    if(context.hidden||last<1||!Number.isInteger(at))return;
    pause();
    if(control)saveFrame(node,context,control(at+1));
  }
  function scrub(at?:number){
    if(at===undefined)context.events?.previewAction();
    else if(control)context.events?.previewAction(control,at+1);
  }
  return {frames,at:Math.min(state.position??0,last),seek,pause,scrub};
}

export function FrameSnapshot({cursor,colors}:{cursor:Cursor;colors:Colors}) {
  const {frames,at}=cursor;
  const scales=useMemo(()=>{
    const result=new Map<string,{low:number;high:number}>();
    for(const frame of frames??[])for(const [key,values] of editableArrays(frame.state)){
      const {low=0,high=0}=result.get(key)??{};
      result.set(key,{low:Math.min(low,...values),high:Math.max(high,...values)});
    }
    return result;
  },[frames]);
  const frame=frames[at];
  return frame ? <DefaultViews frame={frame} scales={scales} colors={colors} height={sizeStep(colors,98,118,138)}/> : null;
}

export function frameBinding(node:RenderNode,component:RenderNode,context:Context):ControlBinding|undefined {
  const {command,onChange,onClick,label}=node.props;
  const {ko,events}=context;
  const cursor=cursorFor(component,context);
  const playing=!!events?.playing(component.id);
  const last=(cursor?.frames.length??1)-1;
  const at=cursor?.at??0,frame=cursor?.frames[at];
  function press(){
    if(command==="play")return events?.dispatch(onClick,playing);
    cursor?.pause();
    saveFrame(component,context,onClick());
  }
  function change(value:Json) {
    if(command!=="speed")cursor?.pause();
    saveFrame(component,context,onChange(value));
  }
  const words=ko
    ? {start:"시작",min:"최솟값 후보",max:"최댓값 후보",swap:"교환",set:"",mark:"확인",step:"",done:"완료"}
    : {start:"Start",min:"Minimum",max:"Maximum",swap:"Swap",set:"",mark:"Inspect",step:"",done:"Done"};
  const detail=frame && [last?words[frame.kind]:"",frame.detail,at===last?words.done:""].filter(Boolean).join("  ");
  switch(command){
    case "detail":return {props:{title:ko?"단계":"Step",value:frame?(at+1)+" / "+(last+1):"—",
      note:frame?detail:component.playError??(ko?"입력값을 확인하세요.":"Check the inputs and state.")}};
    case "arrays":return {props:{label:editableArrays(component.props.initial).length===1?(ko?"배열":"Numbers"):label},change};
    case "position": return {
      props:{label:ko?"단계":"Step"},
      editing:busy=>{if(busy)cursor?.pause();},
      drag:value=>cursor?.scrub(value===undefined?undefined:value-1),
      change,
    };
    case "speed": return {props:{label:ko?"재생 속도":"Speed",disabled:!last},change};
    case "first": return {props:{label:ko?"처음으로":"First"},press};
    case "previous": return {props:{label:ko?"이전":"Previous"},press};
    case "next": return {props:{label:ko?"다음":"Next"},press};
    case "play": return {props:{label:playing?(ko?"일시정지":"Pause"):(ko?"재생":"Play"),primary:true},press};
  }
}
