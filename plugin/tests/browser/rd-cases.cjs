// No guest code.
exports.Cinema=`$genre="다큐"
Column([Select("장르",["다큐","극영화"],$genre),Table("상영작",["제목","상영 시간","장르"],[["잔물결","54분","다큐"],["반딧불","82분","극영화"],["모래성","71분","다큐"],["소풍","65분","극영화"]],[$genre,"장르"])])`;

exports.Shelf=`$books=[["a","설원","읽고 싶은 책"],["b","저녁별","읽고 싶은 책"],["c","물결","읽는 중"],["d","나무","다 읽음"]]
Kanban("책장",["읽고 싶은 책","읽는 중","다 읽음"],$books,{})`;

exports.Dialect=`$quiz={answer:0,checked:0,hint:0}
quiz=Scene("‘파란 달 두 개’는?",$quiz,{answer:[0,3],checked:[0,1],hint:[0,1]},[Text(["if","@hint","색깔을 뜻하는 미로 시작하고, 수를 뜻하는 네로 끝나요.",""]),Text(["if",["and","@checked",["==","@answer",3]],"정답",""]),Text(["if","@checked",["if",["==","@answer",1],"사물과 수가 바뀌었어요. 달이 둘보다 먼저예요.",["if",["==","@answer",2],"수가 앞으로 왔어요. 둘을 맨 뒤로 옮겨 보세요.",["if",["==","@answer",3],"파란 → 달 → 둘, 순서가 맞아요.",""]]],""])],"live",[
  {on:"action",target:"answer0",label:"미네루",when:["not","@checked"],reason:"다시 풀기를 누르세요.",set:{answer:1}},
  {on:"action",target:"answer1",label:"네미루",when:["not","@checked"],reason:"다시 풀기를 누르세요.",set:{answer:2}},
  {on:"action",target:"answer2",label:"미루네",when:["not","@checked"],reason:"다시 풀기를 누르세요.",set:{answer:3}},
  {on:"action",target:"check",label:"정답 확인",when:"@answer",reason:"먼저 답을 선택하세요.",set:{checked:1}},
  {on:"action",target:"hint",label:"힌트",set:{hint:["not","@hint"]}},
  {on:"action",target:"retry",label:"다시 풀기",set:{answer:0,checked:0,hint:0}}])
Column([Text("미 = 파란, 루 = 달, 네 = 둘. 색깔 → 사물 → 수 순서로 붙여 씁니다."),quiz])`;

exports.Rhythm=`$gap=4
beat=Play("왼손 3박 · 양손이 다시 만날 때까지",{n:0},[["<","@n",["*",3,$gap]],{n:["+","@n",1]}],[Plot("박","events","@n",[["왼손",["==",["mod","@n",3],0]],["오른손",["==",["mod","@n",$gap],0]]])])
Column([Slider("오른손 간격 (박)",$gap,4,5),beat])`;

exports.Mirror=`u=["+","@p","@d"]
Play("구슬 반사 · 한 번에 3칸",{p:2,d:3,wall:null},[["<","@step",10],{p:["max",["-",0,u],["min",u,["-",16,u]]],d:["if",["<=",u,0],3,["if",[">=",u,8],-3,"@d"]],wall:["if",["<",u,0],0,["if",[">",u,8],8,null]]}],[Track("위치",0,8,{at:"@p",dir:"@d",via:"@wall"})])`;

exports.Deuce=`a=["+","@a",["==","@x","봄"]]
b=["+","@b",["==","@x","겨울"]]
diff=["-",a,b]
lead=["if",["==",diff,0],"동점",["if",[">=",diff,2],"봄 승리",["if",["<=",diff,-2],"겨울 승리",["if",[">",diff,0],"봄 리드","겨울 리드"]]]]
Play("탁구 듀스 · 두 점 앞서면 승리",{points:["봄","겨울","겨울","봄","봄","봄"],a:10,b:10,s:"동점",x1:0,x2:0},["each","@points",{a:a,b:b,s:lead,x1:["==","@x","봄"],x2:["==","@x","겨울"]}],[Plot("득점 순서","events","@step",[["봄","@x1"],["겨울","@x2"]]),Metric("봄","@a"),Metric("겨울","@b"),Metric("상황","@s")])`;

