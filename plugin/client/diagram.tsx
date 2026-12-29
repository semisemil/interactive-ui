import {frameScript} from "./frame-channel";
import type { RenderNode } from "../shared/answer-tree";
import { useEffect,useId,useMemo,useRef,useState } from "react";
import { shareRender } from "./requests";
import { Platform,Pressable,Text,View } from "react-native";
import { ScrollView } from "@getpaseo/plugin/client/ui";
import { useRpc } from "@getpaseo/plugin/client";
import { diagramHeight,diagramRpc,diagramRenderResult,type DiagramNode,type DiagramEdge,type DiagramRenderResult,type DiagramErrorCode } from "../shared/diagram";
import { hasMaterial,body,border,caption,heading,inset,row,stack } from "./design";
import type { Context } from "./surface-context";
import { DataQuestion } from "./data-question";
import { Action, HeaderRow, StatusPill } from "./presentation";
import { nearestVisit } from "../shared/coordinates";
import type { Cursor } from "./play";
import { DataFrame } from "./data-frame";
import { DisplayText } from "./display-text";

type DiagramProps={component:RenderNode;context:Context;cursor?:Cursor};
const rendering=new Map<string,Promise<DiagramRenderResult>>();

function renderOptions(colors:Context["colors"],width:number) {
  const palette={surface0:colors.surface0,surface1:colors.surface1,surface2:colors.primarySoft??colors.surface2,
    foreground:colors.foreground,foregroundMuted:colors.foregroundMuted,border:colors.border,accent:colors.accentInk??colors.accent,secondary:colors.accentSecondary};
  return {width:Math.max(240,Math.min(1440,Math.floor(width/20)*20)),colors:palette,styleId:colors.styleId,size:colors.size};
}

const diagramErrors:Record<DiagramErrorCode,[string,string]>={
  "invalid-input":["Provide a nonempty mermaid string alone or both nodes and edges. Do not combine mermaid with focus or visits.",
    "비어 있지 않은 mermaid 문자열만 쓰거나 nodes와 edges를 함께 지정하세요. mermaid에는 focus나 visits를 쓸 수 없습니다."],
  "unsupported-diagram":["Unsupported Mermaid diagram type. Check the first line.","지원하지 않는 Mermaid 유형입니다. 첫 줄을 확인하세요."],
  syntax:["Check the Mermaid syntax.","Mermaid 문법을 확인하세요."],
  semantic:["Check the diagram definitions and references.","다이어그램의 정의와 참조를 확인하세요."],
  unsafe:["Unsafe diagram content was blocked.","안전하지 않은 다이어그램 내용을 차단했습니다."],
  limit:["Diagram limit exceeded. Shorten or simplify the source.","다이어그램 처리 한도를 넘었습니다. 원문을 줄이거나 구조를 단순화하세요."],
  render:["Could not render this diagram.","다이어그램을 그리지 못했습니다."],
  transport:["Could not receive a valid response from the renderer.","렌더러에서 올바른 응답을 받지 못했습니다."],
};

