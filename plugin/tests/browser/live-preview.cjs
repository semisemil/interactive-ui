const assert = require("node:assert/strict");

exports.compact = 'root=Tabs("조정",["주문","비용","카드"],[Calculator("합계",3,12,"원"),CacheCost("캐시 비용",1000,40,5,1,"원"),CardPreview("샘플 화면","모바일 화면에서도 설정을 직접 조정하세요.","카드 설정 전달")])';
exports.compactExpected = "카드 설정 전달\n안쪽 여백 (px): 17\n모서리 반경 (px): 12\n간격 (px): 8\n글자 크기 (px): 14\n폭 (px): 320\n그림자: Strong";
exports.checkCompact = async page => {
  const role = (kind, name) => page.getByRole(kind, {name, exact:true});
  const text = name => page.getByText(name, {exact:true}).filter({visible:true});
  await text("36").waitFor();
  await role("textbox","수량").fill("4");
  await text("48").waitFor();
  await role("textbox","단가").fill("13");
  await text("52").waitFor();
  await role("tab","비용").click();
  await text("3400 원").waitFor();
  await text("예상 절감액 1600 원").waitFor();
  await role("button","캐시 적중률 (%) 1 증가").click();
  await text("3360 원").waitFor();
  await role("tab","주문").click();
  await text("52").waitFor();
  await role("tab","카드").click();
  await page.setViewportSize({width:390,height:960});
  await role("button","안쪽 여백 (px) 1 증가").click();
  await role("radio","그림자: Strong").click();
  for (const item of [text("모바일 화면에서도 설정을 직접 조정하세요."),role("slider","글자 크기 (px)"),
      role("radio","그림자: Strong"),role("button","카드 설정 전달")]) {
    await item.scrollIntoViewIfNeeded();
    const rect = await item.boundingBox();
    assert.ok(rect.x >= -1 && rect.x+rect.width <= 391 && rect.width > 0,JSON.stringify(rect));
  }
  await role("button","카드 설정 전달").click();
  await text("카드 설정 수신 확인").waitFor();
};

exports.message = [
  "```openui-lang",
  '$padding=16', '$radius=8', '$gap=8', '$font=16', '$width=360', '$shadow="None"',
  '$requests=1000', '$hit=25',
  'padding=Slider("안쪽 여백",$padding,0,40,4)',
  'radius=Slider("모서리",$radius,0,32,4)',
  'gap=Slider("문단 간격",$gap,0,32,4)',
  'font=Slider("글자 크기",$font,12,24,2)',
  'width=Slider("카드 너비",$width,240,600,40)',
  'shadow=Select("그림자",["None","Soft","Medium","Strong"],$shadow)',
  'preview=CardPreview("실시간 카드","카드 본문입니다.",["padding","radius","gap","font","width","shadow"])',
  'requests=Slider("요청 수",$requests,0,2000,500)',
  'hit=Slider("캐시 적중률",$hit,0,100,25)',
  // Prices are per request, not per million tokens or percentages.
  'cost=CacheCost("캐시 비용","requests","hit",0.02,0.005,"USD")',
  'send=Button("현재 설정 검토",["padding","radius","gap","font","width","shadow","requests","hit"])',
  'root=Column([padding,radius,gap,font,width,shadow,preview,requests,hit,cost,send])',
  "```",
].join("\n");

exports.expected = "현재 설정 검토\n안쪽 여백: 20\n모서리: 8\n문단 간격: 8\n글자 크기: 16\n카드 너비: 360\n그림자: Soft\n요청 수: 1000\n캐시 적중률: 50";
exports.send = async page => {
  const button = name => page.getByRole("button",{name,exact:true});
  await button("안쪽 여백 4 증가").click();
  await page.getByRole("radio",{name:"그림자: Soft",exact:true}).click();
  await button("캐시 적중률 25 증가").click();
  await page.getByText("12.5 USD",{exact:true}).waitFor();
  await button("현재 설정 검토").click();
  await page.getByText("설정 수신 확인",{exact:true}).waitFor();
};

