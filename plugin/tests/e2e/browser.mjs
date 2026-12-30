import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {PNG} from 'pngjs';
import {chromium} from '../../node_modules/playwright/index.mjs';
import {withHost} from './host.mjs';
import {paneSync} from './pane-sync.mjs';
import {fence,sources} from './fixtures.mjs';
import {generatedLogSources,generatedLogs} from './generated-logs.mjs';

import {mermaidThemes} from './mermaid-themes.mjs';
import {decisionSource,diagramDecisions} from './diagram-decisions.mjs';

// These tests operate the real host. There is no renderer stub, injected state,
// synthetic plugin RPC, modified stylesheet or model/network dependency.
sources.MermaidThemes=fence('answer',`const state={ok:true};
const result=state.ok?"승인":"거절";
<box>
  <input id="ok" type="checkbox" label="결제 승인" value={state.ok} onChange={ok=>({ok})}/>
  <diagram title="결제 흐름" mermaid={\`sequenceDiagram
    고객->>상점: 주문
    상점->>카드사: 승인 요청
    카드사-->>상점: \${result}
    상점-->>고객: \${result}\`}/>
</box>`);
const mermaidSources=JSON.parse(readFileSync(new URL('./mermaid.json',import.meta.url),'utf8'));
const mermaidKeys={architecture:'api',block:'a',c4:'a',cynefin:'complex',eventmodeling:'1',gantt:'a1',info:'Pele',kanban:'a',mindmap:'root',packet:'0-7',sequence:'고객',venn:'A'};
const mermaidDetails=Object.keys(mermaidSources).map(type=>({nodes:{
  [mermaidKeys[type]??'Alpha']:'Reviewed by the '+type+' team.',
  Beta:'Review is still pending.',word:'A single token is required.',2026:'The first release year.',
}}));
sources.MermaidTypes=fence('answer',`const state={n:0};
const examples=${JSON.stringify(Object.values(mermaidSources))};
const facts=${JSON.stringify(mermaidDetails)};
<box>
  <slider label="Example" min={0} max={examples.length-1} step={1} value={state.n} onChange={n=>({n})}/>
  <diagram mermaid={examples[state.n]} details={facts[state.n]}/>
</box>`);
sources.MermaidErrors=fence('answer',`const state={n:0};
const sources=["info","","x".repeat(10001),"sequenceDiagram\\n A->>","unknown-kind","flowchart LR\\n A-->B\\n click A \\"https://example.invalid/\\"","info"];
<box>
  <slider label="Case" min={0} max={6} step={1} value={state.n} onChange={n=>({n})}/>
  <text>Case {state.n} length {sources[state.n].length}</text>
  <diagram mermaid={sources[state.n]}/>
</box>`);
sources.MermaidStatic=fence('answer','<diagram mermaid={'+JSON.stringify(mermaidSources.sequence)+'}/>');

sources.PeleLinks=fence('answer',`<box>
  <diagram mermaid={\`mindmap
    root((Root))
      One
        Same
      Three
        Same\`} details={{messages:["one","two","three","four"]}}/>
  <diagram mermaid={\`gitGraph
    commit id: "A"
    branch side
    commit id: "B" type: HIGHLIGHT
    checkout main
    commit id: "C"
    merge side id: "D"\`} details={{messages:["A-B","A-C","C-D","B-D"]}}/>
  <diagram mermaid={\`sankey-beta
A,B,5
A,B,7\`} details={{messages:["first transfer","second transfer"]}}/>
</box>`);
async function peleLinks(t){
  await open(t,'PeleLinks');
  const root=surface(t.page).first();
  for(const [i,expected] of [['one','two','three','four'],['A-B','B-D','A-C','C-D'],['first transfer','second transfer']].entries()){
    const frame=root.frameLocator('iframe').nth(i);
    const edges=frame.locator('path.pele-edge,path.pele-sankey-link');
    await edges.first().waitFor({state:'attached'});
    assert.equal(await edges.count(),expected.length);
    for(const [j,detail] of expected.entries()){
      const edge=edges.nth(j);
      if(i===2)await edge.click();
      else await edge.press('Enter');
      await shown(root,detail);
      await until(t.page,async()=>await edge.getAttribute('aria-pressed')==='true','highlight '+detail);
      assert.equal(await frame.locator('[aria-pressed=true]').count(),1);
      await edge.press('Space');
      await absent(t.page,root,detail);
      await until(t.page,async()=>await edge.getAttribute('aria-pressed')==='false','clear '+detail);
    }
  }
}
const requested=process.argv.slice(2);
sources.DiagramContinuity=fence('answer',`<diagram title="기한 안에 도착할 수 있는 배송 방법은?" mermaid={\`flowchart TB
  A[출고] --> B[일반 배송]
  A --> C[당일 배송]\`} details={{nodes:{
  B:"영업일 기준 이틀이 걸려 내일 오전까지 도착하지 않습니다.",
  C:"오후 2시 전에 접수하면 오늘 저녁 도착합니다. 추가 요금은 3,000원입니다."
}}}/>`);
sources.DiagramTabs=fence('answer',`<tabs labels={["Flow","Info"]}>
  <diagram mermaid="flowchart LR; A[Start] --> B[Finish]" details={{nodes:{A:"Start detail"}}}/>
  <text>About route</text>
</tabs>`);
async function diagramTabs(t){
  await open(t,'DiagramTabs');
  const root=surface(t.page).first(),frame=root.locator('iframe');
  const start=root.frameLocator('iframe').getByText('Start',{exact:true});
  await start.click();
  await shown(root,'Start detail');
  const original=await frame.elementHandle();
  await role(root,'tab',/^Info/).click();
  await shown(root,'About route');
  await frame.waitFor({state:'hidden'});
  assert(await original.evaluate(el=>el.isConnected),'tab change detached the diagram');
  await role(root,'tab',/^Flow/).click();
  await shown(root,'Start detail');
  assert(await frame.evaluate((el,old)=>el===old,original));
  await start.click();
  await absent(t.page,root,'Start detail');
}

async function diagramContinuity(t){
  const {page}=t;
  await open(t,'DiagramContinuity');
  const root=visible(page.getByTestId(/^iui-(light|dark)$/)).first();
  const frame=root.frameLocator('iframe');
  const standard=frame.getByText('일반 배송',{exact:true});
  const express=frame.getByText('당일 배송',{exact:true});
  const first='영업일 기준 이틀이 걸려 내일 오전까지 도착하지 않습니다.';
  const second='오후 2시 전에 접수하면 오늘 저녁 도착합니다. 추가 요금은 3,000원입니다.';
  await standard.click();
  await shown(root,first);
  await root.evaluate((el,expected)=>{
    window.lostSelection=false;
    window.relayoutStarted=false;
    const observer=new MutationObserver(records=>{
      if(records.some(r=>r.attributeName==='aria-busy'&&
        (r.oldValue==='true'||r.target.getAttribute('aria-busy')==='true')))window.relayoutStarted=true;
      if(!el.innerText.includes(expected))window.lostSelection=true;
    });
    observer.observe(el,{subtree:true,childList:true,characterData:true,attributeFilter:['aria-busy'],attributeOldValue:true});
    window.stopObserving=()=>observer.disconnect();
  },first);
  await page.setViewportSize({width:320,height:820});
  await until(page,async()=>await root.evaluate(el=>el.getBoundingClientRect().width<=320),'320px layout');
  await until(page,()=>root.evaluate(el=>window.relayoutStarted&&!el.querySelector('[aria-busy=true]')),'repaint at narrow width');
  await frame.locator('[aria-pressed=true]').filter({hasText:'일반 배송'}).waitFor();
  assert.equal(await page.evaluate(()=>{window.stopObserving();return window.lostSelection}),false,'resize removed the selected explanation');
  await shown(root,first);
  assert(await express.evaluate(el=>{
    for(let n=el;n;n=n.parentElement)if(Number(getComputedStyle(n).opacity)<1)return false;
    return true;
  }),'unselected delivery label must remain readable for comparison');
  await express.click();
  await shown(root,second);
  await absent(page,root,first);
  await page.setViewportSize({width:1280,height:960});
  for(const style of ['XP','Glass','w99']){
    await theme(page,style);
    await shown(root,second);
    await frame.locator('[aria-pressed=true]').filter({hasText:'당일 배송'}).waitFor();
  }
  await role(root,'button',copyName).click();
  await until(page,async()=>await surface(page).count()===2,'delivery pane');
  const pane=surface(page).last();
  await pane.frameLocator('iframe').getByText('일반 배송',{exact:true}).click();
  await shown(pane,first);
  await shown(root,second);
  await pane.frameLocator('iframe').getByText('당일 배송',{exact:true}).click();
  await shown(pane,second);
  await absent(page,pane,first);
}
sources.DiagramDecisions=fence('answer',decisionSource);
const cases={DiagramTabs:diagramTabs,PeleLinks:peleLinks,SixNodes:sixNodes,PeleDetails:peleDetails,MermaidTypes:mermaidTypes,MermaidErrors:mermaidErrors,MermaidPayment:mermaidPayment,MermaidThemes:t=>mermaidThemes(t,{theme,open,allThemes,visible,until,role}),Image:workspaceImage,TopSpacing:topSpacing,BlankNumber:blankNumber,MultiChoice:multiChoice,FrameUpdates:frameUpdates,LiveDiagram:liveDiagram,Tangent:tangent,PlotControls:plotControls,Lens:lens,Interference:interference,Parity:parity,Desktop:desktop,Buttons:buttons,Math:math,Controls:controls,Motion:motion,Streaming:streaming,Persistence:persistence,RejectedEdit:rejectedEdit,GeneratedLogs:generatedLogs,Structured:structured,EditableTable:editableTable,TableHeader:tableHeader,FollowUps:followUps,Themes:themes,AnswerStream:answerStream,SettingsAndSlash:settingsAndSlash};
cases.DiagramDecisions=t=>diagramDecisions(t,{open,theme,allThemes,visible,role,until,types:mermaidSources});
cases.DiagramContinuity=diagramContinuity;
cases.PaneSync=t=>paneSync(t,{open,role,shown,until,copyName});
sources.TableCopy=fence('answer','<table title="월별 실적" columns={["항목","수량"]} rows={'+JSON.stringify(
  Array.from({length:11},(_,i)=>[i?"**실적**":'합계\t"잠정"',1010-i]))+'}/>');
cases.TableCopy=async t=>{
  const {page}=t;
  await open(t,'TableCopy');
  await page.setViewportSize({width:360,height:820});
  const root=surface(page).first();
  await role(root,'button','Sort by 수량').click();
  await role(root,'button','Next page').click();
  await shown(root,'1,010');
  await page.evaluate(()=>{navigator.clipboard.writeText=async()=>{throw Error('Denied');};});
  await role(root,'button','Copy table').click();
  const expected=Array.from({length:10},(_,i)=>'실적\t'+(1000+i));
  await checkTableCopy(page,root,['항목\t수량',...expected,'"합계\t""잠정"""\t1010'].join('\n'),'Copy failed. Retry');
};
sources.AfterClose='Copy closed locally.';
sources.SharedPane=fence('openui-pane','["live","Shared"]\n<text>Remote content</text>');
sources.DeletePane=fence('openui-pane','["live",1,"-"]');
sources.MissedPane=fence('openui-pane','["missed","Offline"]\n<text>After reconnect</text>');
sources.DeleteMissed=fence('openui-pane','["missed",1,"-"]');
cases.RiskLevel=async t=>{
  await open(t,'RiskLevel');
  const root=surface(t.page).first();
  await shown(root,'Medium');
  assert.equal(await role(root,'radio','작업 유형: 코드 구현 / 분석').isChecked(),true);
  assert.equal(await role(root,'radio',/: 낮음$/).count(),4);
  await role(root,'radio','작업 유형: 명시적 편집 / 단순 조회').click();
  await shown(root,'Small');
  await role(root,'radio','정확성 위험: 높음').click();
  await shown(root,'Large');
  await role(root,'radio','검증의 어려움: 높음').click();
  await shown(root,'XLarge');
  await shown(root,'여러 고위험 요소가 동시에 존재합니다.');
  assert.equal(await role(root,'radio','정확성 위험: 높음').isChecked(),true);
  assert.equal(await role(root,'radio','아키텍처 충돌 위험: 낮음').isChecked(),true);
  assert.equal(await role(root,'radio').count(),14);
};
assert(requested.every(name=>Object.hasOwn(cases,name)), 'Cases: '+Object.keys(cases).join(', '));
const selected=requested.length?requested:Object.keys(cases);
if(selected.includes('RiskLevel'))sources.RiskLevel=fence('answer',readFileSync(new URL('../fixtures/risk-level.answer',import.meta.url),'utf8').trim());
if(selected.includes('Interference'))sources.Interference=fence('answer',readFileSync(new URL('../fixtures/first-interference.answer',import.meta.url),'utf8').trim());
if(selected.includes('Lens'))sources.Lens=fence('answer',readFileSync(new URL('../fixtures/first-lens.answer',import.meta.url),'utf8').trim());
const visible=locator=>locator.filter({visible:true});
const role=(root,kind,name)=>visible(root.getByRole(kind,{name,exact:typeof name==='string'}));
const text=(root,value)=>visible(root.getByText(value,{exact:typeof value==='string'}));
const surface=page=>visible(page.getByTestId('iui-light'));
const copyName=/^(Copy to work pane|작업 패널에 복사)$/;
const commandNames=/^(Copy to work pane|작업 패널에 복사|Undo|되돌리기)$/;

