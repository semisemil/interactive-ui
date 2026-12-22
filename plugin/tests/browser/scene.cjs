const assert = require("node:assert/strict");
const {paint,recording}=require("./scene-cases/baselines.json");
const {expected}=require("./scene-cases/holdout.json");
const root=page=>page.getByTestId("iui-light").filter({visible:true}).first();
const get=(parent,name)=>parent.getByTestId("iui-"+name).filter({visible:true});
const button=(parent,name)=>parent.getByRole("button",{name,exact:true});
const copy=parent=>button(parent,"작업 패널에 복사");
const text=async item=>(await item.innerText()).replace(/\s+/g," ").trim();
const frames=page=>page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(done)))));
const range=(surface,i)=>get(surface,"mark-range-"+i);
const near=(a,b)=>assert.ok(Math.abs(a-b)<1,a+" != "+b);
async function ready(surface) {
  await copy(surface).and(surface.getByRole("button",{disabled:false})).waitFor();
}
async function open(page,width=390) {
  const surface=root(page);
  await get(surface,"scene").waitFor();
  await page.setViewportSize({width,height:910});
  await frames(page);
  await ready(surface);
  return surface;
}
async function drag(page,handle,dx,during) {
  const box=await handle.boundingBox();
  const x=box.x+box.width/2, y=box.y+box.height/2;
  await page.mouse.move(x,y);
  await page.mouse.down();
  await page.mouse.move(x+dx,y,{steps:7});
  await frames(page);
  await during();
  await page.mouse.up();
  await frames(page);
}
async function compare(surface,expected,unit) {
  const [a,b]=expected.gap??expected.overlap??[expected.touch,expected.touch];
  const label=expected.gap?"간격":expected.overlap?"겹침":"맞닿음";
  const value=a===b?a+" "+unit:(b-a)+" "+unit+" "+a+"–"+b+" "+unit;
  assert.equal(await text(get(surface,"measurement")),label+" "+value);
  const ruler=await get(surface,"ruler").boundingBox(), guide=await get(surface,"relationship").boundingBox();
  const [min,max]=unit==="cm"?[-10,130]:[0,12];
  near(guide.x,ruler.x+(a-min)*ruler.width/(max-min));
  near(guide.width,Math.max(2,(b-a)*ruler.width/(max-min)));
}

exports.paint=async page=>{
  const surface=await open(page);
  const unit=(await get(surface,"ruler").boundingBox()).width/140;
  const before=await get(surface,"scene-actions").boundingBox();
  const points=await get(surface,"mark-point-1").boundingBox();
  const moves=[["start-1",-5],["start-1",-5],["end-1",5],["start-2",-10],["end-2",5],["start-2",10],["end-1",-10],["end-1",-10],["end-2",10]];
  for(const [i,state] of paint.transitions.entries()){
    async function check() {
      for(const [j,r] of state.ranges.entries())assert.equal(await text(range(surface,j+1)),r.join("–")+" cm",state.action);
      await compare(surface,state,paint.unit);
      assert.match(await text(get(surface,"spill-1")),new RegExp("왼쪽 유출 "+state.overflow[0]+" cm"));
      assert.match(await text(get(surface,"spill-2")),new RegExp("오른쪽 유출 "+state.overflow[1]+" cm"));
      assert.deepEqual(await get(surface,"scene-actions").boundingBox(),before,"no changing notice");
      assert.deepEqual(await get(surface,"mark-point-1").boundingBox(),points,"the center must not move");
    }
    if(i){
      const [part,delta]=moves[i-1];
      await drag(page,get(surface,"mark-"+part),delta*unit,async()=>{
        assert.ok(await copy(surface).isDisabled());
        await check();
      });
      await ready(surface);
    }
    await check();
  }
  await button(surface,"되돌리기").click();
  await range(surface,2).filter({hasText:"60–120 cm"}).waitFor();
  await get(surface,"mark-start-1").press("ArrowLeft");
  await ready(surface);
  await range(surface,1).filter({hasText:"5–55 cm"}).waitFor();
  await button(surface,"빨강 반경 +5 cm").click();
  await range(surface,1).filter({hasText:"0–60 cm"}).waitFor();
  await ready(surface);
  await page.setViewportSize({width:1420,height:920});
  await frames(page);
  const down=await button(surface,"빨강 반경 −5 cm").boundingBox(),up=await button(surface,"빨강 반경 +5 cm").boundingBox();
  assert.ok(up.x-down.x<230);
  const title=await surface.getByText("물감 번짐",{exact:true}).boundingBox(),action=await copy(surface).boundingBox();
  assert.ok(action.y<title.y+title.height && action.y+action.height>title.y);
  assert.equal(await copy(surface).count(),1);
  // Crossing the desktop breakpoint must not change which radius + will edit.
  await get(surface,"mark-end-2").press("ArrowRight");
  await ready(surface);
  assert.ok(await button(surface,"파랑 반경 +5 cm").isVisible());
  await page.setViewportSize({width:390,height:910});
  await frames(page);
  await ready(surface);
  assert.ok(await button(surface,"파랑 반경 +5 cm").isVisible(),"the selected target changed on resize");
  await button(surface,"파랑 반경 +5 cm").click();
  await ready(surface);
  assert.equal(await text(range(surface,1)),"0–60 cm");
  assert.equal(await text(range(surface,2)),"50–130 cm");
};

