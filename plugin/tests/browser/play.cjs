const assert=require("node:assert/strict");
const {PNG}=require("pngjs");
const button=(page,name)=>page.getByRole("button",{name,exact:true});
const text=(page,name)=>page.getByText(name,{exact:true}).filter({visible:true});
const array=page=>page.getByRole("textbox",{name:"배열"});
const order=(page,values)=>page.getByRole("img",{name:values.join(", "),exact:true}).waitFor();

exports.selection='Play("선택 정렬",{a:[100,71,10,50,34]},["each","@a",{a:["swap","@a","@i",["argmin","@a","@i"]]}])';
exports.combined=`s=Play("버블 정렬",{a:[16,8,12]},["pairs","@a",{a:["if",[">","@x","@y"],["swap","@a","@i","@j"],"@a"]},"repeat"])
t=Play("누적합",{a:[4,1,3,2]},["pairs","@a",{a:["set","@a","@j",["+","@x","@y"]]}])
root=Tabs("배열",["정렬","합계"],[s,t])`;
exports.boss=`$atk=50
$def=10
$rate=2
hit=["max",1,["-",$atk,$def]]
dps=["*",hit,$rate]
duration=["round",["/",400,dps],2]
combat=Play("보스 전투",{hp:400},{hp:["max",0,["-","@hp",dps]]},[Metric("남은 체력","@hp","/ 400"),Metric("체력 비율",["/", "@hp",4],"%"),Metric("경과 시간",["min","@step",duration],"초"),Metric("누적 피해",["-",400,"@hp"])])
Column([Slider("공격력",$atk,0,100),Slider("보스 방어력",$def,0,100),Slider("초당 공격 횟수",$rate,1,5),Metric("DPS",dps),Metric("예상 처치 시간",duration,"초"),combat])`;
exports.recovery='Play("원본 조절",{a:[80,110,160]},[{a:["swap","@a",0,1]}],[Sample("<button>보관</button>",{width:"@a.0"}),Metric("너비","@a.0","px"),Metric("세 번째","@a.2")])';
exports.sample=`$x=16
$y=8
sample=Sample("<button style='background:#2453ac;color:white;padding:8px 16px'>담기</button>",{paddingInline:$x,paddingBlock:$y})
Column([sample,Slider("좌우 여백",$x,0,32),Slider("상하 여백",$y,0,24),Button("선택한 값 보내기",[$x,$y])])`;
exports.sent="선택한 값 보내기\n좌우 여백: 17\n상하 여백: 7";
exports.transfer=`$n=3
transfer=Play("옮기기",{left:10,right:0},[[">","@left",0],{left:["-","@left",["min","@left",$n]],right:["+","@right",["min","@left",$n]]}],[Chart("잔량",["왼쪽","오른쪽"],["@left","@right"]),Metric("합계",["+","@left","@right"])])
Column([NumberInput("한 번에",$n),transfer])`;
exports.frames=`Play("검토",{form:{done:0},stage:"작성 중"},[{form:{done:2},stage:"검토 중"},{form:{done:3},stage:"완료됨"}],[Text("@stage"),Metric("완료 항목","@form.done","/ 3")])`;

const remaining=(page,value)=>text(page,"/ 400").locator("..").filter({has:text(page,value)});
exports.bossCheck=async page=>{
  const seek=page.getByRole("slider",{name:"단계"});
  await remaining(page,"400").waitFor();
  const tracks=page.locator("[aria-valuenow]");
  const attack=await tracks.nth(0).boundingBox(),defense=await tracks.nth(1).boundingBox();
  assert.ok(Math.abs(attack.x-defense.x)<1 && Math.abs(attack.width-defense.width)<1,
    "The copy button must not shorten the first control");
  await button(page,"다음").click();
  await remaining(page,"320").waitFor();
  await text(page,"%").locator("..").filter({has:text(page,"80")}).waitFor();
  await seek.press("End");
  await remaining(page,"0").waitFor();
  await button(page,"공격력 1 증가").click();
  await remaining(page,"400").waitFor();
  assert.equal(await seek.getAttribute("aria-valuenow"),"1");
  await button(page,"다음").click();
  await remaining(page,"318").waitFor();
  await text(page,"82").nth(1).waitFor();
  assert.equal(await page.locator("iframe").count(),0);
  assert.equal(await button(page,"작업 패널에 복사").count(),1);
  await button(page,"작업 패널에 복사").click();
  await remaining(page,"318").nth(1).waitFor();
  await button(page,"다음").nth(1).click();
  await remaining(page,"236").waitFor();
  await remaining(page,"318").waitFor();
};

