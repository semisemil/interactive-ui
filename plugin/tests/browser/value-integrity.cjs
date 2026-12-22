const assert = require("node:assert/strict");

// For an isolated Korean Paseo web session. open(command) navigates to a new
// pane after registering the socket route. update(command) patches it in place.
// Use a fresh pane for each check. No test sends an agent message.
const surfaceId = "value-check";
const create = source => ({ operation: "create", surfaceId, title: "입력 검증", source });
const button = (page, name) => page.getByRole("button", { name, exact: true });
const input = (page, name) => page.getByRole("textbox", { name, exact: true });
const text = (page, name) => page.getByText(name, { exact: true }).filter({ visible: true });

exports.quantity = create('$n = 0\nnum = NumberInput("수량",$n)\nroot = Column([num,Button("수량 확인",["num"])])');
exports.checkQuantity = async (page, open) => {
  await open(exports.quantity);
  const field = input(page, "수량"), submit = button(page, "수량 확인");
  for (const draft of ["9007199254740993", "1e-324"]) {
    await field.fill(draft);
    await text(page, /정확히 표현할 수 없습니다/).waitFor();
    assert.equal(await field.inputValue(), draft);
    assert.ok(await submit.isDisabled());
  }
  await field.fill("-1.2500e-2");
  await submit.click({ trial: true });
  await button(page, /전달할 입력/).click();
  await text(page, "수량: -0.0125").waitFor();
};

exports.draft = create('$note = "A"\nnote = TextInput("메모",$note)\nroot = Column([note,Button("확인",["note"])])');
exports.checkDraft = async (page, open) => {
  // The input can mount from the timeline cache before the pane's initial snapshot.
  // Hold only the two deliveries of edit B, never the snapshot that enables saving.
  const changed = Promise.withResolvers(), reply = Promise.withResolvers();
  const eventHeld = Promise.withResolvers(), replyHeld = Promise.withResolvers();
  await page.routeWebSocket(/^wss?:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?\//, ws => {
    const server = ws.connectToServer();
    server.onMessage(async message => {
      const data = message.toString();
      if (data.includes(surfaceId)) {
        const {type, payload} = JSON.parse(data).message ?? {};
        const surface = payload?.event?.surface ?? payload?.output?.surface;
        if (surface?.surfaceId === surfaceId && surface.revision === 2) {
          if (type === "plugin.rpc.event") { eventHeld.resolve(); await changed.promise; }
          if (type === "plugin.rpc.invoke.response") { replyHeld.resolve(); await reply.promise; }
        }
      }
      ws.send(message);
    });
  });
  await open(exports.draft);
  const field = input(page, "메모");
  assert.equal(await field.inputValue(), "A");
  try {
    await field.fill("B");
    await Promise.all([text(page, "Saving").waitFor(), eventHeld.promise, replyHeld.promise]);
    await field.fill("A");
    changed.resolve();
    await button(page, "변경 이력 (1)").waitFor();
    assert.equal(await field.inputValue(), "A", "A save notification must not replace a newer edit");
  } finally {
    changed.resolve();
    reply.resolve();
  }
  await button(page, "변경 이력 (2)").waitFor();
  await button(page, "확인").click({trial: true});
  assert.equal(await field.inputValue(), "A");
  await button(page, "변경 이력 (2)").click();
  await text(page, /B\s*→\s*A/).first().waitFor();
};

exports.november = create([
  '$events=[["e","회의","2026-11-03"]]',
  '$season=[["nov","가을","2026-11-03"]]\ncal=Table("행사",{edit:["date"],month:"2026-11"},$season)',
  'sched = Table("일정",{edit:["date"],month:"2026-11"},$events)',
  'Tabs("점검",["행사 보기","일정 보기"],[cal,sched])',
].join("\n"));
exports.december = {
  operation: "update", surfaceId, expectedRevision: 1,
  source: '$season=[["dec","겨울","2026-12-03"]]\ncal = Table("행사",{edit:["date"],month:"2026-12"},$season)\nsched = Table("일정",{edit:["date"],month:"2026-12"},$events)',
  stateEdits: [{state:"events",itemId:"e",field:"date",value:"2026-12-03"}],
};
exports.checkMonth = async (page, open, update) => {
  await open(exports.november);
  const tab = name => page.getByRole("tab", { name, exact: true }).click();
  const third = button(page, /^2026-11-03(,|$)/);
  await third.click();
  await button(page, "2026-11-03 가을").click();
  await tab("일정 보기");
  await third.click();
  await button(page, "2026-11-03 회의").click();
  const title = input(page, "새 일정 제목");
  await title.fill("월간 검토");
  await update(exports.december);
  await button(page, /^2026-12-03,/).waitFor();
  await button(page, "2026-12-03 회의").waitFor();
  assert.equal(await text(page, "2026-11-03").count(), 0);
  assert.equal(await button(page, "일정 편집").count(), 0);
  assert.equal(await title.inputValue(), "월간 검토");
  await button(page, "＋ 추가").click();
  await button(page, "2026-12-01 월간 검토").waitFor();
  await tab("행사 보기");
  await button(page, "2026-12-03 겨울").waitFor();
  assert.equal(await text(page, "2026-11-03").count(), 0);
  assert.equal(await text(page, "겨울").count(), 1);
};

exports.csv = "item,sales\nA,9007199254740992\nB,9007199254740993\nC,0.2\nD,0.10000000000000001\nE,0.1\n";
exports.measurements = create('root = DataView("수치","measurements.csv","item",["sales"],"line")');
exports.checkMeasurements = async (page, open) => {
  // Put exports.csv in measurements.csv in the isolated test workspace.
  await open(exports.measurements);
  await button(page, "데이터 불러오기").click();
  await button(page, "표 보기").click();
  await text(page, "9007199254740993").waitFor();
  await button(page, /정렬: sales/).click();
  const rows = button(page, /^행 선택: /).getByText(/^[A-E]$/, { exact: true });
  assert.deepEqual(await rows.allTextContents(), ["E", "D", "C", "A", "B"]);
  await button(page, "차트 보기").click();
  await text(page, /정밀도/).first().waitFor();
  const frame = page.locator("iframe:visible").last().contentFrame();
  await button(frame, /E, sales: 0\.1/).waitFor();
  assert.equal(await button(frame, /^[BD], sales:/).count(), 0, "Do not plot rounded points");
  await text(page, "E, sales = 0.1").waitFor();
  await button(page, "다음 값").click();
  await text(page, "D, sales = 0.10000000000000001").waitFor();
  for (let i = 0; i < 3; i++) await button(page, "다음 값").click();
  await text(page, "B, sales = 9007199254740993").waitFor();
  await button(page, "이 항목에 질문").click();
  assert.match(await input(page, "선택한 항목에 대한 질문").inputValue(), /9007199254740993/);
};
