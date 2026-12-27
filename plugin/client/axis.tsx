import {Fragment} from "react";
import {Text,View} from "react-native";
import {decimalResult} from "../shared/decimal";
import {displayValue} from "../shared/number-format";
import {plainText} from "../shared/markdown";
import {body,caption,controlRadius,numeric,row,seriesColor,sizeStep,type Colors} from "./design";
import {MotionPressable} from "./motion";
import {Action} from "./presentation";

export type Scale = {min:number;max:number;width:number;unit:string;colors:Colors};
type Block = {
  id:string;label:string;from:number;to:number;index:number;
  active?:boolean;target?:boolean;dim?:boolean;disabled?:boolean;
};

export function amount(value:number,unit:string) {
  return displayValue(value)+(unit?"\u00a0"+unit:"");
}

export function position(scale:Scale,value:number) {
  return (value-scale.min)/(scale.max-scale.min)*scale.width;
}

export function Ruler({scale,limit=scale.max}:{scale:Scale;limit?:number}) {
  const {min,colors,unit}=scale, width=position(scale,limit);
  const distance=decimalResult(["-",limit,min]);
  const count=Number.isInteger(distance)&&distance>1&&distance<=16?distance:4;
  const midpoint=decimalResult(["+",min,["/",distance,2]]);
  const style=[caption(colors),numeric,{fontSize:sizeStep(colors,11,12,14)}];
  const last=amount(limit,unit);
  return <View style={{height:sizeStep(colors,24,26,28)}} testID="iui-ruler">
    <View style={{width,flexDirection:"row",alignItems:"center",justifyContent:"space-between"}}>
      {width>88&&<Text style={style}>{displayValue(min)}</Text>}
      {width>205&&count%2===0&&String(midpoint).length<=8&&last.length<10&&
        <Text style={[style,{position:"absolute",left:width/2-40,width:80,textAlign:"center"}]}>{displayValue(midpoint)}</Text>}
      <Text style={[...style,{fontWeight:"700",color:colors.foreground,marginLeft:"auto"}]} numberOfLines={1}>{last}</Text>
    </View>
    <View style={{width,position:"absolute",bottom:0,left:0,height:8,borderBottomWidth:1,borderColor:colors.border}}>
      {Array.from({length:count+1},(_,i)=><View key={i} style={{position:"absolute",bottom:0,
        left:Math.max(0,width*i/count-1),height:i===0||i===count||i*2===count?7:4,width:1,backgroundColor:colors.foregroundMuted}}/>)}
    </View>
  </View>;
}

