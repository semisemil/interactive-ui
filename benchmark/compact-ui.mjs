import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { generate, message } from "./provider.mjs";
import { inlineHint, sessionHint } from "../plugin/server/session.ts";

const plugin = new URL("../plugin/", import.meta.url);
const hooks = registerHooks({resolve(name,context,next){
  try { return next(name,context); } catch (e) {
    if(e.code!=="ERR_MODULE_NOT_FOUND"||!name.startsWith(".")||!context.parentURL?.startsWith(plugin.href))throw e;
    return next(name+".ts",context);
  }
}});
const {applyDisplay,project,patchState} = await import("../plugin/shared/engine.ts");
const {inlineMessage} = await import("../plugin/shared/inline.ts");
const {paneCommand} = await import("../plugin/server/declarative.ts");
hooks.deregister();

const tasks = [
  "In chat, make an interactive Todo list titled Launch. Tasks (ID, text): a Design, b Build, c Test, d Release. Only Design is done. Use state $tasks.",
  "Give a GuidedChoice in chat titled Hosting with these exact options (id, title, detail): a, Local, No network required; b, Cloud, Easy sharing; c, Hybrid, More setup. Recommend b.",
  "Show a monthly stacked Plot in chat titled Sales, labels Jan, Feb, Mar, with North values 3,4,5 and South values 6,7,8.",
  "Open a work pane beside chat with surface ID plan and title Launch. Make a Todo titled Launch with state $tasks: a Design, b Build, c Test, d Release. Only Design is done. Use those IDs.",
  "Update the existing work pane beside chat (surface ID plan, revision 1). In Todo state tasks mark b and c done. Only patch these two done fields, preserve everything else."
];
if(process.argv[2]==="--generate"){
  for(let n=0;n<3*tasks.length;n++){
    const i=n%tasks.length;
    const {raw,finishReason,usage,modelVersion}=await generate(sessionHint,[message("user",tasks[i])]);
    console.log(JSON.stringify({i,raw,finishReason,usage,modelVersion}));
  }
}

