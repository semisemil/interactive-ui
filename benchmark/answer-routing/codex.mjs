// Run from the repo root. A fresh ephemeral, read-only thread for each fixture.
import {mkdtempSync,readFileSync,rmdirSync,writeFileSync,existsSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {createInterface} from "node:readline";
import {once} from "node:events";
import spawn from "../../plugin/node_modules/cross-spawn/index.js";
import {data,baseline,lookup,sessionHash,stop} from "./session.mjs";

const file=name=>new URL(name,import.meta.url);
const read=name=>JSON.parse(readFileSync(file(name),"utf8"));
const {questions}=read("live-results.json");
const model=process.env.BENCHMARK_MODEL||"gpt-6.1-sol";
const effort="medium";
const before=process.argv.includes("--baseline");
const variant=before?"baseline":"compact";
const panel=before?baseline:data.panels;
const path=process.env.IUI_RESULTS;
if(!/^[a-z0-9-]+[.]json$/i.test(path??""))throw Error("Set IUI_RESULTS to a new JSON filename");
const output=file(path);
const session=sessionHash(panel);
const report=existsSync(output)?read(path):{model,effort,questions,variant,hint:panel.hint,session,runs:[]};
if(report.model!==model||report.effort!==effort||report.hint!==panel.hint||report.variant!==variant||
  report.session!==session||JSON.stringify(report.questions)!==JSON.stringify(questions))throw Error("Incompatible run");
const dynamicTools=data.panels.schemas.compact.map((tool,i)=>({...tool,type:"function",deferLoading:false,description:panel.descriptions[i]}));

const cwd=mkdtempSync(join(tmpdir(),"iui-codex-"));
const proc=spawn("codex",["app-server","--listen","stdio://","--disable","shell_tool","--disable","apps","--disable","plugins","-c",'web_search="disabled"'],{cwd,windowsHide:true,stdio:["pipe","pipe","pipe"]});
let errors="";
proc.stderr.setEncoding("utf8").on("data",s=>{errors=(errors+s).slice(-900)});
const send=packet=>proc.stdin.write(JSON.stringify(packet)+"\n");
const stream=createInterface({input:proc.stdout})[Symbol.asyncIterator]();
let requestId=0;
async function exchange(method,params,onEvent){
  const id=++requestId;
  send({method,params,id});
  for(;;){
    const {value,done}=await stream.next();
    if(done)throw Error("Codex exited: "+errors);
    const packet=JSON.parse(value);
    if(!packet.method&&packet.id===id){
      if(packet.error)throw Error(packet.error.message);
      if(!onEvent)return packet.result;
    }else if(packet.method&&packet.id!==undefined){
      if(packet.method!=="item/tool/call"||!onEvent)send({id:packet.id,error:{code:-32601,message:"Unavailable in benchmark"}});
      else send({id:packet.id,result:await onEvent(packet.method,packet.params)});
    }else if(packet.method&&onEvent&&await onEvent(packet.method,packet.params))return;
  }
}
async function run(id){
  const {thread,model:actual}=await exchange("thread/start",{
    model,allowProviderModelFallback:false,ephemeral:true,cwd,sandbox:"read-only",approvalPolicy:"never",
    baseInstructions:"Answer the user's request directly in chat. Only use the supplied interactive_ui tools. No filesystem or external actions.",
    developerInstructions:panel.hint,dynamicTools,
  });
  if(actual!==model)throw Error("Unexpected model "+actual);
  const start=Date.now(), result={id,variant,turns:[]};
  let usage;
  const turn={text:"",calls:[]};
  result.turns.push(turn);
  await exchange("turn/start",{threadId:thread.id,model,effort,input:[{type:"text",text:questions[id-1]}]},async(method,p)=>{
    if(p.threadId!==thread.id)return;
    if(method==="thread/tokenUsage/updated")usage=p.tokenUsage.total;
    if(method==="item/tool/call"){
      const {tool:name,arguments:args}=p;
      turn.calls.push({name,args});
      if(name!=="interactive_ui_catalog"||turn.calls.length>3){
        result.unsupported=name;
        return {success:false,contentItems:[{type:"inputText",text:"Unavailable in benchmark"}]};
      }
      const text=await lookup(args,before);
      (turn.returned??=[]).push({functionResponse:{name,response:{text}}});
      return {success:true,contentItems:[{type:"inputText",text}]};
    }
    if(method==="item/completed"&&p.item.type==="agentMessage")turn.text+=p.item.text+"\n";
    if(method==="turn/completed"){
      if(p.turn.status!=="completed")throw Error(p.turn.error?.message??p.turn.status);
      return true;
    }
  });
  if(!usage)throw Error("Missing token usage");
  result.elapsedMs=Date.now()-start;
  result.usage=usage;
  await exchange("thread/unsubscribe",{threadId:thread.id});
  return result;
}
const timeout=setTimeout(()=>proc.stdin.end(),180000);
try{
  await exchange("initialize",{clientInfo:{name:"iui_benchmark",version:"1.0.0"},capabilities:{experimentalApi:true}});
  send({method:"initialized"});
  const ids=process.env.IUI_CASES?.split(",").map(Number)??questions.map((_,i)=>i+1);
  for(const id of ids){
    if(!questions[id-1])throw Error("Unknown case "+id);
    if(report.runs.some(run=>run.id===id))continue;
    timeout.refresh();
    const r=await run(id);
    report.runs.push(r);
    writeFileSync(output,JSON.stringify(report,null,2)+"\n");
    console.log(id,r.elapsedMs,r.turns[0].calls.length,r.usage.totalTokens);
  }
}finally{
  clearTimeout(timeout);
  proc.stdin.end();
  if(proc.exitCode===null)await once(proc,"close");
  rmdirSync(cwd);
  stop?.();
}
