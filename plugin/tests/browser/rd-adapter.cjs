const assert=require("node:assert/strict");
const independent=require("./rd-independent.cjs");
const sources=require("./rd-cases.cjs");

// Drive the supplied tasks through visible controls only. Do not inspect the
// program model to infer a displayed value or a mark's position.
function locators(page,name){
  const test=id=>page.getByTestId("iui-"+id);
  const button=name=>page.getByRole("button",{name,exact:true});
  const radio=name=>page.getByRole("radio",{name,exact:true});
  const text=value=>page.getByText(value,{exact:true}).filter({visible:true});
  const group=value=>test("group-"+["읽고 싶은 책","읽는 중","다 읽음"].indexOf(value));
  const card=(title,status)=>(status?group(status):page).getByRole("button",{name:new RegExp("^"+title+", ")});
  const index=label=>["오른손","겨울","흐림","B"].includes(label)?1:0;
  const plus={Mosaic:"처음 A (장)",Rhythm:"오른손 간격 (박)",Bisection:"목표"};
  return {
    cursor:()=>test("cursor"),
    change:()=>name==="Island"?radio("오늘: 흐림").click():button(plus[name]+" 1 증가").click(),
    tick:n=>test("tick-"+n),span:()=>test("span"),lower:()=>test("lower"),upper:()=>test("upper"),
    direction:d=>test(d),previous:()=>test("prior"),ball:()=>test("marker"),
    event:(label,i)=>test("event-"+index(label)+"-"+i),
    people:()=>test("coordinate"),threshold:()=>test("rule"),probability:()=>test("series-0"),
    point:(label,i)=>name==="Birthday"?test("point-0-"+(label-1)):test("point-"+index(label)+"-"+i),
    selected:()=>test("focused-series").locator('[data-testid^="iui-series-"]'),
    count:label=>test("count-"+index(label)),tiles:label=>test("unit-"+index(label)),total:()=>test("total"),
    score:label=>text(label).last().locator("..").getByText(/^\d+$/),status:text,
    editor:()=>page.getByRole("textbox",{name:"자막",exact:true}),
    lines:()=>page.locator('[data-testid^="iui-line-"]'),
    cell:(r,c)=>test("cell-"+r+"-"+c),cells:()=>page.locator('[data-testid^="iui-cell-"]'),clear:()=>button("초기화"),
    group,card,async move(title,status){
      const source=card(title);
      if(await source.getAttribute("aria-selected")!=="true")await source.click();
      await button(status).click();
    },
    filter:label=>radio("장르: "+label).click(),item:label=>button("행 선택: "+label),
  };
}

async function Sliders(page){
  const sliders=page.getByRole("slider");
  await sliders.nth(2).waitFor();
  const positions=items=>items.evaluateAll(elements=>elements.map(element=>{
    const {left,right}=element.getBoundingClientRect();
    return [Math.round(left),Math.round(right)];
  }));
  for(const width of [1420,320]){
    await page.setViewportSize({width,height:1000});
    await page.getByRole("button",{name:"커피 판매가 (원) 100 증가"}).click();
    await sliders.first().and(page.locator('[aria-valuenow="'+(width===1420?6300:6400)+'"]')).waitFor();
    for(const items of [sliders,page.getByRole("button",{name:/ 증가$/}),page.getByRole("button",{name:/ 감소$/})]){
      const bounds=await positions(items);
      assert.equal(bounds.length,3);
      assert.ok(bounds[0][0]>=0&&bounds[0][1]<=width);
      assert.deepEqual(bounds,[bounds[0],bounds[0],bounds[0]]);
    }
    assert.equal(await page.getByRole("button",{name:"작업 패널에 복사",exact:true}).count(),1);
  }
}

async function Nodes(page){
  const button=name=>page.getByRole("button",{name,exact:true});
  await button("단계별 보기").click();
  await button("다음 단계").click();
  await page.getByText("2 / 4",{exact:true}).waitFor();
  assert.equal(await page.getByText(/들어오는 연결|나가는 연결|서부 변전소/).count(),0);
  await button("다음 단계").click();
  const detail=page.getByText("주변 지역의 전압을 조절합니다.",{exact:true});
  await detail.waitFor();
  assert.equal(await page.getByText(/들어오는 연결|나가는 연결/).count(),0);
  await button("이 항목에 질문").click();
  assert.match(await page.getByRole("textbox",{name:"선택한 항목에 대한 질문"}).inputValue(),/동부 변전소/);
  await button("질문 접기").click();
  await button("이전 단계").click();
  await detail.waitFor({state:"hidden"});
}

async function Quick(page){
  const input=page.getByRole("textbox",{name:"항목 찾기",exact:true});
  const card=id=>page.getByTestId("iui-card-"+id);
  const move=page.getByRole("button",{name:"후",exact:true});
  await move.waitFor();
  assert.ok(await move.isDisabled());
  await input.fill("새벽");
  await card("c").click();
  await page.getByText("붉은빛",{exact:true}).waitFor();
  await page.getByRole("button",{name:"위로 이동"}).click();
  await input.fill("");
  assert.deepEqual(await page.locator('[data-testid^="iui-card-"]').allInnerTexts(),["새벽 C","한낮 B","새벽 A","새벽 D"]);
  const left=await page.getByTestId("iui-group-0").boundingBox();
  const right=await page.getByTestId("iui-group-1").boundingBox();
  for(const action of [move,page.getByRole("button",{name:"위로 이동"}),page.getByRole("button",{name:"아래로 이동"})]){
    const box=await action.boundingBox();
    assert.ok(box.x>=left.x+left.width&&box.x+box.width<=right.x);
  }
  await move.click();
  await page.getByTestId("iui-group-1").getByText("새벽 C",{exact:true}).waitFor();
  await page.getByText("붉은빛",{exact:true}).waitFor();
  await page.getByRole("button",{name:"전",exact:true}).click();
  await page.getByTestId("iui-group-0").getByText("새벽 C",{exact:true}).waitFor();
}

