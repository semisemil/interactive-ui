exports.markdown = 'root=Tabs("서식",["**요약**","*세부*"],[Table("결과",["<u>항목</u>","상태"],[["***굵은 셀***","~~폐기~~"]]),Text("`**원문**` <#abc>무색</#>")])';
exports.Markdown = async page=>{
  const style = (label,prop)=>text(page,label).evaluate((el,key)=>getComputedStyle(el)[key],prop);
  await role(page,"tab","요약").waitFor();
  const selection = label=>text(page,label).evaluate(el=>getComputedStyle(el,"::selection").backgroundColor);
  const reference=await selection("Selection reference");
  assert.notEqual(reference,"rgba(0, 0, 0, 0)");
  assert.equal(await selection("굵은 셀"),reference);
  assert.equal(await selection("결과"),reference);
  const start=await text(page,"Selection reference").boundingBox();
  const end=await text(page,"굵은 셀").boundingBox();
  await page.mouse.move(start.x+1,start.y+start.height/2);
  await page.mouse.down();
  await page.mouse.move(end.x+end.width-1,end.y+end.height/2,{steps:12});
  await page.mouse.up();
  assert.match(await page.evaluate(()=>String(window.getSelection())),/election reference[\s\S]*굵은/);
  await page.evaluate(()=>window.getSelection().removeAllRanges());
  assert.equal(await style("굵은 셀","fontWeight"),"700");
  assert.equal(await style("굵은 셀","fontStyle"),"italic");
  assert.equal(await style("폐기","textDecorationLine"),"line-through");
  assert.equal(await style("항목","textDecorationLine"),"underline");
  await role(page,"tab","세부").click();
  assert.match(await style("**원문**","fontFamily"),/monospace/);
  await page.getByText("<#abc>무색</#>").first().waitFor();
  await role(page,"tab","요약").click();
  await text(page,"굵은 셀").waitFor();
};
const assert = require("node:assert/strict");

