import { homedir } from "node:os";
import { join } from "node:path";
import { z } from "zod";
import type { PluginHandlerContext,PluginServerContext } from "@getpaseo/plugin/server";
import { defineAgentTool } from "@getpaseo/plugin/server";
import { catalogHelp,SurfaceRepository } from "./server/repository";
import { TimelineProjection,projectionError } from "./server/projection";
import { applyProgram,changeValue,project } from "./shared/engine";
import { inlineProjectRpc } from "./shared/inline";
import { gallery } from "./shared/gallery";
import { diagramRpc } from "./shared/diagram";
import { renderDiagram } from "./server/diagram-renderer";
import {
  createPresetRpc,editRpc,getRpc,listRpc,galleryRpc,renderInput,submitRpc,watchRpc,surfaceIdSchema,
  type Result,type SurfaceEvent,type SurfaceView,
} from "./shared/surface";

export const sessionHint= [
  "For one-off interactive UI in chat, output one complete fenced openui-lang program directly; no tool. Local controls are temporary. For persistent or reusable work, use interactive_ui_render (presentation=pane for requested work pane). Keep ordinary answers plain.",
  "OpenUI: root = Component(...); named declarations; $name = JSON for editable state. No JS. Column(children), Row(children), Card(title,children), Text(text), Metric(title,value,note?,tone?), Badge(text,tone), Callout(title,text,tone), Progress(title,value,max).",
  "Todo(title,$items) [{id,text,done:boolean}]; Plan(title,$items) [{id,text,date,status}]; Chart(title,labels,values,unit?); Comparison(title,[{name,value}]); Table(title,columns,rows); Timeline(title,[{time,title,text}]); ChoiceForm(title,options,$choice); Calculator(title,$quantity,unitPrice). tone: neutral/info/good/warn/bad.",
  "Use named independent declarations for parts likely to change, e.g. chart = Chart(...); root = Column([todo,chart]). For persistent mutations use expectedRevision from last receipt; list/read only if required state or ID is unknown. For known item IDs and explicit field changes, send stateEdits [{state:\"$tasks\",itemId:\"A\",field:\"done\",value:true}] and optional changed source in one call, no read. Stale revisions return current snapshot; reapply intent, never resend stale arrays. If replacement data is uncertain, read once. Catalog is only for unlisted syntax."
].join("\n");
const toolFailure=(error:unknown)=>({isError:true,text:error instanceof Error?error.message:String(error)});
function concise(result:Result,pending=false){
  if(!result.ok)return {isError:true,text:result.snapshot?JSON.stringify({error:result.error,...result.snapshot}):result.error??"Surface operation failed"};
  const surface=result.surface;
  return {text:surface?JSON.stringify({surfaceId:surface.surfaceId,title:surface.title,revision:surface.revision,presentation:surface.presentation,deleted:surface.deleted,...(pending?{timeline:"pending"}:{})}):"OK"};
}

