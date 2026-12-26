import type { AnswerNode } from "../shared/answer";
import type { Context } from "./surface-context";
import { answerColor } from "./answer-view";
import {isValidElement,useContext,useMemo,useRef,useState,type ReactElement,type ReactNode} from "react";
import {Platform,Pressable,Text,useWindowDimensions,View} from "react-native";
import {HtmlFrame} from "@getpaseo/plugin/client/ui";
import type { RenderNode } from "../shared/answer-tree";
import type {Layers} from "../shared/drawing";
import {hitTargetsAtPoint,pointInPolygon,ringBorder,type GeometryLayer,type Point} from "../shared/geometry";
import {caption,controlRadius,type Colors} from "./design";
import {SceneContext} from "./scene";
import {DragArea,pickKeys} from "./drag-area";

function paint(name:string,colors:Colors){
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

// The native TS build omits lib.dom. Use the actual SVG matrix, not integer click offsets.
type Matrix={a:number;b:number;c:number;d:number;e:number;f:number;inverse():Matrix};
type Canvas=SVGSVGElement & {getScreenCTM():Matrix|null};
type Glyph=SVGTextElement & {getCharNumAtPosition(p:{x:number;y:number}):number};

function arrowHead({x,y,a,b}:{x:number;y:number;a:number;b:number},stroke:number):Point[]{
  const dx=a-x,dy=b-y,length=Math.hypot(dx,dy);
  const size=Math.min(0.5,stroke*4/length),u=size*dx,v=size*dy;
  return [[a,b],[a-u+v/2,b-v-u/2],[a-u-v/2,b-v+u/2]];
}

// Native Views have no polygon or path primitive. Serialize only the fixed SVG
// children built below, never the author's declaration, into one frame.
function nativeVector(node:ReactNode):string {
  const escape=(s:string)=>s.replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;");
  if(Array.isArray(node))return node.map(nativeVector).join("");
  if(typeof node==="string")return escape(node);
  if(!isValidElement<Record<string,ReactNode>>(node))return "";
  const {type,props}=node;
  if(typeof type!=="string"||!["g","polygon","path","rect","circle","text","line"].includes(type))throw Error("Unsupported drawing element");
  let attrs="";
  for(const [key,value] of Object.entries(props)){
    if(key==="children"||typeof value!=="string"&&typeof value!=="number")continue;
    const name=key.replace(/[A-Z]/g,c=>"-"+c.toLowerCase());
    attrs+=" "+name+'="'+escape(String(value))+'"';
  }
  return "<"+type+attrs+">"+nativeVector(props.children)+"</"+type+">";
}

// Native SVG has no host-side DOM ref. For pickable text only, report local
// glyph bounds relative to the anchor. The code is fixed; labels stay escaped
// text nodes. No events or actions are accepted from the frame.
let nextMeasurement=0;
function measureText(fontSize:number){
  const request=++nextMeasurement;
  const boxes=new Map<string,number[]>();
  const script=`<script>
  window.parent.postMessage([${request},Array.from(document.querySelectorAll('svg text'),node=>{
    const {x,y,width,height}=node.getBBox();
    return [node.getAttribute('data-testid'),node.textContent,Number(node.getAttribute('font-size')),
      x-Number(node.getAttribute('x')),y-Number(node.getAttribute('y')),width,height];
  })],'*');
</script>`;
  function onMessage(message:unknown){
    // The WebView may deliver an old document's reply to its new listener.
    if(!Array.isArray(message)||message[0]!==request)return;
    const rows=message[1];
    if(!Array.isArray(rows)||rows.length>96)return;
    for(const row of rows){
      if(!Array.isArray(row)||row.length!==7)continue;
      const [id,label,size,...box]=row;
      if(typeof id==="string" && typeof label==="string" && size===fontSize && box.every(Number.isFinite))
        boxes.set(id+":"+label,box);
    }
  }
  return {script,boxes,onMessage};
}

function coordinate(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) && Math.abs(value) <= 1e6 ? value : null;
}
function content(node: AnswerNode): string {
  return node.children.map(child => typeof child === "string" ? child : content(child)).join("");
}

