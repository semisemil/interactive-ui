import {readFileSync,writeFileSync,readdirSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {compileAnswer} from '../plugin/shared/answer.ts';
const root=process.argv[2],meta=JSON.parse(readFileSync(join(root,'campaign.json'))),out=join(root,'generated');mkdirSync(out,{recursive:true});
function files(dir){return readdirSync(dir,{recursive:true}).map(f=>join(dir,f));}
const cases=[];
for(const arm of ['before','after'])for(const entry of meta.ledger.filter(x=>x.arm===arm&&x.turn===1)){
 const agent=JSON.parse(readFileSync(files(join(root,arm,'agents')).find(f=>f.endsWith(entry.agentId+'.json'))));
 const path=files(join(root,arm,'codex/sessions')).find(f=>f.endsWith(agent.runtimeInfo.sessionId+'.jsonl'));
 const records=readFileSync(path,'utf8').trim().split('\n').map(JSON.parse),outputs=[];
 for(const {type,payload:p}of records)if(type==='response_item'&&p.role==='assistant')outputs.push(p.content.map(c=>c.text??'').join(''));
 const text=outputs.join('\n\n'),name=`${arm}-${entry.repeat}-${entry.scenario}`;writeFileSync(join(out,name+'.md'),text);
 const blocks=[...text.matchAll(/```answer\s*\n([\s\S]*?)```/g)].map(m=>m[1]);
 const errors=[];for(const [i,s]of blocks.entries())try{const p=compileAnswer(s);p.render(p.initial,0);}catch(e){errors.push({block:i,error:String(e)});}
 cases.push({arm,repeat:entry.repeat,scenario:entry.scenario,answerBlocks:blocks.length,errors});
}
writeFileSync(join(out,'analysis.json'),JSON.stringify(cases,null,2));console.log(JSON.stringify(cases.filter(x=>x.arm==='after')));