exports.edit=async page=>{
  const surface=await open(page,350);
  const perSecond=(await get(surface,"ruler").boundingBox()).width/12;
  const move=get(surface,"mark-move-2"),start=get(surface,"mark-start-2"),end=get(surface,"mark-end-2");
  const original=await get(surface,"mark-bar-1").boundingBox();
  const check=async i=>{
    const expectation=recording.transitions[i];
    const [a,b]=expectation.shown;
    assert.equal(await text(range(surface,2)),a+"–"+b+" 초",expectation.action);
    assert.equal(await text(range(surface,1)),"2–6 초");
    assert.deepEqual(await get(surface,"mark-bar-1").boundingBox(),original);
    near((await get(surface,"mark-bar-2").boundingBox()).width,(b-a)*perSecond);
    assert.ok((await text(surface)).includes("효과음 길이 "+(b-a)+" 초"));
    await compare(surface,expectation,recording.unit);
  };
  await check(0);
  assert.equal(await get(surface,"mark-move-1").count(),0);
  const change=async()=>{
    await drag(page,move,perSecond,()=>check(1));
    await drag(page,move,perSecond,()=>check(2));
    await drag(page,start,-2*perSecond,()=>check(3));
    assert.ok(await copy(surface).isDisabled());
  };
  await change();
  // Paseo remounts the timeline on width changes. A staged selection belongs
  // to this message, not the current frame or the host color scheme.
  await page.setViewportSize({width:1420,height:910});
  await page.emulateMedia({colorScheme:"dark"});
  const dark=page.getByTestId("iui-dark").filter({visible:true}).first();
  await range(dark,2).filter({hasText:"5–11 초"}).waitFor();
  assert.ok(await copy(dark).isDisabled());
  await page.emulateMedia({colorScheme:"light"});
  await page.setViewportSize({width:350,height:910});
  await range(surface,2).filter({hasText:"5–11 초"}).waitFor();
  await frames(page);
  assert.ok(await button(surface,"효과음 시작 +1 초").isVisible(),"the staged trim lost its target");
  await button(surface,"취소").click();
  await ready(surface);
  await check(4);
  await change();
  await button(surface,"적용").click();
  await ready(surface);
  await check(5);
  await move.press("ArrowRight");
  await check(6);
  await drag(page,end,-3*perSecond,()=>check(7));
  await button(surface,"취소").click();
  await check(8);
  await button(surface,"되돌리기").click();
  await ready(surface);
  await check(9);

  // Freeze the original size, even if the two ends are closer than one hit target.
  await move.press("Home");
  await end.press("Home");
  assert.equal(await text(range(surface,2)),"0–1 초");
  const boxes=await Promise.all([start,move,end].map(item=>item.boundingBox()));
  boxes.forEach((box,i)=>{
    assert.ok(box.width>=24);
    if(i)assert.ok(box.x>=boxes[i-1].x+boxes[i-1].width-0.1);
  });
  await move.press("Escape");
  await ready(surface);
  await check(0);
  // An aborted second gesture returns to the pending selection, not the saved edit.
  await move.press("ArrowRight");
  await start.focus();
  await drag(page,start,-perSecond,async()=>{
    assert.equal(await text(range(surface,2)),"5–10 초");
    await page.keyboard.press("Escape");
  });
  await check(1);
  await button(surface,"적용").click();
  await ready(surface);
  await page.setViewportSize({width:1420,height:950});
  await frames(page);
  await copy(surface).click();
  const pane=page.getByTestId("iui-light").filter({has:get(page,"scene"),hasNot:copy(page)}).last();
  await range(pane,2).filter({hasText:"6–10 초"}).waitFor();
  assert.equal(await pane.getByText("녹음 편집",{exact:true}).count(),0,"the pane already owns this title");
  const paneMove=get(pane,"mark-move-2").and(page.locator('[tabindex="0"]'));
  await paneMove.click({trial:true});
  await paneMove.press("ArrowRight");
  await get(pane,"mark-start-2").press("ArrowLeft");
  await button(pane,"적용").click();
  await button(pane,"실행 취소").click();
  await range(pane,2).filter({hasText:"6–10 초"}).waitFor();
  await button(pane,"다시 실행").click();
  await range(pane,2).filter({hasText:"6–11 초"}).waitFor();
  assert.equal(await text(range(surface,2)),"6–10 초","pane and chat are independent");
  await page.reload({waitUntil:"domcontentloaded"});
  await page.getByRole("button",{name:"패널 열기",exact:true}).first().click();
  await range(pane,2).filter({hasText:"6–11 초"}).waitFor();
};

