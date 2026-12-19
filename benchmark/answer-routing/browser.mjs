import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {join} from "node:path";
import {chromium} from "../../plugin/node_modules/playwright/index.mjs";
import {withHost} from "../../plugin/tests/e2e/host.mjs";

const files=process.argv.slice(2);
const syntax=files[0]==="--syntax"?(await import("./syntax.mjs")).replay:undefined;
const sources=syntax?Object.keys(syntax):files.length?files:["example-results.json"];
const cases=[];
const replies={};
for(const name of sources){
  const runs=syntax?undefined:JSON.parse(readFileSync(new URL(name,import.meta.url))).runs;
  const prefix=String.fromCharCode(65+cases.length);
  replies[prefix+"Replay"]="Replay ready";
  const answer=id=>syntax?syntax[name][id].at(-1):runs.find(r=>r.id===id&&["examples","compact"].includes(r.variant)).turns.at(-1).text;
  const legacy=name==="example-results.json";
  for(const [id,key] of legacy?[[10,"Bill"],[9,"Card"]]:[[3,"Diff"],[4,"Total"],[10,"Bill"],[9,"Card"]]){
    replies[prefix+key]=answer(id);
  }
  cases.push({prefix,name,legacy});
}

await withHost(replies,async({port,server,chat})=>{
  const browser=await chromium.launch();
  try{
    for(const {prefix,name,legacy} of cases){
      const workspace=chat(prefix+"Replay",{});
      const page=await browser.newPage({locale:"ko-KR",viewport:{width:1420,height:1000}});
      page.setDefaultTimeout(15000);
      const allow=page.locator("body").filter({has:page.getByTestId("plugin-execution-approval-host").filter({hasText:server})})
        .filter({has:page.getByTestId("plugin-execution-approval-plugin").filter({hasText:"(interactive-ui)"})})
        .getByTestId("plugin-execution-approval-allow");
      await page.addLocatorHandler(allow,()=>allow.click());
      await page.goto("http://127.0.0.1:"+port);
      await page.getByTestId("sidebar-workspace-row-"+server+":"+workspace).click();
      await page.getByText("Replay ready",{exact:true}).waitFor();
      const composer=page.locator("textarea[aria-label^='에이전트에게 메시지']:visible").last();
      const text=value=>page.getByText(value,{exact:true}).filter({visible:true}).last();
      const role=(kind,label)=>page.getByRole(kind,{name:label,exact:true}).last();
      const button=label=>role("button",label);
      async function show(key,ready){
        await composer.fill(prefix+key);
        const start=performance.now();
        await composer.press("Enter");
        await ready.waitFor();
        console.log(name,browser.version(),key,Math.round(performance.now()-start),"ms");
      }
      if(!legacy){
        await show("Diff",text("Δ +3"));
        const common=text(/^(무료 배송|배송비|배송)$/);
        await common.waitFor();
        await role("checkbox","차이만 표시").click();
        await common.waitFor({state:"hidden"});
        await page.getByRole("button",{name:/^기준: /}).last().click();
        await text("Δ -3").waitFor();
        await show("Total",text("36"));
        await role("textbox","수량").fill("4");
        await text("48").waitFor();
        await role("textbox","단가").fill("13");
        await text("52").waitFor();
      }
      await show("Bill",text(/^3,?400 원$/));
      await button("캐시 적중률 (%) 1 증가").click();
      await text(/^3,?360 원$/).waitFor();
      if(!legacy)await text("예상 절감액 1640 원").waitFor();
      await show("Card",legacy?text("웹 카드 미리보기"):role("slider","안쪽 여백 (px)"));
      if(!legacy){
        const capture=async suffix=>{
          if(process.env.IUI_SCREENSHOTS)await page.screenshot({path:join(process.env.IUI_SCREENSHOTS,prefix+"-"+suffix+".png")});
        };
        await role("slider","폭 (px)").scrollIntoViewIfNeeded();
        await capture("desktop");
        await page.setViewportSize({width:390,height:960});
        await button("안쪽 여백 (px) 1 증가").click();
        await role("radio","그림자: Strong").click();
        await capture("narrow");
        await button("전송 방식").click();
        await button("채팅 입력창에 추가").click();
        const {inlineMessages}=await import("../../plugin/shared/inline.ts");
        const {applyProgram,project}=await import("../../plugin/shared/engine.ts");
        const [block]=inlineMessages(replies[prefix+"Card"]);
        const submit=project(applyProgram(undefined,block.source)).components.find(c=>c.type==="Button").props.label;
        await button(submit).click();
        await text("입력창에 추가됨").waitFor();
        const lines=(await composer.inputValue()).split("\n");
        assert.deepEqual(lines,[submit,"안쪽 여백 (px): 17","모서리 반경 (px): 12","간격 (px): 8","글자 크기 (px): 14","폭 (px): 320","그림자: Strong"]);
        console.log(name,"PASS baseline switch, two edits, cache rate, six card settings");
      }
      await page.close();
    }
  }finally{await browser.close()}
});
