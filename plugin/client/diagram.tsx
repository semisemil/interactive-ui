import { useState } from "react";
import { Pressable,ScrollView,Text,View } from "react-native";
import type { SurfaceView } from "../shared/surface";
import { body,border,caption,heading,row,stack,type Colors } from "./design";
import { layoutDiagram,edgeGeometry,nodeWidth,nodeHeight,type DiagramNode,type DiagramEdge } from "./diagram-layout";
import { StatusPill } from "./presentation";

export function Diagram({component,colors}:{component:SurfaceView["components"][number];colors:Colors}) {
  const nodes=component.props.nodes as DiagramNode[],edges=component.props.edges as DiagramEdge[];
  const layout=layoutDiagram(nodes,edges),positions=new Map(layout.nodes.map(node=>[node.id,node]));
  const [selected,setSelected]=useState<string>();
  const active=positions.get(selected??"");
  const related=new Set(edges.filter(edge=>edge.from===selected||edge.to===selected).flatMap(edge=>[edge.from,edge.to]));
  return <View style={stack}>
    <View style={[row,{justifyContent:"space-between"}]}><Text style={heading(colors)}>{String(component.props.title)}</Text><StatusPill colors={colors} label={nodes.length+" nodes / "+edges.length+" links"}/></View>
    <Text style={caption(colors)}>Select a node to highlight its direct connections.</Text>
    <ScrollView horizontal contentContainerStyle={{flexGrow:1,justifyContent:"center",backgroundColor:colors.surface0,borderRadius:8}}>
      <View style={{width:layout.width,height:layout.height}}>
        {edges.map(edge=>{
          const source=positions.get(edge.from)!,target=positions.get(edge.to)!;
          const line=edgeGeometry(source,target);
          const highlighted=selected===edge.from||selected===edge.to;
          const color=highlighted?colors.accent:colors.foregroundMuted;
          return <View key={JSON.stringify([edge.from,edge.to])} pointerEvents="none" style={{position:"absolute",left:0,top:0,right:0,bottom:0}}>
            <View style={{position:"absolute",width:line.length,height:highlighted?3:2,left:(line.x1+line.x2-line.length)/2,top:(line.y1+line.y2)/2,backgroundColor:color,opacity:selected&&!highlighted?0.35:1,transform:[{rotate:line.angle+"deg"}]}}/>
            <Text style={{position:"absolute",left:line.x1+(line.x2-line.x1)*0.72-7,top:line.y1+(line.y2-line.y1)*0.72-9,color,fontSize:14,transform:[{rotate:line.angle+"deg"}]}}>▶</Text>
          </View>;
        })}
        {layout.nodes.map(node=><Pressable key={node.id} accessibilityRole="button" accessibilityLabel={node.text} accessibilityState={{selected:selected===node.id}}
          onPress={()=>setSelected(previous=>previous===node.id?undefined:node.id)} style={{...border(colors),borderColor:selected===node.id||related.has(node.id)?colors.accent:colors.border,backgroundColor:selected===node.id?colors.accent:colors.surface2,
            position:"absolute",left:node.x,top:node.y,width:nodeWidth,height:nodeHeight,padding:8,justifyContent:"center",alignItems:"center"}}>
          <Text numberOfLines={3} style={[body(colors),{textAlign:"center",fontWeight:"600",color:selected===node.id?colors.accentForeground:colors.foreground}]}>{node.text}</Text>
        </Pressable>)}
      </View>
    </ScrollView>
    {active?<View style={{...border(colors),padding:12,gap:6}}><Text style={heading(colors)}>{active.text}</Text>
      {edges.some(edge=>edge.to===active.id)?<Text style={caption(colors)}>Incoming</Text>:null}
      {edges.filter(edge=>edge.to===active.id).map(edge=><Text key={"in:"+edge.from} style={body(colors)}>← {positions.get(edge.from)?.text}</Text>)}
      {edges.some(edge=>edge.from===active.id)?<Text style={caption(colors)}>Outgoing</Text>:null}
      {edges.filter(edge=>edge.from===active.id).map(edge=><Text key={"out:"+edge.to} style={body(colors)}>→ {positions.get(edge.to)?.text}</Text>)}
      {!edges.some(edge=>edge.from===active.id||edge.to===active.id)?<Text style={caption(colors)}>No connections</Text>:null}
    </View>:null}
  </View>;
}
