import {combineTerms,formulaMapper} from "./formula.ts";
import {decimalResult,type Calculation} from "./decimal.ts";
import {stateReference,stateValue,type PlayFrame} from "./play.ts";
import {isMarkTrack,measureMarks} from "./scene.ts";
import type {Component,Json} from "./surface.ts";

type Fields=Record<string,Json>;

function reference(value:Json,state?:Fields) {
  if(typeof value!=="string" || !state || !stateReference.safeParse(value).success ||
    !Object.hasOwn(state,value.slice(1).split(".")[0]))throw Error("Unknown state reference: "+String(value));
  return value;
}

type ReadInput=(id:Json,allowed:string[])=>Json;
function selection(focus:Json,names:string[],input:ReadInput) {
  if(!focus || typeof focus!=="object" || Array.isArray(focus))throw Error("Expected a Select reference");
  const value=input(focus.$,["Select"]);
  if(typeof value!=="string" || value && !names.includes(value))throw Error("Focus must match a visible id or series");
  return value;
}

export type Series={name:string;values:Json};
function isSchedule(v:Json):v is {at:(string|number)[]} {
  return !!v && typeof v==="object" && !Array.isArray(v) && Array.isArray(v.at);
}
type PlotOptions={rule?:number;focus?:Json;flows?:[string,string,Json][]};
export type SampledPlot={
  labels:string[];series:{name:string;values:number[]}[];
  flows?:{from:string;to:string;values:number[]}[];
};

// Resolve controls, but keep @references as data until a concrete frame is
// available. A selected label is always data, even if it begins with "@".
export function bindCoordinates(component:Component,input:ReadInput,quoted:(text:string,peer?:Json)=>Json,state?:Fields,remaining=512):Component {
  const {type,props}=component;
  const bind=formulaMapper((atom,comparedTo)=>{
    if(typeof atom==="number"||typeof atom==="boolean")return Number(atom);
    const comparison=comparedTo!==undefined;
    if(typeof atom==="string" && !atom.startsWith("@"))return quoted(atom,comparedTo);
    if(atom && typeof atom==="object" && !Array.isArray(atom) && Object.keys(atom).length===1 && typeof atom.$==="string"){
      const allowed=["Slider","NumberInput","Checkbox"];
      if(comparison)allowed.push("Select");
      const value=input(atom.$,allowed);
      if(comparison&&typeof value==="string")return {label:value};
      return typeof value==="boolean"?Number(value):typeof value==="number"?value:null;
    }
    return reference(atom,state);
  },Math.min(128,remaining));
  if(type==="Track"){
    if(props.spans)return component;
    const {min,max}=props;
    if(typeof min!=="number"||typeof max!=="number"||min>=max||!Number.isFinite(max-min))throw Error("Track needs a finite increasing range");
    if(isMarkTrack(props))return {...component,props:{...props,measured:measureMarks(props,state,input,remaining)}};
    const mark=Object.fromEntries(Object.entries(props.mark as Fields).map(([key,value])=>[key,value===null?null:bind(value)]));
    return {...component,props:{...props,mark}};
  }
  if(type==="Diagram"){
    if(props.focus===undefined)return component;
    if(typeof props.focus==="object" && props.focus && "source" in props.focus){
      const {source}=props.focus as {source:string};
      const edges=props.edges as {from:string;to:string;open?:boolean|{$:string}}[];
      const open=edges.map(e=>typeof e.open==="object"?input(e.open.$,["Checkbox"]):e.open!==false);
      const reached=new Set([source]);
      // Set iteration also visits new entries; each reachable node runs once.
      for(const node of reached)edges.forEach(({from,to},i)=>{if(from===node&&open[i])reached.add(to);});
      const nodes=props.nodes as {id:string}[];
      const network={
        source:nodes.findIndex(n=>n.id===source),
        reached:nodes.map(n=>reached.has(n.id)),
        links:edges.map(({from},i)=>!open[i]?"closed":reached.has(from)?"live":"idle"),
      };
      return {...component,props:{...props,network}};
    }
    if(typeof props.focus==="string"){reference(props.focus,state);return component;}
    const selected=selection(props.focus,(props.nodes as {id:string}[]).map(node=>node.id),input);
    return {...component,props:{...props,selected}};
  }
  const {rule,focus,flows}=props.options as PlotOptions??{};
  if(rule!==undefined&&props.kind!=="line")throw Error("Plot rule needs lines");
  const rows=props.series as Series[], names=rows.map(s=>s.name);
  if(Array.isArray(props.labels)){
    if(props.kind==="events"||props.kind==="units"||flows)
      throw Error("Plot flows, events and units require a Play axis");
    for(const {values} of rows){
      if(!Array.isArray(values)||values.length!==props.labels.length||values.some(v=>typeof v!=="number"))
        throw Error("Each series needs one value per label");
    }
    if(focus===undefined)return component;
    return {...component,props:{...props,options:{...props.options as Fields,focus:selection(focus,names,input)}}};
  }
  reference(props.labels,state);
  if(!["line","events","units"].includes(String(props.kind)))throw Error("Expected line, events or units for a Play axis");
  if(rows.length>12 || names.some(name=>name.length>100))throw Error("Use up to 12 short series names for playback");
  const series=rows.map(({name,values})=>{
    if(!isSchedule(values))return {name,values:bind(values)};
    if(props.kind!=="events")throw Error("Listed occurrences need event lanes");
    return {name,values};
  });
  const options:Fields={};
  if(rule!==undefined)options.rule=rule;
  if(focus!==undefined)options.focus=selection(focus,names,input);
  if(flows){
    if(props.kind!=="units")throw Error("Flows need grouped units");
    const seen=new Set<string>();
    options.flows=flows.map(([from,to,expr])=>{
      const key=JSON.stringify([from,to]);
      if(!names.includes(from)||!names.includes(to)||seen.has(key))throw Error("Expected unique flow pairs between series");
      seen.add(key);
      return [from,to,bind(expr)];
    });
  }
  return {...component,props:{...props,series,options}};
}

