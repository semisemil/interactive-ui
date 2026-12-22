const assert=require("node:assert/strict");
const button=(page,name)=>page.getByRole("button",{name,exact:true});
const frames=page=>page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(r)))));
const target=page=>page.getByRole("slider",{name:"로봇",exact:true});
const point=(page,x,y)=>target(page).and(page.locator('[aria-valuetext="X '+x+', Y '+y+'"]')).waitFor();
const bounds=page=>page.getByTestId("iui-drawing").boundingBox();

async function checkBox(page,x,y){
  await point(page,x,y);
  const b=await bounds(page),robot=await page.getByTestId("iui-shape-5").boundingBox();
  assert.ok(Math.abs((robot.x+robot.width/2-b.x)-b.width*x/300)<1);
  assert.ok(Math.abs((robot.y+robot.height/2-b.y)-b.height*y/160)<1);
  assert.ok(Math.abs(robot.width-40*b.width/300)<1);
}

exports.dock=async page=>{
  await point(page,80,50);
  await page.setViewportSize({width:320,height:960});
  await frames(page);
  await checkBox(page,80,50);
  const b=await bounds(page),handle=target(page);
  const move=async(x,y)=>page.mouse.move(b.x+b.width*x/300,b.y+b.height*y/160,{steps:5});
  await move(80,50);
  await page.mouse.down();
  await move(190,80);
  await checkBox(page,190,80);
  await page.getByText("완전히 들어왔습니다",{exact:true}).waitFor();
  await page.mouse.up();
  await button(page,"취소").click();
  await checkBox(page,80,50);
  await move(80,50);
  await page.mouse.down();
  await move(220,100);
  await page.mouse.up();
  await checkBox(page,220,100);
  await button(page,"조절할 축").click();
  await page.getByRole("button",{name:/^Y(?: 로봇 Y)?$/}).click();
  await button(page,"로봇 Y −10").waitFor();
  await handle.press("ArrowUp");
  await point(page,220,90);
  await button(page,"로봇 Y +10").click();
  await point(page,220,100);
  await button(page,"적용").click();
  await button(page,"되돌리기").waitFor();
  await button(page,"되돌리기").click();
  await checkBox(page,80,50);
  await page.setViewportSize({width:1420,height:1000});
  await frames(page);
  await checkBox(page,80,50);
  await target(page).press("ArrowRight");
  await checkBox(page,85,50);
  await button(page,"적용").click();
  await button(page,"되돌리기").waitFor();
  await button(page,"작업 패널에 복사").click();
  await target(page).nth(1).waitFor();
  assert.equal(await target(page).nth(1).getAttribute("aria-valuetext"),"X 85, Y 50");
};

exports.touch=async page=>{
  await point(page,80,50);
  await page.setViewportSize({width:390,height:920});
  await frames(page);
  const b=await bounds(page),cdp=await page.context().newCDPSession(page);
  for(let i=0;i<=10;i++){
    const x=b.x+b.width*(80+14*i)/300,y=b.y+b.height*(50+5*i)/160;
    await cdp.send("Input.dispatchTouchEvent",{type:i?"touchMove":"touchStart",touchPoints:[{x,y,id:1}]});
    await page.waitForTimeout(24);
  }
  await checkBox(page,220,100);
  await cdp.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
  await frames(page);
  await checkBox(page,220,100);
  assert.deepEqual(await bounds(page),b);
};
