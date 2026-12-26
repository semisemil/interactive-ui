import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {chromium} from '../../node_modules/playwright/index.mjs';
import {withHost} from './host.mjs';
import {fence,sources} from './fixtures.mjs';
import {generatedLogSources,generatedLogs} from './generated-logs.mjs';

// These tests operate the real host. There is no renderer stub, injected state,
// synthetic plugin RPC, modified stylesheet or model/network dependency.
const requested=process.argv.slice(2);
const cases={Lens:lens,Interference:interference,Parity:parity,Desktop:desktop,Math:math,Controls:controls,Motion:motion,Streaming:streaming,Persistence:persistence,RejectedEdit:rejectedEdit,GeneratedLogs:generatedLogs};
assert(requested.every(name=>Object.hasOwn(cases,name)), 'Cases: '+Object.keys(cases).join(', '));
const selected=requested.length?requested:Object.keys(cases);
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
async function open(t,name,protocol){
  const workspace=t.host.chat(name,{},protocol);
  await t.page.goto('http://127.0.0.1:'+t.host.port,{waitUntil:'domcontentloaded'});
  await t.page.getByTestId('sidebar-workspace-row-'+t.host.server+':'+workspace).click();
  await t.page.waitForURL(url=>url.pathname.includes('/workspace/'+workspace));
  return workspace;
}
async function theme(page,name){
  for(const id of ['sidebar-settings','settings-host-section-plugins','plugin-row-interactive-ui','plugin-settings-tab-appearance'])await page.getByTestId(id).click();
  const choice=role(page,'radio',new RegExp('^'+name+'[.]'));
  await choice.click();
  await until(page,()=>choice.isChecked(),'theme selected '+name);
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
