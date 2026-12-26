// Protocol-conformant paid campaign. Preparation does not invoke a model.
// node benchmark/current-install.mjs prepare
// node benchmark/current-install.mjs measure <prepared-root> --frozen
// node benchmark/current-install.mjs cleanup <prepared-root>
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {cpSync,existsSync,mkdirSync,mkdtempSync,readFileSync,readdirSync,rmSync,symlinkSync,writeFileSync} from 'node:fs';
import {join,resolve,relative} from 'node:path';
import {tmpdir,homedir} from 'node:os';
import {createServer} from 'node:net';
import spawn from '../plugin/node_modules/cross-spawn/index.js';

const repo=resolve(import.meta.dirname,'..');
const fixture=JSON.parse(readFileSync(join(repo,'benchmark/results/paseo-tokens-20261221/runs.json'),'utf8'));
const sha=text=>createHash('sha256').update(text).digest('hex');
function save(path,data){writeFileSync(path,JSON.stringify(data,null,2));}
function environment(home){const env={...process.env};for(const key of Object.keys(env))if(/^(PASEO_|CODEX_)/i.test(key))delete env[key];return {...env,PASEO_HOME:home,CODEX_HOME:join(home,'codex')};}
function cli(home,args,timeout=650000){return new Promise((ok,fail)=>{const p=spawn('paseo',[...args,'--home',home],{cwd:repo,env:environment(home),windowsHide:true});let stdout='',stderr='';p.stdout.on('data',d=>stdout+=d);p.stderr.on('data',d=>stderr+=d);const timer=setTimeout(()=>{p.kill();fail(Error('CLI timeout: '+args[0]));},timeout);p.on('error',e=>{clearTimeout(timer);fail(e);});p.on('close',code=>{clearTimeout(timer);code===0?ok(stdout.trim()):fail(Object.assign(Error('CLI failed '+args[0]+': '+stderr+stdout),{stdout,stderr,code}));});});}
function checkedRoot(value){const root=resolve(value||'');assert.ok(root.startsWith(resolve(tmpdir())+'\\')||root.startsWith(resolve(tmpdir())+'/'),'Not a temporary root');assert.ok(root.includes('iui-current-install-'));assert.ok(existsSync(join(root,'campaign.json')));return root;}
async function port(){const s=createServer();await new Promise((ok,no)=>s.on('error',no).listen(0,'127.0.0.1',ok));const n=s.address().port;await new Promise(ok=>s.close(ok));return n;}
function verifyFixture(workspace){for(const [name,file]of Object.entries(fixture.fixture.files))assert.equal(sha(readFileSync(join(workspace,name))),file.sha256.toLowerCase(),name);}
function snapshotHashes(root){const out={};function visit(dir){for(const e of readdirSync(dir,{withFileTypes:true})){if(['node_modules','tests','verification'].includes(e.name))continue;const p=join(dir,e.name);if(e.isDirectory())visit(p);else out[relative(root,p).replaceAll('\\','/')]=sha(readFileSync(p));}}visit(root);return out;}
async function cleanup(root){const report={};for(const arm of ['before','after']){const home=join(root,arm);let stopped=false;try{await cli(home,['daemon','stop'],60000);stopped=true;}catch(e){report[arm]={stopError:String(e)};}const auth=join(home,'codex/auth.json');rmSync(auth,{force:true});report[arm]={...report[arm],stopped,authRemoved:!existsSync(auth)};}save(join(root,'cleanup.json'),report);return report;}
const [command,arg,freeze]=process.argv.slice(2);
if(command==='prepare'){
 const root=mkdtempSync(join(tmpdir(),'iui-current-install-')),workspace=join(root,'workspace'),plugin=join(root,'plugin');
 for(const [name,file]of Object.entries(fixture.fixture.files)){const dest=join(workspace,name);mkdirSync(resolve(dest,'..'),{recursive:true});writeFileSync(dest,file.text,'utf8');}
 verifyFixture(workspace);
 cpSync(join(repo,'plugin'),plugin,{recursive:true,filter:p=>!['node_modules','tests','verification'].includes(p.split(/[\\/]/).at(-1))});
 symlinkSync(join(repo,'plugin/node_modules'),join(plugin,'node_modules'),'junction');
 const versions={node:process.version};for(const tool of ['paseo','codex']){const v=spawn.sync(tool,['--version'],{encoding:'utf8',windowsHide:true});assert.equal(v.status,0);versions[tool]=v.stdout.trim();}
 const meta={prepared:new Date().toISOString(),root,workspace,plugin,versions,model:'gpt-6.1-terra',reasoning:'medium',mode:'auto-review',pluginVersion:JSON.parse(readFileSync(join(plugin,'package.json'))).version,sourceSHA256:snapshotHashes(plugin),prompts:fixture.prompts,ports:{},ledger:[]};
 for(const arm of ['before','after']){const home=join(root,arm);mkdirSync(join(home,'codex'),{recursive:true});meta.ports[arm]=await port();save(join(home,'config.json'),{version:1,pluginsEnabled:true,plugins:arm==='after'?{'interactive-ui':{source:'directory',path:plugin,enabled:true}}:{},daemon:{listen:'127.0.0.1:'+meta.ports[arm],relay:{enabled:false}},features:{webUi:{enabled:false},dictation:{enabled:false},voiceMode:{enabled:false}},agents:{providers:{codex:{command:['codex','--disable','apps','--disable','memories'],env:{CODEX_HOME:join(home,'codex')}}}}});}
 save(join(root,'campaign.json'),meta);console.log(JSON.stringify({root,version:meta.pluginVersion,paidCalls:0}));
}else if(command==='cleanup'){console.log(JSON.stringify(await cleanup(checkedRoot(arg))));
}else if(command==='measure'){
 assert.equal(freeze,'--frozen','Coordinator must confirm stable target before measurement');
 const root=checkedRoot(arg),file=join(root,'campaign.json'),meta=JSON.parse(readFileSync(file));
 assert.equal(meta.ledger.length,0,'Never resume or regenerate a partial campaign');
 assert.deepEqual(snapshotHashes(join(repo,'plugin')),meta.sourceSHA256,'Prepared target differs from worktree');
 verifyFixture(meta.workspace);
 try{
  for(const arm of ['before','after']){const home=join(root,arm);cpSync(join(homedir(),'.codex/auth.json'),join(home,'codex/auth.json'));await cli(home,['daemon','start','--timeout','60'],90000);const plugins=JSON.parse(await cli(home,['plugin','ls','--json']));assert.equal(plugins.length,arm==='before'?0:1);if(arm==='after')assert.equal(plugins[0].status,'running');}
  for(let repeat=1;repeat<=5;repeat++)for(const scenario of ['plain','inline','logs','code'])for(const arm of repeat%2?['before','after']:['after','before']){
   let agentId;for(const [turn,prompt]of meta.prompts[scenario].entries()){
    const entry={repeat,scenario,arm,turn:turn+1,startedAt:new Date().toISOString()};const start=performance.now();
    try{const args=agentId?['send',agentId,prompt,'--no-wait','--json']:['run','--provider','codex','--model',meta.model,'--thinking',meta.reasoning,'--mode',meta.mode,'--cwd',meta.workspace,'--no-wait','--json',prompt];const result=JSON.parse(await cli(join(root,arm),args));agentId??=result.agentId;assert.ok(agentId);entry.agentId=agentId;entry.wait=JSON.parse(await cli(join(root,arm),['wait',agentId,'--timeout','600','--json']));entry.elapsedMs=performance.now()-start;entry.status='completed';}
    catch(e){entry.elapsedMs=performance.now()-start;entry.status='failed';entry.error=String(e);throw e;}
    finally{meta.ledger.push(entry);save(file,meta);console.log(JSON.stringify({repeat,scenario,arm,turn:turn+1,status:entry.status,elapsedMs:entry.elapsedMs}));}
   }
  }
  verifyFixture(meta.workspace);assert.deepEqual(snapshotHashes(meta.plugin),meta.sourceSHA256);meta.measuredAt=new Date().toISOString();save(file,meta);
 }finally{await cleanup(root);}
}else throw Error('Expected prepare, measure or cleanup');
