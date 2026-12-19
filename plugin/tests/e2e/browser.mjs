import assert from "node:assert/strict";
import {readFileSync, writeFileSync} from "node:fs";
import {join} from "node:path";
import {chromium} from "playwright";
import direct from "../browser/direct-interactions.cjs";
import inline from "../browser/inline-actions.cjs";
import header from "../browser/table-header.cjs";
import mobile from "../browser/mobile-layout.cjs";
import promotion from "../browser/promotion.cjs";
import values from "../browser/value-integrity.cjs";
import livePreview from "../browser/live-preview.cjs";
import explore from "../browser/explore-answer.cjs";
import {withHost} from "./host.mjs";

const chat = source => ["```openui-lang", source.trim(), "```"].join("\n");
const fixture = file => chat(readFileSync(new URL("../browser/" + file + ".openui", import.meta.url), "utf8"));
function pane(command) {
  const {surfaceId, title, source} = command;
  const body = command.operation === "create"
    ? JSON.stringify([surfaceId, title]) + "\n" + source
    : JSON.stringify(command);
  return ["```openui-pane", body, "```"].join("\n");
}
const answers = {
  Streaming:"Stream ready",
  StartStream:['```openui-lang\n$name="Draft"\nCard("Release",[TextInput("Name",$name),Text("Review the release")])\n','```\nReady.'],
  Links:chat(explore.links), Explore:chat(explore.explore), Annotations:chat(explore.image),
  Computed:chat(explore.computed), Filtered:chat(explore.filtered),
  ComputedNative:chat(explore.computed), FilteredNative:chat(explore.filtered), PromotionNative:promotion.native,
  Markdown:"Selection reference\n\n"+chat(explore.markdown),
  LivePreview:livePreview.message,
  Compact:chat(livePreview.compact),
  [livePreview.compactExpected]:"카드 설정 수신 확인",
  PreviewSend:livePreview.message,
  [livePreview.expected]:"설정 수신 확인",
  Direct:fixture("direct-interactions"), Layout:fixture("mobile-layout"),
  Inline:inline.message, InlineNative:inline.message, Table:inline.message, Promotion:promotion.message,
  TableHeader:chat(header.source),
  Quantity:pane(values.quantity), Measures:pane(values.measurements), Draft:pane(values.draft),
  Month:pane(values.november), December:pane(values.december),
  Price:chat('$n=150000.01\nprice=Slider("단가",$n,150000,150000.02,0.01)\nroot=Column([price,Button("단가 검토",["price"])])'),
  Mode:chat('root=Text("패널을 허용한 대화")'),
  InlineOnly:chat('$x=false\nroot=Checkbox("인라인 확인",$x)'),
  Batch:[
    chat('root=GuidedChoice("도시",[["s","서울","한강"],["b","부산","바다"]])'),
    chat('root=GuidedChoice("계절",[["w","겨울","눈"],["a","가을","단풍"]])'),
  ].join("\n\n"),
};
const button = (page, name) => page.getByRole("button", {name, exact:typeof name === "string"});
const composer = page => page.locator("textarea[aria-label^='에이전트에게 메시지']:visible").last();
const cases = {
  Direct:direct, Layout:mobile, Inline:inline.checkQuantity, InlineNative:inline.checkQuantity, Table:inline.checkTable, Promotion:promotion.check,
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
  Links:explore.Links, Explore:explore.Explore, Annotations:explore.Annotations,
  Computed:explore.Computed, Filtered:explore.Filtered,
  ComputedNative:explore.Computed, FilteredNative:explore.Filtered, PromotionNative:promotion.checkNative,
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

const only = process.argv.slice(2);
for (const name of only) assert.ok(Object.hasOwn(cases, name), "Unknown case " + name);
await withHost(answers, async ({port, server, chat, results}) => {
  const browser = await chromium.launch();
  const failures = [];
  try {
    console.log("Chromium", browser.version());
    for (const name of only.length ? only : Object.keys(cases)) {
      const workspace = chat(name, name === "Measures" ? {"measurements.csv":values.csv} :
        name === "Annotations" ? {"screen.png":readFileSync(new URL("../../assets/work-pane.png",import.meta.url))} : {},
        name.endsWith("Native") ? "a2ui" : undefined);
      const context = await browser.newContext({locale:"ko-KR", timezoneId:"Asia/Seoul",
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
        if (!["Quantity","Measures","Draft","Month"].includes(name)) await visit();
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
