import {frameScript} from "./frame-channel";
import type { RenderNode } from "../shared/answer-tree";
import { useEffect,useMemo,useState } from "react";
import { Pressable,Text,View } from "react-native";
import { useRpc } from "@getpaseo/plugin/client";
import type { SurfaceView } from "../shared/surface";
import { diagramHeight,diagramRpc,type DiagramNode,type DiagramEdge,type DiagramSvg,type DiagramRenderInput } from "../shared/diagram";
import { hasMaterial,body,border,caption,heading,inset,row,stack } from "./design";
import type { Context } from "./surface-context";
import { DataQuestion } from "./data-question";
import { Action, HeaderRow, StatusPill } from "./presentation";
import { errorText } from "./requests";
import { nearestVisit } from "../shared/coordinates";
import type { Cursor } from "./play";
import { DataFrame } from "./data-frame";
import { DisplayText } from "./display-text";

export function Diagram({component,context,cursor}:{component:RenderNode;context:Context;cursor?:Cursor}) {
  const {colors,ko,hidden}=context;
  const nodes=component.props.nodes as DiagramNode[],edges=component.props.edges as DiagramEdge[];
  const [manual,setSelected]=useState<string>();
  const {focus}=component.props;
  const network=component.props.network as {source:number;reached:boolean[];links:("live"|"idle"|"closed")[]}|undefined;
  const linked=(focus!==undefined || component.props.visits!==undefined)&&!network;
  const graph=JSON.stringify([nodes,edges]);
  const visits=cursor ? component.props.visits as string[] | undefined : undefined;
  const selected=visits?visits[cursor!.at]:linked?component.props.selected:manual;
  const prior=visits && cursor!.at>0?visits[cursor!.at-1]:undefined;
  const destinations=visits?new Set(visits):undefined;
  function pick(id:string) {
    if(!linked){setSelected(previous=>previous===id?undefined:id);return;}
    if(!visits||!cursor)return;
    const at=nearestVisit(visits,id,cursor.at);
    if(at!==undefined)cursor.seek(at);
  }
  const [width,setWidth]=useState(0);
  const [rendered,setRendered]=useState<{graph:string;request:string;image:DiagramSvg}>();
  const [failure,setFailure]=useState<string>();
  const render=useRpc(diagramRpc);
  const active=nodes.find(node=>node.id===selected);
  const detail=active?.detail?.trim();
  const links=detail?edges.filter(edge=>edge.from===selected||edge.to===selected).length:0;
  const index=nodes.findIndex(node=>node.id===selected);
  const compact=width<410;
  const previous=ko?"이전 단계":"Previous step";
  const next=index<0?(ko?"단계별 보기":"Start walkthrough"):(ko?"다음 단계":"Next step");
  // A resize or palette update must not unmount the old frame. Never bind a
  // stale graph's click indices to a different set of nodes, though.
  const image=rendered?.image;
  const palette={surface0:colors.surface0,surface1:colors.surface1,surface2:colors.primarySoft??colors.surface2,
    foreground:colors.foreground,foregroundMuted:colors.foregroundMuted,border:colors.border,accent:colors.accentInk??colors.accent,secondary:colors.accentSecondary};
  const request=JSON.stringify({nodes,edges,width:Math.max(240,Math.min(1440,Math.floor(width/20)*20)),colors:palette,styleId:colors.styleId,size:colors.size});
  const visible=width>0&&!hidden;
  useEffect(()=>{
    if(!visible)return;
    setFailure(undefined);
    if(rendered?.request===request)return;
    let current=true;
    void render(JSON.parse(request) as DiagramRenderInput).then(image=>{
      if(current)setRendered({graph,request,image});
    },error=>{if(current)setFailure(errorText(error));});
    return ()=>{current=false;};
  },[render,request,graph,visible,rendered?.request]);
  const selection=useMemo(()=>{
    if(rendered?.graph!==graph)return {};
    const related=nodes.flatMap((node,i)=>edges.some(edge=>
      (edge.from===selected&&edge.to===node.id)||(edge.to===selected&&edge.from===node.id))?[i]:[]);
    return {selected:index,network,related:linked?nodes.flatMap((node,i)=>node.id===prior?[i]:[]):related,
      disabled:linked?nodes.flatMap((node,i)=>!destinations?.has(node.id)?[i]:[]):[]};
  },[graph,rendered?.graph,selected,prior,visits,linked,network]);
  if(visits===null)return <Text accessibilityRole="alert" style={{color:colors.statusDanger}}>
    {ko?"단계의 노드 ID를 확인하세요.":"Check the node ID at each step."}</Text>;
  return <View style={linked?{gap:5}:stack}>
    <HeaderRow trailing={context.trailingAction}>
      <DisplayText selectable style={[heading(colors),{flex:1}]}>{String(component.props.title)}</DisplayText>
      {network?<StatusPill colors={colors} label={(ko?"시작: ":"Source: ")+nodes[network.source].text}/>:
       linked?<Text testID="iui-node-focus" style={[body(colors),{fontWeight:"600",flexShrink:1}]}>
        {prior && prior!==selected?nodes.find(node=>node.id===prior)?.text+" → ":""}{active?.text}
      </Text>:<StatusPill colors={colors} label={ko?"노드 "+nodes.length+"개 / 연결 "+edges.length+"개":nodes.length+" nodes / "+edges.length+" links"}/>}
    </HeaderRow>
    <View onLayout={event=>setWidth(Math.max(0,event.nativeEvent.layout.width-2))} style={{...border(colors),backgroundColor:hasMaterial(colors)?"transparent":colors.surface0,flexShrink:0,overflow:"hidden"}}>
      {failure?<View style={{padding:16,gap:8}}><Text accessibilityRole="alert" style={{color:colors.statusDanger}}>Could not render diagram</Text><Text style={caption(colors)}>{failure}</Text>{nodes.map(node=><Pressable key={node.id} accessibilityRole="button" accessibilityState={{selected:node.id===selected}} disabled={linked&&!destinations?.has(node.id)} onPress={()=>pick(node.id)} style={{...inset(colors),borderColor:node.id===selected?colors.accent:colors.border}}><DisplayText style={body(colors)}>{node.text}</DisplayText></Pressable>)}</View>:null}
      {!image&&!failure?<View style={{padding:16}}><Text style={caption(colors)}>{ko?"다이어그램 준비 중…":"Rendering diagram…"}</Text></View>:null}
      {image&&!failure&&!hidden?<DataFrame content={image} html={diagramDocument(image,hasMaterial(colors))} height={diagramHeight(image,width)}
        autoHeight={false} scrollEnabled={false} selection={selection} onFailure={setFailure} onSelect={message=>{
          if(rendered?.graph!==graph || typeof message!=="number")return;
          const index=message;
          if(Number.isInteger(index)&&nodes[index])pick(nodes[index].id);
        }}/>:null}
    </View>
    {detail&&<View style={{flexDirection:"row",alignItems:"baseline",gap:8}}>
      <DisplayText selectable style={[body(colors),{flex:1}]}>{detail}</DisplayText>
      <Text style={caption(colors)}>{ko?"연결 "+links+"개":links+(links===1?" link":" links")}</Text>
    </View>}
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
    {!linked&&<DataQuestion title={String(component.props.title)} target={active?.text??""} targetId={active?.id}
      context={{...context,trailingAction:undefined}} compact={compact}
      heading={<View style={[row,{flex:1,justifyContent:"space-between",gap:4}]}>
        <Action colors={colors} label={compact?(ko?"이전":"Prev"):previous} accessibilityLabel={previous} disabled={index<=0} onPress={()=>setSelected(nodes[index-1].id)}/>
        <Text selectable style={caption(colors)}>{active?index+1+" / "+nodes.length:ko?"노드 선택":"Select a node"}</Text>
        <Action colors={colors} label={compact?(index<0?(ko?"시작":"Start"):(ko?"다음":"Next")):next} accessibilityLabel={next} disabled={index===nodes.length-1} onPress={()=>setSelected(nodes[index+1].id)}/>
      </View>}/>}
  </View>;
}