exports.sampleCheck=async page=>{
  const frame=page.frameLocator("iframe").first();
  const target=frame.locator("button");
  const measure=()=>target.evaluate(node=>{
    const style=getComputedStyle(node);
    return [node.textContent,style.backgroundColor,style.paddingLeft,style.paddingTop];
  });
  await target.waitFor();
  const node=await target.elementHandle();
  assert.deepEqual(await measure(),["담기","rgb(36, 83, 172)","16px","8px"]);
  assert.equal(await button(page,"미리보기 실행").count(),0);
  await button(page,"좌우 여백 1 증가").click();
  await button(page,"상하 여백 1 감소").click();
  await frame.locator('button[style*="17px"][style*="7px"]').waitFor();
  assert.deepEqual(await measure(),["담기","rgb(36, 83, 172)","17px","7px"]);
  assert.ok(await node.evaluate(el=>el.isConnected),"Changing bound styles must not replace the component");
  await button(page,"선택한 값 보내기").click();
  await text(page,"여백 값 수신 확인").waitFor();
};

exports.recoveryCheck=async page=>{
  const width=value=>page.frameLocator("iframe").first().locator('button[style*="'+value+'px"]').waitFor();
  const field=page.getByRole("textbox",{name:"배열"});
  await width(80);
  await button(page,"다음").click();
  await width(110);
  await text(page,"110").waitFor();
  await field.fill("42,90");
  await text(page,"이 단계의 표시 항목과 상태 값을 확인하세요.").waitFor();
  await field.fill("42,90,75");
  await width(42);
  await text(page,"75").waitFor();
  await button(page,"다음").click();
  await width(90);
  await text(page,"90").waitFor();
};

exports.transferCheck=async page=>{
  const field=page.getByRole("textbox",{name:"한 번에"});
  await text(page,"1 / 5").waitFor();
  await button(page,"다음").click();
  await text(page,"7").waitFor();
  await text(page,"3").waitFor();
  await text(page,"10").waitFor();
  await field.fill("4");
  await text(page,"1 / 4").waitFor();
  await button(page,"다음").click();
  await text(page,"6").waitFor();
  await text(page,"4").waitFor();
  await text(page,"10").waitFor();
};

exports.framesCheck=async page=>{
  await text(page,"작성 중").waitFor();
  await button(page,"다음").click();
  await text(page,"검토 중").waitFor();
  await text(page,"2 / 3").first().waitFor();
  await text(page,"/ 3").locator("..").filter({has:text(page,"2")}).waitFor();
  await button(page,"다음").click();
  await text(page,"완료됨").waitFor();
  await button(page,"이전").click();
  await text(page,"검토 중").waitFor();
};

exports.windowCheck=async (page,visit)=>{
  for(const [theme,width] of [["XP",1410],["w99",320]]){
    await page.setViewportSize({width:1410,height:960});
    for(const key of ["sidebar-settings","settings-host-section-plugins","plugin-row-interactive-ui","plugin-settings-tab-appearance"])
      await page.getByTestId(key).click();
    const radio=page.getByRole("radio",{name:new RegExp("^"+theme+"[.]")});
    await radio.click();
    await radio.and(page.getByRole("radio",{checked:true})).waitFor();
    await visit();
    await page.setViewportSize({width,height:960});
    const title=text(page,"보스 전투");
    await title.waitFor();
    const copy=button(page,"작업 패널에 복사");
    const bar=await title.boundingBox(),input=await button(page,"공격력 1 증가").boundingBox();
    const action=await copy.boundingBox();
    assert.ok(bar.y+bar.height<=input.y,"The window title must precede the controls it owns");
    assert.ok(action.y<bar.y+bar.height && action.y+action.height>bar.y,"Copy belongs to the title bar");
    assert.equal(await title.count(),1);
    await button(page,"다음").click();
    await remaining(page,"320").waitFor();
  }
};

exports.checkThemes=async (page,visit)=>{
  for(const [theme,mode,width] of [["XP","dark",1410],["w99","light",320]]){
    await page.emulateMedia({colorScheme:mode});
    for(const item of ["sidebar-settings","settings-host-section-plugins","plugin-row-interactive-ui","plugin-settings-tab-appearance"])
      await page.getByTestId(item).click();
    const radio=page.getByRole("radio",{name:new RegExp("^"+theme+"[.]")});
    await radio.click();
    await radio.and(page.getByRole("radio",{checked:true})).waitFor();
    await visit();
    await page.setViewportSize({width,height:1000});
    const root=page.getByTestId("iui-"+mode).filter({has:page.getByTestId("iui-play-bars")});
    await root.getByRole("slider",{name:"단계"}).press("Home");
    for(let i=0;i<5;i++)await button(root,"다음").click();
    await order(root,[10,71,100,50,34]);
    await page.waitForTimeout(320);
    // Scan the middle of each painted bar, excluding rounded ends and edge antialiasing.
    const bars=await root.getByTestId(/^iui-play-bar-\d+$/).all();
    assert.equal(bars.length,5);
    for(const bar of bars){
      const {data,width,height}=PNG.sync.read(await bar.screenshot());
      assert.ok(width>12 && height>4);
      const row=Math.floor(height/2)*width;
      for(let x=4;x<width-3;x++){
        const offset=4*(row+x);
        for(let c=offset;c<offset+3;c++)
          assert.ok(Math.abs(data[c]-data[c-4])<24,theme+" split one value into multiple stripes");
      }
    }
  }
};

