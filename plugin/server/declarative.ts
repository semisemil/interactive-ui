import { createHash } from "node:crypto";
import { renderInput, type RenderInput } from "../shared/surface.ts";
import { paneFence } from "../shared/pane-fence.ts";

export const declarativeId=(turnId:string)=>"decl-"+createHash("sha256").update(turnId).digest("hex");
export function paneCommand(text:string,turnId:string):RenderInput|undefined {
  const {block}=paneFence(text);
  if(!block)return;
  const raw=JSON.parse(block.source);
  const input=renderInput.parse({...raw,operationId:declarativeId(turnId),presentation:"pane"});
  if(input.operation==="delete")throw Error("Declarative delete is not supported");
  return input;
}
