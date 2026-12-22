import {z} from "zod";
import {drawingSources,handles,type Drawing} from "./drawing.ts";
import {validControl} from "./controls.ts";
import {decimalDistance, decimalResult, sliderGrid, type Calculation} from "./decimal.ts";
import {formulaMapper} from "./formula.ts";
import {writeTarget} from "./model-path.ts";
import type {Component, Json} from "./surface.ts";
import {separation, type SpanPart} from "./placement.ts";
import {sceneKey as key} from "./scene-wire.ts";

export const sceneValues = z.record(key, z.number());
export const sceneRanges = z.record(key, z.tuple([z.number(), z.number(), z.number().positive().optional()]));
const coordinate = z.union([z.number(), z.string().min(1),
  z.strictObject({$:z.string()}), z.array(z.json()).min(2).max(4)]);
const common = {
  id:key.optional(),
  label:z.string().max(200).regex(/\S/),
  color:z.enum(["red","blue","green","orange","purple"]).optional(),
};
const drag = z.enum(["move","resize","both"]);
export const markGroup = z.strictObject({
  unit:z.string().max(32).optional(),
  inside:z.tuple([z.number(), z.number()]).optional(),
  compare:z.tuple([z.number().int().positive(), z.number().int().positive()]).optional(),
  marks:z.array(z.union([
    z.strictObject({...common, at:coordinate, drag:z.literal("move").optional()}),
    z.strictObject({...common, from:coordinate, to:coordinate, drag:z.enum([...drag.options,"start","end"]).optional()}),
    z.strictObject({...common, center:coordinate, radius:coordinate, drag:drag.optional()}),
  ])).min(1).max(12),
});

export type Values = z.infer<typeof sceneValues>;
export type Ranges = z.infer<typeof sceneRanges>;
export type MarkGroup = z.infer<typeof markGroup>;
type Mark = MarkGroup["marks"][number];
export type MarkTrack = {min:number; max:number; mark:MarkGroup};
export type Grip = {part:SpanPart; keys:string[]; sign:number};

export function isMarkTrack(props:Component["props"]):props is Component["props"] & MarkTrack {
  const mark = props.mark;
  return !!mark && typeof mark==="object" && "marks" in mark;
}

// Paint and motion must resolve the same paths. Copy only the affected
// branches: the native projection is still the basis for Apply and Undo.
export function sceneView(component:Component,state:Record<string,Json>) {
  if(!component.readBindings)return component;
  const props={...component.props};
  for(const [key,target] of Object.entries(component.readBindings)){
    if(target.startsWith("@") && Object.hasOwn(state,target.slice(1)))writeTarget(props,key,state[target.slice(1)]);
  }
  return {...component,props};
}

const add = (x:number,y:number) => decimalResult(["+",x,y]);
const sub = (x:number,y:number) => decimalResult(["-",x,y]);

// Only direct local coordinates are writable. A derived coordinate never implies an inverse.
export function grips(mark:Mark):Grip[] {
  if (!mark.drag) return [];
  function target(v:Json) {
    if (typeof v!=="string" || !v.startsWith("@")) throw Error("Drag needs a direct @key: "+mark.label);
    return v.slice(1);
  }
  const out:Grip[] = [];
  if ("at" in mark) return [{part:"move",keys:[target(mark.at)],sign:1}];
  const symmetric = "center" in mark;
  const left = symmetric ? mark.center : mark.from;
  const right = symmetric ? mark.radius : mark.to;
  // The other coordinate may be computed, but not from the value being dragged.
  function reads(expr:Json,field:Json):boolean {
    return typeof field==="string" && (expr===field || Array.isArray(expr) && expr.some(part=>reads(part,field)));
  }
  if (reads(left,right) || reads(right,left)) throw Error("Use independent coordinates on an editable mark: "+mark.label);
  if (mark.drag==="move" || mark.drag==="both")
    out.push({part:"move",keys:symmetric?[target(left)]:[target(left),target(right)],sign:1});
  if (mark.drag==="resize" || mark.drag==="both" || mark.drag==="start")
    out.push({part:"start",keys:[target(symmetric?right:left)],sign:symmetric?-1:1});
  if (mark.drag==="resize" || mark.drag==="both" || mark.drag==="end")
    out.push({part:"end",keys:[target(right)],sign:1});
  return out;
}

