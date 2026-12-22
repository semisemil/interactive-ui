const assert = require("node:assert/strict");

exports.boss = `$atk=71
$def=10
$rate=2
hit=["max",1,["-",$atk,$def]]
dps=["*",hit,$rate]
a=Slider("공격력",$atk,0,100)
b=Slider("보스 방어력",$def,0,100)
c=Slider("초당 공격 횟수",$rate,1,5)
d=Metric("1회 피해량",hit)
e=Metric("DPS",dps)
f=Metric("예상 처치 시간",["round",["/",400,dps],2],"초")
g=Chart("시간에 따른 보스 잔여 체력",["시작","1초","2초","3초","4초","5초"],[400,["max",0,["-",400,dps]],["max",0,["-",400,["*",dps,2]]],["max",0,["-",400,["*",dps,3]]],["max",0,["-",400,["*",dps,4]]],["max",0,["-",400,["*",dps,5]]]],"HP")
Column([Text("**보스 HP 400**  /  최소 피해량 1  /  연속 DPS 기준"),a,b,c,Row([d,e,f]),g])`;

exports.shipping = `$n=6
goods=["*",$n,4]
shipping=["if",[">=",goods,20],0,3]
total=["+",goods,shipping]
Column([Text("개당 **4달러** / 20달러 이상 무료배송"),Slider("구매 수량",$n,1,10),Row([Metric("상품 금액",goods,"USD"),Metric("배송비",shipping,"USD"),Metric("최종 결제",total,"USD")]),Metric("무료배송까지 남은 금액",["max",0,["-",20,goods]],"USD")])`;

exports.prices = `$price=150000.01
price=Slider("단가 (Price per item, including tax)",$price,150000,150000.02,0.01)
Card("조정할 값",[price,Metric("단가",["*",$price,1],"USD"),Metric("총 결제액",["*",$price,6],"USD"),Metric("배송비",0,"USD")])`;

const sameLine = (a,b) => a.y < b.y + b.height && b.y < a.y + a.height;
const text = (root,name) => root.getByText(name, {exact:true});

async function checkLayout(page, visit, {theme, slider, labels, amounts, unit, caption}) {
  const action = page.getByRole("button", {name: slider});
  await action.waitFor();
  if (theme) {
    await page.emulateMedia({colorScheme:"dark"});
    for (const item of ["sidebar-settings","settings-host-section-plugins","plugin-row-interactive-ui","plugin-settings-tab-appearance"])
      await page.getByTestId(item).click();
    const radio = page.getByRole("radio", {name:new RegExp("^" + theme + "[.]")});
    await radio.click();
    await radio.and(page.getByRole("radio", {checked:true})).waitFor();
    await visit();
  }
  const root = page.getByTestId(theme ? "iui-dark" : "iui-light").filter({has:action});
  const tracks = root.locator("[aria-valuenow]");
  await action.waitFor();
  for (const width of [1420,390,320]) {
    await page.setViewportSize({width, height:1000});
    // Wait for React Native's measured rows, not just the browser viewport.
    await root.evaluate(el => new Promise(resolve => {
      let previous, stable = 0;
      function frame() {
        const key = [el.offsetWidth,el.offsetHeight,el.getBoundingClientRect().y].join();
        stable = previous === key ? stable+1 : 0;
        previous = key;
        if (stable >= 5) resolve();
        else requestAnimationFrame(frame);
      }
      frame();
    }));
    const bounds = await root.boundingBox();
    if (caption) {
      const title = root.getByText(caption, {exact:true});
      const copy = root.getByRole("button", {name:"작업 패널에 복사"});
      assert.equal(await title.evaluate(xpWindow),true,"The title needs an XP frame around the controls");
      const target = await copy.boundingBox();
      assert.ok(target.width >= 32 && target.height >= 32 && sameLine(target,await title.boundingBox()));
      if (width === 390) assert.ok((await title.boundingBox()).height < 32, "Keep the short caption on one line");
    }
    const bar = await tracks.first().boundingBox(), button = await action.boundingBox();
    const titles = await Promise.all(labels.map(name => text(root,name).boundingBox()));
    if (width > 500) {
      const label = await tracks.first().getAttribute("aria-label");
      assert.ok(sameLine(bar,button) && sameLine(bar,await text(root,label).boundingBox()), "Label, track and buttons in one row");
      assert.equal(new Set(titles.map(item=>item.y)).size, 1, "No orphan result");
      if (bounds.width >= 800 && theme) {
        const budget = unit === "초" ? 480 : 150;
        assert.ok(bounds.height <= budget, theme + " layout grew to " + bounds.height + "px");
      }
    } else if (labels.length === 4) {
      assert.equal(titles[0].y,titles[1].y);
      assert.equal(titles[2].y,titles[3].y);
      assert.ok(titles[0].y < titles[2].y);
    }
    assert.ok(bar.width >= 90 && button.width >= 32 && button.height >= 32);
    if (unit === "초") {
      const rails = await Promise.all((await tracks.all()).map(node=>node.boundingBox()));
      assert.equal(new Set(rails.map(item=>item.x)).size,1);
      assert.equal(new Set(rails.map(item=>item.width)).size,1);
      assert.ok(rails[2].y - rails[0].y <= (width > 500 ? 88 : 150));
      assert.ok(sameLine(await text(root,"시간에 따른 보스 잔여 체력").boundingBox(),await text(root,"이 항목에 질문").boundingBox()));
      const lastBar = root.locator('[aria-label^="5초:"]');
      assert.ok((await lastBar.boundingBox()).y - (await text(root,"시작").boundingBox()).y < 155);
    }
    for (const [i,amount] of amounts.entries()) {
      const value = amounts.length === 1 ? text(root,amount).last() : text(root,amount).nth(amounts.slice(0,i).filter(item=>item === amount).length);
      const number = await value.boundingBox();
      const suffix = await text(root,unit).nth(i).boundingBox();
      assert.ok(sameLine(number,suffix) && suffix.x >= number.x + number.width - 1, amount + unit);
      assert.ok(suffix.x + suffix.width <= bounds.x + bounds.width + 1);
      assert.ok(await value.evaluate(el=>el.scrollWidth <= el.clientWidth + 1 && el.clientHeight < 40), "Unbroken " + amount);
    }
  }
  await action.click();
  return root;
}