exports.links = `$n=3
$p=12
$show=false
$s="A"
n=Slider("수량",$n,0,10)
p=NumberInput("가격",$p)
s=Select("구분",["A","B"],$s)
c=Checkbox("공식 표시",$show)
total=Metric("총액",["*","n","p"])
bars=Chart("예상",["주문","+1"],[["*","n","p"],["*",["+","n",1],"p"]],"원")
info=Reveal("c",true,[Text("수량과 단가를 곱합니다.")])
table=Table("지역",["그룹","도시"],[["A","서울"],["B","인천"]],["s","그룹"])
root=Column([n,p,total,bars,c,info,s,table])`;
exports.explore = `a=Text("일반 **중요** *강조* <u>밑줄</u>")
b=Step("캐시",[["조회","키를 확인합니다.",[["요청",0,true]]],["실패","서버에 요청합니다.",[["요청",1,true]]]])
c=Compare("비교",["기본","확장"],[["가격",[5,8]],["공통 지원",["무료","무료"]]])
d=InlineExploration("더 보기",[["근거","측정 방법","세 번 측정했습니다."]])
e=KnowledgeCheck("캐시를 재사용하는 경우는?",[["a","적중","기존 값을 사용합니다."],["b","실패","다시 가져와야 합니다."]],"a","이미 저장된 값입니다.")
root=Column([a,b,c,d,e])`;
exports.image = 'root=AnnotatedVisual("화면 설명","screen.png",[["nav","탐색",0.2,0.3,"작업 목록을 엽니다."],["work","작업 창",0.7,0.5,"선택한 작업을 확인합니다."]],"예시 화면")';
const role = (page,role,name)=>page.getByRole(role,{name,exact:true});
const text = (page,value)=>page.getByText(value,{exact:true}).first();
exports.computed = `$n=3
qty=NumberInput("주문 수",$n)
chart=Chart("주문",["현재","두 배"],[$n,["*",$n,2]],"건")
cache=CacheCost("동일 단가",134289,66.123456,0.012345,0.012345,"USD")
root=Column([Calculator("합계",3,0.1,"USD"),Compare("단가",["A","B"],[["USD",[0.1,0.4]]]),qty,chart,cache])`;
exports.Computed = async page=>{
  await text(page,"0.3").waitFor();
  await text(page,"Δ +0.3").waitFor();
  await role(page,"button","기준: B").click();
  await text(page,"Δ -0.3").waitFor();
  await page.locator('[aria-label="현재: 3 건"]').first().waitFor();
  await role(page,"textbox","주문 수").fill("7");
  await page.locator('[aria-label="현재: 7 건"]').first().waitFor();
  await page.locator('[aria-label="두 배: 14 건"]').first().waitFor();
  await text(page,"1657.797705 USD").waitFor();
  await text(page,"캐시 미사용 1657.797705 USD").waitFor();
  await text(page,"예상 절감액 0 USD").waitFor();
};
exports.filtered = `$region="동부"
pick=Select("지역",["동부","*서부*"],$region)
rows=Table("도시",["지역","도시"],[["**동부**","구리"],["서부","인천"]],[$region,"지역"])
$fee="**1,000**"
fee=Select("가격",["**1,000**","*—*"],$fee)
plans=Table("요금제",["상품","가격"],[["기본",1000],["미정",null]],[$fee,"가격"])
root=Column([pick,rows,fee,plans])`;
exports.Filtered = async page=>{
  await text(page,"구리").waitFor();
  assert.equal(await text(page,"인천").count(),0);
  await role(page,"radio","지역: 서부").click();
  await text(page,"인천").waitFor();
  await text(page,"구리").waitFor({state:"hidden"});
  await text(page,"기본").waitFor();
  assert.equal(await text(page,"미정").count(),0);
  await role(page,"radio","가격: —").click();
  await text(page,"미정").waitFor();
  await text(page,"기본").waitFor({state:"hidden"});
};
exports.Links = async page=>{
  await text(page,"서울").waitFor();
  await role(page,"button","수량 1 증가").click();
  await role(page,"textbox","가격").fill("13");
  await text(page,"52").waitFor();
  await page.locator('[aria-label="+1: 65 원"]').first().waitFor();
  assert.equal(await text(page,"수량과 단가를 곱합니다.").count(),0);
  await role(page,"checkbox","공식 표시").click();
  await text(page,"수량과 단가를 곱합니다.").waitFor();
  await role(page,"radio","구분: B").click();
  await text(page,"인천").waitFor();
  await text(page,"서울").waitFor({state:"hidden"});
};
exports.Explore = async page=>{
  await page.setViewportSize({width:390,height:960});
  const click = name=>role(page,"button",name).click();
  const style = (label,prop)=>text(page,label).evaluate((el,key)=>getComputedStyle(el)[key],prop);
  await text(page,"중요").waitFor();
  assert.equal(await style("중요","fontWeight"),"700");
  assert.equal(await style("중요","color"),await style("강조","color"));
  assert.equal(await style("강조","fontStyle"),"italic");
  assert.equal(await style("밑줄","textDecorationLine"),"underline");
  await click("다음");
  await text(page,"서버에 요청합니다.").waitFor();
  await click("이전");
  await text(page,"키를 확인합니다.").waitFor();
  await role(page,"checkbox","차이만 표시").click();
  await text(page,"공통 지원").waitFor({state:"hidden"});
  await click("기준: 확장");
  await text(page,"Δ -3").waitFor();
  await click("근거");
  await text(page,"세 번 측정했습니다.").waitFor();
  await click("근거");
  await text(page,"세 번 측정했습니다.").waitFor({state:"hidden"});
  await click("힌트");
  await text(page,"이미 저장된 값입니다.").waitFor();
  await role(page,"radio","실패").click();
  await click("정답 확인");
  await text(page,"다시 가져와야 합니다.").waitFor();
  await click("다시 풀기");
  await role(page,"radio","적중").click();
  await click("정답 확인");
  await text(page,"기존 값을 사용합니다.").waitFor();
};
exports.Annotations = async page=>{
  await role(page,"button","이미지 불러오기").click();
  await role(page,"button","2. 작업 창").nth(1).waitFor();
  await role(page,"button","2. 작업 창").first().click();
  await text(page,"선택한 작업을 확인합니다.").waitFor();
  await role(page,"button","1. 탐색").last().click();
  await text(page,"작업 목록을 엽니다.").waitFor();
};
