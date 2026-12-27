// node --experimental-transform-types tests/e2e/native-markup.mjs
// Exercise the document used by native HtmlFrame, not the Android bridge.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import katex from 'katex';
import {nativeMarkupPage} from '../../client/native-markup.ts';

const browser=await chromium.launch();
try{
  const page=await browser.newPage();
  page.setDefaultTimeout(5000);
  await page.setContent('<iframe sandbox="allow-scripts"></iframe>');
  await page.evaluate(html=>{
    window.replies=[];
    addEventListener('message',e=>replies.push(e.data));
    document.querySelector('iframe').srcdoc=html;
  },nativeMarkupPage());
  await page.waitForFunction(()=>window.replies.includes('ready'));
  const frame=page.frameLocator('iframe');
  const root=await frame.locator('#content').elementHandle();
  let revision=0;
  const send=(markup,measure=false)=>page.evaluate(data=>document.querySelector('iframe').contentWindow.postMessage(data,'*'),
    {revision:++revision,content:{markup,measure}});
  for(const n of [1,2]){
    await send(katex.renderToString('x='+n,{output:'mathml',trust:false}));
    await frame.locator('math mn').filter({hasText:String(n)}).waitFor();
  }
  for(const n of [1,2]){
    await send(`<svg><text data-testid="point" font-size="14" x="15" y="20">x=${n}</text></svg>`,true);
    await page.waitForFunction(id=>window.replies.some(row=>row.revision===id),revision);
    const [id,label,size,,,width,height]=await page.evaluate(()=>window.replies.at(-1).value[0]);
    assert.deepEqual([id,label,size],['point','x='+n,14]);
    assert(width>0&&height>0);
  }
  // A late update must not replace the latest drawing or report stale bounds.
  await page.evaluate(()=>document.querySelector('iframe').contentWindow.postMessage(
    {revision:1,content:{markup:'old',measure:true}},'*'));
  await send('<svg><text data-testid="final" font-size="14" x="15" y="20">final</text></svg>',true);
  await page.waitForFunction(id=>window.replies.at(-1).revision===id,revision);
  assert.deepEqual(await page.evaluate(()=>window.replies.slice(1).map(row=>row.revision)),[3,4,5]);
  assert(await root.evaluate(el=>el.isConnected));
  console.log('PASS Native markup document');
}finally{await browser.close();}
