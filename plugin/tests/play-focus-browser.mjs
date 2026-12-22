// Offline user interaction; the isolated fixture provider never calls a model.
import assert from "node:assert/strict";
import {chromium} from "playwright";
import {withHost} from "./e2e/host.mjs";

const source = `$pick="North"
show=Play("Locations",{a:1,b:0},[{a:1,b:1},{a:0,b:1}],[Plot("Arrivals","events","@step",[["North","@a"],["South","@b"]],"",{focus:$pick}),Diagram("Map",[["North","North"],["South","South"]],[["North","South"]],$pick)])
Column([Select("Site",["North","South"],$pick),show])`;
const answers={Arrivals:["```openui-lang",source,"```"].join("\n")};
let changed;
await withHost(answers,async ({port,server,chat})=>{
  const workspace=chat("Arrivals");
  const browser=await chromium.launch();
  try{
    const page=await browser.newPage({locale:"ko-KR",viewport:{width:1280,height:1100}});
    page.setDefaultTimeout(12000);
    const allow=page.locator("body")
      .filter({has:page.getByTestId("plugin-execution-approval-host").filter({hasText:server})})
      .filter({has:page.getByTestId("plugin-execution-approval-plugin").filter({hasText:"(interactive-ui)"})})
      .getByTestId("plugin-execution-approval-allow");
    await page.addLocatorHandler(allow,()=>allow.click());
    const skip=page.getByRole("button",{name:/^(설정 건너뛰기|건너뛰기|Skip setup|Skip)$/}).first();
    await page.addLocatorHandler(skip,()=>skip.click());
    await page.goto("http://127.0.0.1:"+port,{waitUntil:"domcontentloaded"});
    await page.getByTestId("sidebar-workspace-row-"+server+":"+workspace).click();
    const step=page.getByRole("slider",{name:"단계",exact:true});
    const plot=page.getByRole("slider",{name:"그래프 위치"}).locator("xpath=ancestor::*[.//*[text()='Arrivals']][1]");
    const snapshot=async name=>{
      const frame=page.frameLocator("iframe");
      await frame.getByRole("button",{name,exact:true}).and(frame.locator("[aria-pressed=true]")).waitFor();
      assert.equal(await step.getAttribute("aria-valuenow"),"2");
      await page.mouse.move(10,10);
      return plot.screenshot({animations:"disabled"});
    };
    await step.press("ArrowRight");
    await step.and(page.locator('[aria-valuenow="2"]')).waitFor();
    const a=await snapshot("North");
    await page.getByRole("radio",{name:"Site: South",exact:true}).click();
    const b=await snapshot("South");
    changed=!a.equals(b);
  }finally{await browser.close();}
});
assert.ok(changed,"Choosing another site must visibly change the selected event lane as well as the map at the same step");
