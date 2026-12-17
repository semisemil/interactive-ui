import { useEffect,useMemo,useState } from "react";
import { Pressable,Text,View } from "react-native";
import { useRpc } from "@getpaseo/plugin/client";
import type { SurfaceView } from "../shared/surface";
import { diagramHeight,diagramRpc,type DiagramNode,type DiagramEdge,type DiagramSvg,type DiagramRenderInput } from "../shared/diagram";
import { hasMaterial,body,border,caption,heading,inset,row,stack } from "./design";
import type { Context } from "./surface-context";
import { DataQuestion } from "./data-question";
import { Action, StatusPill } from "./presentation";
import { errorText } from "./requests";
import { DataFrame } from "./data-frame";
import { DisplayText } from "./display-text";

export function Diagram({component,context}:{component:SurfaceView["components"][number];context:Context}) {
  const {colors,ko,hidden}=context;
  const nodes=component.props.nodes as DiagramNode[],edges=component.props.edges as DiagramEdge[];
  const [selected,setSelected]=useState<string>();
  const [width,setWidth]=useState(0);
  const [rendered,setRendered]=useState<{graph:string;request:string;image:DiagramSvg}>();
  const [failure,setFailure]=useState<string>();
  const render=useRpc(diagramRpc);
  const active=nodes.find(node=>node.id===selected);
  const index=nodes.findIndex(node=>node.id===selected);
  const compact=width<340;
  const previous=ko?"이전 단계":"Previous step";
  const next=index<0?(ko?"단계별 보기":"Start walkthrough"):(ko?"다음 단계":"Next step");
  const graph=JSON.stringify([nodes,edges]);
  // A resize or palette update must not unmount the old frame. Never bind a
  // stale graph's click indices to a different set of nodes, though.
  const image=rendered?.graph===graph?rendered.image:undefined;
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
    const related=nodes.flatMap((node,i)=>edges.some(edge=>
      (edge.from===selected&&edge.to===node.id)||(edge.to===selected&&edge.from===node.id))?[i]:[]);
    return {selected:index,related};
  },[graph,selected]);
  return <View style={stack}>
    <View style={[row,{justifyContent:"space-between"}]}>
      <DisplayText selectable style={[heading(colors),{flex:1}]}>{String(component.props.title)}</DisplayText>
      <StatusPill colors={colors} label={ko?"노드 "+nodes.length+"개 / 연결 "+edges.length+"개":nodes.length+" nodes / "+edges.length+" links"}/>
    </View>
    <View onLayout={event=>setWidth(Math.max(0,event.nativeEvent.layout.width-2))} style={{...border(colors),backgroundColor:hasMaterial(colors)?"transparent":colors.surface0,flexShrink:0,overflow:"hidden"}}>
      {failure?<View style={{padding:16,gap:8}}><Text accessibilityRole="alert" style={{color:colors.statusDanger}}>Could not render diagram</Text><Text style={caption(colors)}>{failure}</Text>{nodes.map(node=><Pressable key={node.id} accessibilityRole="button" accessibilityState={{selected:node.id===selected}} onPress={()=>setSelected(previous=>previous===node.id?undefined:node.id)} style={{...inset(colors),borderColor:node.id===selected?colors.accent:colors.border}}><DisplayText style={body(colors)}>{node.text}</DisplayText></Pressable>)}</View>:null}
      {!image&&!failure?<View style={{padding:16}}><Text style={caption(colors)}>{ko?"다이어그램 준비 중…":"Rendering diagram…"}</Text></View>:null}
      {image&&!failure&&!hidden?<DataFrame html={diagramDocument(image,hasMaterial(colors))} height={diagramHeight(image,width)}
        autoHeight={false} scrollEnabled={false} selection={selection} onFailure={setFailure} onSelect={message=>{
          if(typeof message!=="number"||!Number.isInteger(message)||!nodes[message])return;
          const id=nodes[message].id;
          setSelected(previous=>previous===id?undefined:id);
        }}/>:null}
    </View>
    <View style={[row,{justifyContent:"space-between"}]}>
      <Action colors={colors} label={compact?(ko?"이전":"Previous"):previous} accessibilityLabel={previous} disabled={index<=0} onPress={()=>setSelected(nodes[index-1].id)}/>
      <Text selectable style={caption(colors)}>{active?index+1+" / "+nodes.length:ko?"노드 선택":"Select a node"}</Text>
      <Action colors={colors} label={compact?(index<0?(ko?"시작":"Start"):(ko?"다음":"Next")):next} accessibilityLabel={next} disabled={index===nodes.length-1} onPress={()=>setSelected(nodes[index+1].id)}/>
    </View>
    {active?<View style={{...inset(colors),gap:8}}>
      <DisplayText selectable style={heading(colors)}>{active.text}</DisplayText>
      {active.detail?<DisplayText selectable style={body(colors)}>{active.detail}</DisplayText>:null}
      {edges.some(edge=>edge.to===active.id)?<Text selectable style={caption(colors)}>{ko?"들어오는 연결":"Incoming"}</Text>:null}
      {edges.filter(edge=>edge.to===active.id).map(edge=><DisplayText selectable key={"in:"+edge.from} style={body(colors)}>← {nodes.find(node=>node.id===edge.from)?.text}</DisplayText>)}
      {edges.some(edge=>edge.from===active.id)?<Text selectable style={caption(colors)}>{ko?"나가는 연결":"Outgoing"}</Text>:null}
      {edges.filter(edge=>edge.from===active.id).map(edge=><DisplayText selectable key={"out:"+edge.to} style={body(colors)}>→ {nodes.find(node=>node.id===edge.to)?.text}</DisplayText>)}
      {!edges.some(edge=>edge.from===active.id||edge.to===active.id)?<Text selectable style={caption(colors)}>{ko?"연결 없음":"No connections"}</Text>:null}
      <DataQuestion title={String(component.props.title)} target={active.text} context={context}/>
    </View>:null}
  </View>;
}

function diagramDocument({svg,theme}:DiagramSvg,transparent:boolean) {
  return `<style>
    :root{${theme}}
    html,body{margin:0;height:100%;overflow:hidden;background:${transparent?"transparent":"var(--pele-bg)"};font-family:system-ui,sans-serif}
    svg{display:block;margin:auto;max-width:100%;max-height:100%;height:auto}
    .pele-node{cursor:pointer;outline:none}
    .pele-node rect{stroke-width:var(--pele-node-stroke,1px)}
    .pele-node.related rect{stroke:var(--pele-secondary,var(--pele-accent));stroke-width:1.5}
    .pele-node:focus-visible rect,.pele-node.selected rect{stroke:var(--pele-accent);stroke-width:2.5}
  </style>${svg}<script>
    const graph=document.querySelector('svg');
    const nodes=[...graph.querySelectorAll('.pele-node[data-id]')];
    for(const node of nodes){
      const index=Number(node.dataset.id.slice(1));
      node.setAttribute('role','button');node.setAttribute('tabindex','0');
      node.setAttribute('aria-label',node.textContent.trim());
      node.addEventListener('click',()=>window.parent.postMessage(index,'*'));
      node.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();window.parent.postMessage(index,'*')}});
    }
    window.addEventListener('message',e=>{
      const selected=e.data?.selected;
      if(!Number.isInteger(selected))return;
      for(const node of nodes){const active=node.dataset.id==='n'+selected;node.classList.toggle('selected',active);node.classList.toggle('related',Array.isArray(e.data.related)&&e.data.related.includes(Number(node.dataset.id.slice(1))));node.setAttribute('aria-pressed',String(active))}
    });
    window.parent.postMessage('ready','*');
  </script>`;
}