function frameNumber(state:Fields) {
  const map=formulaMapper((atom,comparedTo)=>{
    if(atom && typeof atom==="object" && !Array.isArray(atom) && typeof atom.label==="string")return atom.label;
    const value=typeof atom==="string"&&atom.startsWith("@")?stateValue(state,atom):atom;
    if(typeof value==="string"&&comparedTo!==undefined)return value;
    return typeof value==="boolean"?Number(value):typeof value==="number"?value:NaN;
  },512,combineTerms);
  return (expr:Json)=>{
    const value=decimalResult(map(expr) as Calculation);
    if(!Number.isFinite(value))throw Error("Expected a finite coordinate");
    return value;
  };
}

export function frameFields(frame:PlayFrame) {
  return {...frame.state,step:frame.step};
}

// One value per ordinal, including repeated @step during intermediate scans.
// Stable domains can use the whole trajectory without making cursor history mutable.
export function samplePlot(props:Fields,frames:readonly PlayFrame[]):SampledPlot {
  const labels:string[]=[];
  const sources=props.series as Series[];
  const series=sources.map(({name})=>({name,values:[] as number[]}));
  // Literal occurrences use axis labels, not frame ordinals. A repeated
  // label can match again; seeking still uses the frame ordinal.
  const schedules=sources.map(({values})=>isSchedule(values)?new Set(values.at):null);
  const {flows}=props.options as PlotOptions;
  const contributions=flows?.map(([from,to])=>({from,to,values:[] as number[]}));
  const count=(n:number)=>{
    if(!Number.isSafeInteger(n)||n<0)throw Error("Expected a nonnegative integer count");
    return n;
  };
  for(const [i,frame] of frames.entries()){
    const state=frameFields(frame);
    const label=stateValue(state,String(props.labels));
    if((typeof label!=="number"&&typeof label!=="string")||String(label).length>100)throw Error("Expected a short axis label");
    labels.push(String(label));
    const number=frameNumber(state);
    let total=0;
    for(const [s,row] of series.entries()){
      const schedule=schedules[s];
      const value=schedule?Number(schedule.has(label)):number(sources[s].values);
      if(props.kind==="events"&&value!==0&&value!==1)throw Error("Expected a 0/1 event");
      if(props.kind==="units")total=count(total+count(value));
      row.values.push(value);
      if(i && contributions && contributions.filter(flow=>flow.to===row.name)
        .reduce((sum,flow)=>count(sum+flow.values[i-1]),0)!==value)throw Error("Flow counts do not match destination");
    }
    if(i+1<frames.length)flows?.forEach(([from,,expr],s)=>{
      const amount=count(number(expr));
      if(amount && !series.find(row=>row.name===from)!.values[i])throw Error("Missing source units");
      contributions![s].values.push(amount);
    });
  }
  return {labels,series,flows:contributions};
}

