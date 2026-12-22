import { parse,render } from "pele";
import { inlineRuns } from "../shared/markdown.ts";
import { diagramSvgSchema,type DiagramRenderInput,type DiagramSvg } from "../shared/diagram.ts";

function safeColor(value:string,fallback:string) {
  return /^(?:#(?:[\da-f]{3}|[\da-f]{4}|[\da-f]{6}|[\da-f]{8})|rgba?\([\d., %]+\)|hsla?\([\d., %]+\))$/i.test(value)?value:fallback;
}

const nodeStyles={
  fieldwork:{radius:8,stroke:1.5,fill:"surface2"},
  ledger:{radius:1,stroke:1,fill:"surface0"},
  paseo:{radius:6,stroke:1,fill:"surface1"},
  editorial:{radius:0,stroke:1.5,fill:"surface0"},
  soft:{radius:11,stroke:0.75,fill:"surface2"},
  aurora:{radius:10,stroke:1.25,fill:"surface1"},
  glass:{radius:16,stroke:1,fill:"surface2"},
  winxp:{radius:4,stroke:1.5,fill:"surface1"},
  win95:{radius:0,stroke:2,fill:"surface2"},
  studio:{radius:5,stroke:1,fill:"surface1"},
} as const;

const diagramSizes={
  compact:{fontSize:12,padding:12},
  normal:{fontSize:14,padding:18},
  large:{fontSize:16,padding:22},
} as const;

export function renderDiagram({nodes,edges,width,colors,styleId="fieldwork",size="normal"}:DiagramRenderInput):DiagramSvg {
  const ids=new Map(nodes.map((node,index)=>[node.id,"n"+index]));
  if(ids.size!==nodes.length||edges.some(edge=>!ids.has(edge.from)||!ids.has(edge.to)||edge.from===edge.to))throw Error("Invalid diagram graph");
  // Only generated identifiers enter Mermaid syntax. Labels are assigned as data to the parsed model.
  const source=["flowchart "+(width>=560?"LR":"TB"),...nodes.map(node=>ids.get(node.id)+'["Node"]'),...edges.map(edge=>ids.get(edge.from)+" --> "+ids.get(edge.to))].join("\n");
  const model=parse(source,{limit:10000,maxEdges:80});
  if(model.type!=="flowchart")throw Error("Expected a flowchart");
  // Preserve input order even when layout reverses a cycle or groups parallel edges.
  model.edges.forEach((edge,index)=>{edge.id="e"+index;});
  for(const node of nodes)model.nodes.get(ids.get(node.id)!)!.text=inlineRuns(node.text).map(run=>{
    let text=run.text.replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;");
    if(run.code)text="<code>"+text+"</code>";
    if(run.bold)text="<b>"+text+"</b>";
    if(run.italic)text="<i>"+text+"</i>";
    if(run.underline)text="<u>"+text+"</u>";
    // Pele wraps styled runs but has no strike tag. Reserve subscript as a marker through layout.
    if(run.strike)text="<sub>"+text+"</sub>";
    return text;
  }).join("");
  const result=render(model,{fontFamily:"inherit",...diagramSizes[size],responsive:false,maxWidth:width,autoDirection:false,links:false,images:false,outputLimit:500000});
  const node=nodeStyles[styleId];
  const accent=safeColor(colors.accent,"#5b7bd5");
  const palette={
    bg:safeColor(colors.surface0,"#ffffff"),fg:safeColor(colors.foreground,"#1f1f1f"),
    muted:safeColor(colors.foregroundMuted,"#777777"),line:safeColor(colors.foregroundMuted,"#777777"),
    surface:safeColor(colors[node.fill],"#f3f3f3"),"surface-alt":safeColor(colors.surface1,"#eeeeee"),
    border:safeColor(styleId==="editorial"?colors.foregroundMuted:colors.border,"#999999"),
    accent,secondary:safeColor(colors.secondary??accent,accent),radius:node.radius+"px","node-stroke":node.stroke+"px",
  };
  const theme=Object.entries(palette).map(([key,value])=>"--pele-"+key+":"+value).join(";");
  const svg=result.svg.replace(/(<tspan\b[^>]*?)( text-decoration="underline")? baseline-shift="sub" font-size="smaller"/g,
    (_,start,underline)=>start+' text-decoration="'+(underline?"underline ":"")+'line-through"');
  return diagramSvgSchema.parse({svg,theme,width:result.width,height:result.height});
}