async function until(page,condition,description,timeout=10000){
  const end=Date.now()+timeout;
  while(!await condition()){
    assert(Date.now()<end,'Timed out: '+description);
    await page.waitForTimeout(40);
  }
}
async function shown(root,value){await text(root,value).first().waitFor();}
async function absent(page,root,value){await until(page,async()=>await text(root,value).count()===0,'hide '+value);}
async function value(slider,expected){
  assert.equal(await slider.getAttribute('aria-valuenow'),String(expected));
}
async function open(t,name,protocol,files={}){
  const workspace=t.host.chat(name,files,protocol);
  await t.page.goto('http://127.0.0.1:'+t.host.port,{waitUntil:'domcontentloaded'});
  await t.page.getByTestId('sidebar-workspace-row-'+t.host.server+':'+workspace).click();
  await t.page.waitForURL(url=>url.pathname.includes('/workspace/'+workspace));
  return workspace;
}
async function theme(page,name,inspectPreview){
  for(const id of ['sidebar-settings','settings-host-section-plugins','plugin-row-interactive-ui','plugin-settings-tab-appearance'])await page.getByTestId(id).click();
  const choice=role(page,'radio',new RegExp('^'+name+'[.]'));
  await choice.click();
  await until(page,()=>choice.isChecked(),'theme selected '+name);
  if(inspectPreview)await inspectPreview();
  await page.keyboard.press('Escape');
  await visible(page.getByTestId('agent-chat-scroll')).waitFor();
}
async function atCost(root,a,b){
  const number=n=>String(n).split('').join('[,\\s]*');
  const body=(await root.innerText()).replace(/\s+/g,' ');
  assert.match(body,new RegExp('A annual cost\\s*'+number(a)));
  assert.match(body,new RegExp('B annual cost\\s*'+number(b)));
}
async function trip(t,name,protocol){
  t.workspace=await open(t,name,protocol);
  const root=surface(t.page).first();
  await shown(root,'Trip budget');
  return root;
}
async function inspectTrip(t,root){
  const slider=role(root,'slider','Distance');
  const driver=role(root,'textbox','Driver');
  await shown(root,'A saves 500000 won');
  await atCost(root,2000000,2500000);
  await driver.fill('Yuna');
  await slider.focus();
  await slider.press('ArrowRight');
  await shown(root,'Equal annual cost');
  await value(slider,10000);
  await atCost(root,3000000,3000000);
  assert(await slider.evaluate(node=>node===document.activeElement),'derived output replaced the focused editor');
  await slider.press('ArrowRight');
  await shown(root,'B saves 500000 won');
  await atCost(root,4000000,3500000);
  await value(slider,15000);
  assert.equal(await driver.inputValue(),'Yuna','unrelated draft changed');
  await t.page.setViewportSize({width:360,height:900});
  await shown(root,'B saves 500000 won');
  await slider.press('ArrowLeft');
  await shown(root,'Equal annual cost');
  await value(slider,10000);
  const bounds=await slider.boundingBox();
  assert(bounds&&bounds.width>0&&bounds.x>=0&&bounds.x+bounds.width<=361,'narrow viewport slider is clipped');
  await t.page.setViewportSize({width:1280,height:1000});
}
async function parity(t){
  for(const [name,protocol] of [['OpenTrip','openui'],['ATrip','a2ui'],['AnswerTrip',undefined]])await inspectTrip(t,await trip(t,name,protocol));
}

async function workspaceImage(t){
  const {page}=t;
  await page.setViewportSize({width:1280,height:1500});
  const {imageFiles}=await import('./images.mjs');
  let reads=0, jpgReads=0;
  page.on('websocket',socket=>socket.on('framesent',({payload})=>{
    // Count file RPCs, not the settings.image.read subscription.
    if(payload.includes('"image.read"')){
      reads++;
      if(payload.includes('map.jpg'))jpgReads++;
    }
  }));
  const files=await imageFiles(page);
  await open(t,'Image',undefined,files);
  const root=visible(page.getByTestId(/^iui-(light|dark)$/)).first();
  const load=role(root,'button','Load image'), image=root.getByTestId('iui-image').first();
  const map=root.getByTestId('iui-drawing');
  await shown(root,'map.png');
  assert.equal(await image.count(),0);
  assert.equal(reads,0);
  await load.click();
  await map.waitFor();
  await absent(page,root,'map.png');
  assert.equal(reads,1);
  assert.equal(await load.count(),0);
  assert.equal(await role(root,'button','Outside').count(),0);
  const edge=role(root,'button','Edge');
  const bounds=await edge.boundingBox();
  assert(bounds.width>=44 && bounds.height>=44);
  await edge.click();
  await edge.press('Enter');
  await edge.press('Space');
  await shown(root,'Hits 0 region 3 at 25:75');
  await map.scrollIntoViewIfNeeded();
  let b=await map.boundingBox();
  assert(Math.abs(b.width*2-b.height)<2,JSON.stringify(b));
  const svg=map.locator('svg');
  const radius=Number(await svg.locator('circle').getAttribute('r'));
  assert(Math.abs(radius-b.width*.035)<1);
  await page.mouse.click(b.x+b.width*.5,b.y+b.height*.5);
  await shown(root,'Hits 1 region 3 at 50:50');
  await page.waitForTimeout(300);
  b=await map.boundingBox();
  const pin=await root.getByLabel("Pin",{exact:true}).boundingBox();
  await page.mouse.move(pin.x+pin.width/2,pin.y+pin.height/2);
  await page.mouse.down();
  await page.mouse.move(b.x+b.width*.6,b.y+b.height*.45,{steps:6});
  await page.mouse.up();
  await shown(root,'Hits 1 region 3 at 60:45');
  await page.mouse.move(b.x+b.width*.7,b.y+b.height*.8);
  await page.mouse.down();
  await page.mouse.move(b.x+b.width*.7,b.y+b.height*.8-10);
  await page.mouse.up();
  await shown(root,'Hits 1 region 3 at 60:45');
  const colors=async expected=>{
    await map.waitFor();
    const png=PNG.sync.read(await image.screenshot());
    const order=[[.1,.1],[.9,.1],[.1,.9],[.9,.9]].map(([x,y])=>{
      const p=(Math.floor(y*png.height)*png.width+Math.floor(x*png.width))*4;
      const [r,g,b]=png.data.subarray(p,p+3);
      return r>150?g>150?'Y':'R':g>150?'G':'B';
    }).join('');
    assert.equal(order,expected);
  };
  await colors('BRYG');
  const change=async path=>{await role(root,'button','Open '+path).click();};
  await change('map.jpg');
  await shown(root,'map.jpg');
  assert.equal(await map.count(),0);
  await load.click();
  await colors('GRYB');
  await change('map.png');
  await map.waitFor();
  assert.equal(jpgReads,1);
  for(const id of ['sidebar-settings','settings-host-section-plugins','plugin-row-interactive-ui','plugin-settings-tab-general'])await page.getByTestId(id).click();
  const select=role(page,'button',/^Workspace images:/);
  await select.click();
  await text(page,'Load automatically').first().click();
  await until(page,async()=>/automatically/.test(await select.getAttribute('aria-label')),'automatic setting');
  // The intentional invalid legacy blocks must not trigger a second fixture prompt.
  const repair=role(page,'switch',/Automatic error repair/);
  if(await repair.isChecked())await repair.click();
  await until(page,async()=>!(await repair.isChecked()),'disable automatic repair for negative tests');
  await page.keyboard.press('Escape');
  await map.waitFor();
  await change('map.gif');
  await until(page,async()=>image.locator('img').evaluateAll(els=>els.some(e=>e.complete && e.src.startsWith('data:image/gif;'))),'confirm auto load');
  await map.waitFor();
  const another=role(root,'button','Another image');
  await another.waitFor();
  assert.equal(jpgReads,1,'collapsed details must not auto-load map.jpg');
  await another.click();
  await root.getByAltText('Still').waitFor();
  await another.click();
  await root.getByAltText('Still').waitFor({state:'hidden'});
  assert.equal(jpgReads,2,'expansion must read map.jpg exactly once');
  for(const path of ['map.webp','map.gif','lossless.webp','animated.webp','raw.webp','compressed.webp','large.webp']){
    const previous=await map.elementHandle();
    await change(path);
    await previous.waitForElementState('hidden');
    await until(page,async()=>await image.locator('img').evaluateAll((els,path)=>els.some(e=>e.complete&&e.naturalWidth&&e.src.startsWith('data:image/'+path.split('.')[1])&&(path!=='large.webp'||e.src.length===11184835)),path),'decode '+path,25000);
    await map.waitFor();
    if(path==='map.webp')await colors('YBGR');
    if(path==='raw.webp'||path==='compressed.webp'){
      const alpha=await image.locator('img').evaluate(img=>{
        const canvas=document.createElement('canvas');
        const ctx=canvas.getContext('2d');
        ctx.drawImage(img,0,0);
        return [...ctx.getImageData(0,0,4,2).data].filter((_,i)=>i%4===3);
      });
      assert.deepEqual(alpha,path==='raw.webp'?[0,31,62,93,124,155,186,217]:Array(8).fill(128));
    }
    assert.equal(await load.count(),0);
  }
  await change('empty.webp');
  await shown(root,'Could not load image.');
  assert.equal(await image.count(),0);
  assert.equal(await map.count(),0,'invalid alpha must not leave an active overlay');
  await change('map.png');
  await map.waitFor();
  const orientations=['RGBY','GRYB','YBGR','BYRG','RBGY','BRYG','YGBR','GYRB'];
  for(const height of [200,400])for(const format of ['png','jpg','webp'])for(let i=0;i<8;i++){
    const previous=await map.elementHandle();
    await role(root,'button','Next orientation').click();
    await previous.waitForElementState('hidden');
    await colors(orientations[i]);
    const area=await map.boundingBox();
    const ratio=i<4?400/height:height/400;
    assert(Math.abs(area.width-area.height*ratio)<2,format+' '+height+' orientation '+(i+1));
  }
  const floor=role(root,'button','Floor');
  await floor.press('Enter');
  await shown(root,'Hits 2 region 3 at 50:50');
  await floor.press('Space');
  await shown(root,'Hits 3 region 3 at 50:50');
  await change('broken.png');
  await shown(root,'Could not load image.');
  assert.equal(await map.count(),0);
  const afterFailure=reads;
  await page.waitForTimeout(300);
  assert.equal(reads,afterFailure);
  await change('missing.png');
  await shown(root,'Could not load image.');
  assert.equal(await map.count(),0);
  await role(root,'button','Retry').click();
  await shown(root,'Could not load image.');
  await change('map.png');
  await map.waitFor();
  for(const scheme of ['dark','light'])for(const style of allThemes){
    await page.emulateMedia({colorScheme:scheme});
    await theme(page,style);
    for(const width of [320,390,360]){
      await page.setViewportSize({width,height:800});
      await until(page,async()=>{
        const rect=await map.boundingBox();
        return rect&&rect.x>=0&&rect.x+rect.width<=width+1;
      },style+' '+scheme+' '+width);
    }
    await map.waitFor();
    b=await map.boundingBox();
    assert(b.x>=0&&b.x+b.width<=361);
    if(style==='XP' && scheme==='light'){
      const cdp=await page.context().newCDPSession(page);
      await cdp.send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:2});
      await map.scrollIntoViewIfNeeded();
      await page.waitForTimeout(300);
      const pos=await map.boundingBox();
      const point={x:pos.x+pos.width*.75,y:Math.max(190,pos.y+pos.height*.35)};
      const dy=pos.y<70?90:-90;
      const touch=(type,y)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:y?[{x:point.x,y}]:[]});
      await touch('touchStart',point.y);
      for(let i=1;i<=6;i++)await touch('touchMove',point.y+dy*i/6);
      await touch('touchEnd');
      await until(page,async()=>Math.abs((await map.boundingBox()).y-pos.y)>10,'vertical swipe scrolls timeline');
      await shown(root,'Hits 3 region 3 at 50:50');
      await cdp.send('Emulation.setTouchEmulationEnabled',{enabled:false});
      await cdp.detach();
    }
    assert.equal(await role(root,'button',copyName).count(),1);
    assert.equal(await text(root,'Image checks').count(),1);
    assert.equal(await text(root,'Component').count(),0);
    await page.setViewportSize({width:1280,height:1000});
  }
  await page.setViewportSize({width:1280,height:1700});
  await page.waitForTimeout(400);
  await role(root,'button',copyName).click();
  await until(page,async()=>await visible(page.getByTestId('iui-drawing')).count()===2,'copy image to pane');
  await shown(surface(page).last(),'Hits 3 region 3 at 50:50');
  assert.equal(await role(surface(page).last(),'button',copyName).count(),0);
  const filename='긴이름이여러번반복되는사진파일의이름을표시하는예제입니다.png';
  await open(t,'ImageLeaf','a2ui',{[filename]:files['map.png'],'stream.png':files['map.png']});
  await root.getByAltText('Plain image').waitFor();
  assert.equal(await root.getByRole('img',{name:'Plain image'}).count(),1);
  const leaf=root.getByTestId('iui-image');
  for(const style of ['XP','w99']){
    await theme(page,style);
    for(const width of [1280,360]){
      await page.setViewportSize({width,height:900});
      await until(page,async()=>{
        const photo=await leaf.boundingBox(), copy=await role(root,'button',copyName).boundingBox();
        return photo && copy && photo.width>0 && photo.x>=0 && photo.x+photo.width<=width+1 &&
          copy.x+copy.width<=width+1 && (photo.x+photo.width<=copy.x+1 || photo.y>=copy.y+copy.height);
      },style+' standalone image and copy fit '+width);
      assert.equal(await text(root,'Component').count(),0);
    }
    await page.setViewportSize({width:1280,height:1700});
  }
  await absent(page,root,filename);
  const beforeStream=reads;
  const composer=visible(page.locator('textarea[aria-label]')).last();
  await composer.fill('ImageStream');
  await role(page,'button','Send message').click();
  await until(page,async()=>!(await composer.inputValue()),'submit streaming fixture');
  await shown(page,'Images are unavailable in previews.');
  assert.equal(reads,beforeStream,'open image fence must not read a file');
  await page.getByAltText('Streamed image').waitFor();
  assert.equal(reads,beforeStream+1,'closed answer loads once');
  const beforeLegacy=reads;
  await composer.fill('LegacyImages');
  await role(page,'button','Send message').click();
  await until(page,async()=>await text(page,'Could not display this UI block').count()===4,'reject all four legacy owner bypasses');
  assert.equal(reads,beforeLegacy,'legacy Play and Scene must never call image.read, even in auto mode');
}

