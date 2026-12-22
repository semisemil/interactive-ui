import {useLayoutEffect,useState} from "react";
import {Text,View} from "react-native";
import type {Cell} from "../shared/coordinates";
import {body,caption,numeric,row,sizeStep} from "./design";
import {DragArea} from "./drag-area";
import {usePlacement,type EditorProps} from "./placement-edit";
import {Action,Title} from "./presentation";
import {estimateTextWidth} from "./responsive";

export function GridWindow({component,context}:EditorProps) {
  const {colors,ko}=context, {props}=component;
  const rows=Number(props.rows),cols=Number(props.cols);
  const origin=props.value as Cell;
  const [preview,setPreview]=useState<Cell>();
  const [top,left]=preview??origin;
  const {window:[height,width],marks}=props.transforms as {window:Cell;marks:Cell[]};
  const {disabled,apply,actions}=usePlacement({component,context});
  const [available,setAvailable]=useState(0);
  const step=Math.max(1,Math.min(sizeStep(colors,26,30,36),Math.floor(available/(cols+1))));
  const right=left+width-1,bottom=top+height-1;
  const {dirty}=context;
  const moving=!!preview;
  useLayoutEffect(()=>{
    if(!moving)return;
    dirty(component.id,true);
    return ()=>dirty(component.id,false);
  },[moving,dirty,component.id]);
  function moved({x,y}:{x:number;y:number}):Cell {
    return [
      Math.max(1,Math.min(rows-height+1,origin[0]+Math.round(y/step))),
      Math.max(1,Math.min(cols-width+1,origin[1]+Math.round(x/step))),
    ];
  }
  const inside=([r,c]:Cell)=>r>=top&&r<=bottom&&c>=left&&c<=right;
  const ink=colors.accentInk??colors.accent;
  const directions=[
    ["←",ko?"왼쪽 한 칸":"One cell left",top,left-1,"ArrowLeft"],["↑",ko?"위로 한 칸":"One cell up",top-1,left,"ArrowUp"],
    ["↓",ko?"아래로 한 칸":"One cell down",top+1,left,"ArrowDown"],["→",ko?"오른쪽 한 칸":"One cell right",top,left+1,"ArrowRight"],
  ] as const;
  const allowed=(r:number,c:number)=>!disabled&&!moving&&r>=1&&c>=1&&r+height-1<=rows&&c+width-1<=cols;
  function nudge(key:string) {
    const direction=directions.find(d=>d[4]===key);
    if(!direction)return false;
    const [,,r,c]=direction;
    if(allowed(r,c))void apply([r,c]);
    return true;
  }
  const title=ko?left+"–"+right+"열  "+top+"–"+bottom+"행":"Columns "+left+"–"+right+"  Rows "+top+"–"+bottom;
  const label=[caption(colors),numeric,{width:step,height:step,fontSize:Math.max(10,Math.min(13,step*0.6)),lineHeight:step,textAlign:"center" as const}];
  const dot=Math.max(2,Math.round(step*0.52));
  const legend=ko?"고정점 (열, 행)":"Fixed (column, row)";
  const labelFor=([r,c]:Cell)=>"("+c+", "+r+")";
  // Regrouping long lists makes the chat jump by a line under the pointer.
  // Keep each mark in its own slot whenever the summary might wrap.
  const compact=estimateTextWidth(legend+"  "+(ko?"포함  제외  ":"In  Out  ")+marks.map(labelFor).join("  "))
    *sizeStep(colors,1,1.1,1.3)+12<=available;
  const slot=compact?undefined:sizeStep(colors,82,90,106);
  const groups=compact?[marks.filter(inside),marks.filter(p=>!inside(p))]:marks.map(p=>[p]);

  return <View testID="iui-grid-window" style={{gap:8}} onLayout={e=>setAvailable(e.nativeEvent.layout.width)}>
    <Title value={props.label} colors={colors} trailing={context.trailingAction}/>
    <View style={[row,{justifyContent:"space-between",gap:4}]}>
      <Text testID="iui-window-bounds" style={[body(colors),numeric,{fontWeight:"600"}]}>{title}</Text>
      <Text style={caption(colors)}>{ko?"창을 끌어 이동":"Drag the frame"}</Text>
    </View>
    <View style={{alignSelf:"flex-start"}}>
      <View style={{flexDirection:"row",paddingLeft:step}}>
        {Array.from({length:cols},(_,i)=><Text key={i} style={[label,i+1>=left&&i<right&&{fontWeight:"700",color:ink}]}>{i+1}</Text>)}
      </View>
      {Array.from({length:rows},(_,i)=><View key={i} style={{flexDirection:"row"}}>
        <Text style={[label,i+1>=top&&i<bottom&&{fontWeight:"700",color:ink}]}>{i+1}</Text>
        {Array.from({length:cols},(_,j)=><View key={j} style={{width:step,height:step,
          borderRightWidth:1,borderBottomWidth:1,borderTopWidth:i===0?1:0,borderLeftWidth:j===0?1:0,borderColor:colors.border,
          backgroundColor:inside([i+1,j+1])?colors.accentSoft??colors.surface2:colors.surface0}}/>)}
      </View>)}
      {marks.map(point=>{
        const [r,c]=point,active=inside(point),color=active?ink:colors.statusDanger;
        return <View key={String(point)} pointerEvents="none" testID={"iui-mark-"+r+"-"+c} accessible accessibilityRole="image"
          accessibilityLabel={legend+" "+labelFor(point)+(active?(ko?" 포함":" included"):(ko?" 제외":" excluded"))}
          style={{position:"absolute",top:step*r+(step-dot)/2,
          left:step*c+(step-dot)/2,width:dot,height:dot,borderRadius:dot,borderWidth:2,borderColor:color,
          backgroundColor:active?color:colors.surface0}}>
          {!active&&<View style={{position:"absolute",height:2,left:-2,right:-2,top:(dot-6)/2,transform:[{rotate:"-45deg"}],backgroundColor:color}}/>}
        </View>;
      })}
      <DragArea relative testID="iui-window" disabled={disabled||context.hidden}
        style={{position:"absolute",top:step*top,left:step*left,width:step*width,height:step*height}}
        cursor={moving?"grabbing":"grab"}
        accessibilityRole="adjustable" accessibilityLabel={ko?"창 이동":"Move frame"} accessibilityValue={{text:title}}
        accessibilityActions={directions.map(([,label,,,name])=>({name,label}))}
        onAccessibilityAction={event=>nudge(event.nativeEvent.actionName)}
        onKeyDown={event=>{if(nudge(event.key))event.preventDefault();}}
        onStart={()=>{context.anchor({componentId:component.id});setPreview(origin);}}
        onPreview={point=>{
          const next=moved(point);
          setPreview(value=>value&&value[0]===next[0]&&value[1]===next[1]?value:next);
        }}
        onCommit={async point=>{
          try{await apply(moved(point));}finally{setPreview(undefined);}
        }}
        onCancel={()=>setPreview(undefined)}>
        <View style={{position:"absolute",inset:0,borderWidth:moving?3:2,borderColor:ink}}>
          {step>=20&&step*width>=34&&<View style={{position:"absolute",alignSelf:"center",top:moving?-3:-2,width:26,height:6,
            borderRadius:4,backgroundColor:ink,flexDirection:"row",gap:3,alignItems:"center",justifyContent:"center"}}>
            {[0,1,2].map(i=><View key={i} style={{width:3,height:3,borderRadius:2,backgroundColor:colors.surface0}}/>)}
          </View>}
        </View>
      </DragArea>
    </View>
    {actions(<View style={[row,{gap:4}]}>
      {directions.map(([arrow,name,r,c])=><Action key={arrow} label={arrow} colors={colors} accessibilityLabel={name}
        disabled={!allowed(r,c)} onPress={()=>void apply([r,c])}/>)}
    </View>)}
    {marks.length>0&&<View style={[row,{rowGap:3}]}>
      <Text style={[caption(colors),{width:slot}]}>{legend}</Text>
      {groups.map(points=>{
        if(!points.length)return null;
        const active=inside(points[0]);
        return <Text key={String(points[0])} testID={active?"iui-inside":"iui-outside"} style={[caption(colors),numeric,
          {width:slot,color:active?ink:colors.statusDanger}]}>
          {active?(ko?"포함 ":"In "):(ko?"제외 ":"Out ")}{points.map(labelFor).join("  ")}
        </Text>;
      })}
    </View>}
  </View>;
}
