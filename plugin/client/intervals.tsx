import {useState} from "react";
import {Text,View} from "react-native";
import {displayValue} from "../shared/number-format";
import {plainText} from "../shared/markdown";
import {adjustSpan,separation,spanMotion,type Span,type SpanPart} from "../shared/placement";
import {amount,Lane,position,Ruler} from "./axis";
import {body,caption,numeric,row,seriesColor,sizeStep} from "./design";
import {DragArea} from "./drag-area";
import {usePlacement,type EditorProps} from "./placement-edit";
import {Action,controlBoxFor,Title} from "./presentation";
import {estimateTextWidth} from "./responsive";

type Selection = {id:string;part:SpanPart;spans:Span[]};

export function Intervals({component,context}:EditorProps) {
  const {colors,ko}=context, {props}=component;
  const {selection,choose,disabled,actions}=usePlacement<Selection>({component,context});
  const [available,setAvailable]=useState(0);
  const [pair,setPair]=useState<[string,string]>();
  const min=Number(props.min),max=Number(props.max);
  const {step,unit=""}=props.mark as {step:number;unit?:string};
  const target=Math.max(32,controlBoxFor(colors).minHeight);
  const gutter=Math.min(Math.round(target*0.75),Math.floor(available/5));
  const width=available-2*gutter;
  const scale={colors,min,max,width,unit};
  const original=props.spans as Span[],next=selection?.spans??original;
  const a=next.find(span=>span[0]===(selection?.id??pair?.[0]))??next[0];
  const others=next.filter(span=>span!==a);
  const b=others.find(span=>span[0]===pair?.[1])??others[0];
  const guide=b&&separation(a,b);
  const range=([,,start,end]:Span)=>displayValue(start)+"–"+amount(end,unit);
  const names=[["start",ko?"시작":"Start"],["move",ko?"이동":"Move"],["end",ko?"끝":"End"]] as const;
  const controls=Math.max(target,sizeStep(colors,32,36,42));
  const compare=next.length>2;
  const indexed=compare&&next.reduce((w,span)=>w+estimateTextWidth(plainText(span[1]))+34,58)>available;
  const name=(span:Span)=>indexed?"#"+(next.indexOf(span)+1):span[1];
  const changed=(span:Span,i:number)=>span[2]!==original[i][2]||span[3]!==original[i][3];

  function select(span:Span,part:SpanPart){
    if(b&&a[0]!==span[0])setPair([span[0],a[0]]);
    choose({id:span[0],part,spans:next.map(item=>item[0]===span[0]?span:item)});
  }

  function handles(span:Span,index:number){
    const [id,label,from,to]=span,left=gutter+position(scale,from),right=gutter+position(scale,to);
    // Keep the middle third draggable even on one-tick clips. Grow the trim
    // targets outwards, never past the real endpoints into the middle.
    const length=right-left,inset=Math.min(target/2,length/3);
    const start=left+inset,end=right-inset;
    const ink=selection?.id===id?colors.accentInk??colors.accent:seriesColor(colors,index);
    return names.map(([part,action])=>{
      const move=part==="move",leading=part==="start";
      const x=move?(left+right-Math.max(length,target))/2:leading?Math.max(0,start-target):end;
      const size=move?Math.max(length,target):leading?start-x:Math.min(target,available-end);
      const grip=leading?left-x:right-x;
      const offset=Math.min(5,inset-6);
      const active=selection?.id===id&&selection.part===part;
      const operation=move?(ko?"전체 이동":"Move clip"):ko?action+" 조절":"Trim "+action.toLowerCase();
      const motion=spanMotion(span,part,min,max,step);
      const shift=(delta:number)=>{
        const edited=adjustSpan(span,part,delta,min,max);
        if(edited)select(edited,part);
      };
      let last=span;
      const update=({x:dx}:{x:number})=>{
        const edited=motion.at(dx/width);
        if(last[2]===edited[2]&&last[3]===edited[3])return;
        last=edited;
        select(edited,part);
      };
      return <DragArea key={part} relative disabled={disabled||context.hidden||!width}
        testID={move?"iui-block-"+id:"iui-"+part+"-"+id} cursor={move?"grab":"ew-resize"}
        style={{position:"absolute",top:0,bottom:0,left:x,width:size,zIndex:move?0:1}}
        accessibilityRole="adjustable" accessibilityLabel={plainText(label)+" "+operation}
        accessibilityValue={{...motion.value,text:move?range(span):amount(motion.value.now,unit)}}
        accessibilityActions={[{name:"increment"},{name:"decrement"}]}
        onAccessibilityAction={event=>{
          if(event.nativeEvent.actionName==="increment")shift(step);
          if(event.nativeEvent.actionName==="decrement")shift(-step);
        }}
        onKeyDown={event=>{
          if(event.key==="ArrowLeft"||event.key==="ArrowRight")shift(event.key==="ArrowLeft"?-step:step);
          else if(event.key==="Enter"||event.key===" ")select(span,part);
          else if(event.key==="Escape")choose();
          else return;
          event.preventDefault();
        }}
        onStart={()=>select(span,part)} onPreview={update} onCommit={update}
        onCancel={()=>{setPair(pair);choose(selection);}}>
        {!move&&size>=8&&<View style={{position:"absolute",left:grip+(leading?offset:-6-offset),
          width:6,height:active?28:18,borderLeftWidth:2,borderRightWidth:2,borderColor:ink}}/>}
      </DragArea>;
    });
  }

  return <View testID="iui-intervals" style={{gap:8}} onLayout={e=>setAvailable(e.nativeEvent.layout.width)}>
    <Title colors={colors} value={props.title} choices={props.titleChoices} trailing={context.trailingAction}/>
    <View style={{marginHorizontal:gutter}}><Ruler scale={scale}/></View>
    {next.map((span,index)=>{
      const [id,label,from,to]=span, active=selection?.id===id, before=original[index];
      const previous=changed(span,index)?[[before[2],before[3]] as [number,number]]:undefined;
      const heading=indexed?name(span)+"  "+label:label;
      // Make room for both ranges and the selection check before the grab.
      const header=estimateTextWidth(plainText(heading)+range(before)+" → "+range(before))+74;
      const stacked=header*sizeStep(colors,0.95,1,1.15)>available;
      const pad=active?9:18;
      return <View key={id} style={{gap:4}}>
        <View style={stacked?{alignItems:"flex-start",gap:4}:[row,{gap:6,justifyContent:"space-between"}]}>
          <Action colors={colors} chip label={heading} accessibilityLabel={label}
            style={stacked?{paddingLeft:pad,paddingRight:pad}:undefined} textStyle={{fontWeight:"600"}}
            selected={active} disabled={disabled}
            onPress={()=>active&&!next.some(changed)?choose():select(span,"move")}/>
          <Text testID={"iui-endpoints-"+id} style={[body(colors),numeric,{flexShrink:1}]}>
            {previous?range(before)+" → ":""}{range(span)}
          </Text>
        </View>
        <View>
          <View style={{marginHorizontal:gutter}}>
            <Lane scale={scale} blocks={[{id,label,from,to,index,active,disabled}]}
              guide={span===a||span===b?guide:undefined} previous={previous}/>
          </View>
          {width>0&&handles(span,index)}
        </View>
      </View>;
    })}
    {compare&&<View style={[row,{gap:4}]}>
      <Text style={[caption(colors),{flexShrink:1}]}>{plainText(name(a))+(ko?" 비교":" vs")}</Text>
      {others.map(span=><Action key={span[0]} chip colors={colors} label={name(span)} accessibilityLabel={span[1]}
        style={indexed?{width:54,paddingLeft:2,paddingRight:2,gap:2}:undefined} selected={span===b} disabled={disabled}
        onPress={()=>setPair([a[0],span[0]])}/>)}
    </View>}
    {actions(<View testID="iui-separation" style={[row,{columnGap:6,rowGap:0,minHeight:controls+4,flex:1,alignContent:"center"}]}>
      {guide&&<>
        <Text style={[body(colors),numeric,{fontWeight:"700",color:guide.gap<0?colors.statusDanger:colors.foreground}]}>
          {guide.gap===0?(ko?"맞닿음":"Touching"):(guide.gap<0?(ko?"겹침 ":"Overlap "):(ko?"공백 ":"Gap "))+amount(Math.abs(guide.gap),unit)}
        </Text>
        <Text style={[caption(colors),numeric]}>{guide.gap===0?amount(guide.to,unit):displayValue(guide.from)+"–"+amount(guide.to,unit)}</Text>
      </>}
    </View>,next,<View style={[row,{gap:4,minHeight:controls,maxWidth:440}]}>
      {selection?<>{names.map(([part,label])=><Action chip key={part} colors={colors} label={label}
        style={{flex:1,paddingLeft:2,paddingRight:2,paddingVertical:3,gap:2}} selected={selection.part===part}
        disabled={disabled} onPress={()=>choose({...selection,part})}/>)}
        {[-step,step].map(delta=>{
          const span=adjustSpan(a,selection.part,delta,min,max);
          const sign=delta<0?"−":"+",label=sign+amount(step,unit);
          return <Action key={delta} colors={colors} label={available/5<estimateTextWidth(label)+12?sign+displayValue(step):label} accessibilityLabel={label}
            style={{flex:1,paddingHorizontal:2,paddingVertical:3}} disabled={disabled||!span}
            onPress={()=>span&&select(span,selection.part)}/>;
        })}</>:<Text style={[caption(colors),{flexShrink:1}]}>{ko?"막대를 끌면 이동, 양끝을 끌면 길이 조절":"Drag a bar to move it or either end to resize."}</Text>}
    </View>)}
  </View>;
}