async function desktop(t){
  for(const [name,protocol] of [['OpenTrip','openui'],['ATrip','a2ui'],['AnswerTrip',undefined]]){
    const root=await trip(t,name,protocol);
    for(const style of ['XP','w99']){
      await theme(t.page,style);
      await shown(root,'Trip budget');
      assert.equal(await text(root,'Trip budget').count(),1,'nested content duplicated the desktop title');
      const decorations=await root.evaluate(el=>{
        const rect=n=>n.getBoundingClientRect();
        const shown=n=>rect(n).width>0&&rect(n).height>0;
        // Locate painted caption bands by their geometry and blue hue, not a test-only ID.
        const candidates=[...el.querySelectorAll('div')].filter(n=>{
          if(!shown(n)||!n.textContent.includes('Trip budget'))return false;
          const b=rect(n),s=getComputedStyle(n),rgb=s.backgroundColor.match(/[\d.]+/g)?.map(Number);
          const blue=rgb&&rgb[2]>rgb[0]*1.2&&rgb[2]>rgb[1]*1.1;
          return b.width>rect(el).width*.6&&b.height>=18&&b.height<=72&&(blue||/gradient/.test(s.backgroundImage));
        });
        const bands=candidates.filter(n=>!candidates.some(other=>other!==n&&n.contains(other)));
        const caption=bands[0];
        let frame=false;
        for(let n=caption?.parentElement;n&&el.contains(n);n=n.parentElement){
          const s=getComputedStyle(n);
          if(['Top','Right','Bottom','Left'].every(side=>parseFloat(s['border'+side+'Width'])>0)||s.boxShadow!=='none')frame=true;
        }
        return {bands:bands.length,frame,caption:caption&&{x:rect(caption).x,y:rect(caption).y,width:rect(caption).width,height:rect(caption).height}};
      });
      assert.equal(decorations.bands,1,style+' must paint exactly one desktop caption');
      assert(decorations.frame,style+' desktop has no window frame');
      const copy=role(root,'button',copyName);
      assert.equal(await copy.count(),1,'one copy action belongs to the group');
      const buttonStyle=await copy.evaluate(node=>{
        const r=node.getBoundingClientRect();
        // The accessible hitbox may be transparent. Desktop themes paint a
        // smaller nested face, as required by COMPONENT-DESIGN's caption rule.
        const faces=[node,...node.querySelectorAll('*')].filter(n=>n instanceof HTMLElement).map(n=>{
          const s=getComputedStyle(n),b=n.getBoundingClientRect();
          const paint=s.backgroundImage!=='none'||s.backgroundColor!=='transparent'&&!/^rgba\([^)]*,\s*0\)$/.test(s.backgroundColor);
          const edge=s.boxShadow!=='none'||['Top','Right','Bottom','Left'].some(side=>parseFloat(s['border'+side+'Width'])>0);
          return {x:b.x,y:b.y,width:b.width,height:b.height,paint,edge};
        }).filter(b=>b.width>=12&&b.height>=12&&b.width<=r.width+1&&b.height<=r.height+1&&b.paint&&b.edge);
        return {x:r.x,y:r.y,width:r.width,height:r.height,faces};
      });
      assert(buttonStyle.width>=32&&buttonStyle.height>=32,'desktop caption action lost web hit target');
      assert(buttonStyle.faces.length>0,style+' caption action lacks a painted, edged desktop face');
      assert(buttonStyle.faces.some(face=>face.y+face.height/2>=decorations.caption.y&&face.y+face.height/2<=decorations.caption.y+decorations.caption.height),'copy action is detached from the caption');
      await role(root,'slider','Distance').press('ArrowRight');
      await shown(root,style==='XP'?'Equal annual cost':'B saves 500000 won');
      await root.screenshot({path:join(t.host.results,name+'-'+style+'.png')});
    }
  }
}

async function math(t){
  const external=[];
  t.page.on('request',req=>{if(!/^https?:\/\/(127\.0\.0\.1|localhost)(:|\/)/.test(req.url())&&!/^(data:|blob:)/.test(req.url()))external.push(req.url());});
  await open(t,'Math');
  const root=surface(t.page).first();
  await shown(root,'Sound level 20 dB');
  await shown(root,'Energy 2000 J');
  await absent(t.page,root,'Hearing comparison available');
  await role(root,'slider','Intensity ratio').press('ArrowRight');
  await shown(root,'Sound level 30 dB');
  await shown(root,'Hearing comparison available');
  await role(root,'slider','Speed').press('ArrowRight');
  await shown(root,'Energy 8000 J');
  // Math has a current, readable alternative. Static and substituted equations coexist.
  const mathNodes=root.locator('[role="math"],math,.katex');
  await until(t.page,async()=>await mathNodes.count()>=2,'static and substituted equations');
  const alternatives=await root.locator('[aria-label],annotation').evaluateAll(nodes=>nodes.map(n=>n.getAttribute('aria-label')||n.textContent).join('\n'));
  assert.match(alternatives,/8000/,'dynamic equation did not update its readable value');
  assert.match(alternatives,/40/,'dynamic equation retained the old speed');
  assert.match(alternatives,/mv|m.v/,'general formula changed');
  await role(root,'slider','Square root input').press('End');
  await shown(root,'Root 2');
  await role(root,'slider','Square root input').press('Home');
  await absent(t.page,root,'Root 2');
  await shown(root,'Unaffected observation');
  await shown(root,'Energy 8000 J');
  await role(root,'slider','Square root input').press('End');
  await shown(root,'Root 2');
  await role(root,'slider','Intensity ratio').press('ArrowLeft');
  await shown(root,'Sound level 20 dB');
  await absent(t.page,root,'Hearing comparison available');
  await shown(root,/notARealMathCommand/);
  assert.deepEqual(external,[],'formula processing fetched external resources');
}

async function controls(t){
  await open(t,'Clock');
  let root=surface(t.page).first();
  await shown(root,'Tick 8');
  assert.equal(await role(root,'slider',/.*/).count(),0,'tick added a timeline slider');
  const clockButtons=await role(root,'button',/.*/).evaluateAll(nodes=>nodes.map(n=>n.getAttribute('aria-label')||n.textContent.trim()));
  assert.deepEqual(clockButtons.filter(name=>!commandNames.test(name)),[],'tick added playback controls');
  await open(t,'Toggle');
  root=surface(t.page).first();
  await shown(root,'Progress 0');
  await t.page.waitForTimeout(200);
  await shown(root,'Progress 0');
  assert.equal(await role(root,'slider',/.*/).count(),0,'one button added a timeline slider');
  const authored=role(root,'button','Advance observation');
  assert.equal(await authored.count(),1);
  const buttons=await role(root,'button',/.*/).evaluateAll(nodes=>nodes.map(n=>n.getAttribute('aria-label')||n.textContent.trim()));
  assert.deepEqual(buttons.filter(name=>!commandNames.test(name.trim())),['Advance observation']);
  await authored.click();
  await shown(root,'Progress 8');
}

async function drag(t,root,x){
  const drawing=root.getByTestId('iui-drawing');
  const bounds=await drawing.boundingBox();
  assert(bounds&&bounds.width>0,'drawing has no visible geometry');
  const old=Number((await text(root,/^Ball x \d+$/).innerText()).match(/\d+$/)[0]);
  await t.page.mouse.move(bounds.x+old*bounds.width/300,bounds.y+60*bounds.height/160);
  await t.page.mouse.down();
  await t.page.mouse.move(bounds.x+x*bounds.width/300,bounds.y+95*bounds.height/160,{steps:8});
  await t.page.mouse.up();
  await shown(root,'Ball x '+x);
}
async function motion(t){
  await open(t,'Motion');
  const root=surface(t.page).first();
  await shown(root,'Ball x 40');
  await role(root,'button','Start motion').click();
  await until(t.page,async()=>!await text(root,'Companion x 10').count(),'companion starts moving');
  const before=Number((await text(root,/^Companion x \d+$/).innerText()).match(/\d+$/)[0]);
  await drag(t,root,100);
  const after=Number((await text(root,/^Companion x \d+$/).innerText()).match(/\d+$/)[0]);
  assert(after>before,'dragging stopped the unrelated body');
  await role(root,'button','Pause motion').click();
  await role(root,'button','Return to origin').click();
  await shown(root,'Ball x 40');
  await shown(root,'Companion x 10');
  // Replay recorded transitions, including the previous drag, without recreating it.
  await role(root,'button','Start motion').click();
  await shown(root,'Ball x 100');
  await role(root,'button','Pause motion').click();
  await role(root,'button','Return to origin').click();
  await drag(t,root,70);
  await role(root,'button','Next record').click();
  await shown(root,'Ball x 70');
  assert.equal(await text(root,'Ball x 100').count(),0,'new intervention retained a discarded future');
  await role(root,'button','Previous record').click();
  await shown(root,'Ball x 40');
  await role(root,'button','Next record').click();
  await shown(root,'Ball x 70');
}

