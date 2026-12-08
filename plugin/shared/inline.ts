import { z } from "zod";
import { defineRpc } from "@getpaseo/plugin";
import { componentSchema,jsonValue } from "./surface";

export const inlineSchema=z.object({source:z.string().min(1).max(61440),before:z.string(),after:z.string()});

// Claim only complete, top-level OpenUI fences. Preserve ordinary Markdown and
// other code examples verbatim; a partial or invalid fence stays readable.
export function inlineMessages(text:string):z.infer<typeof inlineSchema>[] {
  const lines=text.split(/\r?\n/);
  const items:z.infer<typeof inlineSchema>[]=[];
  let fence:string|undefined,start=-1,cursor=0;
  for(let i=0;i<lines.length;i++){
    const line=lines[i];
    if(!fence){
      const match=line.match(/^\s*(`{3,}|~{3,})([^\s]*)[^\n]*$/);
      if(match){fence=match[1];start=match[2]==="openui-lang"&&match[1]==="```"?i:-1;}
    }else if(line.trim()===fence){
      if(start>=0){
        const source=lines.slice(start+1,i).join("\n").trim();
        const result=inlineSchema.safeParse({source,before:lines.slice(cursor,start).join("\n").trim(),after:""});
        if(result.success){items.push(result.data);cursor=i+1;}
      }
      fence=undefined;start=-1;
    }
  }
  const last=items.at(-1);
  if(last)last.after=lines.slice(cursor).join("\n").trim();
  return items;
}

// The recorded single-program benchmark readers still use this entry point.
export function inlineMessage(text:string) {
  const items=inlineMessages(text);
  return items.length===1?items[0]:undefined;
}

const inlineEdit=z.object({componentId:z.string(),prop:z.string(),itemId:z.string().optional(),field:z.string().optional(),value:jsonValue});
const inlineState=z.record(z.string(),jsonValue);
export const inlineProjectRpc=defineRpc({name:"inline.project",input:z.object({source:z.string().min(1).max(61440),dataModel:inlineState.optional(),edit:inlineEdit.optional()}),output:z.object({components:z.array(componentSchema),dataModel:inlineState})});