const chatFence = source=>"```openui-lang\n"+source+"\n```";
const paneFence = body=>"```openui-pane\n"+body+"\n```";
if(process.argv[2]!=="--generate")compare();
function compare(){
  const todo=[
    '$tasks=[{id:"a",text:"Design",done:true},{id:"b",text:"Build",done:false},{id:"c",text:"Test",done:false},{id:"d",text:"Release",done:false}]',
    '$tasks=[["a","Design",true],["b","Build"],["c","Test"],["d","Release"]]'
  ].map(rows=>rows+'\nroot=Todo("Launch",$tasks)');
  const edits=["b","c"].map(itemId=>({state:"tasks",itemId,field:"done",value:true}));
  const pairs=[
    ["Todo",...todo.map(chatFence)],
    ["GuidedChoice",...[
      'root=GuidedChoice("Hosting",[{id:"a",title:"Local",detail:"No network required"},{id:"b",title:"Cloud",detail:"Easy sharing"},{id:"c",title:"Hybrid",detail:"More setup"}],"b")',
      'root=GuidedChoice("Hosting",[["a","Local","No network required"],["b","Cloud","Easy sharing"],["c","Hybrid","More setup"]],"b")'
    ].map(chatFence)],
    ["Plot",...[
      'root=Plot("Sales","stacked",["Jan","Feb","Mar"],[{name:"North",values:[3,4,5]},{name:"South",values:[6,7,8]}])',
      'root=Plot("Sales","stacked",["Jan","Feb","Mar"],[["North",[3,4,5]],["South",[6,7,8]]])'
    ].map(chatFence)],
    ["Create",paneFence(JSON.stringify({operation:"create",surfaceId:"plan",title:"Launch",source:todo[0]})),paneFence('["plan","Launch"]\n'+todo[1])],
    ["Update",paneFence(JSON.stringify({operation:"update",surfaceId:"plan",expectedRevision:1,stateEdits:edits})),paneFence('["plan",1,["tasks","b","done",true],["tasks","c","done",true]]')],
    ["Plan",...[
      '$p=[{id:"a",text:"Draft",date:"2027-01-01",status:"pending"},{id:"b",text:"Review",date:"2027-01-02",status:"pending"}]',
      '$p=[["a","Draft","2027-01-01","pending"],["b","Review","2027-01-02","pending"]]'
    ].map(s=>chatFence(s+'\nroot=Plan("Docs",$p)'))],
    ["WeightedChoice",...[
      'root=WeightedChoice("Scope",[{id:"t",title:"Time",weight:2},{id:"d",title:"Depth",weight:3}],[{id:"a",title:"Smoke",detail:"Fast",scores:{t:5,d:1}},{id:"b",title:"Full",detail:"Slow",scores:{t:1,d:5}}],"Test matrix")',
      'root=WeightedChoice("Scope",[["t","Time",2],["d","Depth",3]],[["a","Smoke","Fast",[5,1]],["b","Full","Slow",[1,5]]],"Test matrix")'
    ].map(chatFence)]
  ];
  function render(i,raw){
    let program;
    if(i===3||i===4){
      const command=paneCommand(raw,"run");
      assert.equal(command.surfaceId,"plan");
      if(i===3){
        assert.equal(command.operation,"create");
        assert.equal(command.title,"Launch");
        program=applyDisplay(command.source);
      }else{
        assert.equal(command.operation,"update");
        assert.equal(command.expectedRevision,1);
        assert.equal(command.source,undefined);
        assert.deepEqual(command.stateEdits,edits);
        program=patchState(applyDisplay(todo[0]),command.stateEdits);
      }
    }else program=applyDisplay(inlineMessage(raw).source);
    const projection=project(program);
    assert(!projection.components.some(c=>c.type==="RenderError"));
    return projection;
  }
  const expected=pairs.map(([,old,short],i)=>{
    const result=render(i,old);
    assert.deepEqual(render(i,short),result);
    return result;
  });
  const baseline=JSON.parse(readFileSync(new URL("./results/compact-ui/instructions/before.json",import.meta.url),"utf8"));
  const hints=[["Chat only",baseline.inline,inlineHint],["Chat + panes",baseline.panels,sessionHint]];
  const counts=spawnSync("python",["-c","import json,sys,tiktoken; enc=tiktoken.get_encoding('o200k_base'); print(json.dumps([len(enc.encode(t)) for t in json.load(sys.stdin)]))"],
    {input:JSON.stringify([...pairs,...hints].flatMap(([,a,b])=>[a,b])),encoding:"utf8"});
  if(counts.error)throw counts.error;
  assert.equal(counts.status,0,counts.stderr);
  const tokens=JSON.parse(counts.stdout);
  const rows=pairs.map(([task],i)=>({task,before:tokens[i*2],after:tokens[i*2+1]}));
  const sum=key=>rows.reduce((n,row)=>n+row[key],0);
  console.table([...rows,{task:"Total",before:sum("before"),after:sum("after")}]);
  assert(sum("after")<sum("before"));
  console.table(hints.map(([mode],i)=>{
    const offset=2*(pairs.length+i);
    return {mode,before:tokens[offset],current:tokens[offset+1]};
  }));
  const runs=process.argv.slice(2).map(file=>{
    const entries=readFileSync(file,"utf8").replace(/^\uFEFF/,"").trim().split(/\r?\n/).map(line=>JSON.parse(line));
    assert.equal(entries.length,tasks.length*3);
    console.log(file,"provider input tokens (all requests):",entries.reduce((n,e)=>n+e.usage.promptTokenCount,0));
    return entries.map(({i,raw,finishReason,usage,modelVersion},index)=>{
      assert.equal(i,index%tasks.length);
      try{
        assert.equal(finishReason,"STOP");
        const actual=render(i,raw);
        const leaves=actual.components.filter(c=>c.type!=="Column");
        assert.equal(leaves.length,1);
        const {type,props,editable,binding}=leaves[0];
        const wanted=expected[i].components[0];
        assert.deepEqual([type,props,editable,binding],[wanted.type,wanted.props,wanted.editable,wanted.binding]);
        assert.match(raw.trim(),/^\x60{3}openui-(?:lang|pane)\n[^\x60]*\n\x60{3}$/);
        return {modelVersion,tokens:usage.candidatesTokenCount};
      }catch(e){return {modelVersion,error:e.message.split("\n")[0]};}
    });
  });
  for(const run of runs)console.log(run[0].modelVersion,run.filter(x=>x.tokens).length,"/"+run.length,run.map(x=>x.tokens??"-").join(" "));
  if(runs.length===2){
    const paired=runs[0].flatMap((a,i)=>{
      const b=runs[1][i];
      assert.equal(a.modelVersion,b.modelVersion);
      return a.tokens&&b.tokens?[[a.tokens,b.tokens]]:[];
    });
    console.log("Successful pairs (provider output tokens):",paired);
  }
}
