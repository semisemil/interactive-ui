import {Icon,Select} from "@getpaseo/plugin/client/ui";
import {useEffect, useMemo, useRef, useState, type ReactNode} from "react";
import {Text, TextInput, View} from "react-native";
import type {z} from "zod";
import type {Component, Json} from "../shared/surface";
import {frameFields} from "../shared/coordinates";
import {editableArrays,numbers,playbackSpeeds,playFrames,type playback,type PlayFrame} from "../shared/play";
import {caption, controlRadius, desktopPanel, isDesktop, materialFill, numeric, row, seriesColor, sizeStep, type Colors} from "./design";
import {DragArea} from "./drag-area";
import {sliderValue} from "./drag-math";
import {ValueTrack} from "./field-controls";
import {useInputDraft} from "./field-draft";
import {formStyle} from "./form-styles";
import {MotionBar, MotionPressable} from "./motion";
import {Action, controlBoxFor, Title} from "./presentation";
import type {Context} from "./surface-context";

const speedOptions=playbackSpeeds.map(speed=>({value:String(speed),label:speed+"×"}));
type Playback = z.infer<typeof playback>;
type Fields = Record<string,Json>;

function timeline(initial:Fields,next:Json,reads:Fields,edits:Record<string,string>,ko:boolean) {
  const arrays=editableArrays(initial);
  for(const [key] of arrays)if(edits[key]!==undefined&&!numbers(edits[key]))
    return {error:ko?"숫자 2~12개를 쉼표로 구분하세요.":"Enter 2 to 12 comma-separated numbers."};
  try {
    const frames=playFrames(initial,next,reads,edits);
    // Keep the same zero line and scale throughout each series.
    const scales=new Map<string,{low:number;high:number}>();
    for(const frame of frames)for(const [key,values] of editableArrays(frame.state)){
      const {low=0,high=0}=scales.get(key)??{};
      scales.set(key,{low:Math.min(low,...values),high:Math.max(high,...values)});
    }
    return {frames,scales,notes:frames.some(frame=>!!frame.detail)};
  } catch(error) {
    return {error:error instanceof RangeError
      ? ko?"재생 한도를 초과했습니다. 입력값과 종료 조건을 확인하세요.":"Playback limit reached. Check inputs and the stopping condition."
      : ko?"계산할 수 없습니다. 입력값과 상태를 확인하세요.":"Cannot compute this step. Check the inputs and state."};
  }
}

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
export function Player({component,context,renderViews,temporary,spatial}:{
  component:Component;context:Context;temporary:boolean;spatial:boolean;renderViews:(state:Fields,cursor:Cursor)=>ReactNode;
}) {
  const {colors,ko,hidden}=context;
  const {props}=component;
  const {title,next}=props;
  const initial=props.initial as Fields,reads=props.reads as Fields??{};
  const [width,setWidth]=useState(0), [playing,setPlaying]=useState(false);
  const [scrub,setScrub]=useState<number>();
  const draft=useInputDraft({component,context,prop:"playback",remote:props.playback as Playback,invalid:()=>false,paused:playing});
  const state=draft.value, speed=state.speed??1;
  // A host menu may return its original callback after playback has advanced.
  // Merge speed and timer updates even if they arrive before the next render.
  const current=useRef(state);
  current.current=state;
  function update(patch:Playback) {
    current.current={...current.current,...patch};
    draft.change(current.current);
  }
  const edits=state.edits??{};
  const arrays=editableArrays(initial);
  // RPC projections may replace all props while a player is running. Only
  // changes to the actual inputs should rewind it or rebuild the timeline.
  const inputs=JSON.stringify(reads), previous=useRef(inputs);
  const reset=previous.current!==inputs;
  const source=JSON.stringify([initial,next,edits]);
  const chart=useMemo(()=>timeline(initial,next,reads,edits,!!ko),[source,inputs,ko]);
  const last=(chart.frames?.length??1)-1;
  const at=reset?0:Math.min(scrub??state.position??0,last), frame=chart.frames?.[at];
  const box=controlBoxFor(colors), styles=formStyle(colors), wide=!spatial&&width>=564;
  const unified=spatial&&width>=540;
  const disabled=!last || temporary;
  function move(position:number) {
    if(temporary || !Number.isInteger(position))return;
    setPlaying(false);
    setScrub(undefined);
    update({position:Math.max(0,Math.min(position,last))});
  }
  useEffect(()=>{
    if(previous.current===inputs)return;
    setPlaying(false);
    setScrub(undefined);
    // A drag preview may be cancelled. Do not write a rewind until the
    // driving value is committed. Presentation-only controls are not reads.
    if(temporary)return;
    previous.current=inputs;
    if(state.position)update({position:0});
  },[inputs,temporary]);
  // Carry the intended deadline across a *single* consecutive step. Subtract
  // normal render latency, but do not burst through frames after a suspension.
  const deadline=useRef<{due:number;position:number;speed:number} | undefined>(undefined);
  useEffect(()=>{
    const prior=deadline.current;
    deadline.current=undefined;
    if (reset || !playing) return;
    if (hidden || at>=last) {setPlaying(false);return;}
    const now=Date.now(), interval=1000/speed;
    const lag=prior && prior.position===at && prior.speed===speed ? now-prior.due : 0;
    const delay=lag>0 && lag<interval ? interval-lag : interval;
    const timer=setTimeout(()=>{
      deadline.current={due:now+delay,position:at+1,speed};
      update({position:at+1});
    },delay);
    return ()=>clearTimeout(timer);
  },[playing,hidden,at,last,speed,inputs,reset]);
  const words=ko
    ? {start:"시작",min:"최솟값 후보",max:"최댓값 후보",swap:"교환",set:"",mark:"확인",step:"",done:"완료"}
    : {start:"Start",min:"Minimum",max:"Maximum",swap:"Swap",set:"",mark:"Inspect",step:"",done:"Done"};
  const detail=frame && [last?words[frame.kind]:"",frame.detail,at===last?words.done:""].filter(Boolean).join("  ");
  const counter=<Text style={[caption(colors),numeric]}>{frame?`${at+1} / ${last+1}`:"—"}</Text>;
  const separate=chart.notes || arrays.length>0;
  const input=arrays.map(([key,values])=>{
    const label=arrays.length===1?(ko?"배열":"Numbers"):key;
    return <View key={key} style={[row,{flexWrap:"nowrap",gap:8}]}>
      <Text style={styles.label}>{label}</Text>
      <TextInput accessibilityLabel={label} value={edits[key]??values.join(",")} maxLength={320} autoCapitalize="none" autoCorrect={false}
        style={[box,styles.input,numeric,{flex:1,minWidth:0,margin:0,paddingVertical:4}]}
        onChangeText={text=>{
          setPlaying(false);setScrub(undefined);
          update({edits:{...edits,[key]:text},position:0,speed});
        }}/>
    </View>;
  });
  const height=sizeStep(colors,98,118,138);
  let views:ReactNode;
  if(frame && component.children?.length){
    try {
      views=renderViews(frameFields(frame),{frames:chart.frames!,at,seek:move,pause:()=>setPlaying(false),scrub:setScrub});
    } catch {
      // An edit can remove a referenced array element. Keep the input and
      // scrubber available so the user can recover without losing the reply.
      views=<Text accessibilityRole="alert" style={{color:colors.statusDanger}}>
        {ko?"이 단계의 표시 항목과 상태 값을 확인하세요.":"Check the display bindings for this step."}
      </Text>;
    }
  }
  function button(label:string,icon:"SkipBack"|"ChevronLeft"|"Play"|"Pause"|"ChevronRight",off:boolean,onPress:()=>void,primary=false) {
    return <MotionPressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{disabled:off||temporary}} disabled={off||temporary}
      onPress={onPress} pressedStyle={isDesktop(colors)?desktopPanel(colors,"selected"):{opacity:.7}}
      style={[box,primary?styles.button:styles.chip(false),{minWidth:box.minHeight,flexGrow:primary?2:1,alignItems:"center",justifyContent:"center",
        paddingVertical:3,paddingHorizontal:3},off&&styles.disabledButton]}>
      <Icon name={icon} size={18} color={off?colors.foregroundMuted:primary?String(styles.buttonText.color):colors.foreground}/>
    </MotionPressable>;
  }
  return <View onLayout={e=>setWidth(e.nativeEvent.layout.width)} style={{gap:6}}>
    <Title value={title} colors={colors} trailing={context.trailingAction}/>
    <View style={{flexDirection:wide?"row":"column",gap:wide?16:6,alignItems:wide?"center":"stretch"}}>
      {!wide && input}
      <View style={[{minHeight:arrays.length&&!component.children?.length?height:0,justifyContent:"center"},wide && {flex:1,minWidth:0}]}>
        {frame ? component.children?.length?views:
          <DefaultViews key={source} frame={frame} scales={chart.scales!} colors={colors} height={height}/>
          : <Text accessibilityRole="alert" style={{color:colors.statusDanger,textAlign:"center"}}>{chart.error}</Text>}
      </View>
      <View style={[{gap:5},wide && {width:266}]}>
        {wide && input}
        {separate && <View style={[row,{justifyContent:"space-between",flexWrap:"nowrap"}]}>
          <Text accessibilityLiveRegion="polite" style={[styles.label,numeric,{flexShrink:1}]}>{detail}</Text>
          {counter}
        </View>}
        <View style={unified?{flexDirection:"row",alignItems:"center",gap:14}:{gap:5}}>
          <View style={[row,{flexWrap:"nowrap",marginVertical:-4},unified&&{flex:1}]}>
            <DragArea accessibilityRole="adjustable" accessibilityLabel={ko?"단계":"Step"}
              accessibilityValue={{min:1,max:last+1,now:at+1}} accessibilityActions={[{name:"increment"},{name:"decrement"}]}
              onAccessibilityAction={e=>move(at+(e.nativeEvent.actionName==="increment"?1:-1))}
              disabled={disabled} style={{height:box.minHeight,marginHorizontal:9,flex:1}}
              onKeyDown={event=>{
                const key=event.key;
                if (key==="Home") move(0);
                else if (key==="End") move(last);
                else if (key==="ArrowRight" || key==="ArrowUp") move(at+1);
                else if (key==="ArrowLeft" || key==="ArrowDown") move(at-1);
                else return;
                event.preventDefault();
              }}
              onStart={()=>setPlaying(false)} onPreview={({x})=>setScrub(sliderValue(x,last))}
              onCommit={({x})=>move(sliderValue(x,last))} onCancel={()=>setScrub(undefined)}>
              <ValueTrack colors={colors} ratio={last?at/last:0} disabled={disabled}/>
            </DragArea>
            {!separate && counter}
          </View>
          <View style={[row,{gap:5,flexWrap:"nowrap"},unified&&{width:sizeStep(colors,226,246,275)}]}>
            {button(ko?"처음으로":"First","SkipBack",!at,()=>move(0))}
            {button(ko?"이전":"Previous","ChevronLeft",!at,()=>move(at-1))}
            {button(playing?(ko?"일시정지":"Pause"):(ko?"재생":"Play"),playing?"Pause":"Play",disabled,()=>{
              if (!playing && at===last) move(0);
              setPlaying(!playing);
            },true)}
            {button(ko?"다음":"Next","ChevronRight",at===last,()=>move(at+1))}
            <Select title={ko?"재생 속도":"Speed"} icon="Gauge" value={String(speed)} options={speedOptions} disabled={disabled}
              onValueChange={({value})=>{
                const next=playbackSpeeds.find(rate=>String(rate)===value);
                if(next)update({speed:next});
              }}/>
          </View>
        </View>
        {!!draft.error && <View style={row}>
          <Text style={[caption(colors),{color:colors.statusDanger,flexShrink:1}]}>{draft.error}</Text>
          <Action label={ko?"다시 저장":"Retry save"} colors={colors} onPress={()=>void draft.save?.()}/>
        </View>}
        {draft.conflict && <View style={row}>
          <Action label={ko?"내 값 유지":"Keep mine"} colors={colors} onPress={()=>draft.acceptRemote(true)}/>
          <Action label={ko?"저장된 값 사용":"Use saved"} colors={colors} onPress={()=>draft.acceptRemote(false)}/>
        </View>}
      </View>
    </View>
  </View>;
}