function shapeLayers(children: AnswerNode["children"], colors: Colors) {
  const layers: Layers = [];
  for(const node of children) {
    if(typeof node==="string") continue;
    const p = node.props;
    const x = coordinate(p.cx ?? p.x1 ?? p.x), y = coordinate(p.cy ?? p.y1 ?? p.y);
    if(x===null || y===null) continue;
    if(node.tag==="circle"){
      const radius = coordinate(p.r);
      if(radius!==null && radius>=0) layers.push({kind:"circle",x,y,radius,color:answerColor(p.fill,colors.accent)});
    } else if(node.tag==="line"){
      const a=coordinate(p.x2), b=coordinate(p.y2);
      if(a!==null && b!==null) layers.push({kind:"line",x,y,a,b,color:answerColor(p.stroke,colors.foreground)});
    } else if(node.tag==="label"){
      layers.push({kind:"text",x,y,text:content(node),color:answerColor(p.color,colors.foreground)});
    }
  }
  return layers;
}

type DrawingEvents = NonNullable<Context["events"]>;
function CircleTarget({ node, events, scale, width, height }: {
  node: AnswerNode; events: DrawingEvents; scale: number; width: number; height: number;
}) {
  const { dispatch, previewAction } = events;
  const p = node.props, x = coordinate(p.cx), y = coordinate(p.cy), r = coordinate(p.r);
  const sample = useRef({ x: 0, y: 0, t: 0, vx: 0, vy: 0 });
  const origin = useRef({ x: 0, y: 0, scale: 1 });
  if (x === null || y === null || r === null || r < 0) return null;
  const target = Math.max(44, 2 * r * scale);
  if (!p.onDrag && !p.onDrop && !p.onClick) return null;
  function point(dx: number, dy: number) {
    const start = origin.current;
    return { x: Math.max(0, Math.min(width, start.x + dx / start.scale)), y: Math.max(0, Math.min(height, start.y + dy / start.scale)) };
  }
  function preview(dx: number, dy: number) {
    if (!Number.isFinite(dx) || !Number.isFinite(dy)) return;
    const next = point(dx, dy), now = Date.now(), previous = sample.current, dt = (now - previous.t) / 1000;
    sample.current = { ...next, t: now, vx: dt > 0 ? (next.x - previous.x) / dt : previous.vx, vy: dt > 0 ? (next.y - previous.y) / dt : previous.vy };
    if (p.onDrag) previewAction(p.onDrag, next.x, next.y);
  }
  return <DragArea relative accessibilityRole={p.onDrag || p.onDrop ? "adjustable" : "button"}
    accessibilityLabel={String(p.label ?? p.id ?? "Object")} accessibilityValue={{ text: `${x}, ${y}` }}
    accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
    onAccessibilityAction={e => { if (p.onDrag) dispatch(p.onDrag, Math.max(0, Math.min(width, x + (e.nativeEvent.actionName === "increment" ? 1 : -1))), y); }}
    onKeyDown={e => {
      if ((e.key === "Enter" || e.key === " ") && p.onClick) { e.preventDefault(); dispatch(p.onClick); return; }
      const dx = e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0, dy = e.key === "ArrowUp" ? -1 : e.key === "ArrowDown" ? 1 : 0;
      if ((!dx && !dy) || !p.onDrag) return;
      e.preventDefault(); dispatch(p.onDrag, Math.max(0, Math.min(width, x + dx)), Math.max(0, Math.min(height, y + dy)));
    }} onTap={p.onClick ? () => dispatch(p.onClick) : undefined}
    onStart={() => { origin.current = { x, y, scale }; sample.current = { x, y, t: Date.now(), vx: 0, vy: 0 }; }}
    onCancel={() => previewAction()} onPreview={({ x: dx, y: dy }) => preview(dx, dy)}
    onCommit={({ x: dx, y: dy }) => {
      if (!Number.isFinite(dx) || !Number.isFinite(dy)) return;
      const next = point(dx, dy), last = sample.current, active = Date.now() - last.t < 100;
      if (p.onDrag) dispatch(p.onDrag, next.x, next.y);
      if (p.onDrop) dispatch(p.onDrop, next.x, next.y, active ? last.vx : 0, active ? last.vy : 0);
    }} style={{ position: "absolute", left: x * scale - target / 2, top: y * scale - target / 2, width: target, height: target, alignItems: "center", justifyContent: "center" }}>
    <View/>
  </DragArea>;
}

