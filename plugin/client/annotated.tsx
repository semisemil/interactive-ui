import { plainText } from "../shared/markdown";
import { DisplayText } from "./display-text";
import { useEffect, useRef, useState } from "react";
import { Image, Pressable, Text, View } from "react-native";
import { useRpc } from "@getpaseo/plugin/client";
import { annotatedRpc, type AnnotatedImage, type Annotation } from "../shared/annotated";
import type { Component } from "../shared/surface";
import type { Context } from "./surface-context";
import { body, caption, heading, inset, row, stack } from "./design";
import { Action, HeaderRow } from "./presentation";
import { DataQuestion } from "./data-question";
import { errorText } from "./requests";

export function AnnotatedVisual({component,context}:{component:Component;context:Context}) {
  const {colors,ko} = context;
  const path = String(component.props.path), title = String(component.props.title);
  const points = component.props.points as Annotation[];
  const load = useRpc(annotatedRpc);
  const [loaded,setLoaded] = useState<{key:string;image:AnnotatedImage}>();
  const [failure,setFailure] = useState<{key:string;message:string}>();
  const [selected,setSelected] = useState<string>();
  const [loading,setLoading] = useState(false);
  const request = useRef(0);
  const [width,setWidth] = useState(0);
  const key = JSON.stringify([context.agentId,path]);
  const active = points.find(point => point[0] === selected);
  const image = !context.preview && loaded?.key === key ? loaded.image : undefined;
  const error = failure?.key === key ? failure.message : undefined;
  useEffect(() => {request.current++;setSelected(undefined);setLoading(false);setFailure(undefined);}, [key]);
  useEffect(() => () => {request.current++;}, []);
  async function read() {
    if (context.preview || context.hidden || !context.agentId || loading) return;
    const id = ++request.current;
    setLoading(true);setFailure(undefined);
    try {
      const image = await load({agentId:context.agentId,path});
      if(request.current===id)setLoaded({key,image});
    } catch(error) {if(request.current===id)setFailure({key,message:errorText(error)});}
    finally {if(request.current===id)setLoading(false);}
  }
  return <View style={stack}>
    <HeaderRow trailing={context.trailingAction}><DisplayText selectable style={[heading(colors),{flex:1}]}>{title}</DisplayText></HeaderRow>
    <Text selectable style={caption(colors)}>{path}</Text>
    <View style={row}><Action colors={colors} label={loading?(ko?"이미지 불러오는 중…":"Loading image…"):error?(ko?"다시 시도":"Retry image"):image?(ko?"이미지 새로고침":"Reload image"):(ko?"이미지 불러오기":"Load image")} disabled={loading||context.preview||context.hidden||!context.agentId} onPress={()=>{void read();}}/></View>
    {context.preview?<DisplayText style={caption(colors)}>{ko?"미리보기에서는 이미지를 불러오지 않습니다.":"Images are not loaded in previews."}</DisplayText>:!context.agentId?<DisplayText style={caption(colors)}>{ko?"대화에서 이 화면을 열어 이미지를 확인하세요.":"Open this view in an agent conversation to load the image."}</DisplayText>:null}
    {error?<Text accessibilityRole="alert" style={[body(colors),{color:colors.statusDanger}]}>{ko?"이미지를 불러올 수 없습니다: ":"Could not load image: "}{error}</Text>:null}
    {image&&!error?<View onLayout={event=>setWidth(event.nativeEvent.layout.width)} style={{position:"relative",width:"100%",aspectRatio:image.width/image.height,backgroundColor:colors.surface2}}>
      <Image source={{uri:image.uri}} accessibilityLabel={plainText(String(component.props.alt || title))} resizeMode="contain" style={{width:"100%",height:"100%"}} onError={()=>setFailure({key,message:ko?"이미지 파일을 표시할 수 없습니다.":"The image file could not be displayed."})}/>
      {points.map((point,index)=><Pressable key={point[0]} accessibilityRole="button" accessibilityLabel={`${index+1}. ${plainText(point[1])}`} accessibilityState={{selected:point[0]===selected}} hitSlop={8} onPress={()=>setSelected(point[0])} style={{position:"absolute",left:`${point[2]*100}%`,top:`${point[3]*100}%`,width:28,height:28,transform:[{translateX:-14},{translateY:-14}],borderRadius:14,borderWidth:2,borderColor:colors.surface0,backgroundColor:point[0]===selected?colors.foreground:colors.accent,alignItems:"center",justifyContent:"center"}}><DisplayText style={{color:point[0]===selected?colors.surface0:colors.accentForeground,fontSize:13,fontWeight:"700"}}>{index+1}</DisplayText></Pressable>)}
    </View>:null}
    <View style={[row,{alignItems:"stretch"}]}>{points.map((point,index)=><Action key={point[0]} colors={colors} label={`${index+1}. ${point[1]}`} selected={point[0]===selected} onPress={()=>setSelected(point[0])} style={width>0&&width<360?{width:"100%"}:undefined}/>)}</View>
    {active?<View style={{...inset(colors),gap:8}}><DisplayText selectable style={heading(colors)}>{active[1]}</DisplayText><DisplayText selectable style={body(colors)}>{active[4]}</DisplayText><DataQuestion title={title} target={active[1]} context={context}/></View>:<DisplayText style={caption(colors)}>{ko?"번호를 선택하면 해당 위치의 설명이 표시됩니다.":"Select a numbered location to see its explanation."}</DisplayText>}
  </View>;
}
