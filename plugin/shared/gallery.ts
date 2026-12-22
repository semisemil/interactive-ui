import { experienceGallery } from "./experience-gallery.ts";

export const gallery = [
  {id:"decision",title:"Choose a scope",description:"Priorities, trade-offs and follow-up questions",source:`$note = ""
note = TextInput("Constraint",$note)
scope = GuidedChoice("Release checks",[{id:"quick",title:"Smoke test",detail:"Ready in one hour. Checks sign-in only.",scores:{time:5,coverage:1}},{id:"core",title:"Core flows",detail:"Covers sign-in and payments in half a day.",scores:{time:4,coverage:4}},{id:"all",title:"Full regression",detail:"Covers edge cases. Takes two days.",scores:{time:1,coverage:5}}],{criteria:[{id:"time",title:"Finish quickly",weight:2},{id:"coverage",title:"Find defects",weight:3}],basis:"Sample estimates based on duration and coverage. Higher scores are better."},["note"])
questions = Button(["What is missing from the smoke test?","Which payments should we test?","What could we run in parallel?","How do we decide to roll back?"])
root = Column([note,scope,questions])`},
  {id:"boss",title:"Boss damage",description:"See how attack, defense and hit rate change the time to defeat a boss",source:`$attack=50
$defense=10
$rate=2
hit=["max",1,["-",$attack,$defense]]
dps=["*",hit,$rate]
damage=Metric("Damage per second",dps)
duration=["round",["/",400,dps],2]
time=Metric("Time to defeat",duration,"s")
battle=Play("Boss HP",{hp:400},{hp:["max",0,["-","@hp",dps]]},[Metric("Remaining","@hp","/ 400"),Metric("Elapsed",["min","@step",duration],"s"),Metric("Damage dealt",["-",400,"@hp"])])
Column([Text("400 HP. At least 1 damage per hit. Continuous DPS."),Slider("Attack",$attack,0,100),Slider("Defense",$defense,0,100),Slider("Hits per second",$rate,1,5),Row([damage,time]),battle])`},
  {id:"sample",title:"Size a component",description:"Adjust padding on the supplied button and review the values before sending",source:`$x=16
$y=8
sample=Sample("<button style='background:#2453ac;color:white;padding:8px 16px'>Add to bag</button>",{paddingInline:$x,paddingBlock:$y})
Column([sample,Slider("Horizontal (px)",$x,0,32),Slider("Vertical (px)",$y,0,24),Button("Use these values",[$x,$y])])`},
  {id:"shipments",title:"Cargo route",description:"Choose a chart point or stop to move along the route",source:`Play("Coastal route",{port:"A",km:0,load:4},[{port:"B",km:8,load:7},{port:"C",km:12,load:3},{port:"D",km:20,load:0}],[Track("Distance (km)",0,20,{at:"@km"}),Plot("Crates","line","@port",[["On board","@load"]],"",{rule:6}),Diagram("Ports",[["A","Port A"],["B","Port B"],["C","Port C"],["D","Port D"]],[["A","B"],["B","C"],["C","D"]],"@port")])`},
  {id:"audit-times",title:"Overlapping checks",description:"Change the inspection period and spot overlapping maintenance events",source:`$period=6
checks=Play("Machine checks",{h:0},[["<","@h",24],{h:["+","@h",1]}],[Plot("Hour","events","@h",[["Oil",["==",["mod","@h",4],0]],["Filter",["==",["mod","@h",$period],0]]])])
Column([Slider("Filter interval",$period,3,8),checks])`},
  {id:"packing",title:"Shelf space",description:"Move or swap items to compare the fit before applying",source:`$kits=[["d","Drill","Top"],["j","Jig","Top"],["w","Wire","Base"],["p","Pins","Base"]]
Kanban("Tool cabinet",["Top","Base"],$kits,{axis:true,sizes:{d:44,j:36,w:25,p:28},limit:72,unit:"cm"})`},
  {id:"horizon",title:"Sunset bearing",description:"Move the sun and its reflection across an illustrative horizon",source:`$s={x:200}
Scene("수평선에서 해를 좌우로 옮겨보세요",$s,{x:[48,312,4]},[Drawing(360,176,[["box",0,0,360,7,"#314477"],["box",0,6,360,7,"#434d80"],["box",0,12,360,7,"#555389"],["box",0,18,360,7,"#67598e"],["box",0,24,360,7,"#795e91"],["box",0,30,360,7,"#906490"],["box",0,36,360,7,"#a6698f"],["box",0,42,360,7,"#bb6e8a"],["box",0,48,360,7,"#ce7884"],["box",0,54,360,7,"#df817e"],["box",0,60,360,7,"#eb8c79"],["box",0,66,360,7,"#f59774"],["box",0,72,360,7,"#faa472"],["box",0,78,360,7,"#ffb276"],["box",0,84,360,7,"#ffbc7c"],["box",0,90,360,7,"#ffc886"],["box",0,96,360,7,"#ffce8a"],["box",0,102,360,7,"#ffd28b"],["circle",302,27,1,"#fff3cb"],["circle",80,14,1,"#fff3cb"],["circle",56,34,1,"#fff3cb"],["line",87,49,133,49,"#eea39b"],["line",61,54,104,54,"#eea39b"],["line",242,62,297,62,"#ffc097"],["circle","@x",92,26,"#ffe183"],["circle","@x",92,21,"#fff3bc"],["box",0,108,360,68,"#34517b"],["box",0,108,360,8,"#726794"],["box",0,116,360,8,"#545f88"],["box",["-","@x",23],109,46,3,"#ffcc85"],["box",["-","@x",15],116,34,2,"#ffb376"],["box",["-","@x",21],122,35,2,"#f6b683"],["box",["-","@x",12],129,28,2,"#ef9586"],["box",["-","@x",17],137,23,2,"#de8386"],["box",0,106,360,2,"#ffcd7c"],["line",180,31,180,54,"#f7e6db"],["text",180,17,"서쪽 270°","#ffffff"],["text",48,155,"237°","#ffffff"],["text",312,155,"303°","#ffffff"],["handle","@x",92,"x","해"]]),Metric("방위각",["+",225,["/","@x",4]],"°"),Text(["if",["==","@x",180],"정서쪽입니다.",["if",["<","@x",180],"정서보다 남쪽입니다.","정서보다 북쪽입니다."]])])`},
  {id:"case-width",title:"Watch dimensions",description:"Move one edge and keep the dial centered",source:`$dial={right:252}
Scene("시계 케이스 지름",$dial,{right:[228,280,2]},[Drawing(360,244,[["box",142,0,76,244,"#91624f"],["box",149,0,62,244,"#aa7962"],["box",137,46,86,152,"#b9c4d0"],["box","@right",115,8,14,"#c4cbd4"],["circle",180,122,["-","@right",180],"#b9c4d0"],["circle",180,122,["-","@right",185],"#152c44"],["ring",180,122,["-","@right",190],"#49627a"],["line",142,14,218,14,"#91624f"],["line",142,230,218,230,"#91624f"],["line",["+",180,["*",0,["-","@right",194]]],["-",122,["*",1,["-","@right",194]]],["+",180,["*",0,["-","@right",198]]],["-",122,["*",1,["-","@right",198]]],"#e6d6b0"],["line",["+",180,["*",0.5,["-","@right",194]]],["-",122,["*",0.866,["-","@right",194]]],["+",180,["*",0.5,["-","@right",198]]],["-",122,["*",0.866,["-","@right",198]]],"#e6d6b0"],["line",["+",180,["*",0.866,["-","@right",194]]],["-",122,["*",0.5,["-","@right",194]]],["+",180,["*",0.866,["-","@right",198]]],["-",122,["*",0.5,["-","@right",198]]],"#e6d6b0"],["line",["+",180,["*",1,["-","@right",194]]],["-",122,["*",0,["-","@right",194]]],["+",180,["*",1,["-","@right",198]]],["-",122,["*",0,["-","@right",198]]],"#e6d6b0"],["line",["+",180,["*",0.866,["-","@right",194]]],["-",122,["*",-0.5,["-","@right",194]]],["+",180,["*",0.866,["-","@right",198]]],["-",122,["*",-0.5,["-","@right",198]]],"#e6d6b0"],["line",["+",180,["*",0.5,["-","@right",194]]],["-",122,["*",-0.866,["-","@right",194]]],["+",180,["*",0.5,["-","@right",198]]],["-",122,["*",-0.866,["-","@right",198]]],"#e6d6b0"],["line",["+",180,["*",0,["-","@right",194]]],["-",122,["*",-1,["-","@right",194]]],["+",180,["*",0,["-","@right",198]]],["-",122,["*",-1,["-","@right",198]]],"#e6d6b0"],["line",["+",180,["*",-0.5,["-","@right",194]]],["-",122,["*",-0.866,["-","@right",194]]],["+",180,["*",-0.5,["-","@right",198]]],["-",122,["*",-0.866,["-","@right",198]]],"#e6d6b0"],["line",["+",180,["*",-0.866,["-","@right",194]]],["-",122,["*",-0.5,["-","@right",194]]],["+",180,["*",-0.866,["-","@right",198]]],["-",122,["*",-0.5,["-","@right",198]]],"#e6d6b0"],["line",["+",180,["*",-1,["-","@right",194]]],["-",122,["*",0,["-","@right",194]]],["+",180,["*",-1,["-","@right",198]]],["-",122,["*",0,["-","@right",198]]],"#e6d6b0"],["line",["+",180,["*",-0.866,["-","@right",194]]],["-",122,["*",0.5,["-","@right",194]]],["+",180,["*",-0.866,["-","@right",198]]],["-",122,["*",0.5,["-","@right",198]]],"#e6d6b0"],["line",["+",180,["*",-0.5,["-","@right",194]]],["-",122,["*",0.866,["-","@right",194]]],["+",180,["*",-0.5,["-","@right",198]]],["-",122,["*",0.866,["-","@right",198]]],"#e6d6b0"],["line",180,122,154,102,"#f8f4da"],["line",180,122,204,91,"#f8f4da"],["circle",180,122,4,"#ffbd54"],["line",["-",360,"@right"],122,"@right",122,"#ffa336"],["line",["-",360,"@right"],116,["-",360,"@right"],128,"#ffa336"],["handle","@right",122,"x","오른쪽 테두리"]]),Metric("지름",["/",["-","@right",180],2],"mm")])`},
  {id:"spread",title:"Two fixed centers",description:"Drag either edge to change a radius and compare the shared boundary",source:`$s={a:25,b:25}
Scene("Paint spread",$s,{a:[20,40,5],b:[20,40,5]},[Track("",-10,130,{unit:"cm",inside:[0,120],compare:[1,2],marks:[{label:"Red",color:"red",center:30,radius:"@a",drag:"resize"},{label:"Blue",color:"blue",center:90,radius:"@b",drag:"resize"}]})])`},
  {id:"trim",title:"Move and trim",description:"Keep the voice fixed, move the effect or trim an end, then apply once",source:`$fx={a:5,b:9}
Scene("Recording",$fx,{a:[0,11],b:[1,12]},[Track("",0,12,{unit:"s",compare:[1,2],marks:[{label:"Voice",from:2,to:6},{label:"Effect",from:"@a",to:"@b",drag:"both"}]}),Metric("Duration",["-","@b","@a"],"s")],"apply")`},
  {id:"intervals",title:"Shared room",description:"Drag a booking or either end to find gaps and overlaps",source:`$slots=[["a","Workshop",9,13],["b","Setup",12,14],["c","Interview",15,17]]
Track("Bookings",8,18,{step:0.5,unit:"h"},$slots)`},
  {id:"window",title:"Move the frame",description:"Drag the frame over a grid without moving the landmarks",source:`$corner=[2,2]
Grid("Frame",$corner,6,8,{window:[3,4],marks:[[1,4],[3,2],[4,5],[5,7]]})`},
  {id:"network",title:"Alternate routes",description:"Switch connections to trace which routes stay active",source:`$north=true
$south=false
map=Diagram("Routes",[["h","Hub"],["n","North"],["s","South"],["o","Office"]],[["h","n",$north],["h","s",$south],["s","o"],["n","o"]],{source:"h"})
Column([map,Checkbox("North line",$north),Checkbox("South line",$south)])`},
  {id:"swatch",title:"Choose a color",description:"Check the actual color and its hex code while adjusting the three channels",source:`$r=70
$g=154
$b=185
Column([Swatch("Color",[$r,$g,$b]),Slider("Red",$r,0,255),Slider("Green",$g,0,255),Slider("Blue",$b,0,255)])`},
  {id:"pins",title:"Place paired pins",description:"Toggle one pin and its reflection together. The center changes once.",source:`$pins=[]
Grid("Pin board",$pins,5,9,[["@r",["-",10,"@c"]]])`},
  {id:"index-cards",title:"Index cards",description:"Filter, reorder and move individual cards, then check the note for each one",source:`$cards=[["r","River","Draft"],["v","Valley","Draft"],["b","Bay","Print"]]
Kanban("Postcards",["Draft","Print"],$cards,{filter:true,order:true,notes:{r:"Crop left",v:"Needs title",b:"Approved"}})`},
  {id:"text-width",title:"Edit a sign",description:"Check each line against a character limit while typing",source:`$sign="Next train\\nDue in 4 minutes"
TextArea("Sign",$sign,12)`},
  {id:"balance",title:"Transfer stock",description:"Change the batch size. Both locations and their total update together.",source:`$n=3
moved=["min","@left",$n]
stock=Play("Move stock",{left:10,right:0},[[">","@left",0],{left:["-","@left",moved],right:["+","@right",moved]}],[Plot("Move","units","@step",[["Left","@left"],["Right","@right"]])])
Column([Slider("Units per move",$n,1,10),stock])`},
  {id:"stages",title:"Review process",description:"Follow one set of state changes in two displays",source:'Play("Review",{form:{done:0},stage:"Draft"},[{form:{done:2},stage:"Checking"},{form:{done:3},stage:"Approved"}],[Text("@stage"),Metric("Checks","@form.done","/ 3")])'},
  {id:"inputs",title:"Independent inputs",description:"Shared values across tabs, with an optional action",source:`$name = ""
$note = ""
$count = 2
$date = ""
$plan = ""
$features = []
$ready = false
$priority = 2
name = TextInput("Project",$name)
note = TextArea("Notes",$note)
count = NumberInput("Seats",$count)
date = DatePicker("Launch date",$date)
plan = Select("Tier",["Basic","Pro"],$plan)
features = MultiSelect("Features",["CSV","SSO","Audit log"],$features)
ready = Checkbox("Ready for launch",$ready)
priority = Slider("Priority",$priority,0,5)
details = Card("Project details",[name,note,count,date])
options = Card("Configuration",[plan,features,priority,ready])
review = Card("Review",[TextInput("Project name",$name),Button("Use this configuration",["name","note","count","date","plan","features","ready","priority"])])
root = Tabs("Launch setup",["Details","Options","Review"],[details,options,review])`},
  {id:"guided",title:"Guided choice",description:"A recommendation without preselecting an answer",source:`root = GuidedChoice("Delivery format",[{id:"summary",title:"Short summary",detail:"Fast to read. Leaves out implementation details."},{id:"table",title:"Side-by-side table",detail:"Shows the trade-offs side by side. Needs reliable criteria."}],"table")`},
  {id:"input-tabs",title:"Forms and tabs",description:"Multi-field answers and tab switching; preview sends nothing",source:`$answers = {}
form = InputForm("Release decisions",[{id:"name",label:"Your name",type:"text",required:true},{id:"notes",label:"Release notes",type:"textarea"},{id:"features",label:"Features",type:"multiselect",options:["Dark mode","CSV export","SSO"]},{id:"tier",label:"Tier",type:"select",options:["Standard","Pro"]},{id:"seats",label:"Seats",type:"number"},{id:"date",label:"Target date",type:"date"},{id:"approved",label:"Ready to proceed",type:"checkbox",required:true}],$answers)
summary = Card("Overview",[Text("Review the release and then share your decisions in the Answers tab."),Metric("Planned features",3)])
root = Tabs("Release review",["Answers","Overview"],[form,summary])`},
  {id:"work",title:"Project workspace",description:"Editable checklist and milestones",source:`$tasks = [{id:"t1",text:"Confirm requirements",done:true},{id:"t2",text:"Build components",done:false},{id:"t3",text:"Verify in Paseo",done:false}]
$milestones = [{id:"m1",text:"Design review",date:"2026-12-10",status:"done"},{id:"m2",text:"Release candidate",date:"2026-12-18",status:"in-progress"}]
root = Column([Table("Tasks",{edit:["done"]},$tasks),Table("Milestones",{edit:["date","status"]},$milestones)])`},
  {id:"plots",title:"Explore charts",description:"Line, stacked, scatter and heatmap with exact values",source:`daily = Plot("Daily volume","line",["Mon","Tue","Wed","Thu","Fri"],[{name:"Orders",values:[10,8,14,13,18]},{name:"Shipments",values:[9,8,12,14,16]}],"units")
totals = Plot("Net changes","stacked",["Mon","Tue","Wed","Thu","Fri"],[{name:"New",values:[8,13,6,9,12]},{name:"Returning",values:[2,3,4,5,2]},{name:"Cancelled",values:[-2,-4,-1,-3,-3]}])
latency = Plot("Response time by load","scatter",[1,2,5,10,25,50],[{name:"P95",values:[41,39,44,62,87,166]},{name:"P50",values:[33,32,33,37,45,56]}],"ms")
changes = Plot("Changes","heatmap",["Q1","Q2","Q3","Q4"],[{name:"North",values:[-5,2,3,7]},{name:"South",values:[4,-2,0,-1]},{name:"West",values:[6,5,-4,2]}],"%")
root = Tabs("Data explorer",["Line","Stacked","Scatter","Heatmap"],[daily,totals,latency,changes])`},
  {id:"file",title:"Workspace data",description:"Explicit load and a linked search field, no reads in previews",source:`$filter = ""
team = TextInput("Team filter",$filter)
report = DataView("Team totals","data/teams.csv","day",["actual","target"],"line",$filter)
root = Column([team,report])`},
  {id:"dashboard",title:"Dashboard",description:"Metrics, status, progress and comparison",source:`root = Column([Row([Metric("Active projects",12,"Across 3 teams"),Metric("Sprint progress","7 / 10","70%")]),Text("On track"),Chart("Weekly throughput",["Mon","Tue","Wed","Thu","Fri"],[3,8,5,12,9]),Chart("Response time (ms)",["Baseline","Candidate"],[320,190]),Card("Review complete",[Text("No blocking issues remain.")])])`},
  {id:"data",title:"Data and activity",description:"A responsive table and event timeline",source:`root = Column([Table("Release checklist",["Task","Owner","Effort","Target","Status"],[["Design","Mina","2d","Dec 10","Done"],["Build","Jin","5d","Dec 15","In progress"],["QA","Alex","3d","Dec 18","Pending"]]),Table("Recent activity",["Time","Event","Details"],[["09:00","Design approved","Ready for development"],["11:30","Build started","Component library updated"]])])`},
  {id:"organize",title:"Planning overview",description:"A board and calendar for project planning",source:`$date="2026-12-10"
Column([Row([Card("To do (2)",[Text("QA review"),Text("Write docs")]),Card("In progress (1)",[Text("Build components")]),Card("Done (1)",[Text("Design")])]),Select("December milestones",["2026-12-10","2026-12-18"],$date),Table("Milestones",["Date","Event"],[["2026-12-10","Review"],["2026-12-18","Release"]],[$date,"Date"])])`},
  {id:"planning",title:"Editable planning",description:"Move cards and reschedule events without an agent turn",source:`$cards = [{id:"c1",text:"QA review",status:"To do"},{id:"c2",text:"Build UI",status:"In progress"},{id:"c3",text:"Design",status:"Done"}]
$events = [{id:"e1",text:"Design review",date:"2026-12-10"},{id:"e2",text:"Release",date:"2026-12-18"}]
root = Column([Kanban("Release board",["To do","In progress","Done"],$cards),Table("Milestones",{edit:["date"],month:"2026-12"},$events)])`},
  {id:"diagram",title:"Flow diagram",description:"Explore a directed graph and inspect incoming and outgoing connections",source:`root = Diagram("Build flow",[{id:"a",text:"Requirements",detail:"Define a measurable acceptance condition."},{id:"b",text:"Design",detail:"Choose the interface and split build and verification work."},{id:"c",text:"Implementation",detail:"Connect the data, UI and interactions."},{id:"d",text:"Tests",detail:"Verify the acceptance condition independently."},{id:"e",text:"Release",detail:"Publish after both branches are complete."}],[{from:"a",to:"b"},{from:"b",to:"c"},{from:"b",to:"d"},{from:"c",to:"e"},{from:"d",to:"e"}])`},
  {id:"diagram-ko",title:"Multilingual diagram",description:"Korean and English labels in a flowchart",source:`root = Diagram("배포 흐름",[{id:"a",text:"사용자 요구사항 분석"},{id:"b",text:"설계 및 구현"},{id:"c",text:"품질 검증 및 사용자 리뷰"},{id:"d",text:"Release"}],[{from:"a",to:"b"},{from:"b",to:"c"},{from:"c",to:"d"}])`},
  {id:"forms",title:"Interactive controls",description:"Choice and calculator previews; nothing is sent",source:`$selected = {}
$quantity = 4
root = Column([InputForm("Choose a tier",[["tier","Tier","select",true,["Standard","Pro","Team"]]],$selected),NumberInput("Quantity",$quantity),Metric("Estimate",["*",$quantity,25])])`},
  {id:"report",title:"Benchmark report",description:"Benchmark metrics, chart and compact responsive table",source:`root = Column([Card("토큰 사용량",[Metric("일회성 UI","70.2%","","good"),Metric("지속 작업물","23.1%","","good"),Chart("전체 토큰 비교",["GenUI","A2UI","기존 Interactive UI","개선 인라인","개선 작업물"],[92296,189489,262477,78243,201911],"토큰")]),Table("모델 호출 횟수",["방식","모델 호출","UI 툴 호출"],[["기존",10,6],["개선 인라인",3,0],["개선 작업물",7.67,3.33]])])`},
  {id:"layout",title:"Layout",description:"Titled groups and status notes",source:`root = Column([Card("Release summary",[Text("One shared design system for chat and work panes."),Text("**Ready**")]),Card("Next step",[Text("Review the component gallery.")])])`},
  {id:"combined",title:"One reply",description:"A decision, optional questions and a note with one shared button",source:`$note = ""
scope = GuidedChoice("검증 범위",[{id:"core",title:"핵심 경로",detail:"결제까지 빠르게 확인하지만 예외 상황은 제외합니다."},{id:"all",title:"전체 회귀 검증",detail:"예외 상황도 확인하지만 이틀이 걸립니다."}],"core")
questions = Button(["예상 소요 시간은?","빠지는 검증 항목은?","실패하면 어떻게 대응하나요?"])
note = TextArea("추가 의견",$note)
send = Button("한 번에 전달",["scope","questions","note"])
root = Column([scope,questions,note,send])`},
  {id:"unit-price",title:"Estimate an order",description:"Edit quantity and unit price to update the total",source:'$qty=3\n$price=12\nColumn([NumberInput("Quantity",$qty),NumberInput("Unit price",$price),Metric("Order total",["*",$qty,$price],"USD")])'},
  {id:"threshold",title:"When is shipping free?",description:"Move one slider across the free delivery threshold",source:`$n=2
count=Slider("Items",$n,1,10)
goods=["*",$n,4]
shipping=["if",[">=",goods,20],0,3]
fee=Metric("Delivery",shipping,"USD")
total=Metric("Total",["+",goods,shipping],"USD")
Column([Text("4 USD each. Delivery is free from 20 USD."),count,Row([fee,total])])`},
  {id:"card-preview",title:"Tune a web card",description:"Preview typography, spacing and elevation before sending the settings",source:`$p=16
$r=12
$g=8
$f=14
$w=320
$s="Soft"
p=Slider("Padding (px)",$p,0,48,2)
r=Slider("Corner radius (px)",$r,0,32,2)
g=Slider("Gap (px)",$g,0,32,2)
f=Slider("Body font (px)",$f,10,24)
w=Slider("Width (px)",$w,200,500,10)
s=Select("Shadow",["None","Soft","Medium","Strong"],$s)
sample=Sample("<article style='display:flex;flex-direction:column;box-sizing:border-box;max-width:100%;border:1px solid currentColor'><strong>Release notes</strong><div>See what changed in this week’s update.</div></article>",{padding:$p,borderRadius:$r,gap:$g,fontSize:$f,width:$w,boxShadow:["if",["==",$s,"None"],"none",["if",["==",$s,"Soft"],"0 2px 6px #0002",["if",["==",$s,"Medium"],"0 4px 12px #0004","0 6px 18px #0006"]]]})
send=Button("Use these styles",["p","r","g","f","w","s"])
root=Column([sample,Row([p,r]),Row([g,f]),w,s,send])`},
  {id:"cache-cost",title:"Explore cache costs",description:"Compare estimated cost to uncached requests using example rates",source:`$n=10000
$h=60
n=Slider("Requests",$n,0,100000,1000)
h=Slider("Hit rate (%)",$h,0,100,5)
base=["*",$n,0.002]
saved=["*",["/",["*",$n,$h],100],0.0015]
cost=Metric("Estimated cost",["-",base,saved],"USD")
send=Button("Use this scenario",["n","h"])
root=Column([cost,Metric("Without cache",base,"USD"),Metric("Estimated savings",saved,"USD"),n,h,send])`},
  {id:"selection-sort",title:"Selection sort",description:"Compare each candidate and swap with the smallest remaining value",
    source:'Play("Selection sort",{a:[100,71,10,50,34]},["each","@a",{a:["swap","@a","@i",["argmin","@a","@i"]]}])'},
  {id:"bubble-sort",title:"Bubble sort",description:"Follow comparisons and swaps, including a pass that keeps the list unchanged",
    source:'Play("Bubble sort",{a:[16,8,12]},["pairs","@a",{a:["if",[">","@x","@y"],["swap","@a","@i","@j"],"@a"]},"repeat"])'},
  {id:"running-maximum",title:"Find the maximum",description:"Follow the largest value during a scan",
    source:'Play("Running maximum",{a:[4,1,3,2],best:"-"},[{best:["at","@a",["argmax","@a"]]}])'},
  {id:"prefix-sums",title:"Accumulate a sum",description:"See each running total replace the current number",
    source:'Play("Prefix sums",{a:[4,1,3,2]},["pairs","@a",{a:["set","@a","@j",["+","@x","@y"]]}])'},
  ...experienceGallery,
  {id:"links",title:"What if sales change?",description:"One slider updates a total and two bars. Show the math or filter the channel list.",source:`$qty=10
$price=15
$more=false
$channel="Online"
n=Slider("Orders",$qty,0,50)
p=NumberInput("Price (USD)",$price)
total=Metric("Revenue (USD)",["*","n","p"])
bars=Chart("Revenue by scenario",["Current","+5 orders"],[["*","n","p"],["*",["+","n",5],"p"]],"USD")
more=Checkbox("Show formula",$more)
detail=Reveal("more",true,[Text("**Revenue** = orders × price")])
channel=Select("Channel",["Online","Store"],$channel)
items=Table("Sales channels",["Channel","Location"],[["Online","Website"],["Store","Downtown"]],["channel","Channel"])
send=Button("Send scenario",["n","p","channel"])
root=Column([n,p,total,bars,more,detail,channel,items,send])`},
] as const;