export function Drawing({component,colors,events}:{component:RenderNode;colors:Colors;events?:DrawingEvents}){
  const scene=useContext(SceneContext);
  const viewport=useWindowDimensions();
  const node=component;
  const width=coordinate(component.props.width)??400, height=coordinate(component.props.height)??240;
  const layers=useMemo<Layers>(()=>[
    ...((component.props.layers as Layers | undefined) ?? []),
    ...shapeLayers(node?.children ?? [],colors),
  ],[component.props.layers,node,colors]);
  const [available,setAvailable]=useState(0);
  const canvas=useRef<Canvas>(null);
  const tap=useRef<{id:number;x:number;y:number}|null>(null);
  const scale=available/width,h=height*scale;
  const stroke=3,strokeWidth=scale>0?stroke/scale:0;
  const lineHeight=Math.min(26,Math.max(16,available/24));
  const fontSize=scale>0?lineHeight*0.72/scale:0;
  const web=Platform.OS==="web";
  const extended=layers.some(layer=>layer.kind==="polygon"||layer.kind==="curve"||layer.kind==="group");
  const glyphs=useMemo(()=>new WeakMap<GeometryLayer,Glyph>(),[]);
  const painted=useMemo(()=>new WeakMap<GeometryLayer,{id:string;node:ReactElement|null}>(),[colors,scale,lineHeight,web]);
  const enabled=scene?.events && !scene.disabled;
  function pick(point:Point,cssScale:number) {
    if(!enabled)return;
    const hits=hitTargetsAtPoint({width,height,layers},point,{
      cssScale,strokeWidth,
      hitDecoration(layer,[x,y]){
        if(layer.kind==="arrow")return pointInPolygon(arrowHead(layer,strokeWidth),[x,y]);
        if(layer.kind!=="text")return false;
        if(web)return (glyphs.get(layer)?.getCharNumAtPosition({x,y})??-1)>=0;
        // hitTargetsAtPoint clips the tap in viewport space, then undoes
        // the group transform. SVG text is centered in that local space,
        // even when its untransformed anchor lies outside the drawing.
        if(extended){
          const dx=x-layer.x,dy=y-layer.y;
          const box=measurement?.boxes.get(painted.get(layer)?.id+":"+layer.text);
          if(!box){
            // Estimate a centered 2/3 em advance in local SVG units, not
            // the padded native line box. The group scale is already undone.
            const count=Array.from(layer.text.trim().replace(/\s+/g," ")).length;
            return count>0 && Math.abs(dx)<=count*fontSize/3 && Math.abs(dy)<=fontSize/2;
          }
          const [left,top,w,h]=box;
          return w>0 && h>0 && dx>=left && dx<=left+w && dy>=top && dy<=top+h;
        }
        const bounds=textBounds(layer.x*scale,layer.y*scale,layer.text);
        return x*scale>=bounds.left && x*scale<=bounds.left+bounds.width &&
          y*scale>=bounds.top && y*scale<=bounds.top+lineHeight;
      },
    });
    for(const hit of hits){
      const choose=scene.events?.pick(hit.target);
      if(choose)return choose();
    }
  }
  const nativePicks:{name:string;label:string}[]=[];
  function layerNode(layer:GeometryLayer,id:string):ReactElement|null {
    if(layer.kind==="handle")return null;
    // Only cache the paint, never a handler. Groups with interactive
    // children must also refresh their nested handlers and native picks.
    const reusable=layer.kind!=="group" || !layer.parts.some(p=>p.target);
    const prior=reusable ? painted.get(layer) : undefined;
    if(prior?.id===id && !layer.target)return prior.node;
    return vector(layer,id,reusable,prior?.id===id ? prior : undefined);
  }
  function vector(layer:Exclude<GeometryLayer,{kind:"handle"}>,id:string,reusable:boolean,prior?:{node:ReactElement|null}) {
    const choose=layer.target && scene?.events?.pick(layer.target);
    if(!web && choose)nativePicks.push({name:layer.target!,label:layer.name!});
    const shape=prior ? prior.node : paintLayer(layer,id);
    if(reusable && !prior)painted.set(layer,{id,node:shape});
    if(!web || !choose)return shape;
    // Pointer hits use the painted geometry and z order. A keyboard or AT
    // activation instead addresses this named layer, even under another one.
    return <g key={id} role="button" aria-label={layer.name} aria-disabled={!enabled} tabIndex={enabled?0:-1}
      style={{cursor:enabled?"pointer":undefined}}
      onClick={e=>{if(enabled && !e.detail)choose();}}
      {...pickKeys(choose,!enabled)}>{shape}</g>;
  }
  function paintLayer(layer:Exclude<GeometryLayer,{kind:"handle"}>,id:string):ReactElement|null {
    if(layer.kind==="group")return <g key={id} data-testid={id} transform={layer.svg.transform}>
      {layer.parts.map((child,i)=>layerNode(child,id+"-"+(i+1)))}
    </g>;
    const color=paint(layer.color,colors);
    switch(layer.kind){
      case "polygon":return <polygon key={id} data-testid={id} points={layer.svg.points} fillRule="evenodd" fill={color}/>;
      case "curve":return <path key={id} data-testid={id} d={layer.svg.d} stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" fill="none"/>;
      case "box":return <rect key={id} data-testid={id} x={layer.x} y={layer.y} width={layer.a} height={layer.b} fill={color}/>;
      case "circle":return <circle key={id} data-testid={id} cx={layer.x} cy={layer.y} r={layer.radius} fill={color}/>;
      case "ring":{
        const border=ringBorder(layer.radius,strokeWidth);
        return <circle key={id} data-testid={id} cx={layer.x} cy={layer.y} r={layer.radius-border/2} stroke={color} strokeWidth={border} fill="none"/>;
      }
      case "text":return <text key={id} data-testid={id} x={layer.x} y={layer.y} textAnchor="middle" dominantBaseline="central"
        fontSize={fontSize} fontWeight="600" fill={color}
        ref={node=>{if(node)glyphs.set(layer,node as Glyph);else glyphs.delete(layer);}}>{layer.text}</text>;
      case "line":case "arrow":{
        if(layer.x===layer.a && layer.y===layer.b)return null;
        return <g key={id} data-testid={id}>
          <line x1={layer.x} y1={layer.y} x2={layer.a} y2={layer.b} stroke={color} strokeWidth={strokeWidth} strokeLinecap="round"/>
          {layer.kind==="arrow" && <polygon points={arrowHead(layer,strokeWidth).join(" ")} fill={color}/>}
        </g>;
      }
    }
  }
  function textBounds(x:number,y:number,text:string) {
    const width=Math.min(available,Math.max(50,text.length*lineHeight));
    return {width,left:Math.max(0,Math.min(available-width,x-width/2)),top:Math.max(0,Math.min(h-lineHeight,y-lineHeight/2))};
  }
  const viewBox="0 0 "+width+" "+height;
  const vectors=available>0 && (web||extended||scene?.events) && layers.map((layer,i)=>layerNode(layer,"iui-shape-"+(i+1)));
  const measureLabels=!web && extended && nativePicks.length>0 && layers.some(layer=>
    layer.kind==="text" && layer.target || layer.kind==="group" && layer.parts.some(child=>
      child.kind==="text" && (layer.target || child.target)));
  const svg=!web && extended && vectors ?
    '<svg style="position:absolute;inset:0" width="100%" height="100%" viewBox="'+viewBox+'">'+nativeVector(vectors)+'</svg>' : "";
  // Scope both the listener and its boxes to the rendered SVG (including
  // group matrices) and viewport scale. Old listeners retain only old boxes.
  const measurement=useMemo(()=>measureLabels?measureText(fontSize):undefined,[measureLabels,svg,scale,fontSize,component.id]);
  if (width < 1 || height < 1 || width > 10000 || height > 10000 || width / height > 100 || height / width > 100)
    return <Text style={caption(colors)}>Invalid drawing dimensions</Text>;
  // Leave room for the surrounding controls in the timeline, without
  // changing the ratio of the drawing's two coordinate axes.
  const heightLimit = Math.min(460,Math.max(220,viewport.height*0.28));
  return <View testID="iui-drawing" onLayout={e=>setAvailable(e.nativeEvent.layout.width)}
    style={{width:"100%",maxWidth:Math.min(760,heightLimit*width/height),aspectRatio:width/height,alignSelf:"center",
      borderRadius:controlRadius(colors),backgroundColor:colors.surface0,overflow:"hidden"}}>
    {web && available>0 && <svg ref={canvas} width="100%" height="100%" viewBox={viewBox}
      style={{position:"absolute",inset:0,overflow:"hidden",userSelect:"none"}}
      onPointerDown={e=>{
        if(enabled&&e.isPrimary&&e.button===0)tap.current={id:e.pointerId,x:e.clientX,y:e.clientY};
      }}
      onPointerLeave={()=>{tap.current=null;}}
      onPointerCancel={()=>{tap.current=null;}}
      onPointerMove={e=>{
        const start=tap.current;
        if(start && Math.hypot(e.clientX-start.x,e.clientY-start.y)>=3)tap.current=null;
      }}
      onPointerUp={e=>{
        const start=tap.current;
        tap.current=null;
        if(!start || start.id!==e.pointerId || Math.hypot(e.clientX-start.x,e.clientY-start.y)>=3)return;
        const matrix=canvas.current?.getScreenCTM();
        if(!matrix)return;
        const {a,b,c,d,e:x,f:y}=matrix.inverse();
        pick([a*e.clientX+c*e.clientY+x,b*e.clientX+d*e.clientY+y],Math.hypot(matrix.a,matrix.b));
      }}>
      {vectors}
    </svg>}
    {!!svg&&<View pointerEvents="none" style={{position:"absolute",inset:0}}>
      <HtmlFrame height={h} scrollEnabled={false} csp={{resourceDomains:[],connectDomains:[]}}
        onMessage={measurement?.onMessage} html={svg+(measurement?.script??"")}/>
    </View>}
    {!web&&!extended&&available>0&&layers.map((layer,index)=>{
      if(layer.kind==="handle"||!("x" in layer))return null;
      const x=layer.x*scale,y=layer.y*scale,color=paint(layer.color,colors);
      const shape={position:"absolute",backgroundColor:color} as const;
      const testID="iui-shape-"+(index+1);
      switch(layer.kind){
        case "box":return <View key={index} testID={testID} style={{...shape,left:x,top:y,width:layer.a*scale,height:layer.b*scale}}/>;
        case "circle":case "ring":{
          const radius=layer.radius*scale;
          return <View key={index} testID={testID} style={{...shape,left:x-radius,top:y-radius,width:2*radius,height:2*radius,borderRadius:radius,
            ...(layer.kind==="ring"?{backgroundColor:"transparent",borderColor:color,borderWidth:ringBorder(radius,stroke)}:{})}}/>;
        }
        case "text":{
          return <Text key={index} testID={testID} numberOfLines={1} style={[caption(colors),{position:"absolute",textAlign:"center",color,
            fontWeight:"600",fontSize:lineHeight*0.72,lineHeight,...textBounds(x,y,layer.text)}]}>{layer.text}</Text>;
        }
        default:{
          const dx=layer.a*scale-x,dy=layer.b*scale-y,length=Math.hypot(dx,dy);
          if(!length)return null;
          const tip=Math.min(length/2,stroke*4);
          return <View key={index} testID={testID} style={{...shape,width:length,height:stroke,borderRadius:stroke,
            left:x+(dx-length)/2,top:y+(dy-stroke)/2,transform:[{rotate:Math.atan2(dy,dx)+"rad"}]}}>
            {layer.kind==="arrow"&&<View style={{position:"absolute",right:0,top:(stroke-tip)/2,width:tip,height:tip,
              borderColor:color,borderTopWidth:stroke,borderRightWidth:stroke,transform:[{rotate:"45deg"}]}}/>}
          </View>;
        }
      }
    })}
    {!web && scene?.events && nativePicks.length>0 &&
      <Pressable disabled={scene.disabled} style={{position:"absolute",inset:0}}
        accessibilityLabel={nativePicks.map(p=>p.label).join(", ")} accessibilityActions={nativePicks}
        onAccessibilityAction={e=>scene.events?.pick(e.nativeEvent.actionName)?.()}
        onPress={({nativeEvent:{locationX,locationY}})=>pick([locationX/scale,locationY/scale],scale)}/>}
    {node && events && available>0 && <>
      {node.props.onClick ? <DragArea accessibilityLabel={String(node.props.label ?? "drawing")} accessibilityRole="button" onPreview={() => {}}
        onCommit={({ x, y }) => { if (Number.isFinite(x) && Number.isFinite(y)) events.dispatch(node.props.onClick, Math.max(0, Math.min(width, x * width)), Math.max(0, Math.min(height, y * height))); }}
        style={{ position: "absolute", inset: 0 }}><View/></DragArea> : null}
      {node.children.map((child,index)=>typeof child!=="string" && child.tag==="circle" ?
        <CircleTarget key={String(child.props.key ?? child.props.id ?? index)} node={child} events={events} scale={scale} width={width} height={height}/> : null)}
    </>}
    {scene&&available>0&&layers.map((layer,index)=>{
      if(layer.kind!=="handle")return null;
      const targets=scene.targets.filter(t=>t.track===component.id&&t.index===index);
      const current=targets.find(t=>t===scene.active)??targets[0];
      const size=44,ink=colors.accentInk??colors.accent;
      const x=layer.x*scale,y=layer.y*scale;
      const left=Math.max(0,Math.min(available-size,x-size/2)),top=Math.max(0,Math.min(h-size,y-size/2));
      const step=(n:number,axis=current.axis)=>{
        const t=targets.find(t=>t.axis===axis);
        if(!t)return;
        scene.focus(t.id);
        scene.update(t.motion.adjust(n),true,t);
      };
      // DragArea holds this closure for one gesture; use the original values and scale.
      let grabScale=scale;
      const move=(delta:{x:number;y:number},commit:boolean)=>{
        const [first,second]=targets;
        const position=(t:typeof first)=>t.axis==="x"
          ? (layer.x-t.motion.value.now+delta.x/grabScale)/width
          : (layer.y-t.motion.value.now+delta.y/grabScale)/height;
        const next=first.motion.at(position(first));
        const key=second?.grip.keys[0];
        const point=second?{...next,[key]:second.motion.at(position(second))[key]}:next;
        if(!scene.update(point,commit,current)&&commit)scene.cancel();
      };
      return <DragArea key={index} relative testID={"iui-handle-"+(index+1)} disabled={scene.disabled} cursor="grab"
        pickLabel={scene.events?.pick(layer.target)?layer.name:undefined}
        accessibilityRole="adjustable" accessibilityLabel={layer.name??layer.label} accessibilityValue={{...current.motion.value,
          text:targets.map(t=>t.axis!.toUpperCase()+" "+t.motion.value.now).join(", ")}}
        accessibilityActions={[{name:"increment"},{name:"decrement"}]}
        onAccessibilityAction={e=>step(e.nativeEvent.actionName==="increment"?1:-1)}
        onKeyDown={e=>{
          if(e.key==="ArrowLeft"||e.key==="ArrowRight")step(e.key==="ArrowRight"?1:-1,"x");
          else if(e.key==="ArrowUp"||e.key==="ArrowDown")step(e.key==="ArrowDown"?1:-1,"y");
          else if(e.key==="Escape")scene.reset();
          else if(e.key==="Enter"||e.key===" ")scene.focus(current.id);
          else return;
          e.preventDefault();
        }}
        {...scene.events?.handle(current)}
        onStart={()=>{
          const matrix=canvas.current?.getScreenCTM();
          if(matrix)grabScale=Math.hypot(matrix.a,matrix.b);
          scene.start(current.id);
        }}
        onPreview={p=>move(p,false)} onCommit={p=>move(p,true)} onCancel={scene.cancel}
        style={{position:"absolute",left,top,width:size,height:size}}>
        <View style={{position:"absolute",left:x-left-11,top:y-top-11,width:22,height:22,borderRadius:11,
          borderWidth:2,borderColor:scene.active&&targets.includes(scene.active)?ink:colors.foregroundMuted,backgroundColor:colors.surface0,alignItems:"center",justifyContent:"center"}}>
          <Text style={{fontSize:15,lineHeight:17,fontWeight:"700",color:ink}}>{layer.axes==="x"?"↔":layer.axes==="y"?"↕":"✥"}</Text>
        </View>
      </DragArea>;
    })}
  </View>;
}
