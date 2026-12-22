import {existsSync,readFileSync,writeFileSync} from 'node:fs';
import {model,config,message,minCallIntervalMs} from '../provider.mjs';
import {data,baseline,lookup,sessionHash,stop} from './session.mjs';
import {applyProgram,project} from '../../plugin/shared/engine.ts';
import {inlineMessages} from '../../plugin/shared/inline.ts';

const file=name=>new URL(name,import.meta.url);
const read=name=>JSON.parse(readFileSync(file(name),'utf8'));
const holdout=process.argv.includes("--holdout");
const interaction=holdout||process.argv.includes("--interaction");
const questions=interaction?read(holdout?"../interaction/holdout.json":"../interaction/cases.json").map(([,question])=>question):read('questions.json').concat([
  "웹 카드의 여백, 둥근 정도, 간격, 글자 크기, 폭, 그림자를 바꿔 미리 보고 정한 값을 한 번에 보내고 싶어.",
  "요청 1000건과 캐시 적중률 40%를 조정하며 비용과 절감액을 볼래. 요청당 일반 5원, 캐시 1원이야.",
  "A는 완료, B는 대기야. 표에서 완료만 굵게, 대기는 기울임으로 표시해 줘.",
  "검토에서 승인으로 이어지는 두 노드를 Diagram으로 보여줘. 각 단계 설명도 넣어줘."
]);
const old=read('before-routing.json').panels;
const compact=interaction||process.argv.includes("--compact");
const paired=process.argv.includes("--paired");
const retry=process.argv.includes("--retry");
const examples=process.argv.includes("--examples");
const candidate=examples||process.argv.includes("--candidate");
const path=process.env.IUI_RESULTS;
const hint=examples?baseline.hint+`
Always root=, compact, exact source facts. Direct fences; no tool for known syntax. Multiple editable factors, not Calculator:
$x=2
$y=7
x=NumberInput("X",$x)
y=NumberInput("Y",$y)
root=Column([x,y,Metric("Product",["*","x","y"])])
Switchable differences: root=Compare("Options",["A","B"],[["Days",[2,3]],["Gift",[true,true]]])
root=Diagram("Flow",[{id:"a",text:"A",detail:"Start"},{id:"b",text:"B",detail:"End"}],[{from:"a",to:"b"}])
Previews REQUIRE named controls in Column. Example:
$n=500
$h=10
n=Slider("Volume",$n,0,5000)
h=Slider("Hits",$h,0,100)
root=Column([n,h,CacheCost("Bill","n","h",3,2,"USD")])
Similarly define p,r,g,f,w as Sliders and s as Select, then root=Column([p,r,g,f,w,s,CardPreview("Title","Body",["p","r","g","f","w","s"]),Button("Send",["p","r","g","f","w","s"])])`:baseline.hint
 .replace("Positional only, no JS.", "Chat: write compact openui-lang directly, not render tools. Positional only, no JS. Preserve facts/labels; omit defaults.")
 .replace("Calculator(title,$qty,price)",'Calculator(title,$qty,fixedPrice) Multiple editable factors: NumberInputs + Metric.')
 .replace('["*","qty",5] numeric IDs','["*","qty","price"] NumberInput/Slider IDs')
 .replace("criterion,values","criterion,[values]").replace("baselineIndex?)","baselineIndex?) numeric prices, units in labels.")
 .replace("Slider IDs:","Use quoted component IDs, not $state. Sliders:")
 .replace("done?","done=false");
const repair=process.argv.includes("--resume");
if(!process.env.GEMINI_API_KEY)throw Error("GEMINI_API_KEY is required");
if(!path)throw Error("Set IUI_RESULTS to a new JSON filename beside this script");
if(!/^[a-z0-9-]+[.]json$/i.test(path))throw Error("Invalid filename");
if(!repair&&existsSync(file(path)))throw Error("Results already exist");
const activeHint=compact||paired?data.panels.hint:candidate?hint:baseline.hint;
const session=sessionHash(compact||paired?data.panels:{...baseline,hint:activeHint});
const baselineSession=paired?sessionHash(baseline):undefined;
const experiment=holdout?(retry?"holdout-retry":"holdout"):interaction?"interaction":paired?"paired":compact?"compact":retry?"retry":examples?"examples":candidate?"candidate":"routing";
const prior=repair?read(path):undefined;
if(prior&&(prior.model!==model||prior.hint!==activeHint||prior.session!==session||prior.baselineSession!==baselineSession||prior.experiment!==experiment||
  JSON.stringify(prior.config)!==JSON.stringify(config)||JSON.stringify(prior.questions)!==JSON.stringify(questions)))
  throw Error("Cannot resume with different inputs");
