import type { TextStyle, ViewStyle } from "react-native";
import type { Colors } from "./design";

export function formStyle(colors: Colors) {
  const ledger=colors.styleId==="ledger", editorial=colors.styleId==="editorial", soft=colors.styleId==="soft", fieldwork=colors.styleId==="fieldwork";
  const radius=soft?16:ledger||editorial?0:fieldwork?4:8;
  const field:ViewStyle=ledger?{borderWidth:1,borderColor:colors.border,gap:0}:soft?{padding:12,borderRadius:16,backgroundColor:colors.accentSoft??colors.surface1,gap:8}:fieldwork?{borderBottomWidth:1,borderBottomColor:colors.border,paddingBottom:14,gap:8}:{gap:8,paddingBottom:editorial?12:4};
  const label:TextStyle={color:colors.foreground,fontSize:ledger?12:13,fontWeight:editorial?"700":"600",...(ledger?{backgroundColor:colors.surface2,paddingHorizontal:10,paddingVertical:8}:{}),...(editorial?{textTransform:"uppercase",letterSpacing:1}: {})};
  const input:ViewStyle & TextStyle={borderWidth:editorial?0:1,borderBottomWidth:1,borderColor:colors.border,borderRadius:radius,backgroundColor:editorial?"transparent":ledger?colors.surface0:colors.surface1,color:colors.foreground,minHeight:44,paddingHorizontal:editorial?0:12,paddingVertical:10,fontSize:14,...(ledger?{margin:8,fontFamily:"monospace"}: {})};
  function choice(selected:boolean):ViewStyle {
    return {minHeight:44,justifyContent:"center",paddingHorizontal:14,paddingVertical:10,borderRadius:soft?24:radius,borderWidth:editorial?0:1,borderBottomWidth:editorial?2:1,borderColor:selected?colors.accent:colors.border,backgroundColor:selected?(soft?colors.accent:colors.accentSoft??colors.surface2):editorial?"transparent":colors.surface0,...(ledger?{flexGrow:1}: {})};
  }
  function choiceText(selected:boolean):TextStyle {return {fontSize:13,fontWeight:selected?"700":"500",color:selected&&soft?colors.accentForeground:selected?colors.accent:colors.foreground};}
  return {field,label,input,choice,choiceText,
    options:{flexDirection:"row",flexWrap:"wrap",gap:ledger?0:8,...(ledger?{padding:8}: {})} as ViewStyle,
    button:{borderRadius:soft?24:radius,minHeight:44,...(editorial?{backgroundColor:"transparent",borderWidth:0,borderBottomWidth:2,borderColor:colors.accent,paddingHorizontal:0}:ledger?{backgroundColor:colors.foreground,borderColor:colors.foreground}: {})} as ViewStyle,
    buttonText:{...(editorial?{color:colors.accent,letterSpacing:1,textTransform:"uppercase"}:ledger?{color:colors.surface0,fontFamily:"monospace"}: {})} as TextStyle,
    tabs:{borderRadius:soft?24:radius,backgroundColor:soft||ledger?colors.surface2:"transparent",padding:soft?4:0,borderBottomWidth:fieldwork||editorial?1:0,borderBottomColor:colors.border} as ViewStyle,
    tab:(selected:boolean):ViewStyle=>({paddingHorizontal:14,paddingVertical:12,minHeight:44,borderRadius:soft?20:radius,borderBottomWidth:soft||ledger?0:2,borderBottomColor:selected?colors.accent:"transparent",backgroundColor:selected&&(soft||ledger)?colors.surface0:"transparent"}),
  };
}