export default function contribute(server:PluginServerContext){
  const root=join(process.env.PASEO_HOME||join(homedir(),".paseo"),"interactive-ui-data");
  const repository=new SurfaceRepository(root);
  const projection=new TimelineProjection(root);
  const turns=new Map<string,string>();
  const pending=new Set<()=>void>();
  const publish=async(paseo:PluginHandlerContext["paseo"],surface:SurfaceView,operationId:string,turnId:string|null)=>{
    try{await projection.publish(paseo,surface,turnId,operationId);return true;}
    catch(error){console.error("Interactive UI projection pending:",projectionError(error));return false;}
  };
  const check=async(paseo:PluginHandlerContext["paseo"],agentId:string)=>{
    const agent=await paseo.agents.ref(agentId).refresh();
    if(!agent||agent.agent.archivedAt)throw Error("Agent is missing or archived");
  };
  const catalog=defineAgentTool({
    name:"interactive_ui_catalog",description:"Get compact OpenUI syntax: layout,work,charts,forms,summary,data,organize,planning,diagram (comma-separated). Use full only for syntax details.",
    input:z.object({group:z.string().optional()}),
    execute({group}){try{return {text:catalogHelp(group)};}catch(e){return toolFailure(e);}},
  });
  const list=defineAgentTool({
    name:"interactive_ui_list",description:"List existing work surfaces for this session (IDs and revisions).",
    input:z.object({}),
    async execute(_,{agent}){try{return {text:JSON.stringify((await repository.list(agent.id)).filter(s=>!s.deleted).map(s=>({surfaceId:s.surfaceId,title:s.title,revision:s.revision})))};}catch(e){return toolFailure(e);}},
  });
  const read=defineAgentTool({
    name:"interactive_ui_read",description:"Read surface revision and program/state. Default to one full read. Only if all needed names are known, batch them in declarations (including $state names for live values). Source includes live state exactly once as valid OpenUI declarations. Avoid incremental reads.",
    input:z.object({surfaceId:surfaceIdSchema,declarations:z.array(z.string().min(1).max(128)).min(1).max(16).optional()}),
    async execute({surfaceId,declarations},{agent}){try{const value=await repository.read(agent.id,surfaceId,declarations);return value?{text:JSON.stringify(value)}:{isError:true,text:"Surface not found"};}catch(e){return toolFailure(e);}},
  });
  const render=defineAgentTool({
    name:"interactive_ui_render",description:"Create/update/delete one session surface. Create requires surfaceId, operationId, title and source; presentation=pane only when a work pane is requested. Use OpenUI Lang source. Update by expectedRevision with changed source and/or targeted stateEdits (known item IDs only; preserves other fields). Use unique operationId.",
    input:renderInput,
    async execute(input,{agent,paseo}){
      try{
        const result=await repository.mutate(agent.id,input);
        const posted=result.ok&&result.surface?await publish(paseo,result.surface,input.operationId,turns.get(agent.id)??null):true;
        return concise(result,!posted);
      }catch(e){return toolFailure(e);}
    },
  });
  server.addHook("agent.open.before",async({request})=>{
    if(request.background||request.purpose!=="interactive"||request.labels["interactive-ui.enabled"]==="false")return;
    return {...request,tools:[...request.tools,catalog,list,read,render],appendSystemPrompt:[...(request.appendSystemPrompt??[]),sessionHint]};
  });
  server.addHook("agent.turn.before",async({agent,turnId})=>{if(turnId)turns.set(agent.id,turnId);});
  server.addHook("agent.turn.after",async({agent,turnId},{paseo})=>{
    if(turns.get(agent.id)===turnId)turns.delete(agent.id);
    try{await projection.settle(paseo,agent.id,turnId);}catch(error){console.error("Interactive UI settle pending:",projectionError(error));}
  });
  server.addHook("agent.archive.after",async({agent})=>{turns.delete(agent.id);});
  server.handle(listRpc,async({agentId},{paseo})=>{await check(paseo,agentId);return repository.list(agentId);});
  server.handle(diagramRpc,input=>renderDiagram(input));
  server.handle(inlineProjectRpc,({source,dataModel,edit})=>{
    if(Buffer.byteLength(JSON.stringify({source,dataModel,edit}),"utf8")>61440)throw Error("Inline work exceeds size limit");
    let program=applyProgram(undefined,source);
    if(dataModel)program={...program,dataModel};
    if(edit){
      const component=project(program).components.find(c=>c.id===edit.componentId);
      if(!component?.editable?.includes(edit.prop))throw Error("Property is not writable");
      let value=edit.value;
      if(edit.itemId!==undefined||edit.field!==undefined){
        const list=component.props[edit.prop];
        if(!Array.isArray(list)||!edit.itemId||!edit.field||!["text","done","date","status"].includes(edit.field))throw Error("Invalid item edit");
        let found=false;
        value=list.map(row=>{if(!row||typeof row!=="object"||Array.isArray(row)||row.id!==edit.itemId)return row;if(!Object.hasOwn(row,edit.field!))throw Error("Unknown field");found=true;return {...row,[edit.field!]:edit.value};});
        if(!found)throw Error("Unknown item");
      }
      program=changeValue(program,edit.componentId,edit.prop,value);
    }
    return project(program);
  });
  server.handle(galleryRpc,({id})=>{
    const sample=gallery.find(item=>item.id===id);
    if(!sample)throw Error("Unknown gallery sample");
    const {components}=project(applyProgram(undefined,sample.source));
    return {agentId:"gallery-preview",surfaceId:id,title:sample.title,revision:1,presentation:"pane" as const,deleted:false,components,conflicts:[],updatedAt:new Date().toISOString()};
  });
  server.handle(getRpc,async({agentId,surfaceId},{paseo})=>{await check(paseo,agentId);return repository.get(agentId,surfaceId);});
  server.handle(editRpc,async(input,{paseo})=>{await check(paseo,input.agentId);return repository.edit(input);});
  server.handle(submitRpc,async(input,{paseo})=>{await check(paseo,input.agentId);return repository.submit(input,text=>paseo.agents.ref(input.agentId).send(text));});
  server.handle(createPresetRpc,async(input,{paseo})=>{
    await check(paseo,input.agentId);
    const result=await repository.createPreset(input.agentId,input.presetId,input.title,input.operationId);
    if(result.ok&&result.surface)await publish(paseo,result.surface,input.operationId,null);
    return result;
  });
  server.handle(watchRpc,async({agentId,surfaceId,eventsOnly},{paseo,push,signal})=>{
    await check(paseo,agentId);
    if(signal.aborted)return;
    let canceled=false;
    const deliver=(event:SurfaceEvent)=>{
      if(!canceled&&(!eventsOnly||event.type==="open")&&(!surfaceId||event.surface.surfaceId===surfaceId))void push(event).catch(error=>console.error("Surface event:",error));
    };
    const stop=repository.subscribe(agentId,deliver);
    let finish:()=>void=()=>{};
    const closed=new Promise<void>(resolve=>{finish=resolve;});
    const cleanup=()=>{if(canceled)return;canceled=true;stop();pending.delete(cleanup);finish();};
    pending.add(cleanup);
    signal.addEventListener("abort",cleanup,{once:true});
    try{
      if(!eventsOnly&&surfaceId){
        const result=await repository.get(agentId,surfaceId);
        if(!result.ok||!result.surface)throw Error(result.error??"Work surface not found");
        if(!canceled)await push({type:"snapshot",surface:result.surface});
      }else if(!eventsOnly)for(const record of await repository.list(agentId)){
        if(canceled)break;
        if(surfaceId&&record.surfaceId!==surfaceId)continue;
        const result=await repository.get(agentId,record.surfaceId);
        if(result.ok&&result.surface)await push({type:"snapshot",surface:result.surface});
      }
      if(signal.aborted)cleanup();
      await closed;
    }finally{cleanup();signal.removeEventListener("abort",cleanup);}
  });
  return ()=>{for(const cleanup of pending)cleanup();turns.clear();};
}




