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
b=Play("캐시",{detail:"키를 확인합니다.",n:0},[{detail:"서버에 요청합니다.",n:1}],[Text("@detail"),Metric("요청","@n")])
$base="기본"
$diff=false
c=Card("비교",[Select("기준",["기본","확장"],$base),Checkbox("차이만 표시",$diff),Metric("기본 가격 차이",["-",5,["if",["==",$base,"확장"],8,5]]),Reveal($diff,false,[Text("공통 지원"),Text("무료")])])
$show=false
d=Card("더 보기",[Checkbox("근거",$show),Text("측정 방법"),Reveal($show,true,[Text("세 번 측정했습니다.")])])
$quiz={answer:0,checked:0,hint:0}
quiz=Scene("캐시를 재사용하는 경우는?",$quiz,{answer:[0,2],checked:[0,1],hint:[0,1]},[Text(["if","@hint","이미 저장된 값입니다.",""]),Text(["if",["and","@checked",["==","@answer",2]],"정답",""]),Text(["if","@checked",["if",["==","@answer",1],"다시 가져와야 합니다.",["if",["==","@answer",2],"기존 값을 사용합니다.",""]],""])],"live",[
  {on:"action",target:"answer0",label:"실패",when:["not","@checked"],reason:"다시 풀기를 누르세요.",set:{answer:1}},
  {on:"action",target:"answer1",label:"적중",when:["not","@checked"],reason:"다시 풀기를 누르세요.",set:{answer:2}},
  {on:"action",target:"check",label:"정답 확인",when:"@answer",reason:"먼저 답을 선택하세요.",set:{checked:1}},
  {on:"action",target:"hint",label:"힌트",set:{hint:["not","@hint"]}},
  {on:"action",target:"retry",label:"다시 풀기",set:{answer:0,checked:0,hint:0}}])
root=Column([a,b,c,d,quiz])`;
const role = (page,role,name)=>page.getByRole(role,{name,exact:true});
const text = (page,value)=>page.getByText(value,{exact:true}).first();
exports.computed = `$n=3
qty=NumberInput("주문 수",$n)
chart=Chart("주문",["현재","두 배"],[$n,["*",$n,2]],"건")
base=["*",134289,0.012345]
saving=["*",["/",["*",134289,66.123456],100],["-",0.012345,0.012345]]
cache=Card("동일 단가",[Metric("예상 비용",["-",base,saving],"USD"),Metric("캐시 미사용",base,"USD"),Metric("예상 절감액",saving,"USD")])
$base="A"
root=Column([Metric("합계",["*",$n,0.1],"USD"),Select("기준",["A","B"],$base),Metric("단가 차이",["if",["==",$base,"A"],["-",0.4,0.1],["-",0.1,0.4]],"USD"),qty,chart,cache])`;
exports.Computed = async page=>{
  await text(page,"0.3").waitFor();
  await page.getByText("0.3",{exact:true}).nth(1).waitFor();
  await role(page,"radio","기준: B").click();
  await text(page,"-0.3").waitFor();
  await page.locator('[aria-label="현재: 3 건"]').first().waitFor();
  await role(page,"textbox","주문 수").fill("7");
  await page.locator('[aria-label="현재: 7 건"]').first().waitFor();
  await page.locator('[aria-label="두 배: 14 건"]').first().waitFor();
  await text(page,"1,657.797705").waitFor();
  assert.equal(await page.getByText("1,657.797705",{exact:true}).count(),2);
  await text(page,"캐시 미사용").waitFor();
  await text(page,"예상 절감액").waitFor();
  await text(page,"0").waitFor();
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
  await role(page,"radio","기준: 확장").click();
  await text(page,"-3").waitFor();
  await role(page,"checkbox","근거").click();
  await text(page,"세 번 측정했습니다.").waitFor();
  await role(page,"checkbox","근거").click();
  await text(page,"세 번 측정했습니다.").waitFor({state:"hidden"});
  await click("힌트");
  await text(page,"이미 저장된 값입니다.").waitFor();
  await click("실패");
  await click("정답 확인");
  await text(page,"다시 가져와야 합니다.").waitFor();
  await click("다시 풀기");
  await click("적중");
  await click("정답 확인");
  await text(page,"기존 값을 사용합니다.").waitFor();
};