exports.transfer=async page=>{
  const surface=await open(page);
  const ruler=await get(surface,"ruler").boundingBox();
  const before=await get(surface,"scene-actions").boundingBox();
  let prior;
  for(const {boundaries,volumes,enough} of expected.transitions){
    async function check(){
      const cuts=[0,...boundaries,96], body=await text(surface);
      for(const [i,n] of volumes.entries()){
        assert.equal(await text(range(surface,i+1)),cuts[i]+"–"+cuts[i+1]+" mL");
        const bar=await get(surface,"mark-bar-"+(i+1)).boundingBox();
        near(bar.x,ruler.x+cuts[i]*ruler.width/96);
        near(bar.width,n*ruler.width/96);
        assert.ok(body.includes(expected.order[i]+" (mL) "+n),body);
      }
      assert.ok(body.includes(enough?"자두 40mL 이상 충족":"자두 40mL 미만"));
      assert.deepEqual(await get(surface,"scene-actions").boundingBox(),before);
    }
    if(prior){
      const i=prior[0]===boundaries[0]?1:0;
      await drag(page,get(surface,i?"mark-start-3":"mark-end-1"),(boundaries[i]-prior[i])*ruler.width/96,check);
      await ready(surface);
    }
    await check();
    prior=boundaries;
  }
};

exports.linked=async page=>{
  const surface=await open(page);
  const primary=get(surface,"marks").first(),other=get(surface,"marks").last();
  const point=get(primary,"mark-move-1");
  assert.equal(await get(other,"mark-move-1").count(),0);
  await primary.evaluate(el=>el.scrollIntoView({block:"center"}));
  await frames(page);
  const unit=(await get(primary,"ruler").boundingBox()).width/10;
  await drag(page,point,unit*7,async()=>{
    assert.equal(await text(range(primary,1)),"9");
    assert.equal(await text(range(other,1)),"90");
    assert.equal(await text(get(surface,"upper")),"9");
    await surface.getByText("#E10000",{exact:true}).waitFor();
    await surface.getByText("초과",{exact:true}).waitFor();
  });
  await ready(surface);
  await button(surface,"되돌리기").click();
  await surface.getByText("#320000",{exact:true}).waitFor();
  assert.equal(await text(range(other,1)),"20");
};

const handle='Track("",0,10,{marks:[{label:"배율",at:"@x",drag:"move"}]})';
exports.boundsInput='$s={x:3}\nScene("연결된 값",$s,{x:[0,10]},['+handle+
  ',Track("출력",0,5,{at:"@x"}),Swatch("색",[["*",50,"@x"],0,0]),Metric("역수",["/",1,"@x"])])';
