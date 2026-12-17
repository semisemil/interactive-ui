import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import contribute from '../../plugin/index.server.ts';
import {renderInput,surfaceIdSchema} from '../../plugin/shared/surface.ts';
import {z} from '../../plugin/node_modules/zod/index.js';
export const hooks={};
export const stop=contribute({registerSettings:()=>({read:async()=>({status:"ready",values:{}})}),addHook:(k,f)=>hooks[k]=f,handle(){}});
export const data={};
export let tools;
for(const mode of ['panels','inline']){
 const r=await hooks['agent.open.before']({request:{agentId:'bench',background:false,purpose:'interactive',metadata:{'interactive-ui.mode':mode},labels:{},tools:[]}});
 const cat=r.tools.find(t=>t.name==='interactive_ui_catalog');
 data[mode]={hint:r.appendSystemPrompt.at(-1),descriptions:r.tools.map(t=>t.description),lookup:{}};
 if(cat){
   tools=r.tools;
   const original={interactive_ui_render:renderInput,interactive_ui_read:z.object({
     surfaceId:surfaceIdSchema,declarations:z.array(z.string().min(1).max(128)).min(1).max(16).optional()
   })};
   // Paseo serializeAgentTool uses MCP's draft-7 input projection. Keep descriptions fixed.
   const schemas=inputs=>r.tools.map(t=>({name:t.name,description:t.description,
     inputSchema:(inputs[t.name]??t.input).toJSONSchema({target:"draft-7",io:"input"})}));
   data[mode].schemas={original:schemas(original),compact:schemas({})};
 }
 if(cat)for(const group of ['links','explore','links,explore','bad'])data[mode].lookup[group]=(await cat.execute({group})).text;
}

const archive=name=>JSON.parse(readFileSync(new URL(name,import.meta.url),"utf8"));
export const baseline=archive("pre-compact.json");
export function sessionHash(panel){
  // Include model-facing tool schemas, not just the prose. The host-specific
  // renderer of the schema remains the same in the paired runs.
  const definitions=data.panels.schemas.compact.map(({name,inputSchema},i)=>[name,panel.descriptions[i],inputSchema]);
  return createHash("sha256").update(JSON.stringify([panel.hint,definitions])).digest("hex");
}
export async function lookup(args,before){
  if(!before)return (await tools.find(t=>t.name==="interactive_ui_catalog").execute(args)).text;
  if(args.group?.toLowerCase()==="full"){
    // The old SDK help predates the compact syntax. Use the captured tool result.
    for(const run of archive("codex-baseline.json").runs)for(const turn of run.turns){
      const i=turn.calls.findIndex(call=>call.args.group==="full");
      if(i!==-1)return turn.returned[i].functionResponse.response.text;
    }
    throw Error("Missing baseline SDK snapshot");
  }
  const names=(args.group??"").toLowerCase().split(",").map(s=>s.trim());
  return Object.entries(baseline.groups).filter(([name])=>names.includes(name)).map(([,body])=>body).join("\n")||Object.keys(baseline.groups).join(",");
}
