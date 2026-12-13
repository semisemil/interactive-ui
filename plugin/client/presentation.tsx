import { Platform,Text,View,useWindowDimensions } from "react-native";
import { caption, controlRadius, numeric, space, toneColor, type Colors } from "./design";

export function useMobileLayout() {
  return useWindowDimensions().width <= 480;
}

// Keep native controls touch-sized and let long labels grow beyond the minimum.
export const controlBox = { minHeight: Platform.OS === "web" ? 32 : 44, paddingVertical: 5 };
export const controlStack = { gap: space.md };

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
  const editorial=colors.styleId==="editorial";
  const soft=colors.styleId==="soft";
  const bordered=!editorial&&(tone!=="neutral"||Boolean(shape));
  const pillRadius=colors.styleId==="ledger"?2:soft?999:4;
  const tinted=tone==="info"||tone==="good"||(tone==="neutral"&&soft);
  return <View style={{
    maxWidth:"100%",
    backgroundColor:bordered&&tinted?colors.accentSoft??colors.surface2:soft&&bordered?colors.surface2:bordered?colors.surface0:"transparent",
    borderWidth:bordered&&!soft?1:0,
    borderColor:tinted?colors.accentBorder??colors.border:colors.border,
    borderRadius:pillRadius,
    paddingHorizontal:bordered?(soft?9:7):2,
    paddingVertical:soft?4:3,
    flexDirection:"row",
    gap:5,
    alignItems:"center",
  }}>
    {bordered||editorial?<StatusGlyph colors={colors} tone={tone} shape={shape}/>:null}
    <Text selectable style={{...caption(colors),...numeric,flexShrink:1,color:colors.foreground,fontWeight:"600"}}>{label}</Text>
  </View>;
}

export function ProgressTrack({colors,value,max,tone="info"}:{colors:Colors;value:number;max:number;tone?:unknown}) {
  const pct=max>0?Math.min(100,Math.max(0,value/max*100)):0;
  const editorial=colors.styleId==="editorial";
  const soft=colors.styleId==="soft";
  const ledger=colors.styleId==="ledger", field=colors.styleId==="fieldwork";
  const h=editorial?2:soft?14:field?10:ledger?8:4;
  const r=editorial?0:colors.styleId==="ledger"?1:soft?999:4;
  return <View accessibilityRole="progressbar" accessibilityValue={{min:0,max:100,now:Math.round(pct)}}
    style={{height:h,borderRadius:r,backgroundColor:colors.border,overflow:"hidden"}}>
    <View style={{width:(pct+"%") as `${number}%`,height:h,backgroundColor:toneColor(colors,tone),borderRadius:r}}/>
    {field||ledger?<View style={{position:"absolute",inset:0,flexDirection:"row"}}>
      {Array.from({length:field?10:20},(_,i)=><View key={i} style={{flex:1,borderLeftWidth:i?(field?3:1):0,borderLeftColor:colors.surface1}}/>)}
    </View>:null}
  </View>;
}
