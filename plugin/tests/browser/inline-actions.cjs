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
  await page.getByText("채팅 입력창에 추가", { exact: true }).click();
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
  await page.getByText("채팅 입력창에 추가", { exact: true }).click();
  await page.getByRole("textbox", { name: "메모" }).fill("출시");
  assert.equal(await button(page, /Save draft|초안 저장/).count(), 0);
  assert.match(await button(page, "전송 방식").innerText(), /입력창/);
  await button(page, "의견 확인").click();
  await page.getByText("입력창에 추가됨", { exact: true }).waitFor();
  assert.equal(await composer.inputValue(), "의견\n메모: 출시");
  await composer.fill("");
};

exports.checkTable = async page => {
  await page.getByRole("tab", { name: "판매표", exact: true }).click();
  const sort = button(page, /정렬: 합계/);
  const aboveHeader = async control => {
    const [tools, header] = await Promise.all([control.boundingBox(), sort.boundingBox()]);
    assert.ok(tools.y + tools.height <= header.y, "Exploration must stay above the table");
  };
  const explore = button(page, "데이터 탐색");
  await aboveHeader(explore);
  await explore.click();
  const close = button(page, "도구 접기");
  await aboveHeader(close);
  await close.click();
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
