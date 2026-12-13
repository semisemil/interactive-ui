import { Text, View } from "react-native";
import { body, border, type Colors } from "./design";

export function HoverTip({text,colors}:{text:string;colors:Colors}) {
  return <View pointerEvents="none" role="tooltip" style={{...border(colors),maxWidth:"100%",paddingHorizontal:10,paddingVertical:7,
    backgroundColor:colors.foreground,borderColor:colors.foreground}}>
    <Text numberOfLines={5} style={[body(colors),{color:colors.surface0,fontSize:12,lineHeight:18,fontWeight:"600"}]}>{text}</Text>
  </View>;
}
