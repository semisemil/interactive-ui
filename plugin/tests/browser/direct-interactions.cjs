const assert = require("node:assert/strict");

// Pass a Playwright page showing direct-interactions.openui in a Korean Paseo chat or pane.
// Use the default direct delivery setting. This scenario never submits.
module.exports = async function(page) {
  const tab = name => page.getByRole("tab", {name, exact:true}).click();
  const button = name => page.getByRole("button", {name, exact:typeof name === "string"});
  const text = name => page.getByText(name, {exact:typeof name === "string"}).filter({visible:true});
  const day = date => button(new RegExp("^" + date + "(?:,|$)"));
  const alone = async name => {
    await text(name).first().waitFor();
    await text(name).nth(1).waitFor({state:"hidden"});
  };

  await tab("윤일 보기");
  await day("2028-02-29").hover();
  for (const title of ["시안 공개", "활자 검토"]) await text(new RegExp(title)).nth(1).waitFor();
  await alone(/원고 마감/);
  await text("윤일 행사").hover();
  for (const title of ["시안 공개", "활자 검토"]) await alone(new RegExp(title));
  await day("2028-02-29").click();
  await text("윤일 행사").hover();
  await text("원고 마감").waitFor({state:"hidden"});
  for (const title of ["시안 공개", "활자 검토"]) await text(title).waitFor();
  await day("2028-02-29").click();
  await text("원고 마감").waitFor();

  await tab("일정 탐색");
  const proof = button(/2028-03-06.*교정지 검토/);
  const edit = button(/^(?:일정 |이벤트 )?(?:편집|수정)$|^Edit event$/);
  const eventDate = page.getByRole("textbox", {name:/일정 날짜|이벤트 날짜|Event date/});
  await proof.click();
  await edit.waitFor();
  assert.equal(await eventDate.isVisible(), false, "Selecting an event must not start editing it");
  await proof.click();
  await edit.waitFor({state:"hidden"});
  await proof.click();
  await day("2028-03-07").click();
  await proof.waitFor({state:"hidden"});
  await button(/2028-03-07.*초판 인쇄/).waitFor();
  await day("2028-03-07").click();
  await proof.click();
  await edit.click();
  assert.equal(await eventDate.inputValue(), "2028-03-06", "Browsing a different day must not move the selected event");

  await tab("수량 정렬");
  const orders = text(/^(가온|다솜|나래|라온)서점$/);
  const order = async expected => assert.deepEqual(await orders.allTextContents(), expected.map(name => name + "서점"));
  const original = ["가온","다솜","나래","라온"];
  await orders.first().waitFor();
  await order(original);
  for (const expected of [["다솜","라온","가온","나래"], ["나래","가온","다솜","라온"], original]) {
    await button(/주문 부수/).click();
    await order(expected);
  }

  await tab("재단 추이");
  await page.locator("iframe:visible").last().waitFor();
  const frame = await Promise.any(page.frames().map(async f => {
    await f.getByRole("button", {name:/본선.*재단기.*37/}).waitFor({timeout:5000});
    return f;
  }));
  const mark = frame.getByRole("button", {name:/본선.*재단기.*37/});
  await mark.hover();
  const tip = frame.getByRole("tooltip");
  const detail = await tip.innerText();
  for (const value of ["본선","재단기","37","ms"]) assert.ok(detail.includes(value), detail);
  await text("재단 시간").hover();
  await tip.waitFor({state:"hidden"});
  await text(/초기.*8\s*ms/).waitFor();
  await button(/다음 값/).click();
  await text(/본선.*37\s*ms/).waitFor();
  await button("이 항목에 질문").click();
  const question = await page.getByRole("textbox", {name:/선택한 항목에 대한 질문/}).inputValue();
  assert.match(question, /본선.*37\s*ms/);

  await tab("전달 설정 확인");
  const summary = button(/입력.*2개/).first();
  const submit = button("교정 결과 전달");
  const tabButton = page.getByRole("tab", {name:"전달 설정 확인"});
  const step = button(/견본 부수.*증가/);
  const calendar = button(/견본 출고일 달력 열기/);
  const controls = await Promise.all([summary, submit, tabButton, step, calendar].map(control => control.boundingBox()));
  for (const control of controls) {
    assert.ok(control && control.height >= 30 && control.height <= 36, "Single-line web controls should stay compact and clickable");
  }
  const [summaryBox, submitBox] = controls;
  const actionGap = submitBox.y - (summaryBox.y + summaryBox.height);
  assert.ok(actionGap >= 0 && actionGap <= 10, "Keep the summary and its action together");
  assert.equal(await text(/교정 완료\s*:/).count(), 0);
  await summary.click();
  await text(/교정 완료\s*:\s*(예|선택|체크|동의)/).waitFor();
  await text(/특급 배송\s*:\s*(아니요|아니오|미선택|해제|선택 안|체크 안)/).waitFor();
  await summary.click();
  await text(/교정 완료\s*:/).waitFor({state:"hidden"});
  const methods = button("전송 방식");
  await methods.nth(1).waitFor();
  assert.equal(await methods.count(), 2);
  async function checkPlacement() {
    const [action, picker] = await Promise.all([submit.boundingBox(), methods.first().boundingBox()]);
    assert.ok(picker.x >= action.x + action.width, "Delivery belongs to the right of the submit button");
    assert.ok(Math.abs(action.y + action.height/2 - picker.y - picker.height/2) < 3, "Keep a short action and its delivery option on one line");
  }
  await checkPlacement();
  const second = await methods.nth(1).innerText();
  assert.match(second, /바로 전송|직접 전송/);
  await methods.first().click();
  await text("채팅 입력창에 추가").click();
  assert.match(await methods.first().innerText(), /입력창/);
  assert.equal(await methods.nth(1).innerText(), second, "The other action must keep its configured destination");
  await checkPlacement();
};