exports.checkBoss = async (page,visit) => {
  const root = await checkLayout(page,visit,{theme:"Glass",slider:"공격력 1 증가",labels:["1회 피해량","DPS","예상 처치 시간"],amounts:["3.28"],unit:"초"});
  await text(root,"3.23").waitFor();
  await text(root,"이 항목에 질문").click();
  await root.getByRole("button",{name:"1초: 276 HP"}).click();
  const editor = root.getByRole("textbox", {name:"선택한 항목에 대한 질문"});
  assert.match(await editor.inputValue(), /1초: 276 HP/);
  await text(root,"질문 접기").click();
  await editor.waitFor({state:"hidden"});
};

exports.checkShipping = async (page,visit) => {
  const root = await checkLayout(page,visit,{theme:"XP",slider:"구매 수량 1 감소",labels:["상품 금액","배송비","최종 결제","무료배송까지 남은 금액"],amounts:["24","0","24","0"],unit:"USD",caption:"개당 4달러 / 20달러 이상 무료배송"});
  await root.getByRole("button",{name:"구매 수량 1 감소"}).click();
  await text(root,"19").waitFor();
};

exports.checkWindow = async (page,visit) => {
  const caption = "보스 HP 400 / 최소 피해량 1 / 연속 DPS 기준";
  const root = await checkLayout(page,visit,{theme:"XP",slider:"공격력 1 증가",labels:["1회 피해량","DPS","예상 처치 시간"],amounts:["5"],unit:"초",caption});
  await text(root,"82").waitFor();
  await page.setViewportSize({width:1420,height:1000});
  await root.getByRole("button",{name:"작업 패널에 복사"}).click();
  await page.getByText(caption,{exact:true}).nth(1).waitFor();
  const titles = await page.getByText(caption,{exact:true}).all();
  assert.deepEqual(await Promise.all(titles.map(title=>title.evaluate(xpWindow))),[true,true]);
  assert.equal(await page.getByRole("button",{name:"작업 패널에 복사"}).count(),1);
};

function xpWindow(el) {
  const root = el.closest('[data-testid="iui-dark"]');
  for (let bar = el.parentElement; bar && bar !== root; bar = bar.parentElement) {
    const style = getComputedStyle(bar);
    if (style.backgroundColor !== "rgb(1, 72, 128)" || !style.backgroundImage.includes("linear-gradient")) continue;
    if (root.querySelector('[aria-label="작업 패널에 복사"]') && !bar.querySelector('[aria-label="작업 패널에 복사"]')) return false;
    for (let frame = bar.parentElement; frame && frame !== root; frame = frame.parentElement) {
      if (frame.querySelector('[aria-valuenow]') && parseFloat(getComputedStyle(frame).borderTopWidth) >= 2) return true;
    }
  }
  return false;
}

exports.checkPrices = async (page,visit) => {
  const root = await checkLayout(page,visit,{slider:/단가 .* 0\.01 증가/,labels:["단가","총 결제액","배송비"],amounts:["150,000.01","900,000.06","0"],unit:"USD"});
  await text(root,"900,000.12").waitFor();
};
