import { Platform, Text, View, type TextProps, type TextStyle } from "react-native";
import { inlineRuns } from "../shared/markdown";
import type { ReactNode } from "react";

function format(child:ReactNode):ReactNode {
  if(typeof child!=="string" || !/[*`~<\\]/.test(child))return child;
  return inlineRuns(child).map(({text,bold,italic,code,underline,strike},index)=>{
    if(!bold&&!italic&&!code&&!underline&&!strike)return text;
    const style:TextStyle={};
    if(bold)style.fontWeight="700";
    if(italic)style.fontStyle="italic";
    if(code)style.fontFamily="monospace";
    if(underline||strike)style.textDecorationLine=underline&&strike?"underline line-through":underline?"underline":"line-through";
    return <Text key={index} style={style}>{text}</Text>;
  });
}

export function DisplayText({children,literal,...props}:TextProps & {literal?:boolean}){
  return <Text {...props}>{literal?children:Array.isArray(children)?children.map(format):format(children)}</Text>;
}

// Let a changing result occupy its tallest layout in the actual font and
// available width, without announcing or exposing the measuring copies.
export function reserveHeight(content:ReactNode, alternatives:ReactNode[]) {
  return <View style={{flexDirection:"row"}}>
    <View style={{width:"100%"}}>{content}</View>
    {alternatives.map((sample,i)=><View key={i} aria-hidden pointerEvents="none"
      style={{width:"100%",marginStart:"-100%",...(Platform.OS==="web"?{visibility:"hidden"}:{opacity:0})}}>
      {sample}
    </View>)}
  </View>;
}
