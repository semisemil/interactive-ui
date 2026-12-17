import { Text, type TextProps, type TextStyle } from "react-native";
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
