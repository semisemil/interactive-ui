import {trackMark} from "../shared/coordinates.ts";
import {decimalResult,sliderGrid} from "../shared/decimal.ts";
import {linkedDisplay} from "../shared/links.ts";
import {displayValue} from "../shared/markdown.ts";
import {isMarkTrack,type Measurements,type Ranges,type Values} from "../shared/scene.ts";
import type {Component,Json} from "../shared/surface.ts";

type Sample=string|number;
export type SceneSize={samples:Sample[]; characters:number};

// displayValue can emit 21 integer digits, six separators and a sign.
// This number is only a size reference, never a replacement for a result.
const wideNumber=-888_888_888_888_888_888_888;

function resultSize(view:Component, ranges:Ranges, components:ReadonlyMap<string,Component>):SceneSize|undefined {
  const {type,props}=view;
  const bounded=type==="Metric" && props.max!==undefined;
  const marked=type==="Track" && isMarkTrack(props) ? props.mark : undefined;
  const expressions=type==="Swatch" ? props.rgb as Json[] : type==="Chart" ? props.values as Json[] :
    bounded ? [props.value,props.max] :
    marked ? marked.marks.flatMap(m=>"at" in m?[m.at]:"from" in m?[m.from,m.to]:[m.center,m.radius]) :
    type==="Track" ? Object.values(props.mark as Record<string,Json>) :
    type==="Metric" ? [props.value] :
    type==="Text" ? [props.text] : [];
  const labels=new Set<Sample>(), keys=new Set<string>();
  let terms=0, numeric=false;
  function visit(expr:Json,outcome:boolean) {
    terms++;
    if (Array.isArray(expr)) {
      const conditional=typeof expr[0]==="string" && expr[0].trim()==="if";
      if (outcome && !conditional) numeric=true;
      expr.slice(1).forEach((item,index)=>visit(item,outcome && conditional && index>0));
    } else if (typeof expr==="string" && expr.startsWith("@") && Object.hasOwn(ranges,expr.slice(1))) {
      keys.add(expr.slice(1));
      if (outcome) numeric=true;
    } else if (outcome && typeof expr==="string") labels.add(expr);
    else if (outcome) numeric=true;
  }
  for(const expr of expressions)visit(expr,type==="Text" || type==="Metric");
  if (!keys.size) return;
  if (type==="Swatch") return {samples:["RGB 255, 255, 255"],characters:0};
  if (labels.size && !numeric) return {samples:[...labels],characters:0};

  // Measure the normal projection on small grids, never on each pointer move.
  // Cap layout work (not editing precision) for large or high-dimensional inputs.
  // The two amounts can wrap independently at the separator.
  function ratio(left:number,right:number) {
    const sample="8".repeat(left)+" / "+"8".repeat(right);
    return {samples:[sample],characters:sample.length};
  }
  let states:Values[]=[{}];
  const direct=expressions.every(expr=>!Array.isArray(expr));
  // A ruler with whole-number coordinates needs only its extrema and span,
  // regardless of the number of independent handles on that ruler.
  if (marked && direct && [props.min,props.max,...(marked.inside??[]),...expressions.filter(e=>typeof e==="number"),
    ...[...keys].flatMap(k=>ranges[k])].every(Number.isSafeInteger)) {
    const limits=[props.min,props.max,decimalResult(["-",Number(props.max),Number(props.min)])];
    return {samples:[],characters:Math.max(...limits.map(n=>displayValue(n).length))};
  }
  for (const key of keys) {
    const [lo,hi,step=1]=ranges[key];
    const ends=direct && [lo,hi,step].every(Number.isSafeInteger);
    const length=ends?2:Math.ceil((hi-lo)/step)+1;
    if (length*states.length*terms>2048) {
      const width=displayValue(wideNumber).length;
      if (bounded) return ratio(width,width);
      const span=type==="Track" && !marked && !("at" in (props.mark as object));
      return {samples:[...labels,wideNumber],characters:span?3*width+2:width};
    }
    const grid=sliderGrid(lo,hi,step);
    const values=ends?[lo,grid.max]:Array.from({length},(_,i)=>grid.adjust(lo,i));
    states=states.flatMap(state=>values.map(value=>({...state,[key]:value})));
  }
  let widest:Sample|undefined, characters=0, numerator=0, denominator=0;
  function measure(value:Json) {
    if (typeof value!=="number" && typeof value!=="string" || labels.has(value)) return;
    const width=displayValue(value).length;
    if (width>characters) {characters=width;widest=value;}
  }
  const drafts=new Map<string,Json>();
  for (const state of states) {
    const result=linkedDisplay(view,components,drafts,state)?.props;
    if (!result) continue;
    if (type==="Chart") (result.values as Json[]).forEach(measure);
    else if (bounded) {
      numerator=Math.max(numerator,displayValue(result.value).length);
      denominator=Math.max(denominator,displayValue(result.max).length);
    } else if (marked) {
      const {rows,guide}=result.measured as Measurements;
      for (const {from,to,at,left,right} of rows) {
        [from,to,at,left,right].forEach(measure);
        if (at!==null) measure(decimalResult(["-",to,at]));
      }
      if (guide) measure(Math.abs(guide.gap));
    } else if (type==="Track") {
      // Other states in the bounding box may be unreachable (e.g. reversed ends).
      try {
        const mark=trackMark(result,state);
        if (mark.at!==undefined) measure(String(mark.at));
        else measure([mark.from,mark.to,decimalResult(["-",mark.to,mark.from])].join(" "));
      } catch { continue; }
    } else measure(type==="Metric"?result.value:result.text);
  }
  if (bounded) return ratio(numerator,denominator);
  if (widest!==undefined) labels.add(widest);
  return {samples:[...labels],characters};
}

export function sceneSizes(components:ReadonlyMap<string,Component>) {
  const sizes=new Map<string,SceneSize>();
  for (const scene of components.values()) {
    if (scene.type!=="Scene") continue;
    for (const id of scene.children!) {
      const size=resultSize(components.get(id)!,scene.props.ranges as Ranges,components);
      if (size) sizes.set(id,size);
    }
  }
  return sizes;
}