const runs=prior?.runs??[];
let next=0;
async function run(id,variant){
 const panel=variant==="before"?old:variant==="compact"?data.panels:candidate?{...baseline,hint}:baseline;
 const declarations=data.panels.schemas.compact.map(({name,inputSchema},i)=>{
   const {$schema,...parametersJsonSchema}=inputSchema;
   return {name,description:panel.descriptions[i],parametersJsonSchema};
 });
 const contents=[message('user',questions[id-1])];
 const result={id,variant,turns:[]};
 if(holdout&&retry){
   const original=read("../interaction/runs/unseen.json");
   const diagnostic=process.env.IUI_DIAGNOSTIC;
   if(!diagnostic||String(id)!==process.env.IUI_CASES||original.model!==model||original.session!==session||
      original.questions[id-1]!==questions[id-1])throw Error("Use one matching recorded question and its browser diagnostic");
   const text=original.runs.find(r=>r.id===id).turns.at(-1).text;
   result.diagnostic=diagnostic;
   contents.push(message("model",text),message("user",diagnostic));
 }else if(retry){
   const previous=read("live-results.json").runs.find(r=>r.variant==="current"&&r.id===id);
   const text=previous.turns.at(-1).text;
   const [block]=inlineMessages(text);
   try{project(applyProgram(undefined,block.source))}catch(error){
     result.diagnostic=error.message.slice(0,320);
   }
   if(!result.diagnostic)throw Error("Not a syntax failure");
   contents.push(message("model",text),message("user","Correct this error. Return only the complete openui-lang block. "+result.diagnostic));
 }
 let start;
 for(let hop=0;hop<3;hop++){
   await new Promise(resolve=>setTimeout(resolve,Math.max(0,next-Date.now())));
   next=Date.now()+minCallIntervalMs;
   start??=Date.now();
   const res=await fetch('https://generativelanguage.googleapis.com/v1beta/models/'+encodeURIComponent(model)+':streamGenerateContent?alt=sse',{
     method:'POST',headers:{'x-goog-api-key':process.env.GEMINI_API_KEY,'Content-Type':'application/json'},
     body:JSON.stringify({systemInstruction:{parts:[{text:panel.hint}]},contents,tools:[{functionDeclarations:declarations}],generationConfig:config}),
     signal:AbortSignal.timeout(interaction?180000:90000)
   });
   if(!res.ok)throw Error('HTTP '+res.status+' '+(await res.text()).slice(0,420));
   const turn={text:'',calls:[]},parts=[];
   result.turns.push(turn);
   let buffer='';
   for await(const chunk of res.body.pipeThrough(new TextDecoderStream())){
     buffer+=chunk;
     const lines=buffer.split('\n');buffer=lines.pop();
     for(const line of lines)if(line.startsWith('data:')){
       const packet=JSON.parse(line.slice(5));
       if(packet.error)throw Error(packet.error.status);
       turn.usage=packet.usageMetadata??turn.usage;
       result.version=packet.modelVersion??result.version;
       const candidate=packet.candidates?.[0];
       turn.finish=candidate?.finishReason??turn.finish;
       for(const part of candidate?.content?.parts??[]){
         parts.push(part);
         if(part.functionCall)turn.calls.push(part.functionCall);
         if(part.text&&!part.thought){
           turn.text+=part.text;
           if(!result.validMs&&/```openui-(?:lang|preview)[^]*?\n```/.test(turn.text)){
             try{
               const blocks=inlineMessages(turn.text);
               if(blocks.length){
                 for(const b of blocks)for(const mode of [undefined,'probe']) project(applyProgram(undefined,b.source,mode));
                 result.validMs=Date.now()-start;
               }
             }catch{}
           }
         }
       }
     }
   }
   result.elapsedMs=Date.now()-start;
   if(!turn.calls.length)break;
   const replies=[];
   for(const call of turn.calls){
     if(call.name!=='interactive_ui_catalog'){result.unsupported=call.name;return result;}
     const group=call.args.group;
     const response=(variant==="before"?old.lookup[group]:undefined)||await lookup(call.args,variant!=="compact");
     if(!response){result.unsupported=call.args;return result;}
     replies.push({functionResponse:{name:call.name,response:{text:response}}});
   }
   turn.returned=replies;
   contents.push({role:'model',parts},{role:'user',parts:replies});
 }
 return result;
}
try{
 const ids=process.env.IUI_CASES?.split(",").map(Number)??(interaction?questions.map((_,i)=>i+1):retry?[9,10,12]:examples?[4,3,9,10,12]:[4,3,1,2,5,6,7,8,9,10,11,12]);
 for(const id of ids){
   if(!questions[id-1])throw Error("Unknown case "+id);
   const variants=paired?["baseline","compact"]:["before","current"];
   for(const variant of compact?["compact"]:retry?["retry"]:examples?["examples"]:candidate?["candidate"]:id%2?variants:variants.reverse()){
     if(runs.some(r=>r.id===id&&r.variant===variant))continue;
     let r;
     for(let attempt=0;;attempt++){
       try{r=await run(id,variant);if(interaction&&attempt)r.transportRetries=attempt;break;}
       catch(error){
         const timeout=interaction&&error.name==="TimeoutError";
         if(attempt>=(interaction&&!timeout?5:2)||!(timeout||/^(UNAVAILABLE|HTTP 503\b)/.test(error.message)))throw error;
         console.warn(id,variant,"service unavailable, retrying transport");
         if(interaction)await new Promise(resolve=>setTimeout(resolve,2000*2**attempt));
       }
     }
     runs.push(r);
     console.log(id,variant,r.turns.length,r.validMs,r.turns.at(-1).usage?.totalTokenCount);
     writeFileSync(file(path),JSON.stringify({model,config,questions,hint:activeHint,session,baselineSession,experiment,runs},null,2)+'\n');
   }
 }
}finally{stop?.();}
