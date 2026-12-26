import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {dirname,join} from 'node:path';

const fixtures=()=>JSON.parse(readFileSync(new URL('../fixtures/generated-logs.json',import.meta.url),'utf8'));
const name=repeat=>'ObservedLog'+String.fromCharCode(64+repeat);
export const generatedLogSources=()=>Object.fromEntries(fixtures().map(f=>[name(f.repeat),'```answer\n'+f.source+'\n```']));
const visible=locator=>locator.filter({visible:true});
const exact=(root,s)=>visible(root.getByText(s,{exact:true}));
const shown=root=>root.filter({visible:true});
const hash=text=>createHash('sha256').update(text).digest('hex');

function inputData(){
  const run=JSON.parse(readFileSync(new URL('../../../benchmark/results/paseo-tokens-20261221/runs.json',import.meta.url),'utf8'));
  const files=Object.fromEntries(Object.entries(run.fixture.files).filter(([path])=>path.startsWith('logs/')));
  assert.equal(Object.keys(files).length,2);
  for(const file of Object.values(files))assert.equal(hash(file.text),file.sha256,'benchmark input hash');
  // The fixed synthetic CSV contains no quoted delimiters. Fail rather than
  // silently accepting a changed input format.
  const lines=files['logs/api-2026-12-20.csv'].text.trim().split(/\r?\n/);
  assert(!lines.some(line=>line.includes('"')),'CSV oracle requires a quoted-field reader for this input');
  const header=lines.shift().split(','),endpoint=header.indexOf('endpoint'),latency=header.indexOf('latency_ms');
  assert(endpoint>=0&&latency>=0);
  const groups=new Map();
  for(const line of lines){
    const cells=line.split(','),values=groups.get(cells[endpoint])||[];
    values.push(Number(cells[latency]));
    groups.set(cells[endpoint],values);
  }
  const p95=[...groups].map(([endpoint,values])=>{
    assert.equal(values.length,48);
    assert(values.every(Number.isFinite));
    values.sort((a,b)=>a-b);
    return [endpoint,values[Math.ceil(values.length*.95)-1]];
  }).sort(([a],[b])=>a.localeCompare(b));
  assert.equal(p95.length,6);
  return {files,p95};
}

async function waitFor(page,condition,why){
  const end=Date.now()+8000;
  while(!await condition()){
    assert(Date.now()<end,'Timed out: '+why);
    await page.waitForTimeout(30);
  }
}

