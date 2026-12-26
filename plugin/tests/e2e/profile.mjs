import assert from "node:assert/strict";
import {chromium} from "playwright";
import {withHost} from "./host.mjs";
import {fence} from "./fixtures.mjs";

const dashboard=fence("answer",`
const state={n:10,t:0};
const autoplay=false;
const tick=dt=>state.t<90?{t:state.t+1}:{};
const rows=Array.from({length:20},(_,i)=>["Unit "+i,i*10+(state.n>65?1:0),i*i]);
<box>
  <slider label="Units" min={0} max={100} step={1} value={state.n} onChange={n=>({n})}/>
  <text>Reading {state.n} tick {state.t}</text>
  <button onClick={()=>({$play:true})}>Run clock</button>
  <metric title="Current" value={state.n+state.t}/>
  <chart title="Reference" labels={rows.slice(0,8).map(r=>r[0])} values={rows.slice(0,8).map(r=>r[1])}/>
  <table title="Records" columns={["Name","Count","Square"]} rows={rows}/>
  {rows.slice(0,8).map(r=><metric title={r[0]} value={r[1]}/>)}
</box>`);

await withHost({Dashboard:dashboard},async host=>{
  const browser=await chromium.launch();
  try{
    const page=await browser.newPage({locale:"en-US",viewport:{width:1280,height:1000},colorScheme:"light"});
    const errors=[];
    page.on("pageerror",error=>errors.push(error.message));
    const visible=locator=>locator.filter({visible:true}).first();
    for(const item of [page.getByRole("button",{name:"Skip setup"}),page.getByTestId("plugin-execution-approval-allow")]){
      const button=visible(item);
      await page.addLocatorHandler(button,()=>button.click());
    }
    const workspace=host.chat("Dashboard");
    await page.goto("http://127.0.0.1:"+host.port,{waitUntil:"domcontentloaded"});
    await page.getByTestId("sidebar-workspace-row-"+host.server+":"+workspace).click();
    const root=visible(page.getByTestId("iui-light"));
    const slider=visible(root.getByRole("slider",{name:"Units"}));
    await slider.focus({timeout:20000});
    const reading=visible(root.getByText(/^Reading \d+ tick \d+$/));
    const cdp=await page.context().newCDPSession(page);
    const heap=async()=>{
      await cdp.send("HeapProfiler.collectGarbage");
      return (await cdp.send("Runtime.getHeapUsage")).usedSize;
    };
    await reading.evaluate(node=>{
      const stats=window.profileUI={delays:[],frames:[],ticks:[],next:[],mode:""};
      let start,last;
      document.addEventListener("keydown",event=>{
        if(event.key==="ArrowRight")start=performance.now();
      },true);
      new MutationObserver(()=>{
        const now=performance.now();
        if(stats.mode==="motion")stats.ticks.push(now);
        if(stats.mode==="input" && start!==undefined){
          const begin=start;
          start=undefined;
          stats.delays.push(now-begin);
          requestAnimationFrame(()=>stats.next.push(performance.now()-begin));
        }
      }).observe(node,{childList:true,characterData:true,subtree:true});
      function frame(t){
        if(stats.mode==="motion"&&last!==undefined)stats.frames.push(t-last);
        last=t;
        requestAnimationFrame(frame);
      }
      requestAnimationFrame(frame);
    });
    const keys=async count=>{
      for(let i=0;i<count;i++){
        await page.keyboard.press("ArrowRight");
        await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))));
      }
    };
    await keys(5);
    const before=await heap();
    await page.evaluate(()=>window.profileUI.mode="input");
    await keys(40);
    assert.equal(await reading.innerText(),"Reading 55 tick 0");
    await page.evaluate(()=>window.profileUI.mode="motion");
    await visible(root.getByRole("button",{name:"Run clock"})).click();
    await visible(root.getByText("Reading 55 tick 90",{exact:true})).waitFor({timeout:15000});
    await page.evaluate(()=>window.profileUI.mode="");
    const after=await heap();
    const stats=await page.evaluate(()=>window.profileUI);
    assert.equal(stats.delays.length,40);
    const intervals=stats.ticks.slice(1).map((t,i)=>t-stats.ticks[i]);
    function summary(values){
      values.sort((a,b)=>a-b);
      return [values.length,...[0.5,0.95].map(p=>Number(values[Math.ceil(p*values.length)-1]?.toFixed(2)))];
    }
    console.log("Samples, median and p95 (ms)",{browser:browser.version(),input:summary(stats.delays),nextFrame:summary(stats.next),
      frame:summary(stats.frames),tick:summary(intervals),heapBytes:[before,after,after-before]});
    // Precise function counters deoptimize JavaScript. Keep this run out of the timings.
    await slider.focus();
    await cdp.send("Profiler.enable");
    await cdp.send("Profiler.startPreciseCoverage",{callCount:true,detailed:false});
    await keys(10);
    const {result}=await cdp.send("Profiler.takePreciseCoverage");
    await cdp.send("Profiler.stopPreciseCoverage");
    const calls=result.flatMap(s=>s.functions).filter(f=>/^(AnswerRenderer|Visual|InlineTable|ExploreTable|Table|BarChart|Chart|DisplayText|StandaloneInput|renderNode|AnswerMath)\d*$/.test(f.functionName));
    console.log("calls",calls.map(f=>[f.functionName,f.ranges[0].count]));
    assert.equal(await reading.innerText(),"Reading 65 tick 90");
    await visible(root.getByText("155",{exact:true})).waitFor();
    await visible(root.getByRole("img",{name:"Unit 7: 70",exact:true})).waitFor({timeout:3000});
    await keys(1);
    await visible(root.getByRole("img",{name:"Unit 7: 71",exact:true})).waitFor({timeout:3000});
    const sort=visible(root.getByRole("button",{name:/^Sort by Count/}));
    await sort.click();
    await sort.click();
    const row=visible(root.getByRole("button",{name:"Select row: Unit 19",exact:true}));
    await row.click();
    assert.equal(await row.getAttribute("aria-expanded"),"true");
    await slider.focus();
    await keys(1);
    assert.equal(await row.getAttribute("aria-expanded"),"true");
    await page.keyboard.press("ArrowLeft");
    await page.keyboard.press("ArrowLeft");
    await visible(root.getByRole("img",{name:"Unit 7: 70",exact:true})).waitFor({timeout:3000});
    await row.getByText("190",{exact:true}).waitFor({timeout:3000});
    await row.and(page.locator('[aria-expanded="false"]')).waitFor({timeout:3000});
    assert.deepEqual(errors,[]);
  }finally{await browser.close();}
});