exports.bounds=async page=>{
  const surface=await open(page,390);
  const point=get(surface,"mark-move-1");
  const unit=(await get(surface,"ruler").boundingBox()).width/10;
  const check=async(n,parent=surface)=>{
    assert.equal(await text(range(parent,1)),String(n));
    assert.equal(await get(parent,"marker").count(),1);
    assert.equal(await parent.getByRole("alert").count(),0);
    const hex="#"+(50*n).toString(16).toUpperCase()+"0000";
    assert.ok((await text(parent)).includes(hex));
  };
  await point.press("End");
  await frames(page);
  await check(3);
  await point.press("Home");
  await frames(page);
  await check(3);
  async function sweep(direction,states) {
    const {x,y,width,height}=await point.boundingBox();
    const start=x+width/2;
    await page.mouse.move(start,y+height/2);
    await page.mouse.down();
    for (const [i,n] of states.entries()){
      await page.mouse.move(start+direction*(i+1)*unit,y+height/2);
      await frames(page);
      await check(n);
      assert.ok(await copy(surface).isDisabled());
    }
    await page.mouse.up();
    await ready(surface);
    await check(states.at(-1));
  }
  // Even while held, the scale and the reciprocal must always have a result.
  await sweep(1,[4,5,5,5]);
  assert.ok(await button(surface,"배율 위치 +1").isDisabled());
  await sweep(-1,[4,3,2,1,1]);
  assert.ok(await button(surface,"배율 위치 −1").isDisabled());
  await page.setViewportSize({width:1420,height:940});
  await frames(page);
  await copy(surface).click();
  const pane=page.getByTestId("iui-light").filter({has:get(page,"scene"),hasNot:copy(page),visible:true}).last();
  await range(pane,1).waitFor();
  await check(1,pane);
};

const longLabel="권장량을 초과했습니다. 남은 재료를 확인한 다음 물을 조금 더 부어 주세요.";
const longValue="원래의 기준을 넘었습니다";
exports.decisionInput='$s={x:4}\nScene("시료 조절",$s,{x:[0,10]},['+
  'Text(["if",[">","@x",4],"'+longLabel+'",["if",["==","@x",4],"적정량","부족"]]),'+
  'Metric("상태",["if",[">","@x",4],"'+longValue+'","정상"]),Metric("수치","@x"),'+handle+'])';
exports.decision=async page=>{
  const surface=await open(page,320);
  const grip=get(surface,"mark-move-1"),more=button(surface,"배율 위치 +1"),less=button(surface,"배율 위치 −1");
  const unit=(await get(surface,"ruler").boundingBox()).width/10;
  await frames(page);
  const before=await grip.boundingBox(),plus=await more.boundingBox(),minus=await less.boundingBox();
  const short=await surface.getByText("적정량",{exact:true}).boundingBox();
  const check=async n=>{
    const body=await text(surface);
    assert.equal(await text(range(surface,1)),String(n));
    assert.equal(body.includes(longLabel),n>4);
    assert.equal(body.includes(longValue),n>4);
    assert.equal(body.includes("적정량"),n===4);
    assert.equal(body.includes("부족"),n<4);
    assert.equal((await grip.boundingBox()).y,before.y);
    assert.deepEqual(await more.boundingBox(),plus);
    assert.deepEqual(await less.boundingBox(),minus);
  };
  await check(4);
  await drag(page,grip,unit,()=>check(5));
  await ready(surface);
  assert.ok((await surface.getByText(longLabel,{exact:true}).boundingBox()).height>short.height,"the caption must wrap");
  await check(5);
  await drag(page,grip,-unit,()=>check(4));
  await ready(surface);
  for(const [box,value] of [[minus,3],[plus,4],[plus,5],[minus,4]]){
    await page.mouse.click(box.x+box.width/2,box.y+box.height/2);
    await ready(surface);
    await frames(page);
    await check(value);
  }
};