type External=(id:Json,allowed:string[])=>Json;
function markCalculation(values?:Record<string,Json>,external?:External,remaining=512) {
  const map = formulaMapper(atom => {
    if (typeof atom==="number") return atom;
    if (typeof atom==="string" && atom.startsWith("@") && values && Object.hasOwn(values,atom.slice(1)) && typeof values[atom.slice(1)]==="number")
      return values[atom.slice(1)];
    const id=typeof atom==="string"&&!atom.startsWith("@")?atom:
      atom && typeof atom==="object" && !Array.isArray(atom) && Object.keys(atom).length===1?atom.$:undefined;
    if (external && typeof id==="string") {
      const result = external(id,["Slider","NumberInput"]);
      if (typeof result==="number") return result;
    }
    throw Error("Invalid mark coordinate reference");
  },remaining);
  return (v:Json) => map(v) as Calculation;
}

// Resolve each layer once. The viewport is a hard limit; inside is a reference
// interval, so visible material beyond it is measured, not clamped away.
export function measureMarks({min,max,mark:{marks,inside,compare}}:MarkTrack, values?:Record<string,Json>,
  external?:External,remaining=512) {
  if (inside && (inside[0]<min || inside[0]>=inside[1] || inside[1]>max)) throw Error("Invalid inside interval");
  const calculation=markCalculation(values,external,remaining);
  const num=(v:Json)=>decimalResult(calculation(v));
  const rows = marks.map(m => {
    const at = "at" in m ? num(m.at) : "center" in m ? num(m.center) : null;
    const radius = "radius" in m ? num(m.radius) : 0;
    const from = "from" in m ? num(m.from) : sub(at!,radius);
    const to = "to" in m ? num(m.to) : add(at!,radius);
    if (!Number.isFinite(from) || !Number.isFinite(to) || from<min || to>max || (!("at" in m) && from>=to))
      throw Error("Invalid or out-of-range coordinates: "+m.label);
    const left = inside ? Math.max(0,sub(Math.min(to,inside[0]),from)) : 0;
    const right = inside ? Math.max(0,sub(to,Math.max(from,inside[1]))) : 0;
    return {from,to,at,left,right};
  });
  let guide = null;
  if (compare) {
    const [a,b] = compare.map(i=>rows[i-1]);
    if (!a || !b || a===b || a.from===a.to || b.from===b.to) throw Error("Compare two distinct spans (1-based)");
    guide = separation(["","",a.from,a.to],["","",b.from,b.to]);
  }
  return {rows,guide};
}

export function checkSceneValues(values:Values,ranges:Ranges,ruled:boolean) {
  const names = Object.keys(ranges);
  if (!names.length || names.length>24 || Object.keys(values).length!==names.length)
    throw Error("Scene needs matching values and ranges");
  for (const name of names) {
    const [min,max,step=1] = ranges[name];
    const value=values[name];
    const grid=sliderGrid(min,max,step);
    if (!Number.isFinite(max-min) || !validControl("Slider",{value,min,max,step}) || grid.max===min ||
      ruled && !grid.aligned(value,true))
      throw Error("Invalid scene range or step: "+name);
  }
}

type Source={track:MarkTrack;index:number;grips:Grip[]}|{axes:ReturnType<typeof handles>};
export function sceneSources(views:Component[],ranges:Ranges,ruled:boolean) {
  const writable = new Set<string>();
  const locked = new Map<string,string>();
  const targets:Grip[]=[];
  const sources=new Map<string,Source>();
  function register(id:string|undefined,source:Source) {
    const keys="axes" in source ? source.axes.map(axis=>axis.key) : source.grips.flatMap(grip=>grip.keys);
    if (id!==undefined) {
      if (!ruled || sources.has(id)) throw Error("Expected a unique target ID in a Scene with rules: "+id);
      sources.set(id,source);
    } else if (ruled && keys.length) throw Error("Scene movement requires a target ID");
    for (const k of new Set(keys)) {
      if (!Object.hasOwn(ranges,k)) throw Error("Unknown Scene key: "+k);
      if (ruled && writable.has(k)) throw Error("Only one direct target may write "+k);
      writable.add(k);
    }
  }
  for (const view of views) {
    if (view.type==="Drawing") {
      const drawing=view.props as Drawing;
      const axes=handles(drawing,ranges);
      for(const {part,index} of drawingSources(drawing))
        register(part[0]==="target"?part[1]:undefined,{axes:axes.filter(axis=>axis.index===index)});
      for(const {key} of axes) targets.push({part:"move",keys:[key],sign:1});
      continue;
    }
    if (view.type!=="Track" || !isMarkTrack(view.props)) continue;
    const track = view.props;
    for (const [index,mark] of track.mark.marks.entries()) {
      const moves=grips(mark);
      register(mark.id,{track,index,grips:moves});
      for (const grip of moves) {
        const {keys}=grip;
        targets.push(grip);
        if (keys.length!==2) continue;
        const [a,b] = keys;
        if ((ranges[a][2]??1)!==(ranges[b][2]??1)) throw Error("Moving endpoints need equal steps");
        if (mark.drag==="move") {
          locked.set(a,b);
          locked.set(b,a);
        }
      }
    }
  }
  if (targets.some(({keys})=>keys.some(k=>locked.has(k) && !keys.includes(locked.get(k)!))))
    throw Error("A move-only span's endpoints must always move together");
  return {sources,writable};
}

