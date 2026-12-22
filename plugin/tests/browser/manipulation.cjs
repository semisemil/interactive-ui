const assert = require("node:assert/strict");

const root = page => page.getByTestId("iui-light").filter({visible:true}).first();
const button = (surface,name) => surface.getByRole("button",{name,exact:true});
const shown = (surface,key) => surface.getByTestId("iui-"+key).filter({visible:true});
const frames = page => page.evaluate(() => new Promise(resolve =>
  requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(resolve)))));

async function open(page,label) {
  const surface=root(page);
  await surface.getByRole("tab",{name:label,exact:true}).click();
  await page.setViewportSize({width:350,height:900});
  await frames(page);
  return surface;
}

async function color(page) {
  const surface=await open(page,"색 혼합");
  const rail=surface.getByRole("slider").nth(1);
  const copy=button(surface,"작업 패널에 복사");
  for(const [width,height] of [[1420,793],[360,790]]){
    await page.setViewportSize({width,height});
    await frames(page);
    const box=await rail.boundingBox();
    const x=box.x+box.width*0.5, y=box.y+box.height/2;
    await page.mouse.move(x,y);
    await page.mouse.down();
    await surface.getByText("#FF80FF",{exact:true}).waitFor();
    await frames(page);
    const down=await rail.boundingBox();
    assert.equal(await copy.isDisabled(),true,"an in-progress drag is not a copyable value");
    const notice=await page.getByText(/편집을 마친 뒤 복사하세요/).count();
    await page.mouse.up();
    await frames(page);
    const up=await rail.boundingBox();
    console.log("Slider Y:",box.y,"->",down.y,"->",up.y);
    assert.deepEqual([down.y,up.y],[box.y,box.y],"pressing the slider must not move it");
    assert.equal(notice,0,"a valid drag needs no copy warning");
    assert.equal(await copy.isEnabled(),true);
    const px=Math.floor(box.width/4);
    await page.mouse.click(box.x+px,y);
    const green=Math.round(255*px/box.width).toString(16).toUpperCase().padStart(2,"0");
    await surface.getByText("#FF"+green+"FF",{exact:true}).waitFor();
  }
}

async function grid(page) {
  const surface=await open(page,"인쇄 영역");
  const rect=shown(surface,"window"),mark=shown(surface,"mark-3-5");
  const bounds=shown(surface,"window-bounds");
  const initial=await rect.boundingBox(), fixed=await mark.boundingBox();
  const cell=initial.width/4;
  const x=initial.x+cell*0.75, y=initial.y+cell*2.25;
  await page.mouse.move(x,y);
  await page.mouse.down();
  await page.mouse.move(x+cell,y-cell*2,{steps:6});
  await frames(page);
  assert.equal(await bounds.innerText(),"6–9열  1–3행","moving the rectangle updates both axes before release");
  assert.deepEqual(await mark.boundingBox(),fixed);
  assert.equal(await button(surface,"작업 패널에 복사").isDisabled(),true);
  await page.keyboard.press("Escape");
  await page.mouse.up();
  await frames(page);
  assert.deepEqual(await rect.boundingBox(),initial);
  assert.equal(await button(surface,"되돌리기").count(),0);
  await page.mouse.move(x,y);
  await page.mouse.down();
  await page.mouse.move(x+cell*8,y-cell*9,{steps:4});
  await page.mouse.up();
  await button(surface,"되돌리기").waitFor();
  assert.equal(await bounds.innerText(),"7–10열  1–3행");
  assert.equal((await rect.boundingBox()).width,initial.width);
  await button(surface,"되돌리기").click();
  await bounds.filter({hasText:"5–8열 3–5행"}).waitFor();
  await rect.press("ArrowRight");
  await bounds.filter({hasText:"6–9열 3–5행"}).waitFor();
  assert.equal(await shown(surface,"outside").innerText(),"제외 (5, 3)");
  await frames(page);
  await page.keyboard.press("ArrowUp");
  await bounds.filter({hasText:"6–9열 2–4행"}).waitFor();
  assert.deepEqual(await mark.boundingBox(),fixed);
}

