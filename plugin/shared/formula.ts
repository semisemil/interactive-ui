import type {Json} from "./surface.ts";

export const formulaNodes=512, formulaDepth=16;

// Equivalent spellings share the same decimal semantics and expression budget.
export function arithmeticArgs(op:string,args:Json[]):Json[]{
  if(op==="round"&&args.length===1)return [args[0],0];
  if((op==="min"||op==="max")&&args.length===3)return [[op,args[0],args[1]],args[2]];
  return args;
}
