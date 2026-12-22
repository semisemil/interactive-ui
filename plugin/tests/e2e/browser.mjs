import assert from "node:assert/strict";
import {readFileSync, writeFileSync} from "node:fs";
import {join} from "node:path";
import {chromium} from "playwright";
import direct from "../browser/direct-interactions.cjs";
import inline from "../browser/inline-actions.cjs";
import header from "../browser/table-header.cjs";
import mobile from "../browser/mobile-layout.cjs";
import density from "../browser/density.cjs";
import promotion from "../browser/promotion.cjs";
import values from "../browser/value-integrity.cjs";
import livePreview from "../browser/live-preview.cjs";
import play from "../browser/play.cjs";
import explore from "../browser/explore-answer.cjs";
import {withHost} from "./host.mjs";
import manipulate from "../browser/manipulation.cjs";
import scene from "../browser/scene.cjs";
import layout from "../browser/scene-layout.cjs";
import drawing from "../browser/drawing.cjs";
import rd from "../browser/rd-adapter.cjs";

const chat = source => ["```openui-lang", source.trim(), "```"].join("\n");
const fixture = file => chat(readFileSync(new URL("../browser/" + file + ".openui", import.meta.url), "utf8"));
function pane(command) {
  const {surfaceId, title, source} = command;
  const body = command.operation === "create"
    ? JSON.stringify([surfaceId, title]) + "\n" + source
    : JSON.stringify(command);
  return ["```openui-pane", body, "```"].join("\n");
}
const retired = ["```openui-preview","<title>Former format</title><button>Discarded runner</button>","```",chat('Text("사용 가능한 답변")')].join("\n");
const answers = {
  ...Object.fromEntries(Object.entries(layout.sources).map(([name,source])=>[name,chat(source)])),
  Drawing:fixture("scene-cases/dock"),DrawingTouch:fixture("scene-cases/dock"),
  Retired:retired,
  Repair:[
    chat('Text("Working sibling")'),
    chat('Column([Swatch("RGB",[$r=73,$g=110,$b=235]),Slider("Red",$r,0,255)])'),
    chat('bad=Table(["Item"],[["First"]])\nColumn([Text("Other content"),bad])'),
  ].join("\n\n"),
  ...rd.answers(chat),
  Scene:fixture("scene-cases/paint"),
  SceneEdit:fixture("scene-cases/recording"),
  SceneTransfer:fixture("scene-cases/holdout"),
  SceneLinked:fixture("scene-cases/linked"),
  SceneExternal:fixture("scene-cases/external"),
  SceneBounds:chat(scene.boundsInput),
  SceneDecision:chat(scene.decisionInput),
  ScenePrecision:chat(scene.precisionInput),
  SceneRevision:pane(scene.original), ChangeAxis:pane(scene.axisChange),
  SceneTouch:chat('$ends={a:0,b:12}\nScene("조절",$ends,{a:[0,11],b:[1,12]},[Track("",0,12,{unit:"초",marks:[{label:"끝점",from:"@a",to:"@b",drag:"resize"}]})])'),
  SceneStream:"Scene ready", CloseFirst:[fixture("scene-cases/paint")+"\n","추가 설명이 도착했습니다."],
  SceneHold:"Hold ready", MoreLines:[fixture("scene-cases/paint")+"\n","첫 문단입니다.\n\n둘째 문단입니다.\n\n마지막 문단입니다."],
  SceneScroll:"앞선 설명입니다.\n\n".repeat(32)+fixture("scene-cases/paint"),
  StableSlider:fixture("manipulation"),
  MobileDrag:chat('$spans=[["a","말소리",0,7],["b","효과음",5,12]]\nTrack("녹음 편집",0,12,{step:1,unit:"초"},$spans)'),
  MoveWindow:fixture("manipulation"), EditClips:fixture("manipulation"),
  Gallery:"Gallery ready",
  Play:chat(play.selection), PlayNative:chat(play.combined), PlayThemes:chat(play.selection),
  CombatNative:chat(play.boss), PlayWindow:chat(play.boss), Sample:chat(play.sample),
  Transfer:chat(play.transfer), StepsNative:chat(play.frames), PlayRecovery:chat(play.recovery), [play.sent]:"여백 값 수신 확인",
  Streaming:"Stream ready",
  StartStream:['```openui-lang\n$name="Draft"\nCard("Release",[TextInput("Name",$name),Text("Review the release")])\n','```\nReady.'],
  Links:chat(explore.links), Explore:chat(explore.explore),
  Computed:chat(explore.computed), Filtered:chat(explore.filtered),
  PromotionNative:promotion.native,
  Markdown:"Selection reference\n\n"+chat(explore.markdown),
  LivePreview:livePreview.message,
  Compact:chat(livePreview.compact),
  [livePreview.compactExpected]:"카드 설정 수신 확인",
  PreviewSend:livePreview.message,
  [livePreview.expected]:"설정 수신 확인",
  Direct:fixture("direct-interactions"), Layout:fixture("mobile-layout"),
  BossLayout:chat(density.boss), ShippingLayout:chat(density.shipping), PriceLayout:chat(density.prices),
  BossWindow:chat(density.boss.replace("$atk=71","$atk=50")),
  Inline:inline.message, Table:inline.message, Promotion:promotion.message,
  TableHeader:chat(header.source),
  Quantity:pane(values.quantity), Measures:pane(values.measurements), Draft:pane(values.draft),
  Month:pane(values.november), December:pane(values.december),
  Price:chat('$n=150000.01\nprice=Slider("단가",$n,150000,150000.02,0.01)\nroot=Column([price,Button("단가 검토",["price"])])'),
  Mode:chat('root=Text("패널을 허용한 대화")'),
  Usage:chat('Metric("시험 합계",14,"USD")'),
  Restricted:[chat('Metric("시험 합계",14,"USD")'),chat('Calculator("Retired total",2,7,"USD")'),chat('Text("텍스트는 사용 가능")'),chat(play.selection)].join("\n\n"),
  InlineOnly:chat('$x=false\nroot=Checkbox("인라인 확인",$x)'),
  Batch:[
    chat('root=GuidedChoice("도시",[["s","서울","한강"],["b","부산","바다"]])'),
    chat('root=GuidedChoice("계절",[["w","겨울","눈"],["a","가을","단풍"]])'),
  ].join("\n\n"),
};
const button = (page, name) => page.getByRole("button", {name, exact:typeof name === "string"});
const composer = page => page.locator("textarea[aria-label^='에이전트에게 메시지']:visible").last();
async function checkRetired(page) {
  await page.getByText("사용 가능한 답변",{exact:true}).waitFor();
  assert.equal(await page.locator("iframe").count(),0);
  assert.equal(await button(page,/^(미리보기 실행|코드 보기|Discarded runner)$/).count(),0);
  await page.getByTestId("sidebar-settings").click();
  await page.getByTestId("settings-host-section-plugins").click();
  await page.getByTestId("plugin-row-interactive-ui").click();
  await page.getByTestId("plugin-settings-tab-general").click();
  await page.getByText("적극적 UI 사용",{exact:true}).waitFor();
  assert.equal(await page.getByText(/미리보기 자동 실행|AI 생성 미리보기/).count(),0);
}
const cases = {
  ...Object.fromEntries(Object.keys(layout.sources).map(name=>[name,layout.check(name)])),
  Drawing:drawing.dock, DrawingTouch:drawing.touch,
  Retired:checkRetired,
  async Repair(page) {
    await page.getByText("Table 부분을 표시할 수 없습니다",{exact:true}).waitFor();
    await page.getByText("이 UI 블록을 표시할 수 없습니다",{exact:true}).waitFor();
    for (const index of [0,1]) {
      await button(page,"전송 방식").nth(index).click();
      await page.getByRole("option",{name:"채팅 입력창에 추가",exact:true}).click();
      await button(page,"수정 요청을 입력창에 추가").click();
      await page.getByText("입력창에 추가됨",{exact:true}).nth(index).waitFor();
      const request = await composer(page).inputValue();
      assert.match(request,/표시되지 않습니다\. 이 부분만 수정해 주세요\./);
      assert.doesNotMatch(request,/직전 답변|Working sibling|Other content/);
      if (index===0) {
        assert.match(request,/2번째 UI 블록/);
        assert.match(request,/Swatch.*RGB/);
        assert.match(request,/오류: .+/);
      } else {
        assert.match(request,/3번째 UI 블록.*Table.*bad/);
        assert.doesNotMatch(request,/Swatch/);
      }
      await composer(page).fill("");
    }
  },
  ...rd.cases,
  StableSlider:manipulate.color,
  Scene:scene.paint, SceneEdit:scene.edit,
  SceneTransfer:scene.transfer, SceneLinked:scene.linked,
  SceneExternal:scene.external,
  SceneBounds:scene.bounds, SceneDecision:scene.decision,
  ScenePrecision:scene.precision,
  SceneRevision:(page,visit)=>scene.revision(page,visit,composer(page)),
  SceneTouch:scene.touch, SceneStream:page=>scene.stream(page,composer(page)),
  SceneHold:page=>scene.hold(page,composer(page)), SceneScroll:scene.scroll,
  MobileDrag:manipulate.mobile,
  MoveWindow:manipulate.grid, EditClips:manipulate.intervals,
  async Gallery(page) {
    await page.getByText("Gallery ready",{exact:true}).waitFor();
    const mac = await page.evaluate(()=>navigator.userAgent.includes("Macintosh"));
    await page.keyboard.press(mac?"Meta+k":"Control+k");
    await page.keyboard.insertText("Interactive UI");
    await page.getByText(/Interactive UI: (컴포넌트 갤러리|Component gallery)/).first().click();
    await page.getByRole("button",{name:/Size a component/}).click();
    await button(page,"Narrow pane").click();
    const pad=page.getByRole("slider",{name:"Vertical (px)"});
    await pad.press("ArrowLeft");
    await page.locator("iframe").first().waitFor();
    await page.frameLocator("iframe").first().getByText("Add to bag").waitFor();
    await button(page,"Source").click();
    await page.getByText(/^\x60\x60\x60openui-lang\s+\$x=16/).waitFor();
    await page.getByRole("button",{name:/Selection sort/}).click();
    await page.getByText(/^\x60\x60\x60openui-lang\s+Play\("Selection sort"/).waitFor();
    await page.getByRole("img",{name:"100, 71, 10, 50, 34",exact:true}).waitFor();
    await button(page,"Hide source").click();
    await page.getByRole("button",{name:/Bubble sort/}).click();
    const numbers=page.getByRole("textbox",{name:"배열"});
    await numbers.fill("3,1,2");
    await button(page,"다음").click();
    await page.getByRole("img",{name:"1, 3, 2"}).waitFor();
    assert.equal(await page.locator("iframe").count(),0);
    await button(page,"Reset").click();
    // Two swaps, then two checks in the unchanged pass.
    await page.getByText("1 / 5",{exact:true}).waitFor();
    assert.equal(await numbers.inputValue(),"16,8,12");
    await page.getByRole("button",{name:/Boss damage/}).click();
    await page.getByText("80",{exact:true}).waitFor();
    await button(page,"Attack 1 증가").click();
    await page.getByText("82",{exact:true}).waitFor();
    await page.getByText("4.88",{exact:true}).waitFor();
    await button(page,"Source").click();
    await page.getByText(/^\x60\x60\x60openui-lang/).waitFor();
    assert.equal(await page.locator("iframe").count(),0);
    await page.getByRole("button",{name:/Two fixed centers/}).click();
    await page.getByText(/^\x60\x60\x60openui-lang\s+\$s=\{a:25,b:25\}\s+Scene/).waitFor();
    await page.getByTestId("iui-mark-start-1").press("ArrowLeft");
    await page.getByTestId("iui-mark-range-1").filter({hasText:"0–60 cm"}).waitFor();
    await page.getByRole("button",{name:/Move and trim/}).click();
    await page.getByTestId("iui-mark-move-2").press("ArrowRight");
    await page.getByTestId("iui-mark-range-2").filter({hasText:"6–10 s"}).waitFor();
    await button(page,"취소").click();
    await page.getByTestId("iui-mark-range-2").filter({hasText:"5–9 s"}).waitFor();
    assert.equal(await page.locator("iframe").count(),0);
  },
  Play:play.selectionCheck, PlayNative:play.combinedCheck, PlayThemes:play.checkThemes,
  CombatNative:play.bossCheck, PlayWindow:play.windowCheck, Sample:play.sampleCheck,
  Transfer:play.transferCheck, StepsNative:play.framesCheck, PlayRecovery:play.recoveryCheck,
  Direct:direct, Layout:mobile, Inline:inline.checkQuantity, Table:inline.checkTable, Promotion:promotion.check,
  BossLayout:density.checkBoss, ShippingLayout:density.checkShipping, PriceLayout:density.checkPrices,
  BossWindow:density.checkWindow,
  TableHeader:header.check,
  Quantity:values.checkQuantity, Measures:values.checkMeasurements, Draft:values.checkDraft, Month:values.checkMonth,
  async Price(page) {
    const next = button(page, "단가 0.01 증가");
    await next.waitFor();
    assert.ok(await next.isEnabled(), "The last cent is unreachable");
    await next.click();
    assert.ok(await next.isDisabled());
    await button(page, "전송 방식").click();
    await page.getByRole("option", {name:"채팅 입력창에 추가", exact:true}).click();
    await button(page, "단가 검토").click();
    await page.getByText("입력창에 추가됨", {exact:true}).waitFor();
    assert.equal(await composer(page).inputValue(), "단가 검토\n단가: 150000.02");
  },
  async Mode(page) {
    const copy = button(page, "작업 패널에 복사");
    await copy.waitFor();
    await page.getByTestId("workspace-pane-main").getByTestId("workspace-new-tab-button").click();
    await page.getByRole("menuitem", {name:/^에이전트 /}).click();
    const mode = button(page, "UI: 채팅 + 패널. 채팅만으로 전환");
    assert.equal(await mode.getAttribute("title"), "UI: 채팅 + 패널. 채팅만으로 전환");
    await mode.click();
    await button(page, "UI: 채팅만. 채팅 + 패널로 전환").waitFor();
    await button(page, /^모델 선택/).last().click();
    await button(page, "UI fixture").click();
    await button(page, "Local fixture local").click();
    await button(page, "모델 선택 (Local fixture)").waitFor();
    await composer(page).fill("InlineOnly");
    await composer(page).press("Enter");
    const check = page.getByRole("checkbox", {name:"인라인 확인", exact:true});
    await check.click();
    assert.ok(await check.isChecked());
    assert.equal(await copy.count(), 0, "Chat-only session offered promotion");
  },
  async Usage(page,visit) {
    const total=page.getByText("시험 합계",{exact:true}).first();
    const settings=async()=>{
      await page.getByTestId("sidebar-settings").click();
      await page.getByTestId("settings-host-section-plugins").click();
      await page.getByTestId("plugin-row-interactive-ui").click();
      await page.getByTestId("plugin-settings-tab-usage").click();
    };
    const toggle=page.getByRole("switch",{name:/핵심 수치/});
    const search=page.getByRole("textbox",{name:"컴포넌트 검색"});
    const checked=async state=>toggle.and(page.getByRole("switch",{checked:state,disabled:false})).waitFor();
    await total.waitFor();
    await settings();
    await checked(true);
    await search.fill("KnowledgeCheck");
    assert.equal(await page.getByRole("switch",{name:/퀴즈/}).count(),0);
    await search.fill("Play");
    await page.getByRole("switch",{name:/상태 재생/}).waitFor();
    assert.equal(await toggle.count(),0);
    await search.fill("핵심 수치");
    await toggle.click();
    await checked(false);
    await visit();
    await total.waitFor();
    await page.getByTestId("workspace-pane-main").getByTestId("workspace-new-tab-button").click();
    await page.getByRole("menuitem",{name:/^에이전트 /}).click();
    await button(page,/^모델 선택/).last().click();
    await button(page,"UI fixture").click();
    await button(page,"Local fixture local").click();
    await button(page,"모델 선택 (Local fixture)").waitFor();
    await composer(page).fill("Restricted");
    await composer(page).press("Enter");
    await page.getByText("이 대화에서 꺼진 컴포넌트: 핵심 수치",{exact:true}).waitFor();
    await page.getByText("텍스트는 사용 가능",{exact:true}).waitFor();
    assert.equal(await total.filter({visible:true}).count(),0);
    assert.equal(await page.getByText("Retired total",{exact:true}).count(),0);
    await page.getByRole("textbox",{name:"배열"}).fill("3,1,2");
    await page.getByRole("slider",{name:"단계"}).press("End");
    await page.getByRole("img",{name:"1, 2, 3",exact:true}).waitFor();
    await settings();
    await checked(false);
    await toggle.click();
    await checked(true);
  },
  async Batch(page) {
    await page.getByRole("radio", {name:"서울. 한강"}).click();
    await page.getByRole("radio", {name:"겨울. 눈"}).click();
    assert.equal(await button(page, "전송 방식").count(), 1);
    await composer(page).fill("기존 문장");
    await button(page, "전송 방식").click();
    await page.getByRole("option", {name:"채팅 입력창에 추가", exact:true}).click();
    await button(page, /모두 입력창에 추가/).click();
    await page.getByText("입력창에 추가됨", {exact:true}).waitFor();
    assert.match(await composer(page).inputValue(), /^기존 문장\s+도시: 서울\.\s+계절: 겨울\.$/);
  },
  LivePreview:livePreview.check,
  Compact:livePreview.checkCompact,
  PreviewSend:livePreview.send,
  Links:explore.Links, Explore:explore.Explore,
  Computed:explore.Computed, Filtered:explore.Filtered,
  PromotionNative:promotion.checkNative,
  Markdown:explore.Markdown,
  async Streaming(page) {
    await page.getByText("Stream ready",{exact:true}).waitFor();
    const field=composer(page);
    await field.fill("StartStream");
    await field.press("Enter");
    const preview=page.locator("[inert]").getByText("Review the release",{exact:true});
    await preview.waitFor();
    const input=page.locator('[aria-label="Name"]');
    assert.equal(await input.evaluate(el=>{el.focus();return el===document.activeElement;}),false);
    await preview.waitFor({state:"hidden"});
    await input.fill("Updated");
    assert.equal(await input.inputValue(),"Updated");
  },
};

// Same authored answer and gestures, but a different session protocol.
// Cases such as PromotionNative have their own fixtures and stay explicit.
for (const base of ["StableSlider","MoveWindow","EditClips","Scene","SceneEdit","SceneLinked",
  "SceneTransfer","SceneBounds","ScenePrecision","Computed","Filtered","Drawing","Retired"]) {
  const name = base + "Native";
  assert.ok(!Object.hasOwn(cases,name) && !Object.hasOwn(answers,name), name);
  cases[name] = cases[base];
  answers[name] = answers[base];
}
for (const [name,check] of Object.entries(cases)) {
  assert.equal(typeof check,"function",name);
  assert.notEqual(answers[name],undefined,name);
}
const only = process.argv.slice(2);
if (only.length === 1 && only[0] === "--list") {
  console.log(Object.keys(cases).sort().join("\n"));
  process.exit(0);
}
for (const name of only) assert.ok(Object.hasOwn(cases, name), "Unknown case " + name);
await withHost(answers, async ({port, server, chat, results}) => {
  const browser = await chromium.launch();
  const failures = [];
  try {
    console.log("Chromium", browser.version());
    for (const name of only.length ? only : Object.keys(cases)) {
      const touch=name==="DrawingTouch" || name==="MobileDrag" || name==="SceneTouch" || name==="SceneScroll";
      const workspace = chat(name, name === "Measures" ? {"measurements.csv":values.csv} :
        {},
        name.endsWith("Native") ? "a2ui" : undefined);
      const context = await browser.newContext({locale:"ko-KR", timezoneId:"Asia/Seoul",
        isMobile:touch, hasTouch:touch,
        viewport:{width:1420, height:1000}, colorScheme:"light", deviceScaleFactor:1});
      const page = await context.newPage();
      page.setDefaultTimeout(12000);
      const errors = [];
      page.on("crash", () => errors.push("Renderer crashed"));
      page.on("pageerror", error => errors.push(error.stack));
      const allow = page.locator("body")
        .filter({has:page.getByTestId("plugin-execution-approval-host").filter({hasText:server})})
        .filter({has:page.getByTestId("plugin-execution-approval-plugin").filter({hasText:"(interactive-ui)"})})
        .getByTestId("plugin-execution-approval-allow");
      await page.addLocatorHandler(allow, () => allow.click());
      const skip = button(page, /^(설정 건너뛰기|건너뛰기|Skip setup|Skip)$/).first();
      await page.addLocatorHandler(skip, () => skip.click());
      const visit = async command => {
        await page.goto("http://127.0.0.1:" + port, {waitUntil:"domcontentloaded"});
        await page.getByTestId("sidebar-workspace-row-" + server + ":" + workspace).click();
        await page.mouse.move(12,12);
        if (command) await button(page, "패널 열기").first().click();
      };
      const update = async command => {
        assert.deepEqual(command, values.december);
        assert.ok(page.url().startsWith("http://127.0.0.1:" + port + "/h/" + server + "/workspace/" + workspace));
        const field = composer(page);
        assert.equal(await field.inputValue(), "");
        await field.fill("December");
        await field.press("Enter");
      };
      let timer;
      try {
        // Draft installs its WebSocket barrier before the first navigation.
        if (!["Quantity","Measures","Draft","Month","SceneRevision"].includes(name)) await visit();
        // A stuck renderer can leave an in-page animation promise pending beyond locator timeouts.
        const deadline = new Promise((_, reject) => {
          timer = setTimeout(() => reject(Error(name + ": UI did not finish in 60 seconds")), 60000);
        });
        await Promise.race([cases[name](page, visit, update), deadline]);
        assert.deepEqual(errors, []);
        console.log("PASS", name);
      } catch (error) {
        console.error("FAIL", name, error.message.slice(0,400));
        failures.push(error);
        const path = join(results, name);
        await page.screenshot({path:path+".png", timeout:3000}).catch(() => {});
        const tree = await page.locator("body").ariaSnapshot({timeout:2000}).catch(() => "");
        writeFileSync(path+".txt", [error.stack, ...errors, page.url(), tree].join("\n"));
      } finally {
        clearTimeout(timer);
        await context.close();
      }
    }
  } finally {
    await browser.close();
  }
  if (failures.length) throw new AggregateError(failures, failures.length + " browser checks failed");
});
