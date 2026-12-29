import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Platform, Text, View } from "react-native";
import type { RenderNode } from "../shared/answer-tree";
import type { Context } from "./surface-context";
import { answerColor } from "./answer-view";
import { caption, controlRadius, type Colors } from "./design";
import { DragArea } from "./drag-area";
import { circleHitBox, hitBox, MIN_HIT_TARGET, moveCircle, velocity } from "./image-layout";

export function paintColor(name:string,colors:Colors){
  switch(name){
    case "ink":return colors.foreground;
    case "muted":return colors.foregroundMuted;
    case "accent":return colors.accentInk??colors.accent;
    case "paper":return colors.surface0;
    case "red":return "#eb5353";
    case "blue":return "#3985ed";
    case "green":return "#14a67b";
    case "orange":return "#f69934";
    case "purple":return "#9672e5";
    default:return name;
  }
}

export function coordinate(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) && Math.abs(value) <= 1e6 ? value : null;
}
function content(node: RenderNode): string {
  return node.children.map(child => typeof child === "string" ? child : content(child)).join("");
}

type DrawingEvents = NonNullable<Context["events"]>;
type Size = {width:number; height:number};
type Box = NonNullable<ReturnType<typeof hitBox>>;
type Target = {
  key:string; label:string; box:Box; onClick:unknown;
  move?:{x:number; y:number; onDrag:unknown; onDrop:unknown};
};
type Overlay = { x:number; y:number } & (
  | {kind:"rect"; width:number; height:number; fill:string; stroke?:string}
  | {kind:"circle"; radius:number; fill:string}
  | {kind:"line"; x2:number; y2:number; stroke:string}
  | {kind:"label"; text:string; color:string}
);

// Both painters and the input layer use display units. Keep logical coordinates
// only for draggable handles, whose displacement is relative to the grab.
function projectOverlays(children:RenderNode["children"], colors:Colors, ko:boolean,
  logical:Size, {width,height}:Size) {
  const scaleX=width/logical.width, scaleY=height/logical.height;
  // A logical endpoint must land exactly on the edge, even when e.g.
  // 100 * (415 / 100) rounds outside a 415 px surface.
  const projectX=(x:number)=>x===logical.width ? width : x*scaleX;
  const projectY=(y:number)=>y===logical.height ? height : y*scaleY;
  const shapes:Overlay[]=[];
  const targets:Target[]=[];
  const color=(value:unknown,fallback:string)=>paintColor(answerColor(value,fallback),colors);
  let region=0;
  for(const [index,node] of children.entries()){
    if(typeof node==="string")continue;
    const p=node.props;
    const cx=coordinate(p.cx ?? p.x1 ?? p.x), cy=coordinate(p.cy ?? p.y1 ?? p.y);
    if(cx===null || cy===null)continue;
    const x=projectX(cx), y=projectY(cy);
    const key=String(p.key ?? p.id ?? index);
    const {onClick,onDrag,onDrop}=p;
    switch(node.tag){
      case "rect":{
        region++;
        const w=p.width*scaleX, h=p.height*scaleY;
        const stroke=p.stroke===undefined ? undefined : color(p.stroke,colors.accent);
        const fill=color(p.fill,stroke ? "transparent" : colors.accent);
        const box=onClick && hitBox(x,y,w,h,width,height);
        const label=p.label ?? (ko?"영역 ":"Region ")+region;
        shapes.push({kind:"rect",x,y,width:w,height:h,fill,stroke});
        if(box)targets.push({key,box,label,onClick});
        break;
      }
      case "circle":{
        const r=coordinate(p.r);
        if(r===null || r<0)break;
        const radius=r*Math.min(scaleX,scaleY);
        const box=(onClick || onDrag || onDrop) && circleHitBox(x,y,radius,width,height);
        const label=String(p.label ?? p.id ?? "Object");
        const move=onDrag || onDrop ? {x:cx,y:cy,onDrag,onDrop} : undefined;
        shapes.push({kind:"circle",x,y,radius,fill:color(p.fill,colors.accent)});
        if(box)targets.push({key,box,label,onClick,move});
        break;
      }
      case "line":{
        const a=coordinate(p.x2), b=coordinate(p.y2);
        if(a!==null && b!==null && (a!==cx || b!==cy))shapes.push({kind:"line",x,y,
          x2:projectX(a),y2:projectY(b),stroke:color(p.stroke,colors.foreground)});
        break;
      }
      case "label":
        shapes.push({kind:"label",x,y,text:content(node),color:color(p.color,colors.foreground)});
        break;
    }
  }
  return {shapes,targets,scaleX,scaleY};
}

function samePaint(a:Overlay,b:Overlay){
  if(a.x!==b.x || a.y!==b.y)return false;
  switch(a.kind){
    case "rect":return b.kind==="rect" && a.width===b.width && a.height===b.height && a.fill===b.fill && a.stroke===b.stroke;
    case "circle":return b.kind==="circle" && a.radius===b.radius && a.fill===b.fill;
    case "line":return b.kind==="line" && a.x2===b.x2 && a.y2===b.y2 && a.stroke===b.stroke;
    case "label":return b.kind==="label" && a.text===b.text && a.color===b.color;
  }
}