export function Diagram({component,context,cursor}:DiagramProps) {
  const {colors,ko,hidden,streaming}=context;
  const {mermaid,title,diagramError,focus,details}=component.props;
  const nodes=(component.props.nodes??[]) as DiagramNode[];
  const edges=(component.props.edges??[]) as DiagramEdge[];
  // Only geometry goes to Pele. Detail text and link gates are applied locally.
  const input=mermaid!==undefined?{mermaid}:{
    nodes:nodes.map(({id,text})=>({id,text})),
    edges:edges.map(({from,to})=>({from,to})),
  };
  const network=component.props.network as {source:number;reached:boolean[];links:("live"|"idle"|"closed")[]}|undefined;
  const linked=(focus!==undefined || component.props.visits!==undefined)&&!network;
  const visits=cursor?component.props.visits as string[]|undefined:undefined;
  const prior=visits&&cursor!.at>0?visits[cursor!.at-1]:undefined;
  const destinations=visits?new Set(visits):undefined;
  const sourceId=useId();
  const render=useRpc(diagramRpc);
  const queue=useRef<{active:number;next?:()=>void}>({active:0}).current;
  const [width,setWidth]=useState(0);
  const [result,setResult]=useState<{request:string;geometry:string;value:DiagramRenderResult}>();
  const geometry=mermaid??JSON.stringify(input);
  const request=diagramError||streaming||!width?"":JSON.stringify({...input,...renderOptions(colors,width)});
  const value=result?.request===request?result.value:undefined;
  useEffect(()=>{
    if(!value&&result&&"error" in result.value){setResult(undefined);return;}
    if(!request||hidden||value)return;
    let current=true;
    async function load() {
      queue.active++;
      try {
        const key=JSON.stringify([context.hostId,context.agentId])+request;
        const response=await shareRender(rendering,key,()=>render(JSON.parse(request)));
        if(current)setResult({request,geometry,value:diagramRenderResult.parse(response)});
      } catch {
        if(current)setResult({request,geometry,value:{error:{code:"transport"}}});
      } finally {
        queue.active--;
        const next=queue.next;
        queue.next=undefined;
        next?.();
      }
    }
    // Allow a new layout to overtake a slow one, but don't fill the worker
    // queue with layouts that a later slider move has already superseded.
    if(queue.active<2)void load();
    else queue.next=load;
    return ()=>{current=false; if(queue.next===load)queue.next=undefined;};
  },[request,geometry,hidden,render,value,result,context.hostId,context.agentId,queue]);
  const error:{code:DiagramErrorCode;line?:number;column?:number}|undefined=streaming?undefined:
    diagramError?{code:diagramError}:value&&"error" in value?value.error:undefined;
  const image=result&&"svg" in result.value?result.value:undefined;
  // A width or palette change leaves the visible targets valid until repaint.
  const ready=!!image&&!!request&&result?.geometry===geometry;
  // Nodes use their authored ID. A message uses its zero-based position among arrows only.
  const [manual,setManual]=useState<{source?:string;key:string|number;label?:string}>();
  const selected=visits?visits[cursor!.at]:linked?component.props.selected:manual?.source===mermaid?manual?.key:undefined;
  const index=nodes.findIndex(node=>node.id===selected);
  const active=nodes[index];
  const detailKey=selected!==undefined&&Object.hasOwn(details?.nodes??{},selected)?selected:manual?.label;
  const detail=typeof selected==="number"?details?.messages?.[selected]:
    active?.detail??(selected&&detailKey&&Object.hasOwn(details?.nodes??{},detailKey)?details.nodes[detailKey]:undefined);
  function pick(key:string|number,label?:string){
    if(!linked){
      setManual(current=>current?.source===mermaid&&current?.key===key?undefined:{source:mermaid,key,label});
      return;
    }
    if(typeof key!=="string"||!visits||!cursor)return;
    const at=nearestVisit(visits,key,cursor.at);
    if(at!==undefined)cursor.seek(at);
  }
  const selection=useMemo(()=>({selected,network,linked,prior,ids:nodes.map(node=>node.id),
    disabled:linked?nodes.filter(node=>!destinations?.has(node.id)).map(node=>node.id):[]}),
    [selected,network,linked,prior,nodes,visits]);
  const frameWidth=image?Math.ceil(mermaid?image.width:Math.min(image.width,width)):0;
  const label=title||mermaid?.match(/^\s*([\w-]+)/m)?.[1]||"Diagram";
  const compact=width<410;
  const previous=ko?"이전 단계":"Previous step";
  const next=index<0?(ko?"단계별 보기":"Start walkthrough"):(ko?"다음 단계":"Next step");
  const location=[error?.line&&(ko?error.line+"행":"line "+error.line),error?.column&&(ko?error.column+"열":"column "+error.column)].filter(Boolean).join(", ");
  if(visits===null)return <Text accessibilityRole="alert" style={{color:colors.statusDanger}}>
    {ko?"단계의 노드 ID를 확인하세요.":"Check the node ID at each step."}</Text>;
  return <View style={linked?{gap:5}:stack}>
    {title||nodes.length||context.trailingAction?<HeaderRow trailing={context.trailingAction}>
      {title?<DisplayText selectable style={[heading(colors),{flex:1}]}>{title}</DisplayText>:null}
      {network?<StatusPill colors={colors} label={(ko?"시작: ":"Source: ")+nodes[network.source].text}/>:
       linked?<Text testID="iui-node-focus" style={[body(colors),{fontWeight:"600",flexShrink:1}]}>
        {prior && prior!==selected?nodes.find(node=>node.id===prior)?.text+" → ":""}{active?.text}
      </Text>:nodes.length?<StatusPill colors={colors} label={ko?"노드 "+nodes.length+"개 / 연결 "+edges.length+"개":nodes.length+" nodes / "+edges.length+" links"}/>:null}
    </HeaderRow>:null}
    <View onLayout={event=>{if(event.nativeEvent.layout.width>2)setWidth(event.nativeEvent.layout.width-2);}}
      style={{...border(colors),backgroundColor:hasMaterial(colors)?"transparent":colors.surface0,flexShrink:0,overflow:"hidden"}}>
      {error?<View style={{padding:16,gap:8}}>
        <Text accessibilityRole="alert" style={{color:colors.statusDanger}}>
          {diagramErrors[error.code][ko?1:0]}{location?" ("+location+")":""}
        </Text>
        {nodes.map(node=><Pressable key={node.id} accessibilityRole="button" disabled={linked&&!destinations?.has(node.id)} onPress={()=>pick(node.id)} style={inset(colors)}><DisplayText style={body(colors)}>{node.text}</DisplayText></Pressable>)}
        {mermaid?<Text selectable style={caption(colors)}>{mermaid.slice(0,10000)}{mermaid.length>10000||diagramError==="limit"?"…":""}</Text>:null}
      </View>:null}
      {image&&(!hidden||Platform.OS==="web")&&!error?<ScrollView horizontal tabIndex={ready&&frameWidth>width?0:-1} contentContainerStyle={{flexGrow:1,justifyContent:"center"}}
        aria-busy={!value}>
        <View accessible={false} role="group" accessibilityLabel={label}
          pointerEvents={ready?"auto":"none"}
          {...(Platform.OS==="web"?{"aria-describedby":sourceId}:{accessibilityHint:mermaid})}
          style={{width:frameWidth}}>
          {Platform.OS==="web"&&<Text nativeID={sourceId} style={{display:"none"}}>{mermaid}</Text>}
          <DataFrame hidden={hidden} content={image} html={diagramDocument(hasMaterial(colors))} height={diagramHeight(image,frameWidth)}
            selection={selection} onSelect={event=>{
              if(!ready||!Array.isArray(event))return;
              const [key,label]=event;
              if((typeof key==="string"||Number.isInteger(key))&&typeof label==="string")pick(key,label);
            }}
            autoHeight={false} scrollEnabled={false} onFailure={()=>{if(value)setResult({request,geometry,value:{error:{code:"render"}}});}}/>
        </View>
      </ScrollView>:null}
    </View>
    {ready&&detail?.trim()?<DisplayText selectable style={body(colors)}>{detail}</DisplayText>:null}
    {network&&<View style={{gap:4}}>
      {(["live","idle","closed"] as const).map((status,i)=>{
        const paths=edges.flatMap(({from,to},index)=>{
          if(network.links[index]!==status)return [];
          const name=(key:string)=>nodes.find(node=>node.id===key)?.text;
          const parallel=edges.some((other,k)=>k!==index&&other.from===from&&other.to===to);
          return [name(from)+" → "+name(to)+(parallel?" #"+(index+1):"")];
        });
        if(!paths.length)return null;
        const label=(ko?["연결됨","도달 불가","닫힘"]:["Active","Unreachable","Closed"])[i];
        return <Text selectable key={status} testID={"iui-"+status} style={[caption(colors),
          {color:status==="live"?colors.accentInk??colors.accent:status==="closed"?colors.statusDanger:colors.foregroundMuted}]}>
          <Text style={{fontWeight:"700"}}>{label}  </Text>{paths.join(", ")}
        </Text>;
      })}
    </View>}
    {nodes.length>0&&!linked&&<DataQuestion title={String(component.props.title)} target={active?.text??""} targetId={active?.id}
      context={{...context,trailingAction:undefined}} compact={compact}
      heading={<View style={[row,{flex:1,justifyContent:"space-between",gap:4}]}>
        <Action colors={colors} label={compact?(ko?"이전":"Prev"):previous} accessibilityLabel={previous} disabled={index<=0} onPress={()=>pick(nodes[index-1].id)}/>
        <Text selectable style={caption(colors)}>{active?index+1+" / "+nodes.length:ko?"노드 선택":"Select a node"}</Text>
        <Action colors={colors} label={compact?(index<0?(ko?"시작":"Start"):(ko?"다음":"Next")):next} accessibilityLabel={next} disabled={index===nodes.length-1} onPress={()=>pick(nodes[index+1].id)}/>
      </View>}/>}
  </View>;
}