async function intervals(page) {
  const surface=await open(page,"녹음 편집");
  const clip=shown(surface,"block-e");
  const initial=await clip.boundingBox(), unit=initial.width/4;
  const range=shown(surface,"endpoints-e");
  async function drag(part,steps,expected) {
    const box=await clip.boundingBox();
    const x=box.x+(part==="start"?4:part==="end"?box.width-4:box.width/2),y=box.y+box.height/2;
    await page.mouse.move(x,y);
    await page.mouse.down();
    await page.mouse.move(x+unit*steps,y,{steps:8});
    await frames(page);
    const shownRange=(await range.innerText()).replaceAll("\u00a0"," ");
    assert.ok(shownRange.endsWith(expected),part+": expected "+expected+" while dragging, got "+shownRange);
    await page.mouse.up();
    await frames(page);
    assert.equal((await clip.boundingBox()).y,initial.y,"editing must not push the lane under the pointer");
  }
  await drag("move",2,"7–11 초");
  assert.match(await shown(surface,"separation").innerText(),/공백 1/);
  await drag("start",-2,"5–11 초");
  assert.match(await shown(surface,"separation").innerText(),/겹침 1/);
  await drag("end",-1,"5–10 초");
  assert.equal(await button(surface,"작업 패널에 복사").isDisabled(),true);
  await button(surface,"취소").click();
  assert.deepEqual(await clip.boundingBox(),initial);
  await drag("move",1,"6–10 초");
  assert.match(await shown(surface,"separation").innerText(),/맞닿음/);
  await button(surface,"적용").click();
  await button(surface,"되돌리기").click();
  await range.filter({hasText:"5–9 초"}).waitFor();
  assert.deepEqual(await clip.boundingBox(),initial);

  await drag("move",-7,"0–4 초");
  await drag("end",-4,"0–1 초");
  const start=shown(surface,"start-e"),end=shown(surface,"end-e");
  for(const handle of [start,clip,end]){
    const hit=await handle.boundingBox();
    assert.ok(hit&&hit.width>=24,"a one-step clip at the boundary still needs all three hit areas");
  }
  await end.press("ArrowRight");
  await range.filter({hasText:"0–2 초"}).waitFor();
  await start.press("ArrowRight");
  await range.filter({hasText:"1–2 초"}).waitFor();
  await clip.press("Escape");
  assert.equal(await button(surface,"작업 패널에 복사").isEnabled(),true);

  // Editing a second lane must not silently discard the first change.
  await clip.press("ArrowRight");
  await shown(surface,"end-v").press("ArrowLeft");
  await range.filter({hasText:"6–10 초"}).waitFor();
  await button(surface,"적용").click();
  await shown(surface,"endpoints-v").filter({hasText:"2–5 초"}).waitFor();
  await button(surface,"되돌리기").click();
  await range.filter({hasText:"5–9 초"}).waitFor();
  await shown(surface,"endpoints-v").filter({hasText:"2–6 초"}).waitFor();
}

async function mobile(page) {
  const lane=shown(root(page),"intervals");
  await lane.waitFor();
  await page.setViewportSize({width:390,height:860});
  // Wait for Paseo to switch from the docked sidebar to the phone gestures.
  await page.waitForTimeout(750);
  const cdp=await page.context().newCDPSession(page);
  const handle=await shown(lane,"start-a").boundingBox();
  // This address is shared by the start grip and Paseo's left-edge gesture.
  const x=handle.x+4, y=handle.y+handle.height/2;
  assert.ok(x<32 && y>0 && y<860);
  const uncovered=()=>lane.evaluate((el,y)=>el.contains(document.elementFromPoint(82,y)),y);
  assert.ok(await uncovered());
  async function swipe(startX,startY,dx,label) {
    const send=(type,i)=>cdp.send("Input.dispatchTouchEvent",{type,
      touchPoints:type==="touchEnd"?[]:[{x:startX+dx*i,y:startY,id:1}]});
    await send("touchStart",0);
    for(let i=1;i<=9;i++){
      await send("touchMove",i);
      await page.waitForTimeout(20);
    }
    if(label==="Start")await shown(lane,"endpoints-a").filter({hasText:"6–7 초"}).waitFor();
    if(label==="End")await shown(lane,"endpoints-b").filter({hasText:"5–6 초"}).waitFor();
    await send("touchEnd",9);
    await page.waitForTimeout(450);
    const visible=await uncovered();
    console.log(label,"chat uncovered after swipe:",visible);
    assert.equal(visible,label!=="Outside",label==="Outside"?"Paseo lost its edge swipe outside the grip":"Paseo opened over the active grip");
  }
  await swipe(x,y,19,"Start");
  await shown(lane,"endpoints-a").filter({hasText:"6–7 초"}).waitFor();
  const right=await shown(lane,"end-b").boundingBox();
  await swipe(right.x+right.width-4,right.y+right.height/2,-19,"End");
  await shown(lane,"endpoints-b").filter({hasText:"5–6 초"}).waitFor();
  // Control: keep Chromium itself from cancelling the horizontal gesture on
  // the adjacent label, so the same edge swipe reaches the real Paseo drawer.
  await lane.evaluate(el=>{el.style.touchAction="pan-y";});
  await swipe(x,handle.y-20,19,"Outside");
  await page.getByTestId("sidebar-project-workspace-list-scroll").filter({visible:true}).first().waitFor();
}

module.exports={color,grid,intervals,mobile};
