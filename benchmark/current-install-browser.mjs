// Read-only first pass over the 20 original after-arm conversations.
// Persists local UI evidence, not generated replacement answers.
import {readFileSync,writeFileSync,readdirSync,mkdirSync} from 'node:fs';
import {join,resolve} from 'node:path';
import assert from 'node:assert/strict';
import spawn from '../plugin/node_modules/cross-spawn/index.js';
import {chromium} from '../plugin/node_modules/playwright/index.mjs';
const root=resolve(process.argv[2]);assert(root.includes('iui-current-install-'));
const meta=JSON.parse(readFileSync(join(root,'campaign.json')));assert(meta.measuredAt);
const home=join(root,'after'),config=JSON.parse(readFileSync(join(home,'config.json')));config.features.webUi.enabled=true;writeFileSync(join(home,'config.json'),JSON.stringify(config));
const env={...process.env};for(const k of Object.keys(env))if(/^(PASEO_|CODEX_)/.test(k))delete env[k];env.PASEO_HOME=home;env.CODEX_HOME=join(home,'codex');
function cli(args){const p=spawn.sync('paseo',[...args,'--home',home],{env,windowsHide:true,encoding:'utf8',timeout:90000});assert.equal(p.status,0,p.stderr);return p.stdout;}
const out=join(root,'browser');mkdirSync(out,{recursive:true});
const server=readFileSync(join(home,'server-id'),'utf8').trim();
const ids=[...new Set(meta.ledger.filter(x=>x.arm==='after').map(x=>x.agentId))];assert.equal(ids.length,20);
const files=readdirSync(join(home,'agents'),{recursive:true});
const observations=[];
cli(['daemon','start','--timeout','60']);
const browser=await chromium.launch();
try{
 for(const id of ids){const agent=JSON.parse(readFileSync(join(home,'agents',files.find(f=>f.endsWith(id+'.json')))));
  const caseMeta=meta.ledger.find(x=>x.agentId===id),page=await browser.newPage({viewport:{width:1440,height:1000},locale:'en-US'});page.setDefaultTimeout(15000);
  const errors=[];page.on('pageerror',e=>errors.push(String(e)));
  const skip=page.getByRole('button',{name:/^(Skip setup|Skip|설정 건너뛰기|건너뛰기)$/}).first();await page.addLocatorHandler(skip,()=>skip.click());
  const allow=page.getByTestId('plugin-execution-approval-allow').first();
  const item={agentId:id,repeat:caseMeta.repeat,scenario:caseMeta.scenario,workspaceId:agent.workspaceId,errors};
  try{await page.goto(`http://127.0.0.1:${meta.ports.after}`);await page.waitForTimeout(1000);if(await allow.isVisible())await allow.click();await page.waitForTimeout(500);
   const more=page.getByText(/^Show \d+ more$/).first();if(await more.isVisible())await more.click();
   await page.getByTestId('sidebar-workspace-row-'+server+':'+agent.workspaceId).click();await page.getByTestId('agent-chat-scroll').filter({visible:true}).waitFor();await page.waitForTimeout(900);
   const chat=page.getByTestId('agent-chat-scroll').filter({visible:true});
   item.text=await chat.innerText();item.controls=await chat.locator('input,button,[role="slider"],[role="combobox"],[role="radio"]').evaluateAll(es=>es.map(e=>({tag:e.tagName,role:e.getAttribute('role'),label:e.getAttribute('aria-label'),text:e.textContent,value:e.getAttribute('aria-valuenow')??e.value,min:e.getAttribute('aria-valuemin'),max:e.getAttribute('aria-valuemax')})));
   item.surfaces=await chat.getByTestId('iui-light').count();
   if(caseMeta.scenario==='inline'){
    const slider=chat.getByRole('slider').filter({visible:true}).first();item.costChecks=[];
    for(const n of [75,0,7]){await slider.press('Home');for(let i=0;i<n;i++)await slider.press('ArrowRight');await page.waitForTimeout(120);item.costChecks.push({requested:n,displayed:Number(await slider.getAttribute('aria-valuenow')),text:await chat.getByTestId('iui-light').first().innerText()});}
   }
   if(caseMeta.scenario==='logs')item.thresholdChecks={required:17,available:await chat.getByRole('slider').count(),exercised:0};
   if(caseMeta.scenario==='code'){
    item.selectableAlternatives=await chat.getByRole('radio').count();
    const open=page.getByRole('button',{name:/^(Open pane|패널 열기)$/}).filter({visible:true}).first();
    if(await open.count()){await open.click();await page.waitForTimeout(500);item.paneText=await page.locator('body').innerText();item.checkboxes=await page.getByRole('checkbox').filter({visible:true}).evaluateAll(es=>es.map(e=>({label:e.getAttribute('aria-label'),checked:e.getAttribute('aria-checked')??e.checked})));}
   }
   await page.screenshot({path:join(out,`${caseMeta.repeat}-${caseMeta.scenario}.png`),fullPage:true});item.status='observed';
  }catch(e){item.status='failed';item.error=String(e);}
  observations.push(item);writeFileSync(join(out,'observations.json'),JSON.stringify(observations,null,2));console.log(JSON.stringify({repeat:item.repeat,scenario:item.scenario,status:item.status,surfaces:item.surfaces,errors:errors.length}));await page.close();
 }
}finally{await browser.close();cli(['daemon','stop']);}
