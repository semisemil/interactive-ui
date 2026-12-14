import { z } from "zod";

export const paneProseSchema=z.object({before:z.string(),after:z.string()});
export const paneFailureSchema=z.object({message:z.string(),surfaceId:z.string().optional(),revision:z.number().optional()});

// Keep ordinary Markdown fences open too: OpenUI inside a code sample is literal.
export function openUiFences(lines:string[]) {
  const blocks:{kind:"inline"|"pane";start:number;end?:number}[]=[];
  let fence="",start=-1;
  for(let i=0;i<lines.length;i++){
    const line=lines[i];
    if(!fence){
      const match=line.match(/^ {0,3}(`{3,}|~{3,})(\S*)/);
      if(!match)continue;
      fence=match[1];
      start=i;
      if(line==="```openui-pane"||line==="```a2ui-pane")blocks.push({kind:"pane",start});
      else if(fence==="```"&&(match[2]==="openui-lang"||match[2]==="a2ui"))blocks.push({kind:"inline",start});
    }else{
      const close=line.trim();
      if(!close.startsWith(fence)||!/^(`+|~+)$/.test(close))continue;
      const block=blocks.at(-1);
      if(block?.start===start)block.end=i;
      fence="";
    }
  }
  return blocks;
}

// Execution still requires exactly one closed pane command.
export function paneFence(text:string,protocol?:"openui"|"a2ui") {
  const lines=text.split(/\r?\n/);
  const panes=openUiFences(lines).filter(block=>block.kind==="pane"&&(protocol!=="openui"||lines[block.start]!== "```a2ui-pane"));
  const count=panes.length;
  if(count!==1||panes[0].end===undefined)return {count,block:undefined};
  const {start,end}=panes[0];
  return {count,block:{...(lines[start]==="```a2ui-pane"?{a2ui:true}:{}),source:lines.slice(start+1,end).join("\n"),before:lines.slice(0,start).join("\n").trim(),after:lines.slice(end+1).join("\n").trim()}};
}
