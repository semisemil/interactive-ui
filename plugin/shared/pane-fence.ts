import { z } from "zod";

export const paneProseSchema=z.object({before:z.string(),after:z.string()});
export const paneFailureSchema=z.object({message:z.string(),surfaceId:z.string().optional(),revision:z.number().optional()});

// Shared by server execution and client projection so they recognize the same fence.
export function paneFence(text:string) {
  const lines=text.split(/\r?\n/); let fence:string|undefined,start=-1;
  const blocks:{source:string;before:string;after:string}[]=[];
  let count=0;
  for(let i=0;i<lines.length;i++){
    const line=lines[i];
    if(!fence){
      const match=line.match(/^ {0,3}(`{3,}|~{3,})(.*)$/);
      if(match){fence=match[1];start=line==="```openui-pane"?i:-1;if(start>=0)count++;}
    }else if(line.trim().startsWith(fence)&&[...line.trim()].every(c=>c===fence![0])){
      if(start>=0)blocks.push({source:lines.slice(start+1,i).join("\n"),before:lines.slice(0,start).join("\n").trim(),after:lines.slice(i+1).join("\n").trim()});
      fence=undefined;start=-1;
    }
  }
  return {count,block:count===1&&blocks.length===1?blocks[0]:undefined};
}