const strokeWidth=3;

function vector(shape:Overlay,id:string,fontSize:number){
  const {x,y}=shape;
  switch(shape.kind){
    case "rect":return <rect key={id} data-testid={id} x={x} y={y} width={shape.width} height={shape.height}
      fill={shape.fill} stroke={shape.stroke} strokeWidth={strokeWidth}/>;
    case "circle":return <circle key={id} data-testid={id} cx={x} cy={y} r={shape.radius} fill={shape.fill}/>;
    case "line":return <g key={id} data-testid={id}>
      <line x1={x} y1={y} x2={shape.x2} y2={shape.y2} stroke={shape.stroke} strokeWidth={strokeWidth} strokeLinecap="round"/>
    </g>;
    case "label":return <text key={id} data-testid={id} x={x} y={y} textAnchor="middle" dominantBaseline="central"
      fontSize={fontSize} fontWeight="600" fill={shape.color}>{shape.text}</text>;
  }
}

function nativeShape(shape:Overlay,id:string,colors:Colors,lineHeight:number,size:Size,image:boolean){
  const {x,y}=shape;
  switch(shape.kind){
    case "rect":{
      // Native borders are inset, SVG strokes are centered on the edge.
      const b=shape.stroke ? strokeWidth : 0;
      return <View key={id} testID={id} style={{position:"absolute",left:x-b/2,top:y-b/2,
        width:shape.width+b,height:shape.height+b,backgroundColor:shape.fill,borderWidth:b,borderColor:shape.stroke}}/>;
    }
    case "circle":{
      const r=shape.radius;
      return <View key={id} testID={id} style={{position:"absolute",left:x-r,top:y-r,width:2*r,height:2*r,
        borderRadius:r,backgroundColor:shape.fill}}/>;
    }
    case "line":{
      const dx=shape.x2-x,dy=shape.y2-y,length=Math.hypot(dx,dy);
      return <View key={id} testID={id} style={{position:"absolute",backgroundColor:shape.stroke,
        width:length,height:strokeWidth,borderRadius:strokeWidth,left:x+(dx-length)/2,top:y+(dy-strokeWidth)/2,
        transform:[{rotate:Math.atan2(dy,dx)+"rad"}]}}/>;
    }
    case "label":{
      const width=Math.min(image ? Infinity : size.width,Math.max(50,shape.text.length*lineHeight));
      const left=x-width/2,top=y-lineHeight/2;
      return <Text key={id} testID={id} numberOfLines={1} style={[caption(colors),{position:"absolute",textAlign:"center",
        color:shape.color,fontWeight:"600",fontSize:lineHeight*0.72,lineHeight,width,
        left:image ? left : Math.max(0,Math.min(size.width-width,left)),
        top:image ? top : Math.max(0,Math.min(size.height-lineHeight,top))}]}>{shape.text}</Text>;
    }
  }
}

function TapTarget({box,padX,padY,label,ink,pick}:{
  box:Box; padX:number; padY:number; label:string; ink:string; pick:()=>void;
}) {
  const [focused,setFocused] = useState(false);
  return <DragArea tapOnly accessibilityRole="button" accessibilityLabel={label}
    onFocus={()=>setFocused(true)} onBlur={()=>setFocused(false)}
    onTap={pick}
    style={{position:"absolute",left:padX+box.x,top:padY+box.y,width:box.width,height:box.height,
      borderWidth:focused?2:0,borderColor:ink}}><View/></DragArea>;
}

