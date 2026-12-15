import { homedir } from "node:os";
import { join } from "node:path";
import { z } from "zod";
import type { PluginHandlerContext,PluginServerContext } from "@getpaseo/plugin/server";
import { defineAgentTool } from "@getpaseo/plugin/server";
import { catalogHelp,SurfaceRepository } from "./server/repository";
import { TimelineProjection,projectionError } from "./server/projection";
import { createProgram,applyProgram,changeValue,project } from "./shared/engine";
import { inlineProjectRpc,promoteRpc } from "./shared/inline";
import { datasetPreferences, datasetRpc } from "./shared/dataset";
import { readDataset } from "./server/data";
import { gallery } from "./shared/gallery";
import { diagramRpc } from "./shared/diagram";
import { renderDiagram } from "./server/diagram-renderer";
import { paneFence } from "./shared/pane-fence";
import { paneCommand,declarativeId } from "./server/declarative";
import { sessionContribution } from "./server/session";
import { defaultProactiveUi,sessionProtocol,isInlineOnly,sessionPreferences,withDefaultMode,withDefaultProtocol } from "./shared/session-mode";
import {
  editRpc,getRpc,galleryRpc,historyRpc,renderInput,submitRpc,watchRpc,surfaceIdSchema,
  type Result,type SurfaceEvent,type SurfaceView,
} from "./shared/surface";

const toolFailure=(error:unknown)=>({isError:true,text:error instanceof Error?error.message:String(error)});
function concise(result:Result,pending=false){
  if(!result.ok)return {isError:true,text:result.snapshot?JSON.stringify({error:result.error,...result.snapshot}):result.error??"Surface operation failed"};
  const surface=result.surface;
  return {text:surface?JSON.stringify({surfaceId:surface.surfaceId,title:surface.title,revision:surface.revision,presentation:surface.presentation,deleted:surface.deleted,...(pending?{timeline:"pending"}:{})}):"OK"};
}