export async function generatedLogs({host,page}){
  const {files,p95}=inputData(),records=[],failures=[],generationMismatches=[];
  const save=()=>writeFileSync(join(host.results,'generated-logs-checks.json'),JSON.stringify({inputHashes:Object.fromEntries(Object.entries(files).map(([path,f])=>[path,f.sha256])),generationMismatches,records,failures},null,2));
  for(const fixture of fixtures()){
    const {repeat,source,rowsMode}=fixture,checks=[];
    const record={repeat,sourceHash:hash(source),rowsMode,checks};
    records.push(record);
    try{
      const authored=[...source.matchAll(/\["(\/[a-z]+)",(\d+)\]/g)].map(m=>[m[1],Number(m[2])]).sort(([a],[b])=>a.localeCompare(b));
      assert.equal(authored.length,6,'cannot identify authored endpoint observations');
      if(JSON.stringify(authored)!==JSON.stringify(p95))generationMismatches.push({repeat,kind:'authored p95 differs from input nearest-rank p95',authored,observed:p95});
      const workspace=host.chat(name(repeat));
      for(const [path,file] of Object.entries(files)){
        const target=join(host.root,name(repeat),path);
        mkdirSync(dirname(target),{recursive:true});
        writeFileSync(target,file.text);
        assert.equal(hash(readFileSync(target,'utf8')),file.sha256);
      }
      await page.goto('http://127.0.0.1:'+host.port,{waitUntil:'domcontentloaded'});
      await page.getByTestId('sidebar-workspace-row-'+host.server+':'+workspace).click();
      await page.waitForURL(url=>url.pathname.includes('/workspace/'+workspace));
      const root=shown(page.getByTestId('iui-light')).first();
      await root.waitFor();
      const slider=visible(root.getByRole('slider')).first();
      await slider.waitFor();
      const min=Number(await slider.getAttribute('aria-valuemin')),max=Number(await slider.getAttribute('aria-valuemax'));
      assert.equal(min,0);
      assert.equal(max,fixture.max);
      const read=async()=>{
        const raw=await slider.getAttribute('aria-valuenow');
        assert(raw!==null&&raw.trim()!=='','threshold editor has no displayed current value');
        const actual=Number(raw);
        assert(Number.isFinite(actual),'threshold must have an actual displayed value');
        return actual;
      };
      async function check(phase,expectedThreshold){
        const actual=await read();
        if(expectedThreshold!==undefined)assert.equal(actual,expectedThreshold,phase+' keyboard value');
        const breached=authored.filter(([,p95])=>p95>actual);
        const rows=rowsMode==='filtered'?breached:authored;
        await exact(root,breached.length+' of 6').first().waitFor();
        // All generated examples omit table titles. A table is still required;
        // checking the count alone would miss a dropped or failed table renderer.
        await exact(root,'Endpoint').first().waitFor();
        await exact(root,'p95 (ms)').first().waitFor();
        for(const [endpoint,p95] of authored){
          const present=rows.some(([id])=>id===endpoint);
          await waitFor(page,async()=>Boolean(await exact(root,endpoint).count())===present,phase+' endpoint '+endpoint);
          if(present){
            const digits=String(p95).split('').join('[,\\s]*');
            await visible(root.getByText(new RegExp('^'+digits+'$'))).first().waitFor();
            const paired=await root.evaluate((el,{endpoint,p95,endpoints})=>{
              const number=new RegExp('(^|[^0-9])'+p95+'([^0-9]|$)');
              const labels=[...el.querySelectorAll('*')].filter(n=>n.getBoundingClientRect().width>0&&n.textContent.trim()===endpoint);
              return labels.some(label=>{
                for(let row=label;row&&row!==el;row=row.parentElement){
                  const text=row.textContent.replace(/,/g,'');
                  if(endpoints.some(id=>id!==endpoint&&text.includes(id)))return false;
                  if(number.test(text))return true;
                }
                return false;
              });
            },{endpoint,p95,endpoints:authored.map(([id])=>id)});
            assert(paired,phase+' table lost the association between '+endpoint+' and '+p95+' ms');
          }
        }
        if(rowsMode==='all'){
          const status=source.includes('"Meets target"')?'Meets target':'Within target';
          assert.equal(await exact(root,'Breach').count(),breached.length,phase+' breach row labels');
          assert.equal(await exact(root,status).count(),6-breached.length,phase+' within-target row labels');
        }
        checks.push({phase,threshold:actual,breaches:breached.length,rows:rows.length});
        save();
      }
      await check('initial',500);
      const bounds=await slider.boundingBox();
      assert(bounds&&bounds.width>0&&bounds.height>0,'threshold slider has no pointer geometry');
      const y=bounds.y+bounds.height/2;
      await page.mouse.move(bounds.x+bounds.width*.12,y);
      await page.mouse.down();
      try{
        for(const ratio of [.12,.24,.36,.48,.60,.72,.84]){
          await page.mouse.move(bounds.x+bounds.width*ratio,y,{steps:4});
          await check('drag '+Math.round(ratio*100)+'%');
        }
      }finally{await page.mouse.up();}
      await check('pointer release');
      await slider.press('Home');
      await check('Home',min);
      await slider.press('End');
      await check('End',max);
      // A predecessor is one authored step, not an invented unsupported integer.
      for(const target of [630,620,1200,1190,1450,1440]){
        await slider.press('Home');
        for(let v=0;v<target;v+=10)await slider.press('ArrowRight');
        await check('boundary '+target+' ms',target);
      }
      assert.equal(checks.length,17,'protocol check coverage');
      const distinct=new Set(checks.slice(1,8).map(check=>check.threshold));
      assert(distinct.size>=5,'pointer positions did not adjust the displayed threshold');
      await root.screenshot({path:join(host.results,'GeneratedLogs-'+repeat+'.png')});
      record.status='passed';
    }catch(error){
      record.status='failed';
      failures.push({repeat,message:String(error.stack||error)});
      await page.screenshot({path:join(host.results,'GeneratedLogs-'+repeat+'-failure.png'),fullPage:true}).catch(()=>{});
    }finally{save();}
  }
  if(generationMismatches.length)console.error('Generation factual mismatches: '+generationMismatches.length+'; see generated-logs-checks.json. Renderer assertions follow the authored observations.');
  assert.equal(failures.length,0,'GeneratedLogs failed repeats: '+failures.map(f=>f.repeat).join(', ')+'; see generated-logs-checks.json');
}
