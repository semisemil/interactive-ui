import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {PNG} from 'pngjs';
import {chromium} from '../../node_modules/playwright/index.mjs';
import {withHost} from './host.mjs';
import {fence,sources} from './fixtures.mjs';
import {generatedLogSources,generatedLogs} from './generated-logs.mjs';

// These tests operate the real host. There is no renderer stub, injected state,
// synthetic plugin RPC, modified stylesheet or model/network dependency.
const requested=process.argv.slice(2);
const cases={TopSpacing:topSpacing,BlankNumber:blankNumber,MultiChoice:multiChoice,FrameUpdates:frameUpdates,LiveDiagram:liveDiagram,Tangent:tangent,PlotControls:plotControls,Lens:lens,Interference:interference,Parity:parity,Desktop:desktop,Buttons:buttons,Math:math,Controls:controls,Motion:motion,Streaming:streaming,Persistence:persistence,RejectedEdit:rejectedEdit,GeneratedLogs:generatedLogs,Structured:structured,Themes:themes,AnswerStream:answerStream,SettingsAndSlash:settingsAndSlash};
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
  for(const label of ['Shared','Percent','Dashboard']){
    await role(root,'radio',new RegExp('^'+label+'[.]')).click();
  }
  await shown(root,/All 3 answered|3 \/ 3 답변 완료/);
  assert.equal(await role(root,'button','Build mockup').count(),1);
  assert.equal(await text(root,/^(Send all|Add all to message|모두 전달|모두 입력창에 추가)$/).count(),0);
  const percent=role(root,'radio',/^Percent[.]/);
  await percent.click();
  await shown(root,'Build mockup (2/3)');
  assert.equal(await percent.getAttribute('aria-checked'),'false');
  assert.equal(await text(root,/Unit: Percent/).count(),0);
  await role(root,'radio',/^Count[.]/).click();
  await shown(root,/All 3 answered|3 \/ 3 답변 완료/);
  for(const label of ['Shared','Count','Dashboard']){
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
          const a=await role(root,'button','Sort by '+title).boundingBox(),b=await text(root,cell).boundingBox();
          assert(Math.abs(a.x-b.x)<1&&Math.abs(a.width-b.width)<1,name+' misaligned '+title);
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
  // Chunk 1 arrives at 2050ms with incomplete <details>: prior preview stays latched with no error flicker.
  await t.page.waitForTimeout(1900);
  assert.equal(await t.page.locator('[inert]').filter({hasText:'First ready'}).count()>=1,true,'streaming preview unmounted during incomplete chunk 1');
  assert.equal(await text(t.page,/could not be displayed|표시할 수 없습니다/).count(),0,'error flickered during chunk 1');
  // Chunk 2 closes the fence around 3850ms: inert clears and slider becomes interactive.
  await shown(t.page,'All done.');
  assert.equal(await t.page.locator('[inert]').count(),0,'inert remained after closing fence');
  const slider=role(t.page,'slider','Level').last();
  await slider.waitFor();
  await slider.focus();
  await slider.press('ArrowRight');
  await value(slider,2);
  await shown(surface(t.page).last(),'2');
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
