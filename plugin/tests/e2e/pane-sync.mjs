import assert from 'node:assert/strict';

// Independent storage, separate Paseo sockets, same real daemon and conversation.
export async function paneSync({host,page:a},{open,role,shown,until,copyName}){
  const elsewhere=host.chat('Seed');
  const workspace=await open({host,page:a},'AnswerTrip');
  const row=(page,id)=>page.getByTestId('sidebar-workspace-row-'+host.server+':'+id);
  const sliders=page=>role(page,'slider','Distance');
  const tabs=page=>page.getByTestId(/^workspace-plugin-close-/);
  const errors=[];
  async function join(setup){
    const page=await a.context().browser().newPage({locale:'en-US',viewport:{width:1400,height:920}});
    page.setDefaultTimeout(15000);
    page.on('pageerror',error=>errors.push(error.message));
    const skip=role(page,'button',/^(Skip setup|Skip)$/).first();
    const approval=page.getByTestId('plugin-execution-approval-allow').first();
    await page.addLocatorHandler(skip,()=>skip.click());
    await page.addLocatorHandler(approval,()=>approval.click());
    await setup?.(page);
    await page.goto('http://127.0.0.1:'+host.port,{waitUntil:'domcontentloaded'});
    await row(page,workspace).click();
    await sliders(page).first().waitFor();
    return page;
  }
  async function send(name){
    await a.locator('textarea:visible,[contenteditable=true]:visible').last().click();
    await a.keyboard.type(name);
    await a.keyboard.press('Enter');
  }
  const sockets=[];
  let offline=false;
  let releaseOpen;
  const b=await join(page=>page.routeWebSocket('**/*',socket=>{
    if(offline)return socket.close({code:4001});
    const server=socket.connectToServer();
    sockets.push(socket,server);
    // Deliver the real copy reply first, holding only its pane notification.
    server.onMessage(data=>{
      if(!releaseOpen && data.includes('plugin.rpc.event') && data.includes('"position"') &&
         data.includes('"chat-') && data.includes('"deleted":[]')){
        releaseOpen=()=>socket.send(data);
      }else socket.send(data);
    });
  }));
  const start=performance.now();
  await role(b,'button',copyName).click();
  await Promise.all([a,b].map(p=>sliders(p).nth(1).waitFor()));
  console.log('Copy visible on both clients (ms)',Math.round(performance.now()-start));
  await sliders(a).nth(1).press('ArrowRight');
  await shown(b,'Equal annual cost');
  for(const p of [a,b]){
    assert.equal(await tabs(p).count(),1);
    assert.equal(await sliders(p).first().getAttribute('aria-valuenow'),'5000');
  }
  await tabs(b).first().press('Enter');
  await until(b,async()=>await tabs(b).count()===0,'local close');
  assert.ok(releaseOpen,'copy notification intercepted');
  releaseOpen();
  await send('AfterClose');
  await shown(b,'Copy closed locally.');
  assert.equal(await tabs(b).count(),0,'a delayed open must not undo a close');
  await b.reload({waitUntil:'domcontentloaded'});
  await role(b,'button','Open pane').first().waitFor();
  for(let i=0;i<3;i++){
    await row(b,elsewhere).click();
    await shown(b,'Ready for a new observation.');
    await row(b,workspace).click();
    await sliders(b).first().waitFor();
  }
  assert.equal(await tabs(b).count(),0);
  assert.equal(await sliders(a).count(),2);
  await send('SharedPane');
  await Promise.all([a,b].map(p=>shown(p,'Remote content')));
  assert.equal(await tabs(b).count(),1,'a closed older pane must stay closed');
  const c=await join();
  await shown(c,'Remote content');
  assert.equal(await tabs(c).count(),1,'late join opens only the newest pane');
  await row(c,elsewhere).click();
  await shown(c,'Ready for a new observation.');
  offline=true;
  assert.ok(sockets.length);
  await Promise.all(sockets.map(socket=>socket.close({code:4001})));
  await send('DeletePane');
  await until(a,async()=>await tabs(a).count()===1,'shared deletion');
  await send('MissedPane');
  await shown(a,'After reconnect');
  await shown(c,'Ready for a new observation.');
  assert.equal(await tabs(c).count(),0);
  offline=false;
  await b.getByText('After reconnect',{exact:true}).waitFor({timeout:30000});
  assert.equal(await tabs(b).count(),1,'missed deletion and creation reconciled');
  await row(c,workspace).click();
  await shown(c,'After reconnect');
  assert.equal(await tabs(c).count(),1);
  // An Explorer tab may remain visible while another main tab is active.
  await c.getByTestId('workspace-new-tab-button').filter({visible:true}).first().click();
  await c.getByTestId('workspace-new-tab-menu').getByText('Agent',{exact:true}).first().click();
  await sliders(c).first().waitFor({state:'hidden'});
  await shown(c,'After reconnect');
  await c.reload({waitUntil:'domcontentloaded'});
  await shown(c,'After reconnect');
  assert.equal(await sliders(c).count(),0);
  await send('DeleteMissed');
  await until(b,async()=>await tabs(b).count()===0,'live delete on peer');
  await until(c,async()=>await tabs(c).count()===0,'delete while only pane is visible');
  assert.deepEqual(errors,[]);
}
