import {z} from "zod";
import {countDrawingItems,drawingInk,type GeometryLayer} from "./geometry.ts";
import type {Ranges, Values} from "./scene.ts";
import {sliderGrid} from "./decimal.ts";
import {sceneKey} from "./scene-wire.ts";

export const axisValue=z.strictObject({axis:sceneKey,value:z.number()});
const coord=z.union([z.number(),axisValue,z.string().regex(/^@[A-Za-z_]\w*(?:\.[A-Za-z_]\w*)*$/),z.strictObject({$:z.string()}),z.array(z.json()).min(2).max(4)]);
const point=z.tuple([coord,coord]);
const ink=z.string().regex(drawingInk);
const shape=z.union([
  z.tuple([z.enum(["circle","ring"]),coord,coord,coord,ink]),
  z.tuple([z.enum(["line","arrow","box"]),coord,coord,coord,coord,ink]),
  z.tuple([z.literal("text"),coord,coord,z.string().min(1).max(100),ink.optional()]),
  z.tuple([z.literal("polygon"),z.array(point).min(3).max(95),ink]),
  z.tuple([z.literal("curve"),point,point,point,ink]),
]);
const handle=z.tuple([z.literal("handle"),coord,coord,z.enum(["x","y","xy"]),z.string().trim().min(1).max(80)]);
const target=<T extends z.ZodType>(child:T)=>z.tuple([z.literal("target"),sceneKey,z.string().regex(/\S/),child]);
const group=<T extends z.ZodType>(child:T)=>z.tuple([z.literal("group"),point,coord,coord,z.array(child).min(1).max(95)]);
// Either the group owns the target, or individual children do. Handles stay in world space.
const layer=z.union([shape,handle,group(z.union([shape,target(shape)])),target(z.union([shape,handle,group(shape)]))]);
export const drawing=z.strictObject({
  width:z.number().min(1).max(4096),height:z.number().min(1).max(4096),
  parts:z.array(layer).min(1).max(96).refine(parts=>countDrawingItems(parts)<=96,"Drawing exceeds 96 items"),
});
export type Drawing=z.infer<typeof drawing>;
export type Layers=GeometryLayer[];

export function* drawingSources({parts}:Drawing) {
  for(const [index,entry] of parts.entries()){
    const items=entry[0]==="group"?entry[4]:[entry];
    for(const part of items){
      if(part[0]==="target"||part[0]==="handle")yield {part,index};
    }
  }
}

type Axis="x"|"y";

export function handles({parts,width,height}:Drawing,ranges:Ranges) {
  const targets:{index:number;axis:Axis;name:string;key:string;span:number;target?:string}[]=[];
  parts.forEach((entry,index)=>{
    const part=entry[0]==="target"?entry[3]:entry;
    if(part[0]!=="handle")return;
    const [,x,y,axes,name]=part;
    if(axes==="xy"&&typeof x==="object"&&"axis" in x&&typeof y==="object"&&"axis" in y&&x.axis===y.axis)
      throw Error("Use independent axes for "+name);
    for(const axis of ["x","y"] as const){
      if(!axes.includes(axis))continue;
      const ref=axis==="x"?x:y,span=axis==="x"?width:height;
      if(typeof ref!=="object"||!("axis" in ref)||!Object.hasOwn(ranges,ref.axis))throw Error("Drag needs a direct axis: "+name);
      const key=ref.axis,[min,max]=ranges[key];
      if(min<0||max>span)throw Error("Keep handle range inside drawing: "+name);
      targets.push({index,axis,key,span,name,...(entry[0]==="target"?{target:entry[1],name:entry[2]}:{})});
    }
  });
  return targets;
}

export function axisMotion(key:string,span:number,values:Values,ranges:Ranges) {
  const [min,limit,step=1]=ranges[key],grid=sliderGrid(min,limit,step),now=values[key];
  const move=(n:number)=>n===now?values:{...values,[key]:n};
  return {
    value:{min,max:grid.max,now},
    reaches:(proposal:Values)=>proposal[key]>=min && proposal[key]<=limit && grid.aligned(proposal[key],true),
    at:(fraction:number)=>move(grid.snap(Math.max(0,Math.min(1,(now-min+fraction*span)/(grid.max-min))))),
    adjust:(ticks:number|"Home"|"End",from=now)=>move(ticks==="Home"?min:ticks==="End"?grid.max:grid.adjust(from,ticks)),
  };
}
