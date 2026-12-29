import { z } from "zod";
import { defineRpc } from "@getpaseo/plugin";
import { agentIdSchema,answerPlanSchema,componentSchema,jsonValue,selectionsSchema,resultSchema } from "./surface.ts";
import { openUiFences } from "./pane-fence.ts";
import { sceneEventEdit, wireData } from "./scene-wire.ts";

const inlineSource=z.string().min(1).max(61440);
export const inlineSchema=z.object({source:inlineSource,answer:z.literal(true).optional(),before:z.string(),after:z.string()});
export const inlineViewSchema=z.union([inlineSchema,z.object({
  status:z.enum(["pending","incomplete"]),before:z.string(),after:z.string(),
})]);

// Paseo supplies the entire accumulated message on each update. Do not project
// or forward a partial program, even as the previous block's trailing prose.
function readMessage(text:string,mode:"streaming"|"complete"|"source") {
  if(!text.includes("```openui-")&&!text.includes("```answer"))return;
  const lines=text.split(/\r?\n/);
  const blocks=openUiFences(lines);
  if(!blocks.length)return;
  const items:z.infer<typeof inlineViewSchema>[]=[];
  let cursor=0,prose="";
  for(const {kind,start,end} of blocks){
    if(mode==="source"&&kind==="pane")continue;
    const before=[prose,lines.slice(cursor,start).join("\n").trim()].filter(Boolean).join("\n\n");
    if(kind==="pane"&&end!==undefined){
      prose=before;
      cursor=end+1;
      continue;
    }
    const source=end===undefined?undefined:lines.slice(start+1,end).join("\n").trim();
    if(source!==undefined&&inlineSource.safeParse(source).success&&(kind==="answer"||!source.startsWith("<")&&!source.startsWith("["))){
      items.push({source,before,after:"",...(kind==="answer"?{answer:true as const}:{})});
    }else{
      if(mode==="source")continue;
      const status=end===undefined&&mode==="streaming"?"pending":"incomplete";
      items.push({status,before,after:""});
    }
    prose="";
    cursor=end===undefined?lines.length:end+1;
  }
  const after=lines.slice(cursor).join("\n").trim();
  const last=items.at(-1);
  if(last)last.after=[prose,after].filter(Boolean).join("\n\n");
  return {items,before:prose,after,lines,block:blocks.at(-1)!};
}

export type PendingBlock={kind:"answer"|"inline";body:string};

export function openUiTimeline(text:string,phase:"streaming"|"complete",_protocol?:"openui"|"a2ui") {
  const message=readMessage(text,phase);
  if(!message)return;
  const {items,before,after,lines,block}=message;
  const last=items.at(-1);
  const closed=!!last && "source" in last && block.kind!=="pane" && block.end===lines.length-1;
  // Only complete lines of the current open block can affect a preview.
  // Keep that prefix local to the timeline, never in a card's data.
  let pending:PendingBlock|undefined;
  if(phase==="streaming" && block.kind!=="pane" && block.end===undefined && block.start<lines.length-2){
    const marker=block.kind==="answer"?"```answer":"```openui-lang";
    if(lines[block.start].trim()===marker)pending={kind:block.kind,body:lines.slice(block.start+1,-1).join("\n")};
  }
  return {closed,pending,items:items.length
    ? items.map(data=>({type:"plugin" as const,kind:"inline-openui",version:1,data}))
    : before||after?[{type:"plugin" as const,kind:"pane-prose",version:1,data:{before,after}}]:[]};
}

// Source readers only consume complete programs, retaining unclaimed text verbatim.
export function inlineMessages(text:string):z.infer<typeof inlineSchema>[] {
  return readMessage(text,"source")?.items.filter(item=>"source" in item)??[];
}

// The recorded single-program benchmark readers still use this entry point.
export function inlineMessage(text:string) {
  const items=inlineMessages(text);
  return items.length===1?items[0]:undefined;
}

export const inlineEdit=z.union([
  z.strictObject({componentId:z.string(),prop:z.string(),itemId:z.string().optional(),field:z.string().optional(),value:jsonValue}),
  sceneEventEdit,
]);
const inlineState=wireData.pipe(z.record(z.string(),jsonValue));
export const promoteInput=z.object({
  agentId:agentIdSchema,operationId:z.string().min(1).max(128),source:inlineSource,
  dataModel:inlineState,selections:selectionsSchema.optional(),
}).strict();
export type PromoteInput=z.infer<typeof promoteInput>;
export const promoteRpc=defineRpc({name:"inline.promote",input:promoteInput,output:resultSchema});
export const inlineProjectRpc=defineRpc({
  name:"inline.project",
  input:z.strictObject({source:inlineSource,protocol:z.enum(["openui","a2ui"]).optional(),dataModel:inlineState.optional(),edit:inlineEdit.optional()}),
  output:z.union([z.object({components:z.array(componentSchema),dataModel:inlineState,plan:answerPlanSchema}),z.object({sourceError:z.string()})]),
});
export type InlineProjectInput = z.infer<typeof inlineProjectRpc.input>;