exports.selectionCheck=async page=>{
  await order(page,[100,71,10,50,34]);
  assert.equal(await page.locator("iframe").count(),0);
  assert.equal(await button(page,"미리보기 실행").count(),0);
  const first=await page.getByTestId("iui-play-bar-0").elementHandle();
  const x=()=>first.evaluate(el=>el.getBoundingClientRect().x);
  const start=await x();
  for(let i=0;i<4;i++)await button(page,"다음").click();
  await page.getByText("최솟값 후보 10",{exact:true}).waitFor();
  await button(page,"다음").click();
  await order(page,[10,71,100,50,34]);
  await page.waitForTimeout(320);
  assert.ok(await x()>start+100 && await first.evaluate(el=>el.isConnected),"100 must move, not be recreated");
  await button(page,"이전").click();
  await page.waitForTimeout(320);
  assert.ok(Math.abs(await x()-start)<1);
  const seek=page.getByRole("slider",{name:"단계"});
  await seek.press("End");
  await order(page,[10,34,50,71,100]);
  await seek.press("Home");
  assert.ok(await button(page,"이전").isDisabled());
  const inputPosition=await array(page).boundingBox();
  await array(page).fill("4,");
  await page.getByText("숫자 2~12개를 쉼표로 구분하세요.").waitFor();
  const incomplete=await array(page).boundingBox();
  assert.ok(Math.abs(incomplete.x-inputPosition.x)<1 && Math.abs(incomplete.y-inputPosition.y)<1,
    "The number field must stay in place while typing");
  assert.ok(await button(page,"다음").isDisabled());
  assert.equal(await page.getByTestId("iui-play-bars").count(),0);
  await array(page).fill("4,1,3,2");
  await order(page,[4,1,3,2]);
  const speed=button(page,"재생 속도");
  const option=name=>page.getByRole("option",{name,exact:true});
  await speed.click();
  for(const rate of ["0.5×","1×","2×","3×","4×","5×"])await option(rate).waitFor();
  await option("2×").click();
  await text(speed,"2×").waitFor();
  await button(page,"재생").click();
  await page.getByText("2 / 9",{exact:true}).waitFor();
  await button(page,"일시정지").click();
  const paused=await seek.getAttribute("aria-valuenow");
  await page.waitForTimeout(580);
  assert.equal(await seek.getAttribute("aria-valuenow"),paused);
  await seek.press("End");
  await order(page,[1,2,3,4]);
  await speed.click();
  await option("5×").click();
  await text(speed,"5×").waitFor();
  await button(page,"작업 패널에 복사").click();
  const views=page.getByTestId("iui-play-bars");
  await views.nth(1).waitFor();
  assert.equal(await array(page).count(),2);
  assert.equal(await array(page).nth(1).inputValue(),"4,1,3,2");
  assert.equal(await views.nth(1).getAttribute("aria-label"),"1, 2, 3, 4");
  assert.equal(await speed.filter({hasText:"5×"}).count(),2);
  await button(page,"처음으로").nth(1).click();
  await order(page,[4,1,3,2]);
  assert.equal(await views.first().getAttribute("aria-label"),"1, 2, 3, 4");
};

exports.combinedCheck=async page=>{
  await order(page,[16,8,12]);
  await array(page).fill("2,-1,2,0");
  const seek=page.getByRole("slider",{name:"단계"});
  await seek.press("End");
  await order(page,[-1,0,2,2]);
  await page.waitForTimeout(320);
  const before=await page.getByTestId("iui-play-bar-0").filter({visible:true}).boundingBox();
  const after=await page.getByTestId("iui-play-bar-2").filter({visible:true}).boundingBox();
  assert.ok(before.x<after.x,"Equal items must retain their order");
  await array(page).fill("1,,2");
  await page.getByText("숫자 2~12개를 쉼표로 구분하세요.").waitFor();
  assert.equal(await page.getByTestId("iui-play-bars").filter({visible:true}).count(),0);
  await array(page).fill("4,1,3,2");
  await button(page,"다음").click();
  await order(page,[1,4,3,2]);
  await page.getByRole("tab",{name:"합계"}).click();
  await order(page,[4,1,3,2]);
  await seek.press("End");
  await order(page,[4,5,8,10]);
  await page.getByRole("tab",{name:"정렬"}).click();
  await order(page,[1,4,3,2]);
  assert.equal(await button(page,"작업 패널에 복사").count(),1);
};
