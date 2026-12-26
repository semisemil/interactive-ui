export type State={write(s:string):void};
export const GENERATOR:Record<string,(node:any,out:State)=>void>;
export function generate(node:unknown,options:{generator:typeof GENERATOR}):string;
