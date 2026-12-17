const assert = require("node:assert/strict");

// Render this message in a fresh Korean Paseo chat with the default direct destination.
exports.message = [
  "```openui-lang",
  '$quantity = 1',
  'quantity = NumberInput("골드 수량",$quantity)',
  'confirm = Button("수량 확인",["quantity"])',
  'numbers = Column([quantity,confirm])',
  'sales = Table("월별 매출",["월","Steam","모바일","합계"],[["07월",180,90,270],["08월",240,130,370],["09월",320,180,500],["10월",390,230,620]])',
  '$answers = {}',
  'form = InputForm("의견",[{id:"note",label:"메모",type:"text",required:true}],$answers,"의견 확인")',
  'alias = NumberInput("연결 수량",$quantity)',
  'root = Tabs("달빛상점",["숫자 점검","판매표","의견","연결"],[numbers,sales,form,alias])',
  "```",
].join("\n");

const button = (page, name) => page.getByRole("button", { name, exact: typeof name === "string" });

exports.checkQuantity = async page => {
  await page.getByRole("tab", { name: "숫자 점검", exact: true }).click();
  const field = page.getByRole("textbox", { name: "골드 수량", exact: true });
  const submit = button(page, "수량 확인");
  const picker = button(page, "전송 방식");
  const composer = page.locator("textarea[aria-label^='에이전트에게 메시지']:visible").last();
  assert.equal(await composer.inputValue(), "");
  await picker.click();
  await page.getByRole("option", { name: "채팅 입력창에 추가", exact: true }).click();
  await field.fill("9007199254740993");
  assert.equal(await field.inputValue(), "9007199254740993");
  assert.ok(await submit.isDisabled());
  await field.fill("125");
  // click() alone waits for actionability and would miss a disabled debounce interval.
  assert.ok(await submit.isEnabled(), "A corrected value must be ready without waiting for a save");
  assert.match(await picker.innerText(), /입력창/);
  await submit.click();
  await page.getByText("입력창에 추가됨", { exact: true }).waitFor();
  assert.equal(await composer.inputValue(), "수량 확인\n골드 수량: 125");
  await composer.fill("");
  await page.getByRole("tab", { name: "연결", exact: true }).click();
  const alias = page.getByRole("textbox", { name: "연결 수량" });
  assert.equal(await alias.inputValue(), "125");
  await alias.fill("126");
  await page.getByRole("tab", { name: "숫자 점검", exact: true }).click();
  assert.equal(await field.inputValue(), "126");
  assert.ok(await submit.isEnabled());
  await page.getByRole("tab", { name: "의견", exact: true }).click();
  await button(page, "전송 방식").click();
  await page.getByRole("option", { name: "채팅 입력창에 추가", exact: true }).click();
  await page.getByRole("textbox", { name: "메모" }).fill("출시");
  assert.equal(await button(page, /Save draft|초안 저장/).count(), 0);
  assert.match(await button(page, "전송 방식").innerText(), /입력창/);
  await button(page, "의견 확인").click();
  await page.getByText("입력창에 추가됨", { exact: true }).waitFor();
  assert.equal(await composer.inputValue(), "의견\n메모: 출시");
  await composer.fill("");
};

exports.checkToolbar = async page => {
  const root = page.getByTestId("explore-table").filter({ hasText: "월별 매출", visible: true });
  const explore = root.getByRole("button", { name: "탐색 ▾", exact: true });
  const close = root.getByRole("button", { name: "접기 ▴", exact: true });
  const header = root.getByRole("button", { name: /정렬: 월/ });
  const original = await root.evaluate(el => el.style.width);
  try {
    for (const width of [800, 360]) {
      await root.evaluate((el, w) => { el.style.width = w + "px"; }, width);
      await root.scrollIntoViewIfNeeded();
      const offset = async () => (await header.boundingBox()).y - (await root.boundingBox()).y;
      const before = await offset();
      assert.equal(await explore.getAttribute("aria-expanded"), "false");
      await explore.click();
      assert.equal(await close.getAttribute("aria-expanded"), "true");
      assert.doesNotMatch(await close.innerText(), /✓/);
      const search = await root.getByRole("textbox", { name: "전체 열 검색" }).boundingBox();
      const picker = await root.getByRole("button", { name: "필터 열", exact: true }).boundingBox();
      assert.ok(Math.abs(picker.y + picker.height / 2 - search.y - search.height / 2) < 2);
      assert.ok(await root.evaluate(el => el.scrollWidth <= el.clientWidth));
      const delta = await offset() - before;
      console.log(`ExploreTable ${width}px: +${delta}px`);
      assert.ok(delta > 0 && delta <= 48);
      await root.getByRole("button", { name: "필터 열", exact: true }).click();
      // Paseo mounts the picker outside the table in a portal.
      const columnSearch = page.getByRole("dialog").getByRole("combobox");
      await columnSearch.fill("Steam");
      await page.getByRole("option", { name: "Steam", exact: true }).waitFor();
      await columnSearch.press("Enter");
      const steam = root.getByRole("textbox", { name: "필터: Steam", exact: true });
      const query = root.getByRole("textbox", { name: "전체 열 검색", exact: true });
      const value = await steam.boundingBox();
      const selected = await root.getByRole("button", { name: "필터 열", exact: true }).boundingBox();
      const current = await query.boundingBox();
      assert.ok(Math.abs(selected.y + selected.height / 2 - value.y - value.height / 2) < 2);
      assert.ok(width === 360 ? current.y + current.height <= value.y : Math.abs(current.y - value.y) < 2);
      assert.ok(await offset() - before <= (width === 360 ? 88 : 48));
      await steam.fill("240");
      await query.fill("월");
      await root.getByText("1 / 4행", { exact: true }).waitFor();
      await close.click();
      assert.equal(await explore.getAttribute("aria-expanded"), "false");
      assert.ok(await steam.isHidden());
      assert.ok(await root.getByText("08월", { exact: true }).isVisible());
      assert.ok(await root.getByText("07월", { exact: true }).isHidden());
      await explore.click();
      assert.equal(await steam.inputValue(), "240");
      assert.equal(await query.inputValue(), "월");
      await root.getByRole("button", { name: "필터 초기화", exact: true }).click();
      await root.getByText("4 / 4행", { exact: true }).waitFor();
      await close.click();
    }
  } finally {
    await root.evaluate((el, w) => { el.style.width = w; }, original);
  }
};

exports.checkTable = async page => {
  await page.getByRole("tab", { name: "판매표", exact: true }).click();
  await exports.checkToolbar(page);
  const sort = button(page, /정렬: 합계/);
  await sort.click();
  await sort.click();
  const cell = month => page.getByText(month, { exact: true }).filter({ visible: true });
  assert.ok((await cell("10월").boundingBox()).y < (await cell("08월").boundingBox()).y);
  await cell("08월").click();
  assert.equal(await page.getByText("행 상세", { exact: true }).count(), 0);
  const mobile = button(page, /^(?!정렬:).*모바일/);
  assert.equal(await mobile.count(), 0, "Column choices only belong to the question editor");
  await button(page, /질문/).click();
  await mobile.click();
  const question = await page.getByRole("textbox", { name: "선택한 항목에 대한 질문" }).inputValue();
  assert.match(question, /08월/);
  assert.match(question, /모바일.*130/);
};