exports.check = async page => {
  const button = name => page.getByRole("button", {name, exact:true});
  const composer = page.locator("textarea[aria-label^='에이전트에게 메시지']:visible").last();
  const title = page.getByText("실시간 카드", {exact:true});
  const body = page.getByText("카드 본문입니다.", {exact:true});
  await body.waitFor();
  assert.equal(await composer.inputValue(), "");

  async function geometry() {
    return body.evaluate(el => {
      // Find the actual preview from its content, not a test-only implementation ID.
      let card = el.parentElement;
      while (card && !Array.from(card.querySelectorAll("*")).some(child => child.textContent === "실시간 카드")) card = card.parentElement;
      if (!card) throw Error("Card title and body must share a preview container");
      const style = getComputedStyle(card), textStyle = getComputedStyle(el), rect = card.getBoundingClientRect();
      const heading = Array.from(card.querySelectorAll("*")).find(child => child.textContent === "실시간 카드");
      const headingRect = heading.getBoundingClientRect(), bodyRect = el.getBoundingClientRect();
      return {
        padding:Number.parseFloat(style.paddingLeft), radius:Number.parseFloat(style.borderTopLeftRadius),
        gap:bodyRect.top-headingRect.bottom, font:Number.parseFloat(textStyle.fontSize),
        width:rect.width, left:rect.left, right:rect.right, shadow:style.boxShadow,
        overflow:card.scrollWidth-card.clientWidth,
      };
    });
  }
  async function checkGeometry(expected) {
    const actual = await geometry();
    for (const [name, value] of Object.entries(expected)) {
      assert.ok(Math.abs(actual[name]-value) <= 1, `${name}: expected ${value}px, got ${actual[name]}px`);
    }
    return actual;
  }
  async function cost(total, saving) {
    // Require the displayed unit. The fixture has no other USD amounts.
    for (const amount of [total, saving]) {
      const number = String(amount).replace(".", "\\.") + (Number.isInteger(amount) ? "(?:\\.0{1,2})?" : "0?");
      await page.getByText(new RegExp(`(?:^|[^\\d.])(?:USD\\s*${number}(?![\\d.])|${number}\\s*USD)(?:$|[^A-Z])`)).filter({visible:true}).first().waitFor();
    }
  }

  await title.waitFor();
  const initial = await checkGeometry({padding:16,radius:8,gap:8,font:16,width:360});
  await cost(16.25,3.75);
  const track = page.getByRole("slider",{name:"캐시 적중률",exact:true});
  await track.scrollIntoViewIfNeeded();
  const {x,y,width,height} = await track.boundingBox();
  await page.mouse.move(x+width*0.25,y+height/2);
  await page.mouse.down();
  await page.mouse.move(x+width*0.75,y+height/2,{steps:6});
  await cost(8.75,11.25);
  assert.ok(await button("현재 설정 검토").isDisabled());
  await page.mouse.move(x+width*0.25,y+height/2);
  await page.mouse.up();
  await cost(16.25,3.75);
  for (const [label, step] of [["안쪽 여백",4],["모서리",4],["문단 간격",4],["글자 크기",2],["카드 너비",40]]) {
    await button(`${label} ${step} 증가`).click();
  }
  await page.getByRole("radio", {name:"그림자: Medium",exact:true}).click();
  const changed = await checkGeometry({padding:20,radius:12,gap:12,font:18,width:400});
  assert.notEqual(changed.shadow, initial.shadow, "Changing the shadow must change the preview");
  assert.notEqual(changed.shadow, "none");
  await button("요청 수 500 증가").click();
  await button("캐시 적중률 25 증가").click();
  await cost(18.75,11.25);
  await button("캐시 적중률 25 증가").click();
  await button("캐시 적중률 25 증가").click();
  await cost(7.5,22.5);
  for (let i=0;i<4;i++) await button("캐시 적중률 25 감소").click();
  await cost(30,0);
  for (let i=0;i<2;i++) await button("캐시 적중률 25 증가").click();
  await cost(18.75,11.25);
  assert.equal(await composer.inputValue(), "", "Local edits must not send settings to the AI");

  await page.setViewportSize({width:390,height:980});
  await body.scrollIntoViewIfNeeded();
  const narrow = await geometry();
  assert.ok(narrow.width <= 400 && narrow.left >= 0 && narrow.right <= 391, JSON.stringify(narrow));
  assert.ok(narrow.overflow <= 1, "The narrow preview must not overflow its container");
  await cost(18.75,11.25);

  await composer.fill("기존 질문");
  await button("전송 방식").click();
  await button("채팅 입력창에 추가").click();
  await button("현재 설정 검토").click();
  await page.getByText("입력창에 추가됨", {exact:true}).waitFor();
  const message = await composer.inputValue();
  assert.ok(message.startsWith("기존 질문"));
  assert.ok(message.includes("현재 설정 검토"));
  for (const line of ["안쪽 여백: 20","모서리: 12","문단 간격: 12","글자 크기: 18","카드 너비: 400","그림자: Medium","요청 수: 1500","캐시 적중률: 50"]) {
    assert.ok(message.split("\n").includes(line), `Missing selected setting ${line}: ${message}`);
  }
};