function diagramDocument(transparent:boolean) {
  return `<style>
    html,body{margin:0;overflow:hidden;background:${transparent?"transparent":"var(--pele-bg)"};font-family:system-ui,sans-serif}
    svg{display:block;max-width:100%;height:auto}
    [data-pick]{cursor:pointer}
    .dim:not(text):not(:has(text,.selected,.related)){opacity:.42}
    .selected text,text.selected{font-weight:700}
    [data-pick]:is(.selected,:focus-visible){outline:2px solid var(--pele-accent);outline-offset:1px}
    :is(path,circle,rect).selected{stroke:var(--pele-accent);stroke-width:3}
    .pele-sequence :is(.selected,.related) rect,.pele-sequence .pele-message:is(.selected,.related){stroke:var(--pele-accent);stroke-width:2.5}
    .pele-sequence :is(.selected,.related) .pele-marker{fill:var(--pele-accent)}
    [data-pick][aria-disabled=true]{cursor:default}
    .pele-node rect{stroke-width:var(--pele-node-stroke,1px)}
    .pele-edge[data-status=live]{stroke:var(--pele-accent);stroke-width:3}
    .pele-edge[data-status=live] .pele-marker{fill:var(--pele-accent)}
    .pele-edge[data-status=idle]{stroke-dasharray:2 5;stroke-width:1.5}
    .pele-edge[data-status=closed]{stroke-dasharray:7 5;stroke-width:1.5}
    .pele-edge[data-status=closed] .pele-marker{display:none}
    .pele-node[data-reached=true] rect{stroke:var(--pele-accent);stroke-width:2}
    .pele-node[data-reached=false] rect{stroke-dasharray:4 4}
    .pele-node.related rect{stroke:var(--pele-secondary,var(--pele-accent));stroke-width:1.5}
    .pele-node:focus-visible rect,.pele-node.selected rect{stroke:var(--pele-accent);stroke-width:2.5}
  </style><div id="diagram"></div><script>${frameScript(`
    const graph=document.getElementById("diagram");
    let targets=[],links=[];
    function pick(e){
      const el=e.target.closest("[data-pick]");
      if(!el||el.getAttribute("aria-disabled")==="true")return;
      e.preventDefault();
      send([el.pickKey,el.pickLabel]);
    }
    graph.addEventListener("click",pick);
    graph.addEventListener("keydown",e=>{if(e.key==="Enter"||e.key===" ")pick(e)});
    function update(content,state){
      if(content){
        document.documentElement.style.cssText=content.theme;
        graph.innerHTML=content.svg;
        const nodeId=id=>state.ids.length?state.ids[Number(id.slice(1))]:id;
        links=content.links.map(link=>({...link,from:nodeId(link.from),to:nodeId(link.to)}));
        const byId=new Map();
        links.forEach((link,i)=>{
          if(!byId.has(link.id))byId.set(link.id,[]);
          byId.get(link.id).push(i);
        });
        // Bind labels and marks to one identity even when Pele emits separate SVG groups.
        function bind(el,key){if(el&&key)el.dataset.id=key}
        bind(graph.querySelector(".pele-info .pele-version"),"Pele");
        const categories=new Set();
        graph.querySelectorAll(".pele-xychart .pele-series").forEach((series,i)=>{
          series.querySelectorAll("rect,circle").forEach((mark,j)=>{
            const key=content.categories?.[i]?.[j];
            bind(mark,key);
            categories.add(key);
          });
        });
        for(const label of graph.querySelectorAll(".pele-xychart .pele-axis-labels text,.pele-point-labels text")){
          const key=label.textContent.trim();
          if(categories.has(key)||label.closest(".pele-point-labels"))bind(label,key);
        }
        const slices=graph.querySelectorAll(".pele-slice");
        graph.querySelectorAll(".pele-slice-labels text").forEach((label,i)=>bind(label,slices[i]?.dataset.id));
        for(const item of graph.querySelectorAll(".pele-node:not([data-id])"))bind(item,item.textContent.trim());
        // Mind maps draw the paths and child nodes in matching branch order.
        for(const branch of graph.querySelectorAll(".pele-mindmap .pele-branch")){
          const children=branch.querySelectorAll(".pele-node");
          branch.querySelectorAll(".pele-edge").forEach((path,i)=>
            bind(path,links.find(link=>link.to===children[i]?.dataset.id)?.id));
        }
        // Git draws merges out of declaration order. Match the actual endpoints.
        const commits=new Map();
        const point=(x,y)=>Number(x).toFixed(2)+","+Number(y).toFixed(2);
        for(const commit of graph.querySelectorAll(".pele-commit")){
          const mark=commit.querySelector(":scope > :is(circle,rect)");
          if(!mark)continue;
          const box=mark.getBBox();
          commits.set(point(box.x+box.width/2,box.y+box.height/2),commit.dataset.id);
        }
        for(const path of graph.querySelectorAll(".pele-gitGraph path.pele-edge")){
          const ends=[0,path.getTotalLength()].map(at=>{
            const p=path.getPointAtLength(at);
            return commits.get(point(p.x,p.y));
          });
          bind(path,JSON.stringify(ends));
        }
        const edgeSelector=".pele-edge,.pele-edge-label,.pele-sankey-link";
        const nodes=[...graph.querySelectorAll("[data-id]")].filter(el=>!el.matches(edgeSelector+",.pele-lifeline"));
        const names=new Map();
        for(const el of nodes){
          const id=nodeId(el.dataset.id);
          const label=el.querySelector("text")?.textContent.trim()||el.textContent.trim();
          if(label&&(!names.has(id)||el.matches(".pele-legend-item")))names.set(id,label);
        }
        const labels=new Map([...graph.querySelectorAll(".pele-edge-label")].map(el=>[el.dataset.id,el.textContent.trim()]));
        targets=[...nodes,...(state.ids.length?[]:graph.querySelectorAll(edgeSelector))];
        const registered=new Set();
        const edgeCounts=new Map(),labelCounts=new Map();
        for(const el of targets){
          const id=el.dataset.id;
          const node=!el.matches(edgeSelector);
          const counts=el.matches(".pele-edge-label")?labelCounts:edgeCounts;
          const occurrence=counts.get(id)||0;
          const index=byId.get(id)?.[occurrence],link=links[index];
          if(!node&&!link)continue;
          if(!node)counts.set(id,occurrence+1);
          el.dataset.pick="";
          el.pickKey=node?nodeId(id):index;
          el.pickLabel=node?names.get(el.pickKey)||el.pickKey:
            (names.get(link.from)||link.from)+" → "+(names.get(link.to)||link.to)+(labels.has(id)?": "+labels.get(id):"");
          if(el.matches(".pele-actor-footer")||registered.has(el.pickKey))continue;
          registered.add(el.pickKey);
          if(!node){
            const path=el.querySelector("path");
            if(path){
              const hit=path.cloneNode(false);
              hit.setAttribute("stroke","transparent");
              hit.setAttribute("stroke-width","16");
              hit.removeAttribute("stroke-dasharray");
              el.prepend(hit);
            }
          }
          el.setAttribute("role","button");
          el.setAttribute("aria-label",el.pickLabel);
        }
      }
      const {selected,network,linked,disabled,prior}=state;
      const message=typeof selected==="number"?links[selected]:null;
      const related=new Set();
      if(linked)related.add(prior);
      else if(message){
        related.add(message.from);
        related.add(message.to);
        links.forEach((link,i)=>{if(link.from===message.to&&link.to===message.from)related.add(i)});
      }else if(selected){
        links.forEach((link,i)=>{
          if(link.from===selected||link.to===selected){
            related.add(link.from);
            related.add(link.to);
            related.add(i);
          }
        });
      }
      for(const edge of graph.querySelectorAll(network?".pele-edge[data-id]":".pele-edge[data-status]")){
        if(network)edge.dataset.status=network.links[Number(edge.dataset.id.slice(1))];
        else delete edge.dataset.status;
      }
      for(const el of targets){
        const key=el.pickKey;
        if(key===undefined)continue;
        const active=selected===key,off=disabled.includes(key);
        if(network)el.dataset.reached=network.reached[Number(el.dataset.id.slice(1))];
        else if(el.dataset.reached!==undefined)delete el.dataset.reached;
        el.classList.toggle("selected",active);
        el.classList.toggle("related",!active&&related.has(key));
        el.classList.toggle("dim",selected!==undefined&&!active&&!related.has(key));
        if(el.hasAttribute("role")){
          el.setAttribute("aria-pressed",String(active));
          el.setAttribute("aria-disabled",String(off));
          el.setAttribute("tabindex",off?"-1":"0");
        }
      }
    }
  `)}</script>`;
}