async function lens(t){
  await open(t,'Lens');
  const chat=surface(t.page).first();
  await shown(chat,/빛이 두 개의 초승달/);
  const map=chat.getByTestId('iui-drawing').first();
  await map.scrollIntoViewIfNeeded();
  const bounds=await map.boundingBox();
  assert(bounds&&bounds.width>0&&bounds.height>0);
  const mouse=t.page.mouse;
  await mouse.move(bounds.x+bounds.width*197/360,bounds.y+bounds.height*171/360);
  await mouse.down();
  await mouse.move(bounds.x+bounds.width/2,bounds.y+bounds.height/2,{steps:6});
  await mouse.up();
  await shown(chat,/아인슈타인 고리/);
  await role(chat,'button',/멀리 보내기/).press('Enter');
  await shown(chat,/별은 하나인데/);
  await role(chat,'button',/완벽하게 정렬/).press('Enter');
  await shown(chat,'∞');
}

async function interference(t){
  await open(t,'Interference');
  const chat=surface(t.page).first();
  await shown(chat,'2 A');
  assert.equal(await visible(chat.locator('math')).count(),3);
  await role(chat,'button',/B 위상 180° 반전/).click();
  await shown(chat,'0 A');
  // This answer is taller than the viewport. Keyboard activation remains
  // stable while the timeline follows its bottom edge after re-layout.
  await role(chat,'button',copyName).press('Enter');
  await until(t.page,async()=>await surface(t.page).count()===2,'interference in chat and pane');
  const pane=surface(t.page).last();
  await shown(pane,'0 A');
  const map=pane.getByTestId('iui-drawing').first();
  await map.scrollIntoViewIfNeeded();
  const bounds=await map.boundingBox();
  assert(bounds&&bounds.width>0&&bounds.height>0);
  const x=bounds.x+bounds.width*360/480;
  await t.page.mouse.move(x,bounds.y+bounds.height/2);
  await t.page.mouse.down();
  await t.page.mouse.move(x,bounds.y+bounds.height*80/288,{steps:5});
  await t.page.mouse.up();
  // Integer pixel rounding varies with the pane width.
  await shown(pane,/^8[3-7]%$/);
  await shown(chat,'0 A');
}

async function streaming(t){
  await open(t,'Seed');
  for(const prompt of ['OpenStream','ClosedStream']){
    const composer=visible(t.page.locator('textarea[aria-label]')).last();
    await composer.fill(prompt);
    await composer.press('Enter');
    const slider=role(t.page,'slider','Crates').last();
    if(prompt==='OpenStream'){
      // The provider has a 5.2 second gap. An open block cannot gain an editor in that gap.
      await t.page.waitForTimeout(900);
      assert.equal(await role(t.page,'slider','Crates').count(),0,'unclosed answer executed');
      await slider.waitFor();
    }else{
      await until(t.page,async()=>await role(t.page,'slider','Crates').count()===2,'second closed answer appears',3500);
      await slider.waitFor({timeout:3500});
      assert.equal(await text(t.page,'Shipment explanation finished.').count(),1,'closed block was held until its trailing prose');
    }
    await slider.focus();
    await slider.press('ArrowRight');
    await value(slider,4);
    await shown(t.page,'Capacity 28 liters');
    await until(t.page,async()=>await text(t.page,'Shipment explanation finished.').count()===(prompt==='OpenStream'?1:2),'stream suffix arrives');
    await value(slider,4);
    assert(await slider.evaluate(node=>document.activeElement===node),'stream suffix replaced focused local editor');
  }
}

async function rejectedEdit(t){
  await open(t,'RejectedEdit');
  await role(surface(t.page).first(),'button',copyName).click();
  await until(t.page,async()=>await role(t.page,'button','Add one').count()===2,'copied counter opens');
  const pane=surface(t.page).last();
  // Valid live state, but UTF-8 storage exceeds the server's 60 KiB limit.
  await role(pane,'button','Add large entry').click();
  await shown(t.page,/60 KiB persisted data limit/);
  await shown(pane,'Count 1');
  await role(t.page,'button','Refresh').click();
  await absent(t.page,t.page,/60 KiB persisted data limit/);
  await shown(pane,'Count 1');
  await role(pane,'button','Add one').click();
  await shown(pane,'Count 2');
  await absent(t.page,t.page,'Saving');
  await t.page.reload({waitUntil:'domcontentloaded'});
  await shown(surface(t.page).last(),'Count 2');
}

