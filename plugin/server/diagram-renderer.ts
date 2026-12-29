import { type RenderOptions } from "pele";
import { Worker } from "node:worker_threads";
import { parseFragment, type DefaultTreeAdapterTypes } from "parse5";
import peleSource from "./pele.generated.ts";
import { inlineRuns } from "../shared/markdown.ts";
import { diagramSvgSchema,type DiagramRenderInput,type DiagramRenderResult,type DiagramSvg,type GraphRenderInput } from "../shared/diagram.ts";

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

export async function renderDiagram(input:DiagramRenderInput):Promise<DiagramRenderResult> {
  const {width,size="normal"}=input;
  const options={fontFamily:"inherit",...diagramSizes[size],responsive:false,maxWidth:width,autoDirection:false,links:false,images:false,outputLimit:500000};
  const theme=diagramTheme(input);
  const {source,labels}="mermaid" in input?{source:input.mermaid,labels:undefined}:graphSource(input);
  return renderPele(source,options,theme,labels);
}

function graphSource(input:GraphRenderInput) {
  const {width,nodes,edges}=input;
  const ids=new Map(nodes.map((node,index)=>[node.id,"n"+index]));
  if(ids.size!==nodes.length||edges.some(edge=>!ids.has(edge.from)||!ids.has(edge.to)||edge.from===edge.to))throw Error("Invalid diagram graph");
  // Only generated identifiers enter Mermaid syntax. Labels are assigned as data to the parsed model.
  const source=["flowchart "+(width>=560?"LR":"TB"),...nodes.map(node=>ids.get(node.id)+'["Node"]'),...edges.map(edge=>ids.get(edge.from)+" --> "+ids.get(edge.to))].join("\n");
  const labels=nodes.map(node=>inlineRuns(node.text).map(run=>{
    let text=run.text.replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;");
    if(run.code)text="<code>"+text+"</code>";
    if(run.bold)text="<b>"+text+"</b>";
    if(run.italic)text="<i>"+text+"</i>";
    if(run.underline)text="<u>"+text+"</u>";
    // Pele wraps styled runs but has no strike tag. Reserve subscript as a marker through layout.
    if(run.strike)text="<sub>"+text+"</sub>";
    return text;
  }).join(""));
  return {source,labels};
}

function diagramTheme({styleId="fieldwork",colors}:DiagramRenderInput) {
  const node=nodeStyles[styleId];
  const accent=safeColor(colors.accent,"#5b7bd5");
  const palette={
    bg:safeColor(colors.surface0,"#ffffff"),fg:safeColor(colors.foreground,"#1f1f1f"),
    muted:safeColor(colors.foregroundMuted,"#777777"),line:safeColor(colors.foregroundMuted,"#777777"),
    surface:safeColor(colors[node.fill],"#f3f3f3"),"surface-alt":safeColor(colors.surface1,"#eeeeee"),
    border:safeColor(styleId==="editorial"?colors.foregroundMuted:colors.border,"#999999"),
    accent,secondary:safeColor(colors.secondary??accent,accent),radius:node.radius+"px","node-stroke":node.stroke+"px",
  };
  return Object.entries(palette).map(([key,value])=>"--pele-"+key+":"+value).join(";");
}

const elements=new Set("svg g path rect line circle ellipse polyline polygon text tspan title desc defs marker linearGradient stop".split(" "));
const attributes=new Set(("xmlns class viewBox width height id role aria-roledescription aria-labelledby aria-describedby aria-hidden data-id data-icon "+
  "x y x1 y1 x2 y2 r rx ry cx cy d points transform preserveAspectRatio fill-opacity opacity stroke-width stroke-linecap stroke-linejoin stroke-dasharray "+
  "font-size font-style font-weight text-decoration baseline-shift text-anchor space overflow pointer-events offset gradientUnits refX refY orient markerWidth markerHeight").split(" "));