export default function contribute(server:PluginServerContext){
  const preferences=server.registerSettings(sessionPreferences);
  const datasets=server.registerSettings(datasetPreferences);
  const root=join(process.env.PASEO_HOME||join(homedir(),".paseo"),"interactive-ui-data");
  const repository=new SurfaceRepository(root);
  const projection=new TimelineProjection(root);
  const turns=new Map<string,string>();
  const declarativeAgents=new Map<string,"openui"|"a2ui">();
  const pending=new Set<()=>void>();
  const publish=async(paseo:PluginHandlerContext["paseo"],surface:SurfaceView,operationId:string,turnId:string|null)=>{
    try{await projection.publish(paseo,surface,turnId,operationId);return true;}
    catch(error){console.error("Interactive UI projection pending:",projectionError(error));return false;}
  };
  const check=async(paseo:PluginHandlerContext["paseo"],agentId:string)=>{
    const agent=await paseo.agents.ref(agentId).refresh();
    if(!agent||agent.agent.archivedAt)throw Error("Agent is missing or archived");
    return agent.agent;
  };
  const catalog=defineAgentTool({
    name:"interactive_ui_catalog",description:"OpenUI groups (comma-separated): layout,work,charts (Comparison),forms (ChoiceForm),input,controls,decisions,tabs,summary (Metric/Badge/Callout/Progress),data (Timeline),organize,planning,diagram; full=SDK.",
    input:z.object({group:z.string().optional()}),
    execute({group}){try{return {text:catalogHelp(group)};}catch(e){return toolFailure(e);}},
  });
  const list=defineAgentTool({
    name:"interactive_ui_list",description:"Session surfaces: ID, title, revision, presentation.",
    input:z.object({}),
    async execute(_,{agent}){try{return {text:JSON.stringify((await repository.list(agent.id)).map(({surfaceId,title,revision,presentation})=>({surfaceId,title,revision,presentation})))};}catch(e){return toolFailure(e);}},
  });
  const read=defineAgentTool({
    name:"interactive_ui_read",description:"Live source and revision. Optional component IDs or state keys.",
    input:z.object({surfaceId:surfaceIdSchema,declarations:z.array(z.string().min(1).max(128)).min(1).max(16).optional()}),
    async execute({surfaceId,declarations},{agent}){try{const value=await repository.read(agent.id,surfaceId,declarations);return value?{text:JSON.stringify(value)}:{isError:true,text:"Surface not found"};}catch(e){return toolFailure(e);}},
  });
  const render=defineAgentTool({
    name:"interactive_ui_render",description:"Fallback. Unique operationId. Create: title,source; presentation=pane only on request. Update/delete: expectedRevision. Patch source and/or stateEdits: set itemId+field+value, add item, remove itemId.",
    input:renderInput,
    async execute(input,{agent,paseo}){
      try{
        const result=await repository.mutate(agent.id,input,declarativeAgents.get(agent.id));
        const posted=result.ok&&result.surface?await publish(paseo,result.surface,input.operationId,turns.get(agent.id)??null):true;
        return concise(result,!posted);
      }catch(e){return toolFailure(e);}
    },
  });
  server.addHook("agent.create.before",async({request})=>{
    if(request.config.internal)return;
    const settings=await preferences.read();
    if(settings.status!=="ready")throw Error("Interactive UI session settings: "+settings.error);
    return withDefaultProtocol(withDefaultMode(request,settings.values.defaultMode),settings.values.defaultProtocol);
  });
  server.addHook("agent.open.before",async({request})=>{
    const protocol=sessionProtocol(request.labels,request.metadata);
    const settings=await preferences.read();
    const proactive=settings.status==="ready"&&typeof settings.values.proactiveUi==="boolean"
      ?settings.values.proactiveUi:defaultProactiveUi;
    const result=sessionContribution(request,[catalog,list,read,render],proactive);
    if(result?.tools.includes(render))declarativeAgents.set(request.agentId,protocol);else declarativeAgents.delete(request.agentId);
    return result;
  });
  server.addHook("agent.turn.before",async({agent,turnId})=>{if(turnId)turns.set(agent.id,turnId);});
  server.addHook("agent.turn.after",async({agent,turnId,outcome},{paseo})=>{
    if(turnId&&outcome.kind==="completed"&&declarativeAgents.has(agent.id)){
      let attempted=false;
      let current:{surfaceId:string;revision:number}|undefined;
      try{
        const history=await paseo.agents.ref(agent.id).timeline.refetch({direction:"tail",limit:1,wholeTurns:true});
        const last=history.entries.filter(entry=>entry.turnId===turnId&&entry.item.type==="assistant_message").at(-1);
        if(last?.item.type==="assistant_message"){
          const protocol=declarativeAgents.get(agent.id);
          attempted=paneFence(last.item.text,protocol).count>0;
          const input=attempted?paneCommand(last.item.text,turnId,protocol):undefined;
          if(attempted&&!input)throw Error("Incomplete or multiple pane commands; no changes applied");
          if(input){
            const result=await repository.mutate(agent.id,input,declarativeAgents.get(agent.id));
            if(!result.ok){current=result.snapshot;throw Error(result.error);}
            if(result.surface)await publish(paseo,result.surface,input.operationId,turnId);
          }
        }
      }catch(error){
        const message=projectionError(error);
        console.error("Declarative pane failed:",message);
        if(attempted)try{await paseo.agents.ref(agent.id).timeline.append({type:"plugin",id:declarativeId(turnId)+"-failure",kind:"pane-failure",version:1,data:{message,...(current?{surfaceId:current.surfaceId,revision:current.revision}:{})}});}catch(failure){console.error("Pane failure notice:",projectionError(failure));}
      }
    }
    if(turns.get(agent.id)===turnId)turns.delete(agent.id);
    try{await projection.settle(paseo,agent.id,turnId);}catch(error){console.error("Interactive UI settle pending:",projectionError(error));}
  });
  server.addHook("agent.archive.after",async({agent})=>{turns.delete(agent.id);declarativeAgents.delete(agent.id);});
  server.handle(diagramRpc,input=>renderDiagram(input));
  server.handle(datasetRpc,async({agentId,path},{paseo})=>{
    const agent=await check(paseo,agentId);
    const settings=await datasets.read();
    if(settings.status!=="ready")throw Error("Interactive UI file settings: "+settings.error);
    return readDataset(agent.cwd,path,settings.values.maxFileMiB);
  });
  server.handle(promoteRpc,async(input,{paseo})=>{
    const agent=await check(paseo,input.agentId);
    if(agent.labels["interactive-ui.enabled"]==="false"||isInlineOnly(agent.labels,agent.metadata??{}))
      throw Error("Work panes are disabled for this conversation");
    const result=await repository.promote(input,sessionProtocol(agent.labels,agent.metadata??{}));
    if(result.ok&&result.surface&&!result.surface.deleted)await publish(paseo,result.surface,input.operationId,null);
    return result;
  });
  server.handle(inlineProjectRpc,({source,dataModel,edit,protocol})=>{
    if(Buffer.byteLength(JSON.stringify({source,dataModel,edit}),"utf8")>61440)throw Error("Inline work exceeds size limit");
    let program=createProgram(source,protocol);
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
  server.handle(historyRpc,async(input,{paseo})=>{await check(paseo,input.agentId);return repository.history(input);});
  server.handle(submitRpc,async(input,{paseo})=>{await check(paseo,input.agentId);return repository.submit(input,text=>paseo.agents.ref(input.agentId).send(text));});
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