exports.precisionInput='$s={x:2}\nScene("100mL 나누기",$s,{x:[1,8]},['+
  'Metric("한 잔",["/",100,"@x"],"mL"),Metric("잔 수","@x"),'+
  'Chart("용량",["한 잔"],[["/",100,"@x"]],"mL"),Metric("한 잔에 담을 양",["/",100,"@x"],"/ 100"),'+
  'Metric("한 잔에 담은 양",["/",100,"@x"]),Metric("한도",["/",200,"@x"]),Swatch("물의 색",[0,["*",25,"@x"],225]),'+
  'Track("한 잔에 들어가는 양",0,100,{at:["/",100,"@x"]}),Track("나눈 양",0,100,{from:["/",25,"@x"],to:["/",100,"@x"]}),'+
  'Track("",0,100,{unit:"mL",marks:[{label:"한 잔에 들어가는 물의 양",at:["/",100,"@x"]},{label:"따른 양",from:0,to:["/",100,"@x"]}]}),'+
  'Track("",0,8,{marks:[{label:"잔 수",at:"@x",drag:"move"}]})])';
exports.precision=async page=>{
  const surface=await open(page,320);
  const grip=get(surface,"mark-move-1"),more=button(surface,"잔 수 위치 +1"),less=button(surface,"잔 수 위치 −1");
  const scale=get(surface,"marks").last();
  for (const width of [320,1420]){
    await page.setViewportSize({width,height:1900});
    await frames(page);
    const y=(await grip.boundingBox()).y,plus=await more.boundingBox(),minus=await less.boundingBox();
    const unit=(await get(scale,"ruler").boundingBox()).width/8;
    const check=async n=>{
      const amount=n===3?"33.333333333333336":n===2?"50":"25";
      const limit=n===3?"66.66666666666667":n===2?"100":"50";
      assert.equal(await text(range(scale,1)),String(n));
      assert.ok((await text(surface)).includes(amount));
      assert.ok((await text(surface)).includes("한도 "+limit));
      assert.equal(await text(get(surface,"upper")),amount);
      assert.equal(await text(range(surface,1).first()),amount+" mL");
      assert.equal(await text(range(surface,2)),"0–"+amount+" mL");
      assert.equal((await grip.boundingBox()).y,y);
      assert.deepEqual(await more.boundingBox(),plus);
      assert.deepEqual(await less.boundingBox(),minus);
      if(n!==3)return;
      const shown=await surface.evaluate((element,[number,limit])=>{
        const walker=document.createTreeWalker(element,NodeFilter.SHOW_TEXT);
        const bounds=element.getBoundingClientRect();
        let count=0;
        while(walker.nextNode()){
          const node=walker.currentNode;
          if(!(node.data.includes(number)||node.data.includes(limit)||node.data.trim()==="mL")||getComputedStyle(node.parentElement).visibility!=="visible")continue;
          const range=document.createRange();
          range.selectNodeContents(node);
          const box=range.getBoundingClientRect();
          if(box.left<bounds.left-1||box.right>bounds.right+1)return node.data;
          for(const amount of [number,limit]){
            const start=node.data.indexOf(amount);
            if(start<0)continue;
            range.setStart(node,start);
            range.setEnd(node,start+amount.length);
            if(new Set(Array.from(range.getClientRects(),rect=>rect.top)).size>1)return "split number: "+amount;
          }
          if(node.data.includes(number))count++;
        }
        return count;
      },[amount,limit]);
      assert.ok(typeof shown==="number" && shown>=8,"eight visible projections must fit the answer: "+shown);
    };
    await check(2);
    await drag(page,grip,unit,()=>check(3));
    await ready(surface);
    await check(3);
    for(const [box,n] of [[plus,4],[minus,3],[minus,2]]){
      await page.mouse.click(box.x+box.width/2,box.y+box.height/2);
      await ready(surface);
      await frames(page);
      await check(n);
    }
  }
};

exports.external=async page=>{
  const surface=root(page);
  const knob=surface.getByRole("slider").first();
  await knob.waitFor();
  await page.setViewportSize({width:390,height:910});
  await frames(page);
  assert.equal(await get(surface,"scene").count(),0);
  assert.equal(await get(surface,"mark-end-1").count(),0);
  const box=await knob.boundingBox();
  await page.mouse.click(box.x+box.width-1,box.y+box.height/2);
  await range(surface,1).filter({hasText:"-10–70 cm"}).waitFor();
  await compare(surface,paint.transitions[3],"cm");
};

