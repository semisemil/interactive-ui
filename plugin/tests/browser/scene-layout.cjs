const assert = require("node:assert/strict");

const caption = '["if",[">","@x",4],"권장량을 초과했습니다. 남은 재료를 확인한 다음 물을 조금 더 부어 주세요.","권장량 이내"]';
const scale = 'Track("",0,10,{marks:[{label:"배율",at:"@x",drag:"move"}]})';
const servings = label => 'Track("",0,8,{marks:[{label:"'+label+'",at:"@x",drag:"move"}]})';
exports.sources = {
  SceneWrap: '$s={x:4}\nScene("시료 조절",$s,{x:[0,10]},[Text('+caption+'),'+scale+'])',
  SceneTitle: '$s={x:4}\nScene("시료 조절",$s,{x:[0,10]},[Track('+caption+',0,10,{at:"@x"}),Drawing(10,5,[["handle","@x",2,"x","배율"]])])',
  SceneDecimal: '$s={x:2}\nScene("100mL 나누기",$s,{x:[1,8]},[Metric("한 잔",["/",100,"@x"],"mL"),Metric("잔 수","@x"),'+servings("잔 수")+'])',
  SceneQuota: '$s={x:2}\nScene("회당 예산과 지출",$s,{x:[1,8]},[Metric("회당 지출",["/",100,"@x"]),Metric("한도",["/",200,"@x"]),'+servings("횟수")+'])',
};

// Capture both targets before text wraps. Clicking a locator after the drag
// would follow the moving button and hide a layout regression.
exports.check = name => async page => {
  const drawing = name === "SceneTitle", quota = name === "SceneQuota";
  const decimal = quota || name === "SceneDecimal";
  const item = id => page.getByTestId("iui-"+id).filter({visible:true}).first();
  const grip = item(drawing ? "handle-1" : "mark-move-1");
  const label = {SceneWrap:"배율 위치", SceneTitle:"배율 X", SceneDecimal:"잔 수 위치", SceneQuota:"횟수 위치"}[name];
  const plus = page.getByRole("button",{name:label+" +1",exact:true}).first();
  const ready = page.getByRole("button",{name:"작업 패널에 복사",disabled:false}).first();
  const frames = () => page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
  const value = () => drawing ? grip.getAttribute("aria-valuenow") : item("mark-range-1").innerText();
  async function checkQuota(count) {
    const text = (await item("scene").innerText()).trim().split(/\s+/);
    for (const [label,total] of [["회당 지출",100],["한도",200]]) {
      const parts = label.split(" ");
      const matches = text.flatMap((_,i) => parts.every((part,j)=>text[i+j]===part) ? [text[i+parts.length]] : []);
      assert.deepEqual(matches,[String(total/count)],label+" at "+count);
    }
  }
  await grip.waitFor();
  await page.setViewportSize({width:decimal ? 320 : 350,height:980});
  await ready.waitFor();
  await frames();
  if (decimal) assert.equal(await value(),"2");
  if (quota) await checkQuota(2);
  const before = await grip.boundingBox(), step = await plus.boundingBox();
  const dx = (await item(drawing ? "drawing" : "ruler").boundingBox()).width / (decimal ? 8 : 10);
  const x = before.x+before.width/2, y = before.y+before.height/2;
  await page.mouse.move(x,y);
  await page.mouse.down();
  await page.mouse.move(x+dx,y,{steps:decimal ? 8 : 5});
  if (decimal) await item("mark-range-1").filter({hasText:/^3$/}).waitFor();
  else await page.getByText(/^권장량을 초과했습니다/).first().waitFor();
  await frames();
  assert.equal((await grip.boundingBox()).y,before.y);
  if (quota) await checkQuota(3);
  await page.mouse.up();
  await ready.waitFor();
  await frames();
  assert.equal((await plus.boundingBox()).y,step.y);
  await page.mouse.click(step.x+step.width/2,step.y+step.height/2);
  await frames();
  await ready.waitFor();
  assert.equal(await value(),decimal ? "4" : "6");
  if (quota) {
    await checkQuota(4);
    assert.equal((await grip.boundingBox()).y,before.y);
    assert.equal((await plus.boundingBox()).y,step.y);
  }
};
