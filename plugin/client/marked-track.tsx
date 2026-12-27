import {useContext, useState} from "react";
import {Platform, Pressable, Text, View} from "react-native";
import {decimalResult} from "../shared/decimal";
import {displayValue} from "../shared/number-format";
import {plainText} from "../shared/markdown";
import type {MarkTrack, Measurements} from "../shared/scene";
import {amount, position, Ruler} from "./axis";
import {body, caption, controlRadius, numeric, row, seriesColor, sizeStep} from "./design";
import {DragArea,pickKeys} from "./drag-area";
import {contrastForeground} from "./palette";
import type {EditorProps} from "./placement-edit";
import {controlBoxFor, Title} from "./presentation";
import {estimateTextWidth} from "./responsive";
import {SceneContext} from "./scene";

const pigments={red:"#d6464c",blue:"#206fcb",green:"#078567",orange:"#cf641d",purple:"#8651ca"};

export function MarkedTrack({component,context,digits}:EditorProps & {digits?:number}) {
  const {colors,ko}=context;
  const {min,max,mark:{marks,unit="",inside,compare},measured:{rows,guide}}=component.props as MarkTrack & {measured:Measurements};
  const scene=useContext(SceneContext);
  const [available,setAvailable]=useState(0);
  const target=Math.max(controlBoxFor(colors).minHeight,sizeStep(colors,36,40,44));
  const gutter=Math.min(Math.floor(available/5),scene ? Math.ceil(target*(marks.some(m=>m.drag==="both")?0.8:0.5)) : 6);
  const width=available-2*gutter;
  const scale={min,max,width,unit,colors};
  const x=(n:number)=>gutter+position(scale,n);
  const range=(a:number,b:number)=>displayValue(a)+"–"+amount(b,unit);
  const ink=(index:number)=>marks[index].color?pigments[marks[index].color!]:seriesColor(colors,index);
  const color=colors.accentInk??colors.accent;
  const corner=Math.min(10,controlRadius(colors));
  const guideInk=guide?.gap===0?color:colors.foreground;
  const line=[row,{flexWrap:"nowrap" as const,justifyContent:"space-between" as const,gap:6}];

  // Keep the label column the same width throughout an edit. If the two
  // columns cannot fit, stack them before the user takes hold of the mark.
  const font=body(colors).fontSize!, cell=Math.ceil(font*.68);
  const extra=unit ? Math.ceil((estimateTextWidth(unit)+7)*font/13) : 0;
  const count=(value:unknown)=>typeof value==="number"?displayValue(value).length:digits??0;
  const pair=(2*(digits??0)+1)*cell+extra;
  const prefix=compare && marks.length>2 ? compare.map(i=>plainText(marks[i-1].label)).join(" / ") : "";
  const stackGuide=!!digits && available<pair+digits*cell+extra+70+estimateTextWidth(prefix);
  const stackSpill=!!digits && available<2*(digits*cell+extra+72);
  const stacked={gap:1,alignItems:"stretch" as const};

  function lane({from,to,at,left,right}:Measurements["rows"][number],index:number) {
    const mark=marks[index];
    const label=plainText(mark.label);
    const point="at" in mark;
    const targets=scene?.targets.filter(t=>t.track===component.id && t.index===index)??[];
    const pick=scene?.events?.pick(mark.id);
    const movable=targets.some(t=>t.grip.part==="move");
    const start=x(from),end=x(to),length=end-start;
    const hue=ink(index),contrast=contrastForeground(hue);
    const size=targets.length || pick ? target : Math.ceil(target*0.6);
    const height=point?0:targets.length?sizeStep(colors,18,22,26):sizeStep(colors,11,14,18);
    const bounds=point?amount(from,unit):range(from,to);
    const radius="radius" in mark?decimalResult(["-",to,at!]):undefined;
    const chars=point?count(mark.at):"from" in mark?count(mark.from)+1+count(mark.to):2*(digits??0)+1;
    const boundsWidth=digits ? chars*cell+extra : 0;
    const centerWidth="radius" in mark && digits ? (count(mark.center)+count(mark.radius)+3)*cell : 0;
    const labelWidth=22+Math.min(135,estimateTextWidth(label)*font/13);
    const separate=!!digits && boundsWidth+centerWidth+labelWidth>available;
    const splitBounds=!point && boundsWidth>available;
    const duration=amount(decimalResult(["-",to,from]),unit);
    const moveText="↔ "+duration;
    // Preserve the true scale even for a one-step span. Give each handle a
    // separate hit area and leave room to move the body between them.
    const split=Math.max(gutter,Math.min(available-gutter,(start+end)/2));
    const hasStart=targets.some(t=>t.grip.part==="start"),hasEnd=targets.some(t=>t.grip.part==="end");
    const minimum=Math.min(24,Math.floor(available/3));
    const room=movable ? Math.min(target/2,Math.max(minimum/2,length/2-12)) : 0;
    const boundary=Math.max(minimum+room,Math.min(available-minimum-room,split));
    const bodyLeft=hasStart?Math.min(start+target/2,hasEnd?boundary-room:available):Math.min(start,split-target/2);
    const bodyRight=hasEnd?Math.max(end-target/2,hasStart?boundary+room:0):Math.max(end,split+target/2);
    const hitArea={position:"absolute",left:Math.min(start,split-target/2),width:Math.max(length,target),height:size} as const;
    return <View key={index} testID={"iui-mark-"+(index+1)}>
      <View style={separate?stacked:line}>
        <View style={[row,{flex:separate?undefined:1,gap:6,flexWrap:separate && centerWidth+48>available?"wrap":"nowrap"}]}>
          <View style={{backgroundColor:hue,width:9,height:9,borderRadius:Math.min(5,corner)}}/>
          <Text style={[body(colors),{flexShrink:1,fontWeight:"600"}]}>{label}</Text>
          {radius!==undefined&&<Text style={[caption(colors),numeric,centerWidth?{width:Math.min(available,centerWidth)}:null]}>
            {displayValue(at!)} ± {displayValue(radius)}
          </Text>}
        </View>
        <Text testID={"iui-mark-range-"+(index+1)} style={[body(colors),numeric,{fontWeight:"600",textAlign:"right"},
          boundsWidth?{width:separate?"100%":boundsWidth}:null]}>
          {splitBounds?displayValue(from)+"–\n"+amount(to,unit):bounds}
        </Text>
      </View>
      <View style={{height:size,justifyContent:"center"}}>
        <View pointerEvents="none" style={{height:Math.max(4,height),left:gutter,width,backgroundColor:colors.surface2,borderRadius:corner}}/>
        {!point&&<View pointerEvents="none" testID={"iui-mark-bar-"+(index+1)}
          style={{position:"absolute",left:start,width:length,height,justifyContent:"center",alignItems:"center",overflow:"hidden",
            backgroundColor:hue,borderRadius:Math.min(corner,height/2),opacity:targets.length?1:0.75}}>
          {movable && at===null && length>46 &&
            <Text style={[caption(colors),numeric,{color:contrast,fontWeight:"700"}]} numberOfLines={1}>
              {length>moveText.length*9+32?moveText:"↔"}
            </Text>}
          {inside && [left,right].map((value,i)=>{
            if(!value)return null;
            const spill=Math.min(length,value/(max-min)*width);
            return <View key={i} testID={i?"iui-outside-right":"iui-outside-left"}
              style={{position:"absolute",top:0,height,width:spill,left:i?length-spill:0,overflow:"hidden"}}>
              {Array.from({length:Math.ceil((spill+height)/6)},(_,j)=><View key={j}
                style={{position:"absolute",left:j*6-height/2,top:-height/2,height:height*2,width:2,
                  backgroundColor:contrast,opacity:0.7,transform:[{rotate:"30deg"}]}}/>)}
            </View>;
          })}
        </View>}
        {inside?.map(limit=><View key={limit} pointerEvents="none"
          style={{position:"absolute",left:x(limit)-0.5,height:height+8,width:1,backgroundColor:colors.foreground,opacity:0.75}}/>)}
        {at!==null&&<View pointerEvents="none" testID={"iui-mark-point-"+(index+1)}
          style={{position:"absolute",left:x(at)-(point?8:5),width:point?16:10,height:point?16:10,borderRadius:10,
            backgroundColor:point?hue:contrast,borderWidth:2,borderColor:point?colors.surface0:hue}}/>}
        {pick && !movable && width>0 && (Platform.OS==="web" ?
          <div role="button" aria-label={label} aria-disabled={scene?.disabled} tabIndex={scene?.disabled?-1:0}
            style={{...hitArea,cursor:scene?.disabled?undefined:"pointer"}} {...pickKeys(pick,scene?.disabled)}
            onClick={scene?.disabled?undefined:pick}/> :
          <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={scene?.disabled} onPress={pick} style={hitArea}/>)}
        {/* A zero-width handle can take focus before the first layout and lose a key press. */}
        {scene && width>0 && targets.map(t=>{
          const {part}=t.grip;
          const move=part==="move",leading=part==="start";
          const hit=move?bodyLeft:leading?Math.max(0,bodyLeft-target):bodyRight;
          const w=move?bodyRight-bodyLeft:leading?bodyLeft-hit:Math.min(target,available-hit);
          const center=leading?start:end;
          const selected=scene.active===t || radius!==undefined && !move && scene.active && targets.includes(scene.active) && scene.active.grip.part!=="move";
          const name="radius" in mark && !move && !scene.events ? t.name+" "+(leading?ko?"왼쪽":"Left":ko?"오른쪽":"Right") : t.name;
          const step=(n:number)=>{scene.focus(t.id);scene.update(t.motion.adjust(n),true,t);};
          // The user can grab the painted keyboard preview before dropping it.
          const painted=move?at??from:leading?from:to;
          const offset=(painted-t.motion.value.now)/(max-min);
          const drag=(dx:number)=>t.motion.at(offset+dx/width);
          let previous=0;
          return <DragArea relative key={part} disabled={scene.disabled}
            testID={"iui-mark-"+part+"-"+(index+1)} cursor={move||scene.events?"grab":"ew-resize"}
            pickLabel={move && pick?label:undefined}
            accessibilityRole="adjustable" accessibilityLabel={name}
            accessibilityValue={{...t.motion.value,text:move?bounds:amount(t.motion.value.now,unit)}}
            accessibilityActions={[{name:"increment"},{name:"decrement"}]}
            onAccessibilityAction={event=>{
              if (event.nativeEvent.actionName==="increment")step(1);
              if (event.nativeEvent.actionName==="decrement")step(-1);
            }}
            onKeyDown={event=>{
              if(event.key==="ArrowLeft"||event.key==="ArrowDown")step(-1);
              else if(event.key==="ArrowRight"||event.key==="ArrowUp")step(1);
              else if(event.key==="Home"||event.key==="End")step(event.key==="End"?Infinity:-Infinity);
              else if(event.key==="Escape")scene.reset();
              else if(event.key==="Enter"||event.key===" ")scene.focus(t.id);
              else return;
              event.preventDefault();
            }}
            style={{position:"absolute",left:hit,width:Math.max(0,w),height:size}}
            {...scene.events?.handle(t)}
            onStart={()=>{previous=0;scene.start(t.id);}}
            onPreview={p=>{if(scene.update(drag(p.x),false,t))previous=p.x;}}
            onCommit={p=>{if(!scene.update(drag(p.x),true,t) && !scene.events)scene.update(drag(previous),true,t);}}
            onCancel={scene.cancel}>
            {move ? point&&<View style={{alignSelf:"center",width:26,height:26,borderRadius:14,borderWidth:2,borderColor:hue}}/> :
              <View style={{position:"absolute",left:Math.max(0,Math.min(w-14,center-hit-7)),
                borderWidth:2,borderColor:hue,width:14,height:height+8,borderRadius:Math.min(6,corner),
                backgroundColor:selected?hue:colors.surface0,alignItems:"center",justifyContent:"center"}}>
                <View style={{height:12,width:4,borderLeftWidth:1,borderRightWidth:1,borderColor:selected?contrast:hue}}/>
              </View>}
          </DragArea>;
        })}
      </View>
      {inside && !point && <View testID={"iui-spill-"+(index+1)} style={stackSpill?stacked:line}>
        <Text style={[caption(colors),numeric,left>0&&{color:colors.foreground,fontWeight:"600"}]}>{ko?"왼쪽 유출 ":"Past left "}{amount(left,unit)}</Text>
        <Text style={[caption(colors),numeric,right>0&&{color:colors.foreground,fontWeight:"600"}]}>{ko?"오른쪽 유출 ":"Past right "}{amount(right,unit)}</Text>
      </View>}
    </View>;
  }

  return <View testID="iui-marks" onLayout={e=>setAvailable(e.nativeEvent.layout.width)} style={{gap:sizeStep(colors,5,7,10)}}>
    <Title colors={colors} value={component.props.title} choices={component.props.titleChoices} trailing={context.trailingAction}/>
    {guide&&compare&&<View testID="iui-measurement" style={stackGuide?stacked:line}>
      {stackGuide&&!!prefix&&<Text style={caption(colors)}>{prefix}</Text>}
      <Text style={[body(colors),numeric,{fontWeight:"700",flexShrink:1}]}>
        {!stackGuide&&prefix?prefix+"  ":""}
        {guide.gap===0?(ko?"맞닿음":"Touch"):guide.gap<0?(ko?"겹침":"Overlap"):(ko?"간격":"Gap")}
        {guide.gap!==0?"  "+amount(Math.abs(guide.gap),unit):""}
      </Text>
      <Text style={[body(colors),numeric,stackGuide?{textAlign:"right"}:null]}>
        {digits&&pair>available ? displayValue(guide.from)+"–\n"+amount(guide.to,unit) :
          guide.gap===0?amount(guide.from,unit):range(guide.from,guide.to)}
      </Text>
    </View>}
    <View style={{marginHorizontal:gutter}}><Ruler scale={scale}/></View>
    {guide&&compare&&<View testID="iui-comparison" style={{height:25,marginTop:-6}}>
      {inside&&<View style={{position:"absolute",left:x(inside[0])-1,width:x(inside[1])-x(inside[0])+2,top:0,height:24,
        borderLeftWidth:1,borderRightWidth:1,borderColor:colors.foregroundMuted,backgroundColor:colors.surface2}}/>}
      {compare.map((n,i)=>{
        const {from,to}=rows[n-1];
        return <View key={n} style={{position:"absolute",left:x(from),top:5+i*7,width:x(to)-x(from),height:7,backgroundColor:ink(n-1)}}/>;
      })}
      <View testID="iui-relationship" style={{position:"absolute",left:x(guide.from),width:Math.max(2,x(guide.to)-x(guide.from)),
        top:2,height:20,borderLeftWidth:1,borderRightWidth:1,borderColor:guideInk,borderBottomWidth:2,
        borderStyle:guide.gap>0?"dashed":"solid"}}>
        {guide.gap<0&&<View style={{flex:1,borderTopWidth:2,borderColor:guideInk}}/>}
      </View>
    </View>}
    {inside&&<Text style={[caption(colors),numeric,{textAlign:"center"}]}>{ko?"기준 구간 ":"Inside "}{range(...inside)}</Text>}
    {rows.map(lane)}
  </View>;
}
