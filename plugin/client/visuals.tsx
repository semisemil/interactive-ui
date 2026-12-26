import {samePresentation} from "./display-cache";
import { plainText } from "../shared/markdown";
import { DisplayText, reserveHeight } from "./display-text";
import type { SceneSize } from "./scene-size";
import { memo, useState } from "react";
import { View, type LayoutChangeEvent } from "react-native";
import type { RenderNode } from "../shared/answer-tree";
import {
  isDesktop, desktopPanel, hasMaterial, metricFinish, body, border, caption,
  cardRadius, displayNumber, displayValue, heading, inset, numeric, row,
  toneColor, sizeSpace, sizeStep, sizedStyle, type Colors,
} from "./design";
import { rgbToHex } from "./palette";
import { metricText } from "./component-values";
import { useMobileLayout } from "./presentation";
import { estimateTextWidth } from "./responsive";

function Visual({ component, colors, size }: { component: RenderNode; colors: Colors; size?:SceneSize }) {
  const digits=size?.characters;
  const mobile=useMobileLayout();
  const p=component.props;
  const studio=colors.styleId==="studio";
  const pad=(n:number)=>sizeSpace(colors,n);
  const [available,setAvailable]=useState(0);
  const title=<DisplayText selectable style={heading(colors)}>{displayValue(p.title)}</DisplayText>;
  switch(component.tag) {
    case "swatch": {
      const [r,g,b]=p.rgb as number[];
      const hex=rgbToHex({r,g,b});
      const rgb=<DisplayText selectable style={[caption(colors),numeric]}>RGB {r}, {g}, {b}</DisplayText>;
      return <View style={[row,{gap:pad(12)}]}>
        <View testID="iui-swatch" accessibilityRole="image" accessibilityLabel={hex}
          style={{...border(colors),backgroundColor:hex,width:pad(84),height:pad(72)}}/>
        <View style={{flex:1,gap:3}}>
          {!!p.title&&title}
          <DisplayText selectable style={[heading(colors),numeric]}>{hex}</DisplayText>
          {size ? reserveHeight(rgb,size.samples.map(sample=><DisplayText style={[caption(colors),numeric]}>{sample}</DisplayText>)) : rgb}
        </View>
      </View>;
    }
    case "metric": {
      const measure = (event: LayoutChangeEvent) => setAvailable(event.nativeEvent.layout.width);
      const ledger=colors.styleId==="ledger", soft=colors.styleId==="soft", editorial=colors.styleId==="editorial";
      const field=colors.styleId==="fieldwork";
      const tone=p.tone && p.tone!=="neutral" ? toneColor(colors,p.tone) : undefined;
      const wide=available>230;
      const label=<DisplayText selectable style={[caption(colors),{fontWeight:"600",flexShrink:1},field||soft||ledger?{color:colors.foreground}:undefined]}>{displayValue(p.title)}</DisplayText>;
      const {amount,detail,suffix}=metricText(p);
      const desktop=isDesktop(colors);
      const insetX=desktop ? (available<140?3:7) : (available<110?5:available<150?7:10);
      const sizing=digits && typeof p.value==="number" ? digits : 0;
      const suffixWidth=suffix?estimateTextWidth(detail)+8:0;
      const stackLedger=ledger && !!sizing && available*.55<sizing*.67*pad(14)+suffixWidth;
      const textStyle={...displayNumber(colors),...(!ledger?sizedStyle(colors,{fontSize:wide?25:20,lineHeight:wide?32:26}):{})};
      if(sizing && available){
        const room=(ledger&&!stackLedger?available*.55:available-2*pad(insetX)-2)-suffixWidth;
        textStyle.fontSize=Math.min(textStyle.fontSize!,Math.max(pad(14),Math.floor(room/(sizing*.67))));
      }
      const numberText=<DisplayText selectable style={[textStyle,{flexShrink:1},sizing?{minWidth:0}:null,tone&&!studio?{color:tone}:undefined]}>{amount}</DisplayText>;
      const note=detail&&!suffix?<DisplayText selectable style={caption(colors)}>{detail}</DisplayText>:null;
      const value=suffix?<View style={{flexDirection:"row",alignItems:"baseline",gap:detail.length===1?2:4,maxWidth:"100%"}}>
        {numberText}<DisplayText selectable style={caption(colors)}>{detail}</DisplayText>
      </View>:numberText;
      const centered=soft||colors.styleId==="glass";
      const width=sizing?estimateTextWidth("0".repeat(sizing)):estimateTextWidth(amount);
      const fitted=(estimateTextWidth(plainText(String(p.title)))+width*1.9+estimateTextWidth(detail)+36)*sizeStep(colors,.95,1,1.2);
      const inlineWidth=sizing?fitted:Math.min(sizeStep(colors,174,desktop?184:190,222),fitted);
      const content=available>=116&&available>=inlineWidth&&!note?<View style={[row,{justifyContent:centered?"center":"flex-start",columnGap:wide?12:6,rowGap:0}]}>
        {label}{value}
      </View>:<>{label}{value}{note}</>;
      const compact={flexGrow:1,paddingVertical:pad(7),paddingHorizontal:pad(insetX),gap:pad(2)};
      if(desktop)return <View onLayout={measure} style={{...desktopPanel(colors,"well"),...compact}}>
        {content}
      </View>;
      if(hasMaterial(colors)) {
        return <View onLayout={measure} style={{...metricFinish(colors,tone),...compact,
          borderRadius:cardRadius(colors),alignItems:centered?"center":"stretch"}}>
          {content}
        </View>;
      }
      if(studio)return <View onLayout={measure} style={{...inset(colors),...compact}}>
        <View style={[row,{flexWrap:"nowrap"}]}>
          {tone?<View style={{width:6,height:6,borderRadius:3,backgroundColor:tone}}/>:null}
          <View style={{flex:1}}>{label}</View>
        </View>
        <View style={[row,{alignItems:"baseline",justifyContent:"space-between"}]}>{value}{note}</View>
      </View>;
      if(stackLedger)return <View onLayout={measure} style={{paddingVertical:pad(9),gap:2}}>
        {label}<View style={{alignItems:"flex-end"}}>{value}</View>{note}
      </View>;
      if(ledger)return <View onLayout={measure} style={[row,{paddingVertical:pad(9),justifyContent:"space-between",flexWrap:"nowrap"}]}>
        <View style={[row,{flex:1,columnGap:10,rowGap:2}]}>
          <View style={{flexGrow:1,flexBasis:104}}>{label}</View>
          {note?<View style={{flexGrow:1,flexBasis:126}}>{note}</View>:null}
        </View>
        <View style={{minWidth:72,alignItems:"flex-end",maxWidth:"55%"}}>{value}</View>
      </View>;
      if(editorial)return <View onLayout={measure} style={{gap:4,borderTopWidth:1,borderTopColor:colors.border,paddingTop:pad(8)}}>
        {value}<DisplayText selectable style={[body(colors),{fontWeight:"700"}]}>{displayValue(p.title)}</DisplayText>{note}
      </View>;
      return <View onLayout={measure} style={[field||soft||mobile?compact:{gap:2},field?{borderRadius:10,backgroundColor:colors.surface0,borderWidth:1,borderColor:colors.border}:
        soft?{borderRadius:12,backgroundColor:tone?colors.primarySoft:colors.secondarySoft,alignItems:"center"}:undefined]}>
        {content}
      </View>;
    }
    default:return null;
  }
}

const MemoVisual=memo(Visual,samePresentation);
export {MemoVisual as Visual};