export function Lane({scale,blocks,pick,limit,guide,previous}:{
  scale:Scale; blocks:Block[]; pick?:(id:string)=>void; limit?:number;
  guide?:{from:number;to:number;gap:number}; previous?:[number,number][];
}) {
  const {colors,width,unit}=scale;
  const x=(value:number)=>position(scale,value);
  const height=limit===undefined?sizeStep(colors,40,44,48):sizeStep(colors,46,52,58);
  const font=sizeStep(colors,12,13,15);
  const corner=Math.min(6,controlRadius(colors));
  const end=blocks.at(-1)?.to;
  const over=limit!==undefined&&end!==undefined&&end>limit ? x(end)-x(limit) : 0;
  const ink=colors.accentInk??colors.accent;
  const hidden:Block[]=[];
  const label=(b:Block)=>plainText(b.label)+", "+displayValue(b.from)+"–"+amount(b.to,unit);
  return <View style={{gap:5}}>
    <View style={{height,backgroundColor:colors.surface0,borderRadius:corner}}>
      <View pointerEvents="none" style={{position:"absolute",top:0,height,left:0,width:limit===undefined?width:x(limit),
        backgroundColor:colors.surface2,borderRadius:corner}}/>
      {over>0&&<View pointerEvents="none" testID="iui-overflow" style={{position:"absolute",left:x(limit!),top:0,width:over,height,
        overflow:"hidden",borderBottomWidth:3,borderColor:colors.statusDanger}}>
        {Array.from({length:Math.ceil((over+height)/8)},(_,i)=><View key={i} style={{
          position:"absolute",left:i*8-height/2,top:-height/2,height:height*2,width:2,opacity:0.36,
          transform:[{rotate:"32deg"}],backgroundColor:colors.statusDanger}}/>)}
      </View>}
      {limit!==undefined&&<View pointerEvents="none" testID="iui-limit" style={{position:"absolute",
        left:Math.max(0,Math.min(width-2,x(limit)-1)),top:-3,height:height+6,width:2,backgroundColor:colors.foreground}}/>}
      {guide&&<View pointerEvents="none" testID="iui-interval-guide" style={{position:"absolute",left:x(guide.from),
        width:Math.max(2,x(guide.to)-x(guide.from)),top:-2,bottom:-2,
        borderColor:guide.gap<0?colors.statusDanger:colors.foreground,borderLeftWidth:1,borderRightWidth:1,
        borderBottomWidth:3,borderStyle:guide.gap>0?"dashed":"solid"}}>
        {guide.gap<0&&<View style={{flex:1,backgroundColor:colors.statusDanger,opacity:0.13}}/>}
      </View>}
      {blocks.map(b=>{
        const left=x(b.from), span=x(b.to)-left, color=seriesColor(colors,b.index);
        const name=plainText(b.label), duration=decimalResult(["-",b.to,b.from]);
        const length=limit===undefined?amount(duration,unit):displayValue(duration);
        const chars=Array.from(name).reduce((size,c)=>size+(c.charCodeAt(0)>255?1:0.62),0);
        const available=limit!==undefined&&b.from<limit&&limit<b.to ? x(limit)-left : span;
        // Keep fallback numbers and durations clear of the limit or interval guides.
        const cuts=guide?[x(guide.from)-left,x(guide.to)-left]:[available];
        let offset=0, room=0, start=0;
        for(const cut of [...cuts,span]){
          if(cut<=start||cut>span)continue;
          if(cut-start>room){offset=start;room=cut-start;}
          start=cut;
        }
        const compact=limit===undefined ? room<length.length*font*0.7+24 :
          span<44||available<Math.max(length.length*0.7,chars)*font+5;
        if(compact&&limit!==undefined)hidden.push(b);
        const style={position:"absolute",top:0,height,left,width:span,justifyContent:"center",alignItems:"center",
          paddingLeft:compact||guide?offset:0,paddingRight:Math.max(0,span-(compact||guide?offset+room:available)),opacity:b.dim?0.35:1,overflow:"hidden"} as const;
        const face=<>
          <View pointerEvents="none" style={{position:"absolute",inset:0,backgroundColor:color,opacity:b.active?0.26:0.11}}/>
          <View pointerEvents="none" style={{position:"absolute",inset:0,borderRadius:corner,borderTopWidth:3,
            borderWidth:b.active||b.target?2:1,borderColor:b.active?ink:b.target?colors.foreground:colors.surface0,
            borderTopColor:b.active?ink:color,borderStyle:b.target?"dashed":"solid"}}/>
          {limit===undefined?(!compact&&<Text style={[body(colors),numeric,{fontWeight:"600"}]}>{length}</Text>):compact?room>font*2&&<Text style={[caption(colors),numeric]}>#{b.index+1}</Text>:
            <Fragment>
              <Text numberOfLines={1} style={[body(colors),{fontWeight:b.active?"800":"600",fontSize:font,lineHeight:font+5}]}>{name}</Text>
              <Text numberOfLines={1} style={[caption(colors),numeric,{fontSize:font,lineHeight:font+4,color:colors.foreground}]}>{length}</Text>
            </Fragment>}
        </>;
        if(!pick)return <View key={b.id} style={style} pointerEvents="none">{face}</View>;
        return <MotionPressable key={b.id} testID={"iui-block-"+b.id} accessibilityRole="button"
          accessibilityLabel={label(b)} accessibilityState={{selected:!!b.active,disabled:b.disabled}}
          disabled={b.disabled} onPress={()=>pick(b.id)} style={style}>{face}</MotionPressable>;
      })}
      {previous?.map(([from,to],i)=><View key={i} pointerEvents="none" testID="iui-original" style={{position:"absolute",
        bottom:-5,height:3,left:x(from),width:Math.max(1,x(to)-x(from)),backgroundColor:colors.foregroundMuted}}/>)}
    </View>
    {pick&&hidden.length>0&&<View style={[row,{gap:4,paddingTop:3}]}>
      {hidden.map(b=><Action chip key={b.id} colors={colors} disabled={b.disabled} selected={b.active}
        label={"#"+(b.index+1)+"  "+plainText(b.label)+"  "+amount(decimalResult(["-",b.to,b.from]),unit)}
        accessibilityLabel={label(b)} onPress={()=>pick(b.id)}/>)}
    </View>}
  </View>;
}
