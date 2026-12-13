import { useEffect,useState,useRef } from "react";
import { Pressable,Text,View } from "react-native";
import { HtmlFrame,type HtmlFrameHandle } from "@getpaseo/plugin/client/ui";
import { useRpc } from "@getpaseo/plugin/client";
import type { SurfaceView } from "../shared/surface";
import { diagramRpc,type DiagramNode,type DiagramEdge,type DiagramSvg,type DiagramRenderInput } from "../shared/diagram";
import { body,border,caption,heading,inset,row,stack } from "./design";
import { Action, type Context } from "./surface-content";
import { DataQuestion } from "./data-question";
import { StatusPill } from "./presentation";
import { errorText } from "./surface-controller";

export function Diagram({component,context}:{component:SurfaceView["components"][number];context:Context}) {
  const {colors,ko}=context;
  const nodes=component.props.nodes as DiagramNode[],edges=component.props.edges as DiagramEdge[];
  const [selected,setSelected]=useState<string>();
  const [width,setWidth]=useState(0);
  const [image,setImage]=useState<DiagramSvg>();
  const [failure,setFailure]=useState<string>();
  const render=useRpc(diagramRpc);
  const frame=useRef<HtmlFrameHandle>(null);
  const active=nodes.find(node=>node.id===selected);
  const index=nodes.findIndex(node=>node.id===selected);
  const palette={surface0:colors.surface0,surface1:colors.surface1,surface2:colors.surface2,foreground:colors.foreground,foregroundMuted:colors.foregroundMuted,border:colors.border,accent:colors.accent};
  const request=JSON.stringify({nodes,edges,width:Math.max(240,Math.min(1440,Math.floor(width/20)*20)),colors:palette});
  useEffect(()=>{
    if(!width)return;
    let current=true;
    setImage(undefined);setFailure(undefined);
    void render(JSON.parse(request) as DiagramRenderInput).then(result=>{if(current)setImage(result);},error=>{if(current)setFailure(errorText(error));});
    return ()=>{current=false;};
  },[render,request,Boolean(width)]);
  useEffect(()=>{frame.current?.postMessage({selected:nodes.findIndex(node=>node.id===selected),related:nodes.map((node,index)=>edges.some(edge=>(edge.from===selected&&edge.to===node.id)||(edge.to===selected&&edge.from===node.id))?index:-1).filter(index=>index>=0)});},[selected,image]);
  return <View style={stack}>
    <View style={[row,{justifyContent:"space-between"}]}>
      <Text selectable style={[heading(colors),{flex:1}]}>{String(component.props.title)}</Text>
      <StatusPill colors={colors} label={ko?"노드 "+nodes.length+"개 / 연결 "+edges.length+"개":nodes.length+" nodes / "+edges.length+" links"}/>
    </View>
    <View onLayout={event=>setWidth(event.nativeEvent.layout.width)} style={{...border(colors),backgroundColor:colors.surface0,minHeight:100,overflow:"hidden"}}>
      {failure?<View style={{padding:16,gap:8}}><Text accessibilityRole="alert" style={{color:colors.statusDanger}}>Could not render diagram</Text><Text style={caption(colors)}>{failure}</Text>{nodes.map(node=><Pressable key={node.id} accessibilityRole="button" accessibilityState={{selected:node.id===selected}} onPress={()=>setSelected(previous=>previous===node.id?undefined:node.id)} style={{...inset(colors),borderColor:node.id===selected?colors.accent:colors.border}}><Text style={body(colors)}>{node.text}</Text></Pressable>)}</View>:null}
      {!image&&!failure?<View style={{padding:16}}><Text style={caption(colors)}>Rendering diagram…</Text></View>:null}
      {image&&!failure?<HtmlFrame ref={frame} html={diagramDocument(image)} autoHeight={{min:100,max:1400}} csp={{resourceDomains:[],connectDomains:[]}}
        onMessage={message=>{
          if(message==="ready"){frame.current?.postMessage({selected:nodes.findIndex(node=>node.id===selected),related:nodes.map((node,index)=>edges.some(edge=>(edge.from===selected&&edge.to===node.id)||(edge.to===selected&&edge.from===node.id))?index:-1).filter(index=>index>=0)});return;}
          if(typeof message!=="number"||!Number.isInteger(message)||!nodes[message])return;
          const id=nodes[message].id;
          setSelected(previous=>previous===id?undefined:id);
        }} onError={event=>setFailure(event.message)}/>:null}
    </View>
    <View style={[row,{justifyContent:"space-between"}]}>
      <Action colors={colors} label={ko?"이전 단계":"Previous step"} disabled={index<=0} onPress={()=>setSelected(nodes[index-1].id)}/>
      <Text selectable style={caption(colors)}>{active?index+1+" / "+nodes.length:ko?"노드 선택":"Select a node"}</Text>
      <Action colors={colors} label={index<0?ko?"단계별 보기":"Start walkthrough":ko?"다음 단계":"Next step"} disabled={index===nodes.length-1} onPress={()=>setSelected(nodes[index+1].id)}/>
    </View>
    {active?<View style={{...inset(colors),gap:8}}>
      <Text selectable style={heading(colors)}>{active.text}</Text>
      {active.detail?<Text selectable style={body(colors)}>{active.detail}</Text>:null}
      {edges.some(edge=>edge.to===active.id)?<Text selectable style={caption(colors)}>{ko?"들어오는 연결":"Incoming"}</Text>:null}
      {edges.filter(edge=>edge.to===active.id).map(edge=><Text selectable key={"in:"+edge.from} style={body(colors)}>← {nodes.find(node=>node.id===edge.from)?.text}</Text>)}
      {edges.some(edge=>edge.from===active.id)?<Text selectable style={caption(colors)}>{ko?"나가는 연결":"Outgoing"}</Text>:null}
      {edges.filter(edge=>edge.from===active.id).map(edge=><Text selectable key={"out:"+edge.to} style={body(colors)}>→ {nodes.find(node=>node.id===edge.to)?.text}</Text>)}
      {!edges.some(edge=>edge.from===active.id||edge.to===active.id)?<Text selectable style={caption(colors)}>{ko?"연결 없음":"No connections"}</Text>:null}
      <DataQuestion title={String(component.props.title)} target={active.text} context={context}/>
    </View>:null}
  </View>;
}

function diagramDocument({svg,theme}:DiagramSvg) {
  return `<style>:root{${theme}}body{margin:0;overflow:auto}svg{display:block;margin:auto;max-width:100%;height:auto} .pele-node{cursor:pointer;outline:none} .pele-node:focus-visible rect,.pele-node.selected rect{stroke:var(--pele-accent);stroke-width:3} .pele-node.related rect{stroke:var(--pele-accent);stroke-width:1.5}</style>${svg}<script>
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