function CircleTarget({move,onClick,box,label,events,padX,padY,scaleX,scaleY,width,height}:Size & {
  move:NonNullable<Target["move"]>; onClick:unknown; box:Box; label:string; events:DrawingEvents;
  padX:number; padY:number; scaleX:number; scaleY:number;
}) {
  const {dispatch,previewAction}=events;
  const {x,y,onDrag,onDrop}=move;
  const sample = useRef({ x: 0, y: 0, t: 0, vx: 0, vy: 0 });
  const origin = useRef({ x: 0, y: 0, scaleX: 1, scaleY: 1 });
  function point(dx: number, dy: number) {
    return moveCircle(origin.current,dx,dy,width,height);
  }
  function preview(dx: number, dy: number) {
    if (!Number.isFinite(dx) || !Number.isFinite(dy)) return;
    const next = point(dx,dy);
    sample.current = velocity(sample.current,next,Date.now());
    if (onDrag) previewAction(onDrag, next.x, next.y);
  }
  return <DragArea relative accessibilityRole="adjustable"
    accessibilityLabel={label} accessibilityValue={{ text: `${x}, ${y}` }}
    accessibilityActions={[
      ...(onClick ? [{name:"activate"}] : []),
      ...(onDrag ? [{name:"increment"},{name:"decrement"}] : []),
    ]}
    onAccessibilityAction={({nativeEvent:{actionName}}) => {
      if (actionName === "activate" && onClick) dispatch(onClick);
      if (onDrag && (actionName === "increment" || actionName === "decrement"))
        dispatch(onDrag, Math.max(0, Math.min(width, x + (actionName === "increment" ? 1 : -1))), y);
    }}
    onKeyDown={e => {
      if ((e.key === "Enter" || e.key === " ") && onClick) { e.stopPropagation?.(); e.preventDefault(); if (!e.repeat) dispatch(onClick); return; }
      const dx = e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0, dy = e.key === "ArrowUp" ? -1 : e.key === "ArrowDown" ? 1 : 0;
      if ((!dx && !dy) || !onDrag) return;
      e.preventDefault(); dispatch(onDrag, Math.max(0, Math.min(width, x + dx)), Math.max(0, Math.min(height, y + dy)));
    }} onTap={onClick ? () => dispatch(onClick) : undefined}
    onStart={() => { origin.current = { x, y, scaleX, scaleY }; sample.current = { x, y, t: Date.now(), vx: 0, vy: 0 }; }}
    onCancel={() => previewAction()} onPreview={({ x: dx, y: dy }) => preview(dx, dy)}
    onCommit={({ x: dx, y: dy }) => {
      if (!Number.isFinite(dx) || !Number.isFinite(dy)) return;
      const next = point(dx, dy), last = sample.current, active = Date.now() - last.t < 100;
      if (onDrag) dispatch(onDrag, next.x, next.y);
      if (onDrop) dispatch(onDrop, next.x, next.y, active ? last.vx : 0, active ? last.vy : 0);
    }} style={{ position: "absolute", left: padX+box.x, top: padY+box.y, width: box.width, height: box.height, alignItems: "center", justifyContent: "center" }}>
    <View/>
  </DragArea>;
}

export function DrawingOverlay({node,colors,events,ko=false,width,height,size,image,layerCount}:Size & {
  node:RenderNode; colors:Colors; events?:DrawingEvents; ko?:boolean; size:Size; image:boolean; layerCount:number;
}){
  // The background fills the first frame. Only paint and input need measured coordinates.
  const projection=size.width>0 ? projectOverlays(node.children,colors,ko,{width,height},size) : undefined;
  const padX=Math.max(0,(MIN_HIT_TARGET-size.width)/2),padY=Math.max(0,(MIN_HIT_TARGET-size.height)/2);
  const surface=image ? {left:padX,top:padY,width:size.width,height:size.height} : {inset:0};
  const lineHeight=Math.min(26,Math.max(16,size.width/24));
  // Reuse only the previous paint. Hit regions and callbacks are always fresh.
  const prior=useRef<{colors:Colors; size:Size; image:boolean; layerCount:number; shapes:Overlay[]; paint:ReactNode[]}|undefined>(undefined);
  const last=prior.current;
  const reuse=last && last.colors===colors && last.size.width===size.width && last.size.height===size.height &&
    last.image===image && last.layerCount===layerCount;
  const paint=projection?.shapes.map((shape,i)=>{
    if(reuse && last.shapes[i] && samePaint(shape,last.shapes[i]))return last.paint[i];
    const id="iui-shape-"+(layerCount+i+1);
    return Platform.OS==="web" ? vector(shape,id,lineHeight*0.72) : nativeShape(shape,id,colors,lineHeight,size,image);
  });
  useLayoutEffect(()=>{
    prior.current=projection && paint ? {colors,size,image,layerCount,shapes:projection.shapes,paint} : undefined;
  });
  return <>
    <View pointerEvents="none" style={{position:"absolute",...surface,overflow:"hidden",
      ...(!image && {borderRadius:controlRadius(colors)}),
      ...(!image && !layerCount && {backgroundColor:colors.surface0})}}>
      {projection && (Platform.OS==="web" ? <svg width="100%" height="100%" viewBox={"0 0 "+size.width+" "+size.height}
        style={{position:"absolute",inset:0,overflow:"hidden",userSelect:"none"}}>
        {paint}
      </svg> : paint)}
    </View>
    {projection && events && <>
      {node.props.onClick ? <DragArea tapOnly accessibilityLabel={String(node.props.label ?? node.props.src?.split(/[\\/]/).at(-1) ?? "drawing")} accessibilityRole="button"
        onTap={({ x, y }) => { if (Number.isFinite(x) && Number.isFinite(y)) events.dispatch(node.props.onClick, Math.max(0, Math.min(width, x * width)), Math.max(0, Math.min(height, y * height))); }}
        style={{position:"absolute",...surface}}><View/></DragArea> : null}
      <View pointerEvents="box-none" style={{position:"absolute",left:image?0:-padX,top:image?0:-padY,
          width:size.width+2*padX,height:size.height+2*padY}}>
        {projection.targets.map(({key,box,label,onClick,move})=>{
          return move ? <CircleTarget key={key} move={move} onClick={onClick} events={events} label={label} box={box}
            padX={padX} padY={padY} width={width} height={height} scaleX={projection.scaleX} scaleY={projection.scaleY}/> :
            <TapTarget key={key} label={label} box={box} padX={padX} padY={padY}
              ink={colors.foreground} pick={()=>events.dispatch(onClick)}/>;
        })}
      </View>
    </>}
  </>;
}
