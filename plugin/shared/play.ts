import {z} from "zod";
import {decimalNumber} from "./decimal.ts";
import type {Json} from "./surface.ts";

type Values=Record<string,Json>;
const name=/^[a-zA-Z_][a-zA-Z0-9_]*$/;
export const validKey=(key:string)=>name.test(key) && !["__proto__","constructor","prototype","step"].includes(key);
export const stateReference=z.string().regex(/^@[a-zA-Z_]\w*(?:\.[a-zA-Z0-9_]+)*$/);
export const playbackSpeeds=[0.5,1,2,3,4,5] as const;
export const playback=z.strictObject({
  position:z.number().int().min(0).max(512).optional(),
  speed:z.literal(playbackSpeeds).optional(),
  edits:z.record(z.string().refine(validKey),z.string().max(320)).optional(),
});
export type PlayFrame={
  state:Values;
  step:number;
  orders:Record<string,number[]>;
  focus?:{field:string;indices:number[]};
  kind:"start"|"min"|"max"|"swap"|"set"|"mark"|"step";
  detail:string;
};

export function numbers(text:string) {
  const values=text.split(",").map(decimalNumber);
  if(values.length>=2 && values.length<=12 && values.every((v):v is number=>typeof v==="number"))return values;
}

export function editableArrays(initial:Values) {
  return Object.entries(initial).filter((pair):pair is [string,number[]]=>Array.isArray(pair[1])&&
    pair[1].length>=2 && pair[1].length<=12 && pair[1].every(n=>typeof n==="number"));
}