exports.stream=async (page,field)=>{
  await page.getByText("Scene ready",{exact:true}).waitFor();
  await field.fill("CloseFirst");
  const start=performance.now();
  await field.press("Enter");
  const surface=root(page),handle=get(surface,"mark-end-1");
  const end=page.getByText("추가 설명이 도착했습니다.",{exact:true});
  await handle.waitFor();
  const visible=performance.now();
  await handle.press("End");
  await range(surface,1).filter({hasText:"-10–70 cm"}).waitFor();
  await ready(surface);
  const edited=performance.now();
  assert.ok(!await end.isVisible(),"the first edit must be possible before the rest of the answer arrives");
  const before=await handle.boundingBox();
  await end.waitFor();
  const finished=performance.now();
  await frames(page);
  assert.equal(await text(range(surface,1)),"-10–70 cm");
  assert.deepEqual(await handle.boundingBox(),before,"later prose must not move the handle");
  assert.equal(await get(surface,"scene").count(),1);
  await button(surface,"되돌리기").click();
  await range(surface,1).filter({hasText:"5–55 cm"}).waitFor();
  console.log("Closed block, first edit, continuation (ms):",[visible,edited,finished].map(t=>Math.round(t-start)));
};

exports.touch=async page=>{
  const surface=await open(page);
  await page.waitForTimeout(750);
  const cdp=await page.context().newCDPSession(page);
  const initial=await get(surface,"scene").boundingBox();
  const unit=(await get(surface,"ruler").boundingBox()).width/12;
  const left=await get(surface,"mark-start-1").boundingBox();
  const right=await get(surface,"mark-end-1").boundingBox();
  const y=left.y+left.height/2;
  assert.ok(left.x+4<32 && right.x+right.width-4>358);
  const uncovered=()=>surface.evaluate((el,y)=>el.contains(document.elementFromPoint(82,y)),y);
  async function swipe(x,y,dx,dy,expected){
    const send=(type,i)=>cdp.send("Input.dispatchTouchEvent",{type,
      touchPoints:type==="touchEnd"?[]:[{x:x+dx*i/9,y:y+dy*i/9,id:1}]});
    await send("touchStart",0);
    for(let i=1;i<=9;i++){await send("touchMove",i);await page.waitForTimeout(22);}
    if(expected)assert.equal(await text(range(surface,1)),expected);
    await send("touchEnd",9);
    await page.waitForTimeout(430);
    if(expected){
      assert.equal(await text(range(surface,1)),expected);
      assert.deepEqual(await get(surface,"scene").boundingBox(),initial);
      assert.ok(await uncovered(),"Paseo moved over the active grip");
      await ready(surface);
    }
  }
  await swipe(left.x+4,y,6*unit,-48,"6–12 초");
  await swipe(right.x+right.width-4,y,-4*unit,42,"6–8 초");
  // As in MobileDrag, prevent Chromium itself from cancelling the control
  // swipe horizontally. The two grip swipes above use unmodified styles.
  await get(surface,"marks").evaluate(el=>{el.style.touchAction="pan-y";});
  await swipe(left.x+4,left.y-12,175,0);
  await page.getByTestId("sidebar-project-workspace-list-scroll").filter({visible:true}).first().waitFor();
  assert.equal(await uncovered(),false);
};

exports.hold=async (page,field)=>{
  await page.getByText("Hold ready",{exact:true}).waitFor();
  await field.fill("MoreLines");
  await field.press("Enter");
  const surface=root(page),handle=get(surface,"mark-end-1");
  await handle.waitFor();
  await frames(page);
  const dx=(await get(surface,"ruler").boundingBox()).width/14;
  await drag(page,handle,dx,async()=>{
    assert.equal(await text(range(surface,1)),"-5–65 cm");
    const before=await handle.boundingBox();
    // The provider sends several paragraphs at 5.2 s. Stay pressed across completion.
    await page.waitForTimeout(5500);
    assert.deepEqual(await handle.boundingBox(),before,"incoming paragraphs moved a held handle");
  });
  await page.getByText("마지막 문단입니다.",{exact:true}).waitFor();
  await ready(surface);
  assert.equal(await text(range(surface,1)),"-5–65 cm");
};