export function trackMark(props:Fields,state:Fields={}) {
  const number=frameNumber(state);
  const point=(value:Json)=>{
    const n=number(value);
    if(n<Number(props.min)||n>Number(props.max))throw Error("Point outside track");
    return n;
  };
  const mark=props.mark as Fields;
  if(Object.hasOwn(mark,"at")){
    const via=mark.via===undefined || mark.via===null ||
      typeof mark.via==="string" && stateValue(state,mark.via)===null?undefined:point(mark.via);
    return {at:point(mark.at),dir:mark.dir===undefined?undefined:Math.sign(number(mark.dir)),via};
  }
  const from=point(mark.from),to=point(mark.to);
  if(from>to)throw Error("Reversed interval");
  return {from,to};
}

export function diagramVisits(frames:readonly PlayFrame[],focus:string,ids:string[]) {
  return frames.map(frame=>{
    const id=stateValue(frameFields(frame),focus);
    if(typeof id!=="string"||!ids.includes(id))throw Error("Expected a diagram node id");
    return id;
  });
}

export function nearestVisit(visits:string[],id:string,at:number) {
  let nearest:number|undefined;
  for(const [i,value] of visits.entries())if(value===id && (nearest===undefined || Math.abs(i-at)<Math.abs(nearest-at)))nearest=i;
  return nearest;
}

export type Cell=[number,number];
// Coordinates are one-based in the authoring contract. Evaluate each mapping
// once on the source. A center or overlapping destination is never inverted twice.
export function gridTargets(row:number,col:number,props:Fields):Cell[] {
  const targets:Cell[]=[[row,col]];
  const number=frameNumber({r:row,c:col});
  for(const [a,b] of props.transforms as Json[][]??[]){
    const r=number(a),c=number(b);
    if(!Number.isInteger(r)||!Number.isInteger(c)||r<1||r>Number(props.rows)||c<1||c>Number(props.cols))
      throw Error("Cell transform outside grid");
    if(!targets.some(([y,x])=>r===y&&c===x))targets.push([r,c]);
  }
  return targets;
}

export function checkGrid(props:Fields) {
  if(!Array.isArray(props.transforms))return;
  const map=formulaMapper(v=>typeof v==="number"?v:reference(v,{r:1,c:1}),64);
  for(const pair of props.transforms as Json[][])pair.forEach(map);
  for(let r=1;r<=Number(props.rows);r++)for(let c=1;c<=Number(props.cols);c++)gridTargets(r,c,props);
}

export function toggleCells(cells:Cell[],targets:Cell[]) {
  const keys=targets.map(String);
  const next=cells.filter(cell=>!keys.includes(String(cell)));
  return cells.some(cell=>String(cell)===keys[0])?next:[...next,...targets];
}