export function checkTranslation(views:Component[], previous:Values, values:Values, external?:External) {
  for (const view of views) {
    if (view.type!=="Track" || !isMarkTrack(view.props)) continue;
    for (const [index,mark] of view.props.mark.marks.entries()) {
      if ("from" in mark && mark.drag==="move") {
        const [a,b] = grips(mark)[0].keys;
        // Rule-free scenes retain the original rounded comparison.
        const distance=external ? decimalDistance : sub;
        if (!Number.isFinite(previous[a]) || !Number.isFinite(previous[b]) || distance(values[b],values[a])!==distance(previous[b],previous[a]))
          throw Error("Move must preserve length: "+mark.label);
      }
      if (external && "radius" in mark && mark.drag==="move") {
        function radius(state:Values) {
          const {mark}=sceneView(view,state).props as MarkTrack;
          const span=mark.marks[index];
          if(!("radius" in span))throw Error("Expected a radius");
          return markCalculation(state,external)(span.radius);
        }
        const before=radius(previous),after=radius(values);
        if (!decimalResult(["==",before,after])) throw Error("Move must preserve length: "+mark.label);
      }
    }
  }
}

export type Measurements = ReturnType<typeof measureMarks>;

// Signed distances in screen order. The left handle of a symmetric interval
// grows the same radius as the right handle, but in the opposite direction.
export function markMotion(track:MarkTrack, row:Measurements["rows"][number], grip:Grip, values:Values, ranges:Ranges) {
  const {min,max}=track, {from,to,at}=row, {part,keys,sign}=grip;
  const step=ranges[keys[0]][2]??1;
  const now=part==="move" ? at??from : part==="start" ? from : to;
  let left=sub(from,min), right=sub(max,to);
  if (part!=="move") {
    const room=at===null ? sub(to,from) : sub(to,at);
    const grid=sliderGrid(0,room,step);
    const shrink=grid.max===room ? grid.adjust(room,-1) : grid.max;
    if (at!==null) left=right=Math.min(left,right);
    if (part==="start") right=shrink;
    else left=shrink;
  }
  for (const key of keys) {
    const [low,high]=ranges[key];
    const down=sub(values[key],low), up=sub(high,values[key]);
    left=Math.min(left,sign<0 ? up : down);
    right=Math.min(right,sign<0 ? down : up);
  }
  const back=sliderGrid(0,left,step), forward=sliderGrid(0,right,step);
  function move(delta:number) {
    const grid=delta<0?back:forward;
    if (!grid.max || !delta) return values;
    const change=sign*Math.sign(delta)*grid.snap(Math.min(1,Math.abs(delta)/grid.max));
    if (!change) return values;
    const next={...values};
    for (const key of keys) next[key]=add(values[key],change);
    return next;
  }
  return {
    value:{min:sub(now,back.max),max:add(now,forward.max),now},
    reaches(proposal:Values) {
      // Reconstruct one signed displacement on every written axis. The
      // screen motion above rounds distances, so never invert its fractions.
      const delta=decimalDistance(proposal[keys[0]],values[keys[0]]);
      if (delta%decimalDistance(step,0)) return false;
      for (const key of keys) {
        const [lo,hi]=ranges[key];
        if (proposal[key]<lo || proposal[key]>hi || decimalDistance(proposal[key],values[key])!==delta) return false;
      }
      if (at!==null && part!=="move") {
        // A tiny radius may paint a wider span after endpoint rounding.
        // Its direct proposal, not that rounded width, sets the shrink limit.
        const radius=decimalDistance(proposal[keys[0]],0);
        return radius>0n && radius<=decimalDistance(at,min) && radius<=decimalDistance(max,at);
      }
      const start=part==="end" ? 0n : delta;
      const end=part==="start" ? 0n : delta;
      return start>=decimalDistance(min,from) && end<=decimalDistance(max,to) &&
        (from===to || decimalDistance(to,from)+end-start>0n);
    },
    at:(fraction:number)=>move(fraction*(max-min)),
    adjust:(ticks:number|"Home"|"End")=>move(ticks==="Home"?-back.max:ticks==="End"?forward.max:step*ticks),
  };
}