exports.Mosaic=`$n=1
tile=Play("A → AB · B → A",{a:$n,b:0},[["<","@step",8],{a:["+","@a","@b"],b:"@a"}],[Plot("세대","units","@step",[["A","@a"],["B","@b"]],"장",{flows:[["A","A","@a"],["A","B","@a"],["B","A","@b"]]})])
Column([Slider("처음 A (장)",$n,1,2),tile])`;

exports.Island=`$today="맑음"
isle=Play("맑을 확률 · 맑은 날 다음 80%, 흐린 날 다음 40%",{a:100,b:0,today:$today},[["<","@step",7],{a:["+",40,["*",0.4,"@a"]],b:["+",40,["*",0.4,"@b"]]}],[Plot("경과일","line","@step",[["맑음",["round","@a",2]],["흐림",["round","@b",2]]],"%",{focus:$today})])
Column([Select("오늘",["맑음","흐림"],$today),isle])`;

exports.Birthday=`Play("365일 중 생일이 같은 쌍이 하나 이상일 확률",{n:1,q:1},[["<","@n",30],{n:["+","@n",1],q:["/",["*","@q",["-",365,"@n"]],365]}],[Plot("인원","line","@n",[["확률",["round",["*",100,["-",1,"@q"]],2]]],"%",{rule:50}),Metric("비교 쌍",["/",["*","@n",["-","@n",1]],2])])`;

exports.Bisection=`$t=2
mid=["/",["+","@lo","@hi"],2]
lower=["<",["*",mid,mid],$t]
bis=Play("제곱근의 범위를 절반씩 좁히기",{lo:1,hi:2},[["<","@step",6],{lo:["if",lower,mid,"@lo"],hi:["if",lower,"@hi",mid]}],[Track("남은 구간",1,2,{from:"@lo",to:"@hi"})])
Column([Slider("목표",$t,2,3),bis])`;

exports.Pixel=`$cells=[]
Grid("좌우 대칭",$cells,7,7,[["@r",["-",8,"@c"]]])`;

exports.Caption=`$script="밤 기차\\n별빛 아래 걷는 길"
TextArea("자막",$script,8)`;

exports.Linked=`$pick="B"
$weight=2
run=Play("Compare",{n:0,node:"A"},[["<","@n",3],{n:["+","@n",1],node:"B"}],[Plot("Heights","line","@step",[["A","@n"],["B",["*","@n",$weight]]],"",{rule:3,focus:$pick}),Diagram("Map",[["A","A"],["B","B"]],[["A","B"]],$pick),Diagram("Visit",[["A","A"],["B","B"]],[["A","B"]],"@node"),Track("",0,5,{at:"@n",dir:1})])
Column([Select("Pick",["A","B"],$pick),Slider("Weight",$weight,1,5),run])`;

exports.Sliders=`$price=6200
$cost=2200
$rent=180000
Column([Slider("커피 판매가 (원)",$price,2000,8000,100),Slider("한 잔당 원가 (원)",$cost,500,3000,100),Slider("하루 고정비 (원)",$rent,50000,400000,10000)])`;

exports.Nodes='Diagram("전력 공급망",[["p","발전소"],["a","서부 변전소"],["b","동부 변전소","주변 지역의 전압을 조절합니다."],["h","병원"]],[["p","a"],["a","b"],["b","h"]])';

exports.Quick=`$list=[["a","새벽 A","전"],["b","한낮 B","전"],["c","새벽 C","전"],["d","새벽 D","후"]]
Kanban("순서 변경",["전","후"],$list,{order:true,filter:true,notes:{a:"푸른빛",c:"붉은빛"}})`;

exports.Signals=`$people=3
$line="직행"
$extra=false
on=["==",$line,"직행"]
need=["+",$people,["if",$extra,1,0]]
seats=["if",on,4,6]
gap=["-",seats,need]
status=["if",["<",gap,0],"자리 부족",["if",["==",gap,0],"만석","탑승 가능"]]
Column([Select("노선",["직행","경유"],$line),Slider("승객",$people,1,6),Checkbox("인솔자 동승",$extra),Text(status),Table("차량별 여유 좌석",["노선","탑승","남음","부족"],[[$line,need,["max",gap,0],["max",["-",0,gap],0]]])])`;

