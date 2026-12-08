import { Text,View } from "react-native";
import { caption, numeric, row, toneColor, type Colors } from "./design";

export function StatusPill({colors,label,tone="neutral"}:{colors:Colors;label:string;tone?:unknown}) {
  const color=toneColor(colors,tone);
  return <View style={{alignSelf:"flex-start",backgroundColor:colors.surface2,borderWidth:1,borderColor:colors.border,borderRadius:99,paddingHorizontal:9,paddingVertical:5,flexDirection:"row",gap:5,alignItems:"center"}}>
    {tone!=="neutral"?<View style={{width:6,height:6,borderRadius:3,backgroundColor:color}}/>:null}
    <Text style={{...caption(colors),color:colors.foreground,fontWeight:"600"}}>{label}</Text>
  </View>;
}

export function ProgressTrack({colors,value,max,tone="info"}:{colors:Colors;value:number;max:number;tone?:unknown}) {
  const pct=max>0?Math.min(100,Math.max(0,value/max*100)):0;
  return <View accessibilityRole="progressbar" accessibilityValue={{min:0,max:100,now:Math.round(pct)}}
    style={{height:8,borderRadius:8,backgroundColor:colors.surface2,overflow:"hidden"}}>
    <View style={{width:(pct+"%") as `${number}%`,height:8,backgroundColor:toneColor(colors,tone),borderRadius:8}}/>
  </View>;
}