function diagramDocument({theme}:DiagramSvg,transparent:boolean) {
  return `<style>
    :root{${theme}}
    html,body{margin:0;height:100%;overflow:hidden;background:${transparent?"transparent":"var(--pele-bg)"};font-family:system-ui,sans-serif}
    #diagram{height:100%}
    svg{display:block;margin:auto;max-width:100%;max-height:100%;height:auto}
    .pele-node{cursor:pointer;outline:none}
    .pele-node[aria-disabled=true]{cursor:default}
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
    const graph=document.getElementById('diagram');
    let nodes=[],links=[];
    function pick(e){
      const node=e.target.closest('.pele-node[data-id]');
      if(node && node.getAttribute('aria-disabled')!=='true')
        send(Number(node.dataset.id.slice(1)));
    }
    graph.addEventListener('click',pick);
    graph.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();pick(e)}});
    function update(content,state){
      if(content){
        graph.innerHTML=content.svg;
        nodes=graph.querySelectorAll('.pele-node[data-id]');
        links=graph.querySelectorAll('.pele-edge[data-id]');
        for(const node of nodes){
          node.setAttribute('role','button');
          node.setAttribute('aria-label',node.textContent.trim());
        }
      }
      const selected=state?.selected;
      if(!Number.isInteger(selected))return;
      const network=state.network;
      for(const edge of links)edge.dataset.status=network?.links[Number(edge.dataset.id.slice(1))]??'';
      for(const node of nodes){
        const id=Number(node.dataset.id.slice(1)), active=id===selected, disabled=state.disabled?.includes(id)===true;
        node.dataset.reached=network?.reached[id]??'';
        node.classList.toggle('selected',active);
        node.classList.toggle('related',Array.isArray(state.related)&&state.related.includes(id));
        node.setAttribute('aria-pressed',String(active));
        node.setAttribute('aria-disabled',String(disabled));
        node.setAttribute('tabindex',disabled?'-1':'0');
      }
    }
  `)}</script>`;
}
