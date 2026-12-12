import type { TextStyle, ViewStyle } from "react-native";
import { seriesColor, type Colors } from "./design";
import { contrastForeground } from "./theme";

export function formStyle(colors: Colors) {
  const ledger=colors.styleId==="ledger", editorial=colors.styleId==="editorial", soft=colors.styleId==="soft", fieldwork=colors.styleId==="fieldwork";
  const ink=colors.accentInk??seriesColor(colors,0);
  const radius=soft?16:ledger||editorial?0:fieldwork?10:8;
  const field:ViewStyle=ledger?{borderWidth:1,borderColor:colors.border,gap:0}:soft?{padding:12,borderRadius:16,backgroundColor:colors.accentSoft??colors.surface1,gap:8}:fieldwork?{paddingBottom:6,gap:6}:{gap:8,paddingBottom:editorial?12:4};
  const label:TextStyle={color:colors.foreground,fontSize:ledger?12:13,fontWeight:editorial?"700":"600",...(ledger?{backgroundColor:colors.surface2,paddingHorizontal:10,paddingVertical:8}:{}),...(editorial?{textTransform:"uppercase",letterSpacing:1}: {})};
  const input:ViewStyle & TextStyle={borderWidth:editorial?0:1,borderBottomWidth:1,borderColor:colors.border,borderRadius:radius,backgroundColor:editorial?"transparent":ledger||fieldwork||soft?colors.surface0:colors.surface1,color:colors.foreground,minHeight:44,paddingHorizontal:editorial?0:12,paddingVertical:10,fontSize:14,...(ledger?{margin:8}: {})};
  function choice(selected:boolean):ViewStyle {
    return {maxWidth:"100%",minHeight:44,justifyContent:"center",paddingHorizontal:14,paddingVertical:10,borderRadius:soft?24:radius,borderWidth:editorial?0:1,borderBottomWidth:editorial?2:1,borderColor:selected?ink:colors.border,backgroundColor:selected?(soft?colors.accent:colors.accentSoft??colors.surface2):editorial?"transparent":colors.surface0,...(ledger?{flexGrow:1}: {})};
  }
  function choiceText(selected:boolean):TextStyle {return {fontSize:13,fontWeight:selected?"700":"500",color:selected&&soft?colors.accentForeground:selected?ink:colors.foreground};}
  return {field,label,input,choice,choiceText,
    options:{flexDirection:"row",flexWrap:"wrap",gap:ledger?0:8,...(ledger?{padding:8}: {})} as ViewStyle,
    button:{borderRadius:soft?24:radius,minHeight:44,paddingHorizontal:editorial?0:20,...(editorial?{backgroundColor:"transparent",borderWidth:0,borderBottomWidth:2,borderColor:ink}:ledger?{backgroundColor:colors.foreground,borderColor:colors.foreground}: {})} as ViewStyle,
    buttonText:{...(editorial?{color:ink,letterSpacing:1,textTransform:"uppercase"}:ledger?{color:colors.surface0}: {})} as TextStyle,
  };
}

export function tabStyle(colors: Colors) {
  // Never use a bottom-only rule on a rounded tab or tab list.
  const list: ViewStyle = {flexDirection:"row", alignItems:"center", gap:2};
  const item: ViewStyle = {minHeight:44, paddingHorizontal:16, justifyContent:"center", alignItems:"center"};
  const selected: ViewStyle = {};
  let selectedText = colors.foreground;
  switch (colors.styleId) {
    case "fieldwork": {
      const fill = colors.highlight ?? colors.accent;
      list.backgroundColor = colors.surface2;
      list.borderRadius = 10;
      list.padding = 3;
      item.borderRadius = 7;
      item.minWidth = 96;
      selected.backgroundColor = fill;
      selectedText = contrastForeground(fill);
      break;
    }
    case "ledger":
      list.backgroundColor = colors.surface2;
      list.gap = 0;
      selected.backgroundColor = colors.foreground;
      selectedText = colors.surface0;
      break;
    case "editorial":
      list.borderBottomWidth = 1;
      list.borderBottomColor = colors.border;
      item.borderBottomWidth = 2;
      item.borderBottomColor = "transparent";
      selected.borderBottomColor = colors.accentInk ?? seriesColor(colors,0);
      selectedText = selected.borderBottomColor;
      break;
    case "soft":
      list.backgroundColor = colors.surface2;
      list.borderRadius = 26;
      list.padding = 4;
      item.borderRadius = 22;
      selected.backgroundColor = colors.surface0;
      selectedText = colors.accentInk ?? seriesColor(colors,0);
      break;
    default:
      item.borderRadius = 6;
      selected.backgroundColor = colors.surface2;
  }
  return {list, item, selected, selectedText};
}