exports.scroll=async page=>{
  const surface=await open(page);
  await page.waitForTimeout(750);
  const session=await page.context().newCDPSession(page);
  const grip=await get(surface,"mark-end-1").boundingBox();
  const unit=(await get(surface,"ruler").boundingBox()).width/140;
  async function swipe(x,y,dx,dy){
    const send=(type,i)=>session.send("Input.dispatchTouchEvent",{type,
      touchPoints:type==="touchEnd"?[]:[{x:x+dx*i/8,y:y+dy*i/8,id:1}]});
    await send("touchStart",0);
    for(let i=1;i<=8;i++){await send("touchMove",i);await page.waitForTimeout(24);}
    await send("touchEnd",8);
    await page.waitForTimeout(320);
  }
  const {x,y,width,height}=grip;
  assert.ok(y>70 && y<690);
  await swipe(x+width/2,y+height/2,unit*10,85);
  await ready(surface);
  assert.equal(await text(range(surface,1)),"-5–65 cm");
  const moved=await get(surface,"mark-end-1").boundingBox();
  near(moved.x,x+unit*10);
  near(moved.y,y);
  await swipe(x+width/2,y-12,0,95);
  const movedOutside=await get(surface,"mark-end-1").boundingBox();
  assert.ok(movedOutside.y>y+45,"a vertical gesture on the label should scroll the chat");
};

const surfaceId="scene-revision";
const axis=max=>'scale=Track("",0,'+max+',{unit:"초",marks:[{label:"효과음",from:"@a",to:"@b",drag:"both"}]})';
exports.original={operation:"create",surfaceId,title:"편집 기준",source:[
  '$cut={a:5,b:9}',axis(12),
  'root=Scene("녹음 편집",$cut,{a:[0,11],b:[1,12]},[scale,Metric("길이",["-","@b","@a"])],"apply")',
].join("\n")};
exports.axisChange={operation:"update",surfaceId,expectedRevision:2,source:axis(18)};
exports.revision=async(page,visit,field)=>{
  const release=Promise.withResolvers();
  await page.routeWebSocket(/^wss?:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?\//,ws=>{
    const server=ws.connectToServer();
    server.onMessage(async message=>{
      const data=message.toString();
      if(data.includes(surfaceId)){
        const payload=JSON.parse(data).message?.payload;
        const surface=payload?.event?.surface??payload?.output?.surface;
        if(surface?.surfaceId===surfaceId&&surface.revision===2)await release.promise;
      }
      ws.send(message);
    });
  });
  await visit(exports.original);
  const surface=root(page),move=get(surface,"mark-move-1");
  await move.press("ArrowRight");
  await range(surface,1).filter({hasText:"6–10 초"}).waitFor();
  const y=(await move.boundingBox()).y;
  let saving;
  try{
    await button(surface,"적용").click();
    await page.getByText("Saving",{exact:true}).waitFor();
    assert.equal(await move.getAttribute("tabindex"),"-1");
    assert.equal(await move.isDisabled(),true,"a pending save must expose the disabled drag control");
    saving=(await move.boundingBox()).y;
  }finally{release.resolve();}
  await button(surface,"실행 취소").waitFor();
  assert.equal(await move.isEnabled(),true);
  await get(surface,"mark-start-1").press("ArrowLeft");
  await range(surface,1).filter({hasText:"5–10 초"}).waitFor();
  // Only the child scale changes. The parent, values and binding are identical.
  await field.fill("ChangeAxis");
  await field.press("Enter");
  await surface.getByText("내용이 바뀌었습니다. 다시 선택하세요.",{exact:true}).waitFor();
  assert.equal(await button(surface,"적용").count(),0);
  await button(surface,"취소").click();
  assert.equal(await text(range(surface,1)),"6–10 초");
  assert.ok((await text(get(surface,"ruler"))).includes("18 초"));
  assert.equal(saving,y,"a saving indicator must not move the bars");
};
