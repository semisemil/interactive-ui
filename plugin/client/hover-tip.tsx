import { DisplayText } from "./display-text";
import { MotionDisclosure } from "./motion";
import { body, border, type Colors } from "./design";

export function HoverTip({text,colors}:{text:string;colors:Colors}) {
  return <MotionDisclosure pointerEvents="none" role="tooltip" style={{...border(colors),maxWidth:"100%",paddingHorizontal:10,paddingVertical:7,
    backgroundColor:colors.surface2}}>
    <DisplayText numberOfLines={5} style={[body(colors),{fontSize:12,lineHeight:18,fontWeight:"600"}]}>{text}</DisplayText>
  </MotionDisclosure>;
}