async function persistence(t){
  const elsewhere=t.host.chat('Seed');
  for(const [name,protocol] of [['OpenTrip','openui'],['ATrip','a2ui'],['AnswerTrip',undefined]]){
    await trip(t,name,protocol);
    let chat=surface(t.page).first();
    await role(chat,'slider','Distance').press('ArrowRight');
    await role(chat,'textbox','Driver').fill('Saved driver');
    await shown(chat,'Equal annual cost');
    await role(chat,'button',copyName).click();
    await until(t.page,async()=>await role(t.page,'slider','Distance').count()===2,'copied work pane opens');
    const pane=surface(t.page).last();
    await value(role(pane,'slider','Distance'),10000);
    assert.equal(await role(pane,'textbox','Driver').inputValue(),'Saved driver');
    await role(pane,'slider','Distance').press('ArrowRight');
    await role(pane,'textbox','Driver').fill('Pane driver');
    await shown(pane,'B saves 500000 won');
    await shown(chat,'Equal annual cost');
    assert.equal(await role(chat,'textbox','Driver').inputValue(),'Saved driver');
    await t.page.getByTestId('sidebar-workspace-row-'+t.host.server+':'+elsewhere).click();
    await shown(t.page,'Ready for a new observation.');
    await t.page.getByTestId('sidebar-workspace-row-'+t.host.server+':'+t.workspace).click();
    await shown(surface(t.page).first(),'Equal annual cost');
    assert.equal(await role(surface(t.page).first(),'textbox','Driver').inputValue(),'Saved driver','timeline remount lost inline state');
    await t.page.reload({waitUntil:'domcontentloaded'});
    await until(t.page,async()=>await role(t.page,'slider','Distance').count()===2,'chat and pane reopen');
    chat=surface(t.page).first();
    const reopened=surface(t.page).last();
    await shown(reopened,'B saves 500000 won');
    await value(role(reopened,'slider','Distance'),15000);
    assert.equal(await reopened.getByRole('button',{name:/^(Undo|Redo|History|실행 취소|다시 실행|변경 이력)(?: \(|$)/}).count(),0);
    assert.equal(await role(reopened,'textbox','Driver').inputValue(),'Pane driver');
  }
}

async function topSpacing({page,host}){
  const root=visible(page.getByTestId(/^iui-(light|dark)$/)).first();
  for(const [name,label] of [['TitlelessTabs','요약'],['TitlelessBoard',/cards\. Select/],['TitlelessQuick','Todo'],['TitlelessTrack',/Booking/]]){
    await open({page,host},name);
    await shown(root,label);
    const copy=role(root,'button',copyName);
    for(const width of [1280,360]){
      await page.setViewportSize({width,height:900});
      await root.screenshot({path:join(host.results,name+'-'+width+'.png')});
      const a=await copy.boundingBox();
      const first=name==='TitlelessTrack'?root.getByTestId('iui-ruler'):
        name==='TitlelessTabs'?role(root,'tablist'):text(root,label);
      const b=await first.boundingBox();
      assert(a.y<b.y+b.height && b.y<a.y+a.height && b.x+b.width<=a.x,`${name} ${width}: ${JSON.stringify({a,b})}`);
    }
    if(name==='TitlelessTabs'){
      await role(root,'tab','상세').click();
      await shown(root,'두 번째 화면');
    }
    await page.setViewportSize({width:1280,height:900});
  }
  await open({page,host},'TitlelessSteps');
  for(const scheme of ['dark','light']){
    await page.emulateMedia({colorScheme:scheme});
    for(const style of allThemes){
      await theme(page,style);
      for(const width of [1280,360]){
        await page.setViewportSize({width,height:900});
        await shown(root,'1단계 확인');
        const copy=role(root,'button',copyName);
        const first=role(root,'button',/^1[.] /);
        const a=await copy.boundingBox(), b=await first.boundingBox();
        if(style==='Glass')await root.screenshot({path:join(host.results,`steps-${style}-${scheme}-${width}.png`)});
        assert(a.y<b.y+b.height && b.y<a.y+a.height && b.x+b.width<=a.x,
          `${style} ${scheme} ${width}: copy must sit beside first step: ${JSON.stringify({a,b})}`);
      }
      await page.setViewportSize({width:1280,height:900});
    }
  }
}

async function checkTableCopy(page,root,expected,label='Copy table'){
  await page.evaluate(()=>{
    navigator.clipboard.writeText=async value=>{window.copiedTable=value;};
  });
  await role(root,'button',label).click();
  await role(root,'button','Table copied').waitFor();
  assert.equal(await page.evaluate(()=>window.copiedTable),expected);
}

async function editableTable(t){
  const {page}=t;
  await open(t,'EditableTable');
  const root=surface(page).first();
  await text(root,'Needs evidence').waitFor();
  await role(root,'button',/^Sort by Task/).click();
  const check=role(root,'checkbox','Done: Review');
  await check.click();
  await text(root,'2/2').waitFor();
  assert(await check.isChecked());
  await checkTableCopy(page,root,'Task\tNotes\tDone\nDeploy\tReady\ttrue\nReview\tNeeds evidence\ttrue');
  await page.setViewportSize({width:390,height:840});
  await check.click();
  await text(root,'1/2').waitFor();
  assert(await role(root,'checkbox','Done: Deploy').isChecked());
  await text(root,'Needs evidence').waitFor();
}

async function tableHeader(t){
  const {page}=t;
  await open(t,'TableHeader');
  const root=surface(page).first();
  const sort=role(root,'button',/^Sort by Updated approach/);
  const explore=role(root,'button',/^(Explore|Collapse)/);
  const copy=role(root,'button',copyName);
  const aligned=async()=>{
    const [a,b,c]=await Promise.all([sort,explore,copy].map(item=>item.boundingBox()));
    return a&&b&&c&&a.x+a.width<=b.x&&b.x+b.width<=c.x&&
      Math.abs(a.y+a.height/2-b.y-b.height/2)<4&&Math.abs(a.y+a.height/2-c.y-c.height/2)<4;
  };
  await until(page,aligned,'table tools in the heading');
  await sort.click();
  await role(root,'button',/Updated approach, ascending/).waitFor();
  await explore.click();
  const search=root.getByLabel('Search all columns');
  await search.waitFor();
  await until(page,aligned,'expanded table tools in the heading');
  const field=await search.boundingBox(), header=await sort.boundingBox();
  assert(field.y+field.height<=header.y,'search above the column headings');
  await search.fill('specific');
  await shown(root,'1 of 6 rows');
  await until(page,aligned,'expanded filtered table header');
  await role(root,'button',/^Collapse/).click();
  await until(page,aligned,'filtered table header');
  await page.setViewportSize({width:390,height:900});
  await until(page,async()=>{
    const a=await copy.boundingBox(), b=await explore.boundingBox(), cell=await text(root,'Specific evidence').boundingBox();
    return a&&b&&cell&&a.x+a.width<=390&&b.x+b.width<=a.x&&a.y+a.height<=cell.y;
  },'narrow table tools above data');
  await explore.click();
  assert.equal(await search.inputValue(),'specific');
  const narrowSearch=await search.boundingBox(), narrowCopy=await copy.boundingBox();
  assert(narrowSearch.y+narrowSearch.height<=narrowCopy.y && narrowCopy.x+narrowCopy.width<=390);
  await checkTableCopy(page,root,'Previous approach\tUpdated approach\nGeneric claims\tSpecific evidence');
}

async function followUps(t){
  const {page}=t;
  await open(t,'FollowUps');
  const root=surface(page).first();
  const copy=role(root,'button',copyName);
  const first=role(root,'button','Start implementation');
  await first.waitFor();
  const picker=role(root,'button','Delivery');
  for(const width of [390,1280]){
    await page.setViewportSize({width,height:900});
    await until(page,async()=>{
      if(await copy.count()!==1 || await picker.count()!==1)return false;
      const [icon,mode,question,title]=await Promise.all([copy,picker,first,text(root,'Follow-up questions')].map(item=>item.boundingBox()));
      return icon && mode && question && title && icon.x+icon.width<=width &&
        mode.x+mode.width<=icon.x && Math.abs(mode.y+mode.height/2-icon.y-icon.height/2)<5 &&
        Math.max(icon.y+icon.height,mode.y+mode.height)<=question.y &&
        (width<500 || Math.abs(title.y+title.height/2-icon.y-icon.height/2)<5);
    },'shared delivery and copy actions above questions at '+width);
  }
  await picker.click();
  await text(page,'Add to message input').last().click();
  const composer=visible(page.locator('textarea[aria-label]')).last();
  for(const label of ['Start implementation','Review security']){
    await role(root,'button',label).click();
    await until(page,async()=>(await composer.inputValue()).includes(label),'draft '+label);
    await composer.fill('');
  }
  assert.equal(await text(root,'Added to message input').count(),2);
}

async function structured(t){
  await open(t,'DetailsMarkdown');
  const prose=surface(t.page).first();
  const documents=role(prose,'button','Documents');
  for(let i=0;i<2;i++){
    await documents.click();
    await shown(prose,'DESIGN.md');
    await shown(prose,'Windows');
    await shown(prose,'realpath');
    await shown(prose,'Summary');
    await shown(prose,'Styled');
    await shown(prose,'More notes');
    assert.doesNotMatch(await prose.innerText(),/file:|\*\*|`|\- More notes/);
    await documents.click();
    await absent(t.page,prose,'Summary');
  }
  await open(t,'DetailsStack');
  const stack=surface(t.page).first();
  const firstToggle=role(stack,'button','설정 분리에 따라 달라지는 점');
  const secondToggle=role(stack,'button','이번 목업에서 뺀 것');
  await secondToggle.waitFor();
  const firstBox=await firstToggle.boundingBox(), secondBox=await secondToggle.boundingBox();
  const pitch=secondBox.y-firstBox.y;
  assert.equal(firstBox.height,32);
  assert.equal(pitch,42,'32px toggle + 2px borders + 8px gap');
  assert.deepEqual(await text(firstToggle,'설정 분리에 따라 달라지는 점').evaluate(el=>{
    const style=getComputedStyle(el);
    return [style.fontSize,style.fontWeight];
  }),['14px','500']);
  await firstToggle.click();
  await shown(stack,'설정 설명');
  await absent(t.page,stack,'제외 설명');
  // 1. Top-level <details>: collapsed copy button >=32px, copy preserves collapse, toggle/blur/draft.
  await open(t,'Details');
  const detailsRoot=surface(t.page).first();
  const toggle=role(detailsRoot,'button','추가 세부 설정 및 검토 항목');
  await toggle.waitFor();
  assert.equal(await toggle.getAttribute('aria-expanded'),'false');
  await absent(t.page,detailsRoot,'세부 내용 확인');
  const copy=role(detailsRoot,'button',copyName);
  assert.equal(await copy.count(),1,'collapsed top-level details must keep copy button');
  const copyBox=await copy.boundingBox();
  assert(copyBox&&copyBox.width>=32&&copyBox.height>=32,'details copy button hit target < 32px');
  await copy.click();
  await until(t.page,async()=>await surface(t.page).count()===2,'details copied to pane');
  assert.equal(await toggle.getAttribute('aria-expanded'),'false','clicking copy must not expand details');
  await toggle.click();
  assert.equal(await toggle.getAttribute('aria-expanded'),'true');
  await shown(detailsRoot,'세부 내용 확인');
  const memo=role(detailsRoot,'textbox','메모');
  await memo.fill('초안-보존');
  await memo.focus();
  await toggle.click();
  assert.equal(await toggle.getAttribute('aria-expanded'),'false');
  await absent(t.page,detailsRoot,'세부 내용 확인');
  assert.equal(await t.page.evaluate(()=>document.activeElement?.getAttribute('aria-label')??''),'추가 세부 설정 및 검토 항목','collapsing details must not leave hidden input focused');
  await toggle.focus();
  await toggle.press('Enter');
  assert.equal(await toggle.getAttribute('aria-expanded'),'true');
  await shown(detailsRoot,'세부 내용 확인');
  assert.equal(await role(detailsRoot,'textbox','메모').inputValue(),'초안-보존','details collapse lost inner input draft');
  await toggle.focus();
  await toggle.press('Space');
  assert.equal(await toggle.getAttribute('aria-expanded'),'false','Space key must collapse details');
  assert(await toggle.evaluate(node=>Number(getComputedStyle(node).opacity)>0.95),'Space left the collapsed toggle pressed');
  await toggle.press('Space');
  assert.equal(await toggle.getAttribute('aria-expanded'),'true','Space key must expand details');
  assert(await toggle.evaluate(node=>Number(getComputedStyle(node).opacity)>0.95),'Space left the expanded toggle pressed');

  await open(t,'DetailsChoice');
  const choiceRoot=surface(t.page).first();
  await shown(choiceRoot,'Feedback');
  assert.equal(await choiceRoot.getByText('Compare modes',{exact:true}).count(),1,'attached follow-up must render once');

  // 2. <steps>: static/readonly/controlled modes and no unrequested chrome.
  await open(t,'Steps');
  const stepsRoot=surface(t.page).first();
  await shown(stepsRoot,'요청 검증');
  await shown(stepsRoot,'배포 단계');
  assert.equal(await role(stepsRoot,'slider',/.*/).count(),0,'steps added unrequested slider');
  const stepButtons=await role(stepsRoot,'button',/.*/).evaluateAll(nodes=>nodes.map(n=>n.getAttribute('aria-label')||n.textContent.trim()));
  assert.equal(stepButtons.some(name=>/Previous|Next|이전|다음|Play|재생/i.test(name)),false,'steps invented Prev/Next/Play chrome');

  // Readonly current: step rows are not buttons; clicking step 2 does not override; Set step 3 highlights step 3.
  assert.equal(await role(stepsRoot,'button',/실행/).count(),0,'readonly steps must not render clickable step buttons');
  const readonlyHighlighted=()=>stepsRoot.evaluate(el=>{
    const labels=['준비','실행','검증'];
    return labels.find(lbl=>{
      const node=[...el.querySelectorAll('*')].find(n=>n.textContent===lbl);
      return node&&Number(getComputedStyle(node).fontWeight)>=700;
    });
  });
  assert.equal(await readonlyHighlighted(),'준비','readonly step 1 should start highlighted');
  await text(stepsRoot,'실행').click();
  assert.equal(await readonlyHighlighted(),'준비','clicking readonly step must not override current');
  await role(stepsRoot,'button','Set step 3').click();
  await until(t.page,async()=>(await readonlyHighlighted())==='검증','external state update highlights step 3');

  // Controlled current + onChange: clicking step 3 immediately updates sibling metric & text.
  await shown(stepsRoot,'현재 선택: 빌드');
  await role(stepsRoot,'button','3. 전체 전환').click();
  await shown(stepsRoot,'현재 선택: 전체 전환');
  const metricUpdated=await stepsRoot.evaluate(el=>{
    const heading=[...el.querySelectorAll('*')].find(n=>n.textContent==='선택 단계');
    return heading?.parentElement?.innerText?.includes('3')??false;
  });
  assert.equal(metricUpdated,true,'sibling metric did not update to 3');

  // Verify numbered step badge contrast on XP selected step (using Steps fixture's numbered readonly/controlled badge).
  await role(stepsRoot,'button','1. 빌드').click();
  await shown(stepsRoot,'현재 선택: 빌드');
  await theme(t.page,'XP');
  const badgeContrast=await stepsRoot.evaluate(el=>{
    const lum=rgb=>{
      const [r,g,b]=rgb.map(v=>{const c=v/255;return c<=0.03928?c/12.92:((c+0.055)/1.055)**2.4;});
      return 0.2126*r+0.7152*g+0.0722*b;
    };
    const parse=s=>s.match(/\d+/g)?.slice(0,3).map(Number);
    const btn=[...el.querySelectorAll('[role="button"]')].find(n=>n.getAttribute('aria-label')==='1. 빌드');
    if(!btn)return 0;
    const digit=[...btn.querySelectorAll('*')].find(n=>n.textContent==='1'&&n.children.length===0);
    if(!digit)return 0;
    const fg=parse(getComputedStyle(digit).color);
    let bg;
    for(let n=digit;n&&btn.contains(n);n=n.parentElement){
      const c=getComputedStyle(n).backgroundColor;
      if(c&&c!=='transparent'&&!/rgba\([^)]*,\s*0\)/.test(c)){bg=parse(c);break;}
    }
    if(!fg||!bg)return 0;
    const l1=lum(fg),l2=lum(bg);
    return (Math.max(l1,l2)+0.05)/(Math.min(l1,l2)+0.05);
  });
  assert.ok(badgeContrast>=4.5,`XP selected step badge contrast too low: ${badgeContrast.toFixed(2)}`);

  // 3. Titleless <steps> in XP and w99 has no invented desktop caption and readable selected badge contrast (>=4.5).
  await open(t,'TitlelessSteps');
  const plainSteps=surface(t.page).first();
  for(const style of ['XP','w99']){
    await theme(t.page,style);
    await shown(plainSteps,'1단계 확인');
    const blueBands=await plainSteps.evaluate(el=>{
      const rect=n=>n.getBoundingClientRect();
      return [...el.querySelectorAll('div')].filter(n=>{
        const b=rect(n),s=getComputedStyle(n),rgb=s.backgroundColor.match(/[\d.]+/g)?.map(Number);
        const blue=rgb&&rgb[2]>rgb[0]*1.2&&rgb[2]>rgb[1]*1.1;
        return b.width>rect(el).width*.6&&b.height>=18&&b.height<=72&&(blue||/gradient/.test(s.backgroundImage));
      }).length;
    });
    assert.equal(blueBands,0,style+' invented a WindowCaption for titleless <steps>');
  }
}

const allThemes=['Fieldwork','Ledger','Paseo','Editorial','Soft','Studio','Aurora','Glass','XP','w99'];

const luminance=rgb=>rgb.reduce((sum,v,i)=>{
  const c=v/255;
  return sum+[.2126,.7152,.0722][i]*(c<=.04045?c/12.92:((c+.055)/1.055)**2.4);
},0);

// The horizontal fade is brightest under the rightmost glyph, not the edge of the flex box.
async function checkW99Title(root,png,title){
  const point=await text(root,title).evaluate(el=>{
    const range=document.createRange();
    range.selectNodeContents(el);
    const bar=el.parentElement.parentElement.getBoundingClientRect();
    const frame=el.closest('[data-testid^="iui-"]').getBoundingClientRect();
    return {x:Math.floor(range.getBoundingClientRect().right-frame.left),y:Math.round(bar.top-frame.top)+2,color:getComputedStyle(el).color};
  });
  assert.equal(point.color,'rgb(255, 255, 255)');
  const {width,data}=PNG.sync.read(png);
  const index=4*(point.y*width+point.x);
  const ratio=1.05/(luminance(data.subarray(index,index+3))+.05);
  console.log('w99 title',width,ratio.toFixed(2));
  assert(ratio>=4.5,'w99 title contrast '+ratio);
}

// Sample the composited face beside the label, including gradients and translucent panels.
async function buttonFace(root,label){
  const button=role(root,'button',label);
  const face=await button.evaluate(el=>{
    const s=getComputedStyle(el);
    const label=[...el.children].find(n=>n.textContent.toLowerCase()===el.getAttribute('aria-label').toLowerCase());
    return {fill:s.backgroundColor,edge:s.borderBottomColor,line:s.borderBottomWidth,color:getComputedStyle(label).color};
  });
  const ink=luminance(face.color.match(/\d+/g).slice(0,3).map(Number));
  const {width,height,data}=PNG.sync.read(await button.screenshot());
  let ratio=Infinity;
  for(const x of [12,Math.floor(width*.3),Math.floor(width*.7),width-13])for(let y=Math.floor(height*.3);y<height*.7;y++){
    const i=4*(y*width+x),bg=luminance(data.subarray(i,i+3));
    ratio=Math.min(ratio,(Math.max(bg,ink)+.05)/(Math.min(bg,ink)+.05));
  }
  assert(ratio>=4.5,label+' contrast '+ratio+' '+JSON.stringify(face));
  return {face,ratio};
}

async function checkBand(root,title){
  const heading=await text(root,title).evaluate(el=>{
    const band=el.parentElement,s=getComputedStyle(band);
    return {left:el.getBoundingClientRect().left-band.getBoundingClientRect().left,
      top:parseFloat(s.paddingTop),bottom:parseFloat(s.paddingBottom),image:s.backgroundImage,shadow:s.boxShadow,
      x:band.getBoundingClientRect().left};
  });
  assert(heading.left>=10&&heading.top>=5&&heading.bottom>=5,title+' '+JSON.stringify(heading));
  assert.equal(heading.image,'none');
  assert.equal(heading.shadow,'none');
  return heading;
}

async function frameUpdates(t){
  const {page}=t;
  await open(t,'FrameUpdates');
  const root=surface(page).first();
  const plot=root.frameLocator('iframe').first();
  const preview=root.frameLocator('iframe').last().locator('strong');
  await preview.waitFor();
  const node=await preview.elementHandle();
  await role(root,'button','Cost').click();
  await role(root,'button',/^(Next value|다음 값)$/).click();
  await shown(root,'B, Cost = 11');
  for(const [value,padding] of [[12,14],[11,4]]){
    await role(root,'button','Reorder').click();
    await shown(root,'B, Cost = '+value);
    await until(page,async()=>await plot.locator('.mark.selected').getAttribute('data-value')===String(value),'selected mark follows reorder');
    await until(page,async()=>await node.evaluate(el=>el.isConnected && parseFloat(getComputedStyle(el).paddingLeft))===padding,'same sample node updated');
  }
}

sources.PeleDetails=fence('answer',`<box>
  <diagram mermaid={\`sequenceDiagram
    participant C as 고객
    C->>S: 주문
    Note over C,S: 처리 중
    alt 승인
      S-->>C: 완료
    end\`} details={{nodes:{C:"회원과 비회원 모두 가능합니다."},messages:["","결제 후 재고를 차감합니다."]}}/>
  <diagram mermaid={\`flowchart LR
    A[신청] --> B[처리]\`} details={{nodes:{A:"서류를 먼저 확인하세요."}}}/>
  <diagram mermaid={\`pie
    "검색" : 40
    "직접" : 60\`} details={{nodes:{검색:"광고 유입은 제외합니다."}}}/>
  <diagram mermaid={\`xychart-beta
    x-axis [Jan, Feb, Mar]
    line [2, 4, 3]\`} details={{nodes:{Feb:"The short month."}}}/>
</box>`);

async function peleDetails(t){
  await open(t,'PeleDetails');
  const root=surface(t.page).first();
  const sequence=root.frameLocator('iframe').first();
  await sequence.locator('.pele-actor:not(.pele-actor-footer)').filter({hasText:'고객'}).click();
  await shown(root,'회원과 비회원 모두 가능합니다.');
  await sequence.locator('.pele-edge-label').filter({hasText:'완료'}).click();
  await shown(root,'결제 후 재고를 차감합니다.');
  await sequence.locator('.pele-message').first().click();
  await absent(t.page,root,'결제 후 재고를 차감합니다.');
  await root.frameLocator('iframe').nth(1).locator('.pele-node').first().click();
  await shown(root,'서류를 먼저 확인하세요.');
  const pie=root.frameLocator('iframe').nth(2);
  await pie.locator('.pele-legend-item').filter({hasText:'검색'}).click();
  await shown(root,'광고 유입은 제외합니다.');
  const slice=pie.getByRole('button',{name:'검색',exact:true});
  await slice.waitFor();
  assert.equal(await slice.getAttribute('aria-pressed'),'true');
  await slice.click();
  await absent(t.page,root,'광고 유입은 제외합니다.');
  const line=root.frameLocator('iframe').last();
  await line.locator('.pele-line circle').nth(1).click();
  await shown(root,'The short month.');
  await line.getByText('Feb',{exact:true}).click();
  await absent(t.page,root,'The short month.');
}

async function mermaidTypes(t){
  const {page}=t;
  await open(t,'MermaidTypes');
  const root=surface(page).first();
  const slider=role(root,'slider','Example');
  const diagram=root.frameLocator('iframe');
  for(const [i,type] of Object.keys(mermaidSources).entries()){
    if(i)await slider.press('ArrowRight');
    const svg=diagram.locator('svg.pele-'+type);
    await svg.waitFor();
    const label=type==='info'?'Pele':type==='sequence'?'주문':'Alpha';
    await svg.locator('text').filter({hasText:label}).first().waitFor();
    assert.equal(await svg.locator('a,image,script,foreignObject').count(),0,type);
    const name=type==='sequence'?'고객':type==='cynefin'?'Complex':label;
    const target=svg.locator('text').filter({hasText:name}).first();
    const detail='Reviewed by the '+type+' team.';
    const pressed=svg.locator('[role="button"][aria-pressed="true"]');
    const paint=()=>svg.locator('*').evaluateAll(elements=>elements.map(el=>{
      const {stroke,strokeWidth,fill,fontWeight,opacity,outline,filter}=getComputedStyle(el);
      return [stroke,strokeWidth,fill,fontWeight,opacity,outline,filter];
    }));
    assert.equal(await pressed.count(),0,type);
    await absent(page,root,detail);
    const initial=await paint();
    await target.click();
    await pressed.first().waitFor();
    assert.equal(await pressed.first().getAttribute('tabindex'),'0',type);
    assert.ok(await pressed.first().getAttribute('aria-label'),type);
    await shown(root,detail);
    assert.notDeepEqual(await paint(),initial,type+' needs a visible highlight');
    await pressed.first().press('Enter');
    await absent(page,root,detail);
    await pressed.first().waitFor({state:'detached'});
    await page.keyboard.press('Space');
    await shown(root,detail);
    const other={timeline:'2026',railroad:'word',xychart:'Beta'}[type];
    if(other){
      const extra=mermaidDetails[i].nodes[other];
      await svg.locator('text').filter({hasText:other}).first().click();
      await shown(root,extra);
      await absent(page,root,detail);
      await target.click();
      await shown(root,detail);
      await absent(page,root,extra);
    }
    await (type==='xychart'?svg.locator('.pele-bars rect').first():target).click();
    await absent(page,root,detail);
    await pressed.first().waitFor({state:'detached'});
  }
  await open(t,'MermaidStatic');
  await diagram.locator('svg.pele-sequence .pele-frame-alt').waitFor();
  assert.equal(await root.getByRole('slider').count(),0);
  assert.equal(await role(root,'button').count(),await role(root,'button',copyName).count());
  assert.equal(await root.getByRole('checkbox').count(),0);
  const outsideText=await root.innerText();
  async function noExtraText(){
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
    assert.equal(await root.innerText(),outsideText,'selection must not append a caption below the diagram');
  }
  const customer=diagram.locator('.pele-actor:not(.pele-actor-footer)').filter({hasText:'고객'});
  await customer.click();
  assert.equal(await customer.getAttribute('aria-pressed'),'true');
  assert.equal(await diagram.locator('.pele-message.related').count(),3);
  await noExtraText();
  const retry=diagram.locator('.pele-edge-label').filter({hasText:'재시도'});
  await retry.click();
  const message=diagram.locator('.pele-message.selected');
  assert.equal(await message.getAttribute('aria-label'),'상점 → 상점: 재시도');
  await noExtraText();
  await message.press('Enter');
  await message.waitFor({state:'detached'});
  await diagram.locator('.pele-message').first().click();
  assert.equal(await message.getAttribute('aria-label'),'고객 → 상점: 주문');
  await noExtraText();
}

async function mermaidErrors(t){
  const {page}=t;
  const requests=[];
  page.on('request',r=>{if(r.url().includes('example.invalid'))requests.push(r.url());});
  await open(t,'MermaidErrors');
  const root=surface(page).first();
  const slider=role(root,'slider','Case');
  const svg=root.frameLocator('iframe').locator('svg.pele-info');
  await svg.waitFor();
  for(const [i,fragment] of ['','x'.repeat(10000),'A->>','unknown-kind','example.invalid'].entries()){
    await slider.press('ArrowRight');
    await shown(root,new RegExp('Case '+(i+1)+' length '+(i===1?'10001':'[0-9]+')));
    await svg.waitFor({state:'hidden'});
    if(fragment)await until(page,async()=>(await root.innerText()).includes(fragment),'literal error source '+i);
    assert(!(await root.innerText()).includes('x'.repeat(10001)));
  }
  await slider.press('ArrowRight');
  await svg.waitFor();
  assert.deepEqual(requests,[]);
}

async function mermaidPayment(t){
  const {page}=t;
  const elsewhere=t.host.chat('Seed');
  const workspace=await open(t,'MermaidThemes');
  const chat=surface(page).first();
  const pane=surface(page).last();
  const payment=root=>role(root,'checkbox','결제 승인');
  async function verify(root,expected){
    const messages=root.frameLocator('iframe').locator('.pele-edge-label');
    await messages.first().waitFor();
    await until(page,async()=>(await messages.allTextContents()).join('|')==='주문|승인 요청|'+expected+'|'+expected,'payment replies: '+expected);
    assert.equal(await payment(root).isChecked(),expected==='승인');
  }
  await verify(chat,'승인');
  await role(chat,'group','결제 흐름').waitFor();
  const doc=await chat.frameLocator('iframe').locator('html').elementHandle();
  await chat.evaluate(el=>{
    window.diagramFlash=false;
    const watch=()=>{
      const frame=el.querySelector('iframe');
      if(!frame?.checkVisibility({opacityProperty:true})||/Rendering diagram|다이어그램 준비/.test(el.innerText))window.diagramFlash=true;
      else if(window.diagramFlash===false)requestAnimationFrame(watch);
    };
    watch();
  });
  await payment(chat).press('Enter');
  await verify(chat,'거절');
  assert.equal(await page.evaluate(()=>{const flash=window.diagramFlash;delete window.diagramFlash;return flash;}),false);
  assert(await doc.evaluate(el=>el.isConnected).catch(()=>false),'replaced diagram document');
  await role(chat,'button',copyName).click();
  await until(page,async()=>await payment(page).count()===2,'copied payment pane');
  await verify(pane,'거절');
  for(let i=0;i<3;i++)await payment(pane).click();
  await verify(pane,'승인');
  await verify(chat,'거절');
  await page.getByTestId('sidebar-workspace-row-'+t.host.server+':'+elsewhere).click();
  await shown(page,'Ready for a new observation.');
  await page.getByTestId('sidebar-workspace-row-'+t.host.server+':'+workspace).click();
  await until(page,async()=>await payment(page).count()===2,'return to payment workspace');
  await verify(chat,'거절');
  await verify(pane,'승인');
  await payment(pane).click();
  await verify(pane,'거절');
  await page.reload({waitUntil:'domcontentloaded'});
  await until(page,async()=>await payment(page).count()===2,'reopened payment pane');
  await verify(pane,'거절');
}


sources.SixNodes=fence('answer','<diagram nodes={[["a","모델의 판단"],["b","emeth_once: true","이 호출에만 적용됩니다."],["c","기술적 처리 가능 여부"],["d","접기 비용 판단"],["e","출력 접기"],["f","원본 유지"]]} edges={[["a","b"],["a","f"],["b","c"],["c","d"],["c","f"],["d","e"],["d","f"]]}/>');
async function sixNodes(t){
  await open(t,'SixNodes');
  const root=surface(t.page).first();
  const diagram=root.frameLocator('iframe');
  const node=diagram.locator('.pele-node').filter({hasText:'emeth_once: true'});
  await node.click();
  assert.equal(await diagram.locator('.pele-node').count(),6);
  assert.equal(await diagram.locator('.pele-edge').count(),7);
  await shown(root,'이 호출에만 적용됩니다.');
  assert.equal(await node.getAttribute('aria-pressed'),'true');
  await node.click();
  await absent(t.page,root,'이 호출에만 적용됩니다.');
}

async function liveDiagram(t){
  const {page}=t;
  await open(t,'LiveDiagram');
  const root=surface(page).first();
  const slider=role(root,'slider','요청 수');
  const diagram=root.frameLocator('iframe');
  const first=diagram.locator('.pele-node').first();
  await first.waitFor();
  const doc=await diagram.locator('html').elementHandle();
  for(const n of [2,3]){
    await slider.press('ArrowRight');
    await until(page,async()=>(await first.textContent()).includes(String(n)),'updated diagram');
    assert(await doc.evaluate(el=>el.isConnected).catch(()=>false),'diagram reloaded');
    await first.click();
    await until(page,async()=>await first.getAttribute('aria-pressed')===String(n===2),'updated node click');
  }
}

async function tangent(t){
  const {page}=t;
  await open(t,'Tangent');
  await page.setViewportSize({width:390,height:950});
  const root=surface(page).first();
  const slider=role(root,'slider','접점의 x 좌표');
  await slider.waitFor();
  const chart=root.frameLocator('iframe');
  const point=chart.locator('.mark[data-series="1"][data-row="20"]');
  await point.waitFor();
  const documentRoot=await chart.locator('html').elementHandle();
  await point.focus();
  await page.keyboard.press('Enter');
  await shown(root,'0, 접선 = -1');
  const initial=await chart.locator('path').last().getAttribute('d');
  for(const [key,expected] of [['Home','-4'],['ArrowRight','-3.61'],['End','-4']]){
    await slider.press(key);
    await until(page,async()=>await point.getAttribute('data-value')===expected,'tangent at zero: '+expected);
    await shown(root,'0, 접선 = '+expected);
    assert(await documentRoot.evaluate(el=>el.isConnected).catch(()=>false),'moving the tangent reloaded the graph document');
  }
  assert.notEqual(await chart.locator('path').last().getAttribute('d'),initial);
  await point.evaluate(el=>el.focus());
  await page.keyboard.press('Enter');
  await shown(root,'0, 접선 = -4');
  await role(root,'button',/^(Next value|다음 값)$/).click();
  await shown(root,'0.1, 접선 = -3.6');
  const rail=await slider.boundingBox();
  const y=rail.y+rail.height/2;
  await page.mouse.move(rail.x+rail.width-2,y);
  await page.mouse.down();
  await page.mouse.move(rail.x+rail.width/2,y,{steps:16});
  await page.mouse.up();
  await until(page,async()=>await point.getAttribute('data-value')==='0','drag tangent to origin');
  assert(await documentRoot.evaluate(el=>el.isConnected),'drag reloaded the graph document');
  await shown(root,'0, 접선 = 0');
  await point.hover();
  await until(page,async()=>(await chart.locator('[role=tooltip]').textContent()).includes('접선: 0'),'updated tooltip fields');
}

async function plotControls(t){
  const {page}=t;
  await open(t,'PlotControls');
  for(const scheme of ['light','dark']){
    await page.emulateMedia({colorScheme:scheme});
    const root=visible(page.getByTestId('iui-'+scheme)).first();
    await shown(root,'원래 함수');
    for(const style of allThemes){
      await theme(page,style);
      for(const width of [390,1280]){
        await page.setViewportSize({width,height:1000});
        const series=role(root,'button','원래 함수');
        const next=role(root,'button',/^(Next value|다음 값)$/);
        const ask=role(root,'button',/^(Ask about this|이 항목에 질문)$/);
        const plus=role(root,'button',/Increase 접점|접점.*증가/);
        await series.waitFor();
        await until(page,async()=>{
          const legend=await series.boundingBox();
          const kind=await text(root,/^(line|선 그래프)$/).first().boundingBox();
          return legend && kind && Math.abs(kind.y+kind.height/2-legend.y-legend.height/2)<3;
        },style+' plot header');
        for(const button of [series,next,ask,plus])assert((await button.boundingBox()).height<=32,style+' compact controls');
        const fill=button=>button.evaluate(el=>getComputedStyle(el).backgroundColor);
        if(style==='Editorial')assert.match(await ask.innerText(),/→/);
        else assert.notEqual(await fill(ask),await fill(next),style+' primary');
        assert.doesNotMatch(await root.innerText(),/6[.]0000000001|0[.]30000000000000004/);
        if(width===390){
          assert.equal(await role(root,'button',/^(Previous value|이전 값)$/).isDisabled(),true);
          await plus.focus();
          await page.keyboard.press('Enter');
          await role(root,'button',/Decrease 접점|접점.*감소/).click();
          await next.click();
          await shown(root,'2 / 3');
          await ask.click();
          await role(root,'button',/^(Hide question|질문 접기)$/).click();
          await role(root,'button',/^(Previous value|이전 값)$/).click();
        }
      }
    }
  }
}

async function blankNumber(t){
  await open(t,'BlankNumber');
  const root=surface(t.page).first();
  const a=role(root,'textbox','Factor A'),b=role(root,'textbox','Factor B');
  await shown(root,'Empty factors');
  assert.equal(await a.inputValue(),'');
  await a.fill('0');
  await shown(root,'Editing');
  await a.clear();
  await shown(root,'Empty factors');
  await a.fill('3');
  await b.fill('4');
  await role(root,'button','Grade').click();
  await shown(root,'Correct');
  await role(root,'button','Retry quiz').click();
  await shown(root,'Empty factors');
  assert.equal(await a.inputValue(),'');
  assert.equal(await b.inputValue(),'');
}

async function multiChoice(t){
  await open(t,'MultiChoice');
  const root=surface(t.page).first();
  await shown(root,'Build mockup');
  const other=surface(t.page).last();
  await role(other,'radio',/^Staging[.]/).click();
  await shown(other,'Deploy separately');
  assert.equal(await role(root,'button','Delivery').count(),1,'one shared delivery picker');
  await t.page.setViewportSize({width:390,height:900});
  const tab=name=>role(root,'tab',new RegExp('^'+name)).click();
  assert.equal(await role(root,'radio',/^Percent[.]/).count(),0);
  for(const [name,label] of [['Scope','Shared'],['Unit','Percent'],['Order','Dashboard']]){
    await tab(name);
    await role(root,'radio',new RegExp('^'+label+'[.]')).click();
  }
  await shown(root,/All 3 answered|3 \/ 3 답변 완료/);
  assert.equal(await role(root,'button','Build mockup').count(),1);
  assert.equal(await text(root,/^(Send all|Add all to message|모두 전달|모두 입력창에 추가)$/).count(),0);
  const percent=role(root,'radio',/^Percent[.]/);
  await tab('Unit');
  await percent.click();
  await shown(root,'Build mockup (2/3)');
  assert.equal(await percent.getAttribute('aria-checked'),'false');
  assert.equal(await text(root,/Unit: Percent/).count(),0);
  await role(root,'radio',/^Count[.]/).click();
  await shown(root,/All 3 answered|3 \/ 3 답변 완료/);
  await role(root,'textbox','수정할 부분 (선택)').fill('급증할 때도 알려 주세요.');
  await role(root,'button','Delivery').click();
  await text(t.page,'Add to message input').last().click();
  await role(root,'button','Build mockup').click();
  const composer=visible(t.page.locator('textarea[aria-label]')).last();
  await until(t.page,async()=> (await composer.inputValue()).includes('급증할 때도 알려 주세요.'),'combined note');
  assert.match(await composer.inputValue(),/Scope: Shared[\s\S]*Unit: Count[\s\S]*Order: Dashboard/);
  assert.doesNotMatch(await composer.inputValue(),/Staging|Deployment/);
  for(const [name,label] of [['Scope','Shared'],['Unit','Count'],['Order','Dashboard']]){
    await tab(name);
    await role(root,'radio',new RegExp('^'+label+'[.]')).click();
  }
  await shown(root,/0 of 3 answered|0 \/ 3 답변됨/);
  assert(await role(root,'button','Build mockup').isDisabled());
}

async function buttons(t){
  const {page}=t;
  await open(t,'Buttons');
  for(const scheme of ['light','dark']){
    await page.emulateMedia({colorScheme:scheme});
    const root=visible(page.getByTestId('iui-'+scheme)).first();
    await shown(root,'채팅 화면 예시');
    for(const style of allThemes){
      await theme(page,style,async()=>{
        const preview=role(page,'button',/^(Primary button|기본 버튼)$/);
        await preview.waitFor();
        await role(page,'button',/^(Secondary button|보조 버튼)$/).waitFor();
        if(style==='XP'){
          await preview.click();
          await until(page,async()=>(await preview.innerText()).includes('✓'),'preview completed');
          await preview.click();
        }
      });
      const name=style+'-'+scheme;
      const desktop=style==='XP'||style==='w99';
      for(const width of desktop?[1280,390]:[1280]){
        await page.setViewportSize({width,height:1000});
        await shown(root,'채팅 화면 예시');
        if(desktop){
          const heading=await checkBand(root,'채팅 화면 예시');
          const toggle=role(root,'button','전송 기록 확인');
          const inset=await toggle.evaluate(el=>parseFloat(getComputedStyle(el).paddingLeft));
          assert(inset>=10&&Math.abs((await toggle.boundingBox()).x-heading.x)<2,name+' disclosure alignment');
          await toggle.click();
          await checkBand(root,'전송 내역');
          assert.match(await role(root,'button','Locked').innerText(),/✓/);
          assert.doesNotMatch(await role(root,'button','Confirm').innerText(),/✓/);
          const captions=await root.evaluate(el=>[...el.querySelectorAll('div')].filter(n=>
            n.getBoundingClientRect().width>el.clientWidth*.6&&!n.closest('[role=button]')&&
            getComputedStyle(n).backgroundImage.includes('gradient')).map(n=>n.textContent));
          assert.equal(captions.length,1,name+' captions: '+captions);
          assert.match(captions[0],/스트리밍 동작 예시/);
          await toggle.click();
          await absent(page,root,'전송 내역');
          assert(await root.evaluate(el=>el.scrollWidth<=el.clientWidth+1),name+' overflow');
        }
        const png=await root.screenshot({path:join(process.env.IUI_BUTTON_SHOTS||t.host.results,name+(width<480?'-narrow':'')+'.png')});
        if(style==='w99')await checkW99Title(root,png,'스트리밍 동작 예시');
      }
      await page.setViewportSize({width:1280,height:1000});
      const primary=await buttonFace(root,'Primary'),secondary=await buttonFace(root,'Secondary');
      assert.notDeepEqual(primary.face,secondary.face,name);
      const selected=await buttonFace(root,'Selected'),disabled=await buttonFace(root,'Disabled');
      assert.notDeepEqual(secondary.face,disabled.face,name+' disabled');
      console.log(name,'contrast',...[primary,secondary,selected,disabled].map(item=>item.ratio.toFixed(2)));
      if(desktop){
        const toggle=role(root,'button','전송 기록 확인');
        const secondaryButton=role(root,'button','Secondary');
        await secondaryButton.focus();
        await secondaryButton.press('Enter');
        await until(page,async()=>!(await role(root,'button','Selected').innerText()).includes('✓'),'secondary action');
        for(const button of [secondaryButton,role(root,'button','Primary')]){
          const shadow=()=>button.evaluate(el=>getComputedStyle(el).boxShadow);
          const raised=await shadow();
          await button.hover();
          await page.mouse.down();
          try{
            await until(page,async()=>await shadow()!==raised,name+' pressed bevel');
          }finally{await page.mouse.up();}
        }
        await until(page,async()=>(await role(root,'button','Selected').innerText()).includes('✓'),'primary action');
        await toggle.click();
        assert.deepEqual((await buttonFace(root,'Locked')).face,selected.face,name+' disabled selection');
        for(const [title,cell] of [['Channel','Chat'],['Status','Ready']]){
          const sort=role(root,'button','Sort by '+title);
          const a=await sort.boundingBox(),b=await text(root,cell).boundingBox();
          let right=a.x+a.width;
          if(title==='Status'){
            // The last column shares its heading with the row count and Explore.
            const tools=await sort.evaluate(el=>el.nextElementSibling?.getBoundingClientRect().toJSON());
            if(tools){
              assert(Math.abs(right-tools.x)<1 && Math.abs(a.y+a.height/2-tools.y-tools.height/2)<4,name+' detached table tools');
              right=tools.right;
            }
          }
          assert(Math.abs(a.x-b.x)<1&&Math.abs(right-b.x-b.width)<1,name+' misaligned '+title);
        }
        await toggle.click();
      }
    }
  }
  const shots=process.env.IUI_BUTTON_SHOTS||t.host.results;
  await open(t,'DetailsChoice');
  const delivery=visible(page.getByTestId('iui-dark')).first();
  await role(delivery,'radio',/^A[.]/).click();
  await theme(page,'w99');
  await delivery.screenshot({path:join(shots,'delivery-w99.png')});

  await open(t,'ThemedStructured');
  const title='인증 및 결제 서비스 장애 복구 절차 종합 점검';
  for(const scheme of ['light','dark']){
    await page.emulateMedia({colorScheme:scheme});
    const root=visible(page.getByTestId('iui-'+scheme)).first();
    await shown(root,title);
    await theme(page,'w99',async()=>{
      const thumbnail=role(page,'radio',/^w99[.]/);
      await thumbnail.screenshot({path:join(shots,'settings-w99-'+scheme+'.png')});
    });
    for(const width of [1280,390]){
      await page.setViewportSize({width,height:1000});
      await shown(root,title);
      const png=await root.screenshot({path:join(shots,'long-w99-'+scheme+'-'+width+'.png')});
      await checkW99Title(root,png,title);
    }
    await page.setViewportSize({width:1280,height:1000});
  }
}

async function themes(t){
  await open(t,'ThemedStructured');
  const root=visible(t.page.getByTestId(/^iui-(light|dark)$/)).first();
  await shown(root,'인증 및 결제 서비스 장애 복구 절차 종합 점검');
  for(const scheme of ['light','dark']){
    await t.page.emulateMedia({colorScheme:scheme});
    for(const style of allThemes){
      await theme(t.page,style);
      await shown(root,'단계별 장애 대응 점검 목록');
      await shown(root,'세부 로그 및 장기 대응 참고 사항 (클릭해서 펼치기)');
      if(style==='XP'||style==='w99'){
        const bands=await root.evaluate(el=>{
          const rect=n=>n.getBoundingClientRect();
          const candidates=[...el.querySelectorAll('div')].filter(n=>{
            const b=rect(n),s=getComputedStyle(n),rgb=s.backgroundColor.match(/[\d.]+/g)?.map(Number);
            const blue=rgb&&rgb[2]>rgb[0]*1.2&&rgb[2]>rgb[1]*1.1;
            return b.width>rect(el).width*.6&&b.height>=18&&b.height<=72&&(blue||/gradient/.test(s.backgroundImage));
          });
          return candidates.filter(n=>!candidates.some(other=>other!==n&&n.contains(other))).length;
        });
        assert.equal(bands,1,`${style} (${scheme}) must paint exactly 1 outer caption with no nested desktop caption`);
      }
      if(style==='Aurora'||style==='Glass'){
        // Nested <steps> inside outer Card must not add a second nested material panel.
        const nestedMaterial=await root.evaluate(el=>{
          const isMaterial=n=>{
            const s=getComputedStyle(n);
            const hasBackdrop=Boolean((s.backdropFilter&&s.backdropFilter!=='none')||(s.webkitBackdropFilter&&s.webkitBackdropFilter!=='none'));
            const hasGrad=/gradient/.test(s.backgroundImage);
            return hasBackdrop||hasGrad;
          };
          const heading=[...el.querySelectorAll('*')].find(n=>n.textContent==='단계별 장애 대응 점검 목록');
          if(!heading)return -1;
          let count=0;
          for(let n=heading.parentElement;n&&el.contains(n);n=n.parentElement){
            if(isMaterial(n))count++;
          }
          return count;
        });
        assert.ok(nestedMaterial<=1,`${style} (${scheme}) painted ${nestedMaterial} stacked material panels around nested <steps>`);
      }
      const first=role(root,'button',/^1[.] 인증 게이트웨이/);
      const active=role(root,'button',/^2[.] 결제 승인/);
      const nestedFrame=await first.evaluate(button=>{
        for(let p=button.parentElement;p&&!p.textContent.includes('세부 로그');p=p.parentElement){
          const s=getComputedStyle(p);
          if(parseFloat(s.borderLeftWidth)>0 || parseFloat(s.paddingLeft)>0)return true;
        }
        return false;
      });
      assert.equal(nestedFrame,false,style+' redundant step frame');
      const highlighted=button=>button.evaluate(el=>getComputedStyle(el).backgroundColor!=='rgba(0, 0, 0, 0)');
      await first.click();
      await until(t.page,()=>highlighted(first),style+' select step');
      await first.press('Enter');
      await until(t.page,async()=>!await highlighted(first) && !await highlighted(active),style+' clear without restoring active highlight');
      // The settings sidebar is hidden on mobile. Resize after selecting each theme.
      await t.page.setViewportSize({width:390,height:900});
      await shown(root,'단계별 장애 대응 점검 목록');
      await active.click();
      await until(t.page,()=>highlighted(active),style+' select on narrow screen');
      await active.click();
      await until(t.page,async()=>!await highlighted(active),style+' clear on narrow screen');
      const overflow=await root.evaluate(el=>el.scrollWidth-el.clientWidth);
      assert.ok(overflow<=2,`390px ${style} (${scheme}) overflowed by ${overflow}px`);
      await t.page.setViewportSize({width:1280,height:1000});
    }
  }
  // Top-level <steps> in chat MUST receive a single Aurora/Glass material section background.
  await t.page.emulateMedia({colorScheme:'light'});
  await open(t,'TitlelessSteps');
  const standaloneSteps=visible(t.page.getByTestId(/^iui-(light|dark)$/)).first();
  for(const style of ['Aurora','Glass']){
    await theme(t.page,style);
    await shown(standaloneSteps,'1단계 확인');
    const materialPanels=await standaloneSteps.evaluate(el=>{
      const isMaterial=n=>{
        const s=getComputedStyle(n);
        return Boolean((s.backdropFilter&&s.backdropFilter!=='none')||(s.webkitBackdropFilter&&s.webkitBackdropFilter!=='none')||/gradient/.test(s.backgroundImage));
      };
      const item=[...el.querySelectorAll('*')].find(n=>n.textContent==='1단계 확인');
      if(!item)return 0;
      let count=0;
      for(let n=item.parentElement;n&&el.contains(n);n=n.parentElement){if(isMaterial(n))count++;}
      return count;
    });
    assert.equal(materialPanels,1,`Top-level <steps> in ${style} must have exactly 1 material section background (got ${materialPanels})`);
  }
}

async function answerStream(t){
  await open(t,'Seed');
  const composer=visible(t.page.locator('textarea[aria-label]')).last();
  await composer.fill('MultiLineStream');
  await composer.press('Enter');
  // Chunk 0 arrives at 250ms: inert preview appears with first completed children.
  await until(t.page,async()=>await t.page.locator('[inert]').filter({hasText:'First ready'}).count()>=1,'inert streaming preview appears',4000);
  assert.equal(await text(t.page,/could not be displayed|표시할 수 없습니다/).count(),0,'error flickered during chunk 0');
  await t.page.evaluate(()=>{
    window.previewGaps=0;
    function sample(){
      const visible=[...document.querySelectorAll('[data-testid="iui-light"],[data-testid="iui-dark"]')]
        .some(el=>el.getBoundingClientRect().height>0 && el.innerText.includes('First ready'));
      if(!visible)window.previewGaps++;
      window.previewFrame=requestAnimationFrame(sample);
    }
    sample();
  });
  // Chunk 1 arrives at 2050ms with incomplete <details>: prior preview stays latched with no error flicker.
  await t.page.waitForTimeout(1900);
  assert.equal(await t.page.locator('[inert]').filter({hasText:'First ready'}).count()>=1,true,'streaming preview unmounted during incomplete chunk 1');
  assert.equal(await text(t.page,/could not be displayed|표시할 수 없습니다/).count(),0,'error flickered during chunk 1');
  // Chunk 2 closes the fence around 3850ms: inert clears and slider becomes interactive.
  await shown(t.page,'All done.');
  await role(t.page,'slider','Level').last().waitFor();
  assert.equal(await t.page.evaluate(()=>{cancelAnimationFrame(window.previewFrame);return window.previewGaps}),0,'preview disappeared before final render');
  assert.equal(await t.page.locator('[inert]').count(),0,'inert remained after closing fence');
  const slider=role(t.page,'slider','Level').last();
  await slider.waitFor();
  await slider.focus();
  await slider.press('ArrowRight');
  await value(slider,2);
  await shown(surface(t.page).last(),'2');
  await composer.fill('FailedStream');
  await composer.press('Enter');
  await shown(t.page,'Last valid preview');
  await shown(t.page,'Still writing.');
  await t.page.waitForTimeout(450);
  assert.equal(await text(t.page,/could not display|could not be displayed/i).count(),0,'premature streaming error');
  assert.equal(await text(t.page,'Last valid preview').count(),1,'lost last valid preview');
  await shown(t.page,/Final text/);
  await shown(t.page,/could not display|could not be displayed/i);
}

async function settingsAndSlash(t){
  await open(t,'Seed');
  // 1. Verify simplified settings tabs and controls, plus save/reload persistence.
  for(const id of ['sidebar-settings','settings-host-section-plugins','plugin-row-interactive-ui'])await t.page.getByTestId(id).click();
  await t.page.getByTestId('plugin-settings-tab-general').waitFor();
  assert.equal(await t.page.getByTestId('plugin-settings-tab-usage').count(),0,'retired usage tab must be gone');
  await t.page.getByTestId('plugin-settings-tab-general').click();
  await shown(t.page,'UI proactiveness');
  await shown(t.page,'Automatic error repair');
  assert.equal(await text(t.page,/Default UI runtime|기본 UI 실행 엔진/).count(),0,'retired defaultProtocol select must be gone');

  // Change proactiveUi to Proactive and toggle autoRepair off, reload, verify persisted.
  const proactiveButton=role(t.page,'button',/^UI proactiveness:/).first();
  await proactiveButton.click();
  await text(t.page,'Proactive (balanced)').first().click();
  await until(t.page,async()=>/Proactive/.test((await proactiveButton.getAttribute('aria-label'))??''),'proactive selected');
  const repairSwitch=role(t.page,'switch',/Automatic error repair/);
  await repairSwitch.waitFor();
  assert.equal(await repairSwitch.isChecked(),true,'autoRepair should default to true');
  await repairSwitch.click();
  await until(t.page,async()=>!(await repairSwitch.isChecked()),'autoRepair unchecked');
  await t.page.waitForTimeout(400);

  await t.page.reload({waitUntil:'domcontentloaded'});
  await shown(t.page,'Proactive (balanced)');
  assert.equal(await role(t.page,'switch',/Automatic error repair/).isChecked(),false,'autoRepair=false did not persist across reload');
  await t.page.keyboard.press('Escape');
  await visible(t.page.getByTestId('agent-chat-scroll')).waitFor();

  // 2. Verify /iui slash command submits and renders returned UI.
  const composer=visible(t.page.locator('textarea[aria-label]')).last();
  await composer.fill('/iui compare A and B');
  await composer.press('Enter');
  await shown(t.page,'Slash UI');
  await shown(t.page,'Built via /iui');
}

for(const name of selected)await withHost(name==='GeneratedLogs'?generatedLogSources():sources,async host=>{
  const browser=await chromium.launch();
  const outcomes=[];
  try{
    // Each case gets a private daemon/profile and a fresh browser state.
    const page=await browser.newPage({locale:'en-US',viewport:{width:1280,height:1000},colorScheme:'light'});
    page.setDefaultTimeout(12000);
    const skip=role(page,'button',/^(Skip setup|Skip|설정 건너뛰기|건너뛰기)$/).first();
    await page.addLocatorHandler(skip,()=>skip.click());
    const approval=page.getByTestId('plugin-execution-approval-allow').first();
    await page.addLocatorHandler(approval,()=>approval.click());
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
      try{
        await cases[name]({host,page});
        assert.deepEqual(errors,[],'uncaught browser errors');
        outcomes.push({case:name,status:'passed'});
        console.log('PASS '+name);
      }catch(error){
        outcomes.push({case:name,status:'failed',message:String(error.stack||error)});
        if(!page.isClosed())await page.screenshot({path:join(host.results,name+'-failure.png'),fullPage:true}).catch(()=>{});
        throw error;
      }finally{writeFileSync(join(host.results,'web-cases.json'),JSON.stringify(outcomes,null,2));}
  }finally{await browser.close();}
});
