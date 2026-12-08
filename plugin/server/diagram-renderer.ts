import { parse,render } from "pele";
import { diagramSvgSchema,type DiagramRenderInput,type DiagramSvg } from "../shared/diagram";

function safeColor(value:string,fallback:string) {
  return /^(?:#(?:[\da-f]{3}|[\da-f]{4}|[\da-f]{6}|[\da-f]{8})|rgba?\([\d., %]+\)|hsla?\([\d., %]+\))$/i.test(value)?value:fallback;
}

export function renderDiagram({nodes,edges,width,colors}:DiagramRenderInput):DiagramSvg {
  const ids=new Map(nodes.map((node,index)=>[node.id,"n"+index]));
  if(ids.size!==nodes.length||edges.some(edge=>!ids.has(edge.from)||!ids.has(edge.to)||edge.from===edge.to))throw Error("Invalid diagram graph");
  // Only generated identifiers enter Mermaid syntax. Labels are assigned as data to the parsed model.
  const source=["flowchart "+(width>=560?"LR":"TB"),...nodes.map(node=>ids.get(node.id)+'["Node"]'),...edges.map(edge=>ids.get(edge.from)+" --> "+ids.get(edge.to))].join("\n");
  const model=parse(source,{limit:10000,maxEdges:80});
  if(model.type!=="flowchart")throw Error("Expected a flowchart");
  for(const node of nodes)model.nodes.get(ids.get(node.id)!)!.text=node.text;
  const result=render(model,{fontFamily:"Arial, sans-serif",fontSize:14,padding:18,responsive:false,maxWidth:width,autoDirection:false,links:false,images:false,outputLimit:500000});
  const palette={
    bg:safeColor(colors.surface0,"#ffffff"),fg:safeColor(colors.foreground,"#1f1f1f"),
    muted:safeColor(colors.foregroundMuted,"#777777"),line:safeColor(colors.foregroundMuted,"#777777"),
    surface:safeColor(colors.surface2,"#f3f3f3"),"surface-alt":safeColor(colors.surface1,"#eeeeee"),
    border:safeColor(colors.border,"#999999"),accent:safeColor(colors.accent,"#5b7bd5"),radius:"8px",
  };
  const theme=Object.entries(palette).map(([key,value])=>"--pele-"+key+":"+value).join(";");
  return diagramSvgSchema.parse({svg:result.svg,theme,width:result.width,height:result.height});
}