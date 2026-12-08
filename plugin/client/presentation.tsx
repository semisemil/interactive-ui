import { Text,View } from "react-native";
import { caption, controlRadius, numeric, toneColor, type Colors } from "./design";

export type PillShape = "dot" | "ring" | "active" | "check";

export function StatusGlyph({colors,tone="neutral",shape}:{colors:Colors;tone?:unknown;shape?:PillShape}) {
  const color=toneColor(colors,tone);
  const kind=shape??(tone==="good"?"check":tone==="warn"?"active":tone==="bad"?"active":"dot");
  if(kind==="ring")return <View style={{width:10,height:10,borderRadius:5,borderWidth:1.5,borderColor:color}}/>;
  if(kind==="active")return <View style={{width:10,height:10,borderRadius:5,borderWidth:1.5,borderColor:color,alignItems:"center",justifyContent:"center"}}>
    <View style={{width:4,height:4,borderRadius:2,backgroundColor:color}}/>
  </View>;
  if(kind==="check")return <View style={{width:11,height:11,borderRadius:5.5,backgroundColor:color,alignItems:"center",justifyContent:"center"}}>
    <Text style={{color:colors.surface0,fontSize:8,lineHeight:9,fontWeight:"700"}}>✓</Text>
  </View>;
  return <View style={{width:6,height:6,borderRadius:3,backgroundColor:color}}/>;
}

export function StatusPill({colors,label,tone="neutral",shape}:{colors:Colors;label:string;tone?:unknown;shape?:PillShape}) {
  const bordered=tone!=="neutral"||Boolean(shape);
  return <View style={{alignSelf:"flex-start",backgroundColor:bordered?colors.surface0:"transparent",borderWidth:bordered?1:0,borderColor:colors.border,borderRadius:colors.styleId==="ledger"?2:4,paddingHorizontal:bordered?7:2,paddingVertical:3,flexDirection:"row",gap:5,alignItems:"center"}}>
    {bordered?<StatusGlyph colors={colors} tone={tone} shape={shape}/>:null}
    <Text style={{...caption(colors),...numeric,color:colors.foreground,fontWeight:"600"}}>{label}</Text>
  </View>;
}

export function ProgressTrack({colors,value,max,tone="info"}:{colors:Colors;value:number;max:number;tone?:unknown}) {
  const pct=max>0?Math.min(100,Math.max(0,value/max*100)):0;
  const r=colors.styleId==="ledger"?1:controlRadius(colors)===2?1:4;
  return <View accessibilityRole="progressbar" accessibilityValue={{min:0,max:100,now:Math.round(pct)}}
    style={{height:8,borderRadius:r,backgroundColor:colors.surface2,overflow:"hidden"}}>
    <View style={{width:(pct+"%") as `${number}%`,height:8,backgroundColor:toneColor(colors,tone),borderRadius:r}}/>
  </View>;
}
