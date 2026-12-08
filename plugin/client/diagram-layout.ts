export type DiagramNode={id:string;text:string};
export type DiagramEdge={from:string;to:string};
export type PositionedNode=DiagramNode&{x:number;y:number};
export const nodeWidth=144,nodeHeight=64;

export function layoutDiagram(nodes:readonly DiagramNode[],edges:readonly DiagramEdge[]) {
  const remaining=new Set(nodes.map(node=>node.id));
  const layers:DiagramNode[][]=[];
  while(remaining.size){
    let layer=nodes.filter(node=>remaining.has(node.id)&&!edges.some(edge=>edge.to===node.id&&remaining.has(edge.from)));
    // A cyclic subgraph still gets a stable layout, with backward arrows rather than losing nodes.
    if(!layer.length)layer=nodes.filter(node=>remaining.has(node.id)).slice(0,1);
    for(const node of layer)remaining.delete(node.id);
    layers.push(layer);
  }
  const spacingX=36,spacingY=48;
  const width=Math.max(1,...layers.map(layer=>layer.length))*(nodeWidth+spacingX)-spacingX+24;
  const height=layers.length*(nodeHeight+spacingY)-spacingY+24;
  const positioned:PositionedNode[]=layers.flatMap((layer,index)=>layer.map((node,column)=>({...node,
    x:(width-(layer.length*(nodeWidth+spacingX)-spacingX))/2+column*(nodeWidth+spacingX),
    y:12+index*(nodeHeight+spacingY),
  })));
  return {nodes:positioned,width,height};
}

export function edgeGeometry(source:PositionedNode,target:PositionedNode){
  const dx=target.x-source.x,dy=target.y-source.y;
  const exit=Math.min(dx===0?Infinity:nodeWidth/2/Math.abs(dx),dy===0?Infinity:nodeHeight/2/Math.abs(dy));
  const x1=source.x+nodeWidth/2+dx*exit,y1=source.y+nodeHeight/2+dy*exit;
  const x2=target.x+nodeWidth/2-dx*exit,y2=target.y+nodeHeight/2-dy*exit;
  return {x1,y1,x2,y2,length:Math.hypot(x2-x1,y2-y1),angle:Math.atan2(dy,dx)*180/Math.PI};
}