async function Linked(page){
  const position=n=>page.getByRole("slider",{name:"단계",exact:true}).and(page.locator('[aria-valuenow="'+n+'"]')).waitFor();
  const focus=label=>page.getByTestId("iui-focused-series").getByText(label,{exact:true}).waitFor();
  const diagram=i=>page.locator("iframe").nth(i).contentFrame();
  const node=(i,label)=>diagram(i).getByRole("button",{name:label,exact:true});
  const selected=(i,label)=>node(i,label).and(diagram(i).locator('[aria-pressed=true]')).waitFor();
  await position(1);
  await focus("B");
  await selected(0,"B");
  await selected(1,"A");
  await node(1,"B").click();
  await position(2);
  await page.getByTestId("iui-node-focus").filter({hasText:"A → B"}).waitFor();
  await page.getByRole("button",{name:"다음",exact:true}).click();
  await position(3);
  await page.getByRole("radio",{name:"Pick: A",exact:true}).click();
  await selected(0,"A");
  await selected(1,"B");
  await focus("A");
  await position(3);
  await page.getByTestId("iui-point-0-3").click({force:true});
  await position(4);
  await node(1,"A").click();
  await position(1);
}

async function DriveNative(page){
  const slider=(name,at)=>page.getByRole("slider",{name,exact:true}).and(page.locator('[aria-valuenow="'+at+'"]'));
  const pos=at=>slider("단계",at).waitFor();
  await pos(1);
  await slider("단계",1).press("End");
  await pos(13);
  const track=await slider("오른손 간격 (박)",4).boundingBox();
  const y=track.y+track.height/2;
  await page.mouse.move(track.x+3,y);
  await page.mouse.down();
  await page.mouse.move(track.x+track.width-4,y,{steps:6});
  await pos(1);
  await page.getByTestId("iui-event-0-15").waitFor();
  // Return to the original detent before releasing. No committed edit.
  await page.mouse.move(track.x+3,y,{steps:4});
  await page.mouse.up();
  await pos(13);
  await page.getByTestId("iui-event-0-12").waitFor();
  await page.setViewportSize({width:356,height:960});
  await pos(13);
  await page.getByRole("button",{name:"오른손 간격 (박) 1 증가"}).click();
  await pos(1);
  await page.getByTestId("iui-event-0-15").waitFor();
  await slider("그래프 위치",1).press("End");
  await pos(16);
  await page.getByRole("button",{name:"재생",exact:true}).click();
  await pos(1);
  await slider("그래프 위치",1).press("End");
  await pos(16);
  await page.getByRole("button",{name:"재생",exact:true}).waitFor();
}

async function KeysNative(page){
  const cell=page.getByTestId("iui-cell-3-2");
  // The host consumes Space before it reaches the button. Exercise actual
  // keyboard navigation and the native button's Enter activation.
  await page.getByTestId("iui-cell-3-1").press("Tab");
  assert.equal(await cell.evaluate(el=>el===document.activeElement),true);
  await page.keyboard.press("Enter");
  const active=page.locator('[data-testid^="iui-cell-"][aria-pressed=true]');
  await active.nth(1).waitFor();
  assert.deepEqual(await active.evaluateAll(ns=>ns.map(n=>n.dataset.testid)),["iui-cell-3-2","iui-cell-3-6"]);
  assert.equal(await cell.evaluate(el=>el===document.activeElement),true);
  await page.keyboard.press("Enter");
  await active.first().waitFor({state:"hidden"});
}

async function Signals(page){
  const text=label=>page.getByText(label,{exact:true}).filter({visible:true}).first();
  const plus=page.getByRole("button",{name:"승객 1 증가"});
  await text("탑승 가능").waitFor();
  await plus.click();
  await text("만석").waitFor();
  await page.getByText("인솔자 동승",{exact:true}).first().click();
  await text("자리 부족").waitFor();
  await page.getByRole("radio",{name:"노선: 경유",exact:true}).click();
  await text("탑승 가능").waitFor();
  await page.setViewportSize({width:350,height:970});
  await text("탑승 가능").waitFor();
  await plus.click();
  await text("만석").waitFor();
  await page.getByRole("radio",{name:"노선: 직행",exact:true}).click();
  await text("자리 부족").waitFor();
  await text("2").waitFor();
}

const checks={Signals,...Object.fromEntries(Object.keys(independent).map(name=>[name,page=>independent[name](page,locators(page,name))])),Sliders,Nodes,Quick,Linked,DriveNative,KeysNative};
exports.cases=Object.fromEntries(Object.entries(checks).map(([name,check])=>["Rd"+name,check]));
exports.answers=chat=>Object.fromEntries(Object.keys(checks).map(name=>["Rd"+name,chat(sources[name]??(name==="DriveNative"?sources.Rhythm:sources.Pixel))]));