const styles=new Set(("color fill stroke stroke-width stroke-dasharray opacity fill-opacity stroke-opacity rx font font-size font-weight font-style font-family "+
  "letter-spacing word-spacing text-transform text-decoration direction").split(" "));

function safeValue(value:string) {
  // Permit only Pele's color functions and variables, never CSS escapes or comments.
  return /^[\w#.,% )-]+$/.test(value.replace(/\b(?:var|rgba?|hsla?|color-mix)\(/gi,""));
}

function allowedSvgNode(node:DefaultTreeAdapterTypes.ChildNode):boolean {
  if(!("tagName" in node))return node.nodeName==="#text";
  if(node.namespaceURI!=="http://www.w3.org/2000/svg"||!elements.has(node.tagName))return false;
  for(const {name,value} of node.attrs){
    if(name==="style"){
      for(const declaration of value.split(";")){
        if(!declaration.trim())continue;
        const [key,...rest]=declaration.split(":");
        if(!(styles.has(key.trim())||/^--_[a-z]+$/.test(key))||!safeValue(rest.join(":")))return false;
      }
    }else if(["fill","stroke","color","stop-color","font-family","marker-start","marker-end","marker-mid"].includes(name)){
      if(!safeValue(value)&&!/^url\(#[\w-]+\)$/.test(value))return false;
    }else if(!attributes.has(name))return false;
  }
  return node.childNodes.every(allowedSvgNode);
}

// Only the locked Pele distribution is generated. The worker protocol ships with its caller.
const workerSource=peleSource+String.raw`
const {parentPort,workerData}=require("node:worker_threads");
const {source,options,labels}=workerData;
try {
  const model=pele.parse(source,{limit:10000,maxEdges:80});
  // Unnamed mind-map nodes inherit their text as ID, even on unrelated branches.
  if(model.type==="mindmap"){
    const reserved=new Set(model.nodes.map(n=>n.nodeId));
    const seen=new Set();
    for(const n of model.nodes){
      if(seen.has(n.nodeId)){
        let key=n.nodeId+"#"+n.id;
        while(reserved.has(key))key+="#";
        n.nodeId=key;
        reserved.add(key);
      }
      seen.add(n.nodeId);
    }
  }
  if(labels){
    model.edges.forEach((edge,index)=>{edge.id="e"+index;});
    labels.forEach((text,index)=>{model.nodes.get("n"+index).text=text;});
  }
  let {svg,width,height}=pele.render(model,options);
  if(labels)svg=svg.replace(/(<tspan\b[^>]*?)( text-decoration="underline")? baseline-shift="sub" font-size="smaller"/g,
    (_,start,underline)=>start+' text-decoration="'+(underline?"underline ":"")+'line-through"');
  const categories=model.type==="xychart"?model.plots.map(plot=>plot.data.map(([key])=>String(key))):undefined;
  parentPort.postMessage({svg,width,height,links:connections(model),categories});
} catch(error) {
  const failure={code:error instanceof RangeError?"limit":"render"};
  if(error instanceof pele.PeleError){
    failure.code=error.code;
    if(error.line>0)failure.line=error.line;
    if(error.column>0)failure.column=error.column;
  }
  parentPort.postMessage({error:failure});
}

// Match Pele's SVG data-id, including where it differs from the parser's ID.
function connections(m){
  switch(m.type){
    case "sequence":
      // Notes have endpoints too, but consume no arrow in the author's details.
      const NOTE=2;
      return m.messages.flatMap(({id,from,to,type})=>from&&to&&type!==NOTE?[{id:"i"+id,from,to}]:[]);
    case "flowchart": case "agentflow": case "swimlane": case "block":
      return m.edges.map(({id,start,end})=>({id,from:start,to:end}));
    case "state": case "class":
      return m.relations.map(({id1:from,id2:to},i)=>({id:m.type==="state"?"edge"+i:"id_"+from+"_"+to+"_"+(i+1),from,to}));
    case "er":{
      const names=new Map([...m.entities].map(([key,item])=>[item.id,key]));
      return m.relationships.map(({entityA:a,entityB:b},i)=>({id:"id_"+a+"_"+b+"_"+i,from:names.get(a),to:names.get(b)}));
    }
    case "architecture":return m.edges.map(({lhsId:from,rhsId:to})=>({id:from+"-"+to,from,to}));
    case "c4":return m.rels.map(({from,to})=>({id:from+"-"+to,from,to}));
    case "sankey":return m.links.map(({source,target})=>({id:source.id+"->"+target.id,from:source.id,to:target.id}));
    case "wardley":return m.links.map(({source:from,target:to})=>({id:from+"-"+to,from,to}));
    case "requirement":return m.relations.map(({src:from,dst:to},i)=>({id:from+"-"+to+"-"+i,from,to}));
    case "usecase":return m.relationships.map(({id,source:from,target:to})=>({id,from,to}));
    case "mindmap":{
      const parent=new Map(m.nodes.flatMap(n=>n.children.map(child=>[child.id,n.nodeId])));
      return m.nodes.filter(n=>parent.has(n.id)).map(n=>({id:"branch"+n.id,from:parent.get(n.id),to:n.nodeId}));
    }
    case "gitGraph":return [...m.commits.values()].flatMap(c=>c.parents.map(from=>({id:JSON.stringify([from,c.id]),from,to:c.id})));
    default:return [];
  }
}
`;

const waiting:Array<()=>void>=[];
let slots=4;

async function renderPele(source:string,options:RenderOptions,theme:string,labels?:string[]):Promise<DiagramRenderResult> {
  if(source.length>10000)return {error:{code:"limit"}};
  if(!source.trim())return {error:{code:"invalid-input"}};
  const directive=/^\s*---|%%\s*\{|(?:^|[;\n\r])\s*(?:click|links?)\s+/i;
  const external=/<\s*(?:script|foreignObject|img|image|iframe|a)\b|@\{[^}]*\b(?:href|img|image)\s*[:=]|url\s*\(\s*[^#]/i;
  if(directive.test(source)||external.test(source))return {error:{code:"unsafe"}};
  // A large answer can request all diagrams in the same frame. Bound total worker memory too.
  if(slots>0)slots--;
  else if(waiting.length>=64)return {error:{code:"limit"}};
  else await new Promise<void>(resolve=>waiting.push(resolve));
  try {
    const result=await new Promise<Omit<DiagramSvg,"theme">|Exclude<DiagramRenderResult,DiagramSvg>>(resolve=>{
      const worker=new Worker(workerSource,{eval:true,execArgv:[],workerData:{source,options,labels},
        resourceLimits:{maxOldGenerationSizeMb:64,maxYoungGenerationSizeMb:8,stackSizeMb:4}});
      const timer=setTimeout(()=>{
        resolve({error:{code:"limit"}});
        void worker.terminate();
      },3000);
      worker.once("message",resolve);
      worker.once("error",error=>resolve({error:{code:"code" in error&&error.code==="ERR_WORKER_OUT_OF_MEMORY"?"limit":"render"}}));
      worker.once("exit",()=>{
        clearTimeout(timer);
        resolve({error:{code:"render"}});
      });
    });
    if("error" in result)return result;
    if(result.svg.length>500000)return {error:{code:"limit"}};
    let malformed=false;
    const {childNodes}=parseFragment(result.svg,{onParseError:()=>{malformed=true;}});
    if(malformed||childNodes.length!==1||childNodes[0].nodeName!=="svg"||!allowedSvgNode(childNodes[0]))return {error:{code:"unsafe"}};
    return diagramSvgSchema.parse({...result,theme});
  }catch{
    return {error:{code:"render"}};
  }finally{
    const next=waiting.shift();
    if(next)next();
    else slots++;
  }
}
