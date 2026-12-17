const assert = require("node:assert/strict");

exports.source = `root=Table("인쇄 주문 검토",["검토 항목","작업 지침","판정"],[
  ["표지 색상 확인","최종 교정쇄와 비교","확인 완료"],
  ["본문 재단선과 여백 확인","재단 여백과 기준선 점검","확인 완료"],
  ["책등 두께 확인","종이 두께와 쪽수 대조","확인 완료"],
  ["발주 수량 확인","발주서와 견적 수량 비교","확인 완료"],
  ["포장 단위 확인","상자별 수량 확인","확인 완료 및 승인"],
  ["납품 일정 확인","배송 기한 재확인","검토 필요"]
])`;

exports.check = async (page, visit) => {
  const root = page.getByTestId("explore-table");
  const button = name => root.getByRole("button", {name, exact:typeof name === "string"});
  const text = name => root.getByText(name, {exact:true});
  const first = text("표지 색상 확인");
  await first.waitFor();
  await page.getByTestId("sidebar-settings").click();
  await page.getByTestId("settings-host-section-plugins").click();
  await page.getByTestId("plugin-row-interactive-ui").click();
  await page.getByTestId("plugin-settings-tab-appearance").click();
  const theme = page.getByRole("radio", {name:/^w99\./});
  await theme.click();
  await theme.and(page.getByRole("radio", {checked:true})).waitFor();
  await visit();
  await first.waitFor();

  const explore = button("탐색 ▾");
  const copy = button("작업 패널에 복사");
  for (const width of [360, 320]) {
    await page.emulateMedia({colorScheme:width === 320 ? "dark" : "light"});
    await page.setViewportSize({width, height:1000});
    await text("판정").first().waitFor();
    const title = text("인쇄 주문 검토");
    await title.evaluate(el => el.scrollIntoView({block:"center"}));
    const boxes = await Promise.all([title, text("6 / 6행"), explore, copy, first].map(item => item.boundingBox()));
    const [label, count, toggle, action, row] = boxes;
    for (const box of [count, toggle, action]) {
      assert.ok(Math.abs(box.y + box.height/2 - label.y - label.height/2) < 2, "One caption row");
    }
    assert.ok(toggle.height >= 32 && action.height >= 32 && action.x + action.width <= width);
    assert.ok(row.y > action.y + action.height && row.y - label.y < 48, "First card directly below the caption");
    assert.equal(await button(/^정렬:/).count(), 0);
  }

  const offset = async () => (await first.boundingBox()).y - (await root.boundingBox()).y;
  const closed = await offset();
  await explore.click();
  await root.getByRole("textbox", {name:"전체 열 검색"}).waitFor();
  const expanded = await offset() - closed;
  assert.ok(expanded > 0 && expanded <= 48, "Open Explore in one row, got " + expanded + "px");
  await button("정렬").click();
  await page.getByRole("button", {name:"판정 ↑", exact:true}).click();
  await button("접기 ▴").click();
  assert.equal(await button(/^정렬:/).count(), 0);
  assert.ok((await text("납품 일정 확인").boundingBox()).y < (await first.boundingBox()).y);
  await page.setViewportSize({width:1370, height:980});
  const headers = button(/^정렬:/);
  await button("정렬: 판정, 오름차순").waitFor();
  assert.deepEqual(await headers.allTextContents(), ["검토 항목","작업 지침","판정 ↑"]);
  await button("정렬: 판정, 오름차순").click();
  await button("정렬: 판정, 내림차순").waitFor();
  assert.deepEqual(await headers.allTextContents(), ["검토 항목","작업 지침","판정 ↓"]);
  assert.ok((await first.boundingBox()).y < (await text("납품 일정 확인").boundingBox()).y);
  await button("정렬: 판정, 내림차순").press("Enter");
  await button("정렬: 판정").waitFor();
  assert.deepEqual(await headers.allTextContents(), ["검토 항목","작업 지침","판정"]);
  await button("정렬: 작업 지침").click();
  await button("정렬: 작업 지침, 오름차순").waitFor();
  assert.deepEqual(await headers.allTextContents(), ["검토 항목","작업 지침 ↑","판정"]);
};
