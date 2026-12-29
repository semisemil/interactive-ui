import { experienceGallery } from "./experience-gallery.ts";

export const gallery = [
  {id:"decision",title:"Choose a scope",description:"Priorities, trade-offs and follow-up questions",source:`const state={note:""};
<box>
  <input id="note" label="Constraint" value={state.note} onChange={note=>({note})}/>
  <guidedchoice topic="Release checks" fields={["note"]}
    options={[["quick","Smoke test","One hour. Checks sign-in only.",[5,1]],["core","Core flows","Half a day. Covers sign-in and payments.",[4,4]],["all","Full regression","Two days. Includes edge cases.",[1,5]]]}
    recommendedId={{criteria:[["time","Finish quickly",2],["coverage","Find defects",3]],basis:"Example estimates based on duration and coverage. Higher scores are better."}}/>
  <button label={["What does the smoke test miss?","Which payments should we test?","What could we run in parallel?","When should we roll back?"]}/>
</box>`},
  {id:"boss",title:"Boss damage",description:"See how attack, defense and hit rate change the time to defeat a boss",source:`const state={attack:50,defense:10,rate:2,elapsed:0};
const damage=Math.max(1,state.attack-state.defense)*state.rate;
const hp=Math.max(0,400-Math.round(damage*state.elapsed));
const autoplay=false;
const tick=dt=>hp===0?{}:{elapsed:state.elapsed+dt};
<box title="Boss damage">
  <slider label="Attack" min={0} max={100} value={state.attack} onChange={attack=>({attack})}/>
  <slider label="Defense" min={0} max={100} value={state.defense} onChange={defense=>({defense})}/>
  <slider label="Hits per second" min={1} max={5} value={state.rate} onChange={rate=>({rate})}/>
  <text>{damage} damage per second. Time to defeat: {Math.round(40000/damage)/100} s.</text>
  <bar label="Remaining HP" value={hp} max={400}/>
  <button onClick={()=>({$play:!clock.running})}>{clock.running?"Pause":"Play"}</button>
  <button onClick={()=>({elapsed:0})}>Reset HP</button>
</box>`},
  {id:"sample",title:"Size a component",description:"Adjust padding on the supplied button and review the values before sending",source:`const state={x:16,y:8};
<box>
  <sample markup="<button style='background:#2453ac;color:white'>Add to bag</button>" styles={{paddingInline:state.x,paddingBlock:state.y}}/>
  <slider id="x" label="Horizontal (px)" min={0} max={32} value={state.x} onChange={x=>({x})}/>
  <slider id="y" label="Vertical (px)" min={0} max={24} value={state.y} onChange={y=>({y})}/>
  <button label="Use these values" fields={["x","y"]}/>
</box>`},
  {id:"shipments",title:"Cargo route",description:"Choose a chart point or stop to move along the route",source:`const state={port:0};
const names=["A","B","C","D"];
const km=[0,8,12,20];
const load=[4,8,3,0];
<box title="Cargo route">
  <drawing width={300} height={100}>
    {names.map((name,i)=><circle key={name} label={name} cx={30+km[i]*12} cy={70-load[i]*6} r={state.port===i?11:7} fill={state.port===i?"#e7993e":"#568ead"} onClick={()=>({port:i})}/>)}
    {names.map((name,i)=><label x={30+km[i]*12} y={92}>{name}</label>)}
  </drawing>
  <slider label="Stop" value={state.port} min={0} max={3} onChange={port=>({port})}/>
  <text>Port {names[state.port]}: {km[state.port]} km, {load[state.port]} crates on board.</text>
</box>`},
  {id:"audit-times",title:"Overlapping checks",description:"Change the inspection period and spot overlapping maintenance events",source:`const state={period:6};
const hours=[0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24];
<box>
  <slider label="Filter interval (hours)" value={state.period} min={3} max={8} onChange={period=>({period})}/>
  <plot title="Machine checks by hour" kind="heatmap" labels={hours} series={[["Oil",hours.map(h=>h%4===0?1:0)],["Filter",hours.map(h=>h%state.period===0?1:0)]]}/>
  <text>Both due at hours {hours.filter(h=>h%4===0 && h%state.period===0).join(", ")}.</text>
</box>`},
  {id:"packing",title:"Shelf space",description:"Move or swap items to compare the fit before applying",source:`const state={kits:[{id:"d",text:"Drill",status:"Top"},{id:"j",text:"Jig",status:"Top"},{id:"w",text:"Wire",status:"Base"},{id:"p",text:"Pins",status:"Base"}]};
<kanban title="Tool cabinet" columns={["Top","Base"]} items={state.kits} onChange={kits=>({kits})} quick={{axis:true,sizes:{d:44,j:36,w:25,p:28},limit:72,unit:"cm"}}/>`},
  {id:"horizon",title:"Sunset bearing",description:"Move the sun and its reflection across an illustrative horizon",source:`const state={x:200};
const bearing=225+state.x/4;
<box title="Sunset bearing">
  <drawing width={360} height={176}>
    {[0,1,2,3,4,5,6,7,8].map(i=>[0,1,2,3,4,5].map(j=><line x1={0} y1={i*12+j*2+1} x2={360} y2={i*12+j*2+1} stroke={i<3?"#52658e":i<6?"#ac7e87":"#f09a71"}/>))}
    <circle label="Sun" cx={state.x} cy={86} r={21} fill="#fff2ad" onDrag={x=>({x:Math.min(312,Math.max(48,Math.round(x)))})}/>
    {[1,2,3,4].map(i=><line x1={state.x-24+i*3} y1={108+i*6} x2={state.x+24-i*3} y2={108+i*6} stroke="#e9ab65"/>)}
    <label x={180} y={161}>West 270°</label>
  </drawing>
  <text>{bearing}°: {bearing===270?"due west":bearing>270?"north of west":"south of west"}</text>
</box>`},
  {id:"workspace-image",title:"Workspace image",description:"Reveal a workspace screenshot on demand",source:`<details title="첫 화면 보기"><image path="shots/home.webp" alt="상품과 주문 현황이 보이는 첫 화면"/></details>`},
  {id:"image-point",title:"Choose a position",description:"Tap a floor plan to move a marker",source:`const state={x:50,y:50};
<box>
  <drawing src="maps/hall.png" label="배치도" onClick={(x,y)=>({x,y})}>
    <circle cx={state.x} cy={state.y} r={3.5} fill="#d24b25"/>
  </drawing>
  <text>선택 위치: {Math.round(state.x)}, {Math.round(state.y)}</text>
</box>`},
  {id:"image-region",title:"Select a region",description:"Toggle a highlight or drag its center",source:`const state={x:60,y:40,selected:false};
<drawing src="shots/list.jpg" width={200} height={120} label="목록 영역">
  <rect x={state.x-30} y={state.y-15} width={60} height={30} stroke="#0867df"
    fill={state.selected?"#0867df44":"transparent"} label="강조 전환" onClick={()=>({selected:!state.selected})}/>
  <circle cx={state.x} cy={state.y} r={4} label="영역 이동"
    onDrag={(x,y)=>({x:Math.max(30,Math.min(170,x)),y:Math.max(15,Math.min(105,y))})}/>
</drawing>`},
  {id:"case-width",title:"Watch dimensions",description:"Move one edge and keep the dial centered",source:`const state={r:72};
const angle=i=>i*Math.PI/6;
<box title="Watch dimensions">
  <drawing width={360} height={244}>
    <circle cx={180} cy={122} r={state.r} fill="#b9c4d0"/>
    <circle cx={180} cy={122} r={state.r-5} fill="#152c44"/>
    {[0,1,2,3,4,5,6,7,8,9,10,11].map(i=><circle cx={180+(state.r-13)*Math.cos(angle(i))} cy={122+(state.r-13)*Math.sin(angle(i))} r={2} fill="#e6d6b0"/>)}
    <line x1={154} y1={102} x2={180} y2={122} stroke="#f8f4da"/>
    <line x1={180} y1={122} x2={204} y2={91} stroke="#f8f4da"/>
    <circle label="Right edge" cx={180+state.r} cy={122} r={7} fill="#ffa336" onDrag={x=>({r:Math.max(48,Math.min(100,Math.round(x-180)))})}/>
  </drawing>
  <text>Diameter: {state.r/2} mm</text>
</box>`},
  {id:"spread",title:"Two fixed centers",description:"Drag either edge to change a radius and compare the shared boundary",source:`const state={a:25,b:25};
const radius=x=>Math.max(20,Math.min(40,Math.round(x)));
<box title="Paint spread">
  <drawing width={320} height={180}>
    <circle cx={100} cy={90} r={2*state.a} fill="#c04b5366"/>
    <circle cx={220} cy={90} r={2*state.b} fill="#477add66"/>
    <circle label="Red radius" cx={100-state.a*2} cy={90} r={7} onDrag={x=>({a:radius((100-x)/2)})}/>
    <circle label="Blue radius" cx={220+state.b*2} cy={90} r={7} onDrag={x=>({b:radius((x-220)/2)})}/>
  </drawing>
  <text>{state.a+state.b>60?"Overlap":"Gap"}: {Math.abs(state.a+state.b-60)} cm</text>
</box>`},
  {id:"trim",title:"Move and trim",description:"Keep the voice fixed, move the effect or trim an end, then apply once",source:`const state={a:5,b:9,start:5,end:9};
const clamp=(x,min,max)=>Math.min(max,Math.max(min,Math.round((x-20)/24)));
<box title="Recording">
  <drawing width={328} height={120}>
    <line x1={68} y1={24} x2={164} y2={24} stroke="#4d9a77"/>
    <label x={116} y={42}>Voice (2–6 s)</label>
    <line x1={20+24*state.a} y1={76} x2={20+24*state.b} y2={76} stroke="#4380b2"/>
    <circle label="Start" cx={20+24*state.a} cy={76} r={7} onDrag={x=>({a:clamp(x,0,state.b-1)})}/>
    <circle label="End" cx={20+24*state.b} cy={76} r={7} onDrag={x=>({b:clamp(x,state.a+1,12)})}/>
    <circle label="Move" cx={20+12*(state.a+state.b)} cy={76} r={6} onDrag={x=>{const d=state.b-state.a;const a=clamp(x-12*d,0,12-d);return {a,b:a+d}}}/>
    <label x={164} y={107}>Effect: {state.a}–{state.b} s</label>
  </drawing>
  <text>Applied: {state.start}–{state.end} s</text>
  <button onClick={()=>({start:state.a,end:state.b})}>Apply</button>
  <button onClick={()=>({a:state.start,b:state.end})}>Cancel</button>
</box>`},
  {id:"intervals",title:"Shared room",description:"Drag a booking or either end to find gaps and overlaps",source:`const state={slots:[["a","Workshop",9,13],["b","Setup",12,14],["c","Interview",15,17]]};
<track title="Bookings" min={8} max={18} mark={{step:0.5,unit:"h"}} spans={state.slots} onChange={slots=>({slots})}/>`},
  {id:"window",title:"Move the frame",description:"Drag the frame over a grid without moving the landmarks",source:`const state={corner:[2,2]};
<grid label="Frame" rows={6} cols={8} transforms={{"window":[3,4],marks:[[1,4],[3,2],[4,5],[5,7]]}} value={state.corner} onChange={corner=>({corner})}/>`},
  {id:"network",title:"Alternate routes",description:"Switch connections to trace which routes stay active",source:`const state={north:true,south:false};
<box>
  <diagram title="Routes" nodes={[["h","Hub"],["n","North"],["s","South"],["o","Office"]]} edges={[["h","n",state.north],["h","s",state.south],["s","o"],["n","o"]]} focus={{source:"h"}}/>
  <input type="checkbox" label="North line" value={state.north} onChange={north=>({north})}/>
  <input type="checkbox" label="South line" value={state.south} onChange={south=>({south})}/>
</box>`},
  {id:"swatch",title:"Choose a color",description:"Check the actual color and its hex code while adjusting the three channels",source:`const state={r:70,g:154,b:185};
<box>
  <swatch title="Color" rgb={[state.r,state.g,state.b]}/>
  <slider label="Red" value={state.r} min={0} max={255} onChange={r=>({r})}/>
  <slider label="Green" value={state.g} min={0} max={255} onChange={g=>({g})}/>
  <slider label="Blue" value={state.b} min={0} max={255} onChange={b=>({b})}/>
</box>`},
  {id:"pins",title:"Place paired pins",description:"Toggle one pin and its reflection together. The center changes once.",source:`const state={pins:[]};
const mirror=p=>[p[0],10-p[1]];
const has=(pins,p)=>pins.some(v=>v[0]===p[0] && v[1]===p[1]);
const toggle=pins=>pins.length>state.pins.length?{pins:pins.concat(pins.map(mirror).filter(p=>!has(pins,p)))}:{pins:pins.filter(p=>has(pins,mirror(p)))};
<grid label="Pin board" value={state.pins} rows={5} cols={9} onChange={toggle}/>`},
  {id:"index-cards",title:"Index cards",description:"Filter, reorder and move individual cards, then check the note for each one",source:`const state={cards:[{id:"r",text:"River",status:"Draft"},{id:"v",text:"Valley",status:"Draft"},{id:"b",text:"Bay",status:"Print"}]};
<kanban title="Postcards" columns={["Draft","Print"]} items={state.cards} onChange={cards=>({cards})} quick={{filter:true,order:true,notes:{r:"Crop left",v:"Needs title",b:"Approved"}}}/>`},
  {id:"text-width",title:"Edit a sign",description:"Check each line against a character limit while typing",source:`const state={sign:"Next train\\nDue in 4 minutes"};
<input type="textarea" label="Sign" lineLimit={12} value={state.sign} onChange={sign=>({sign})}/>`},
  {id:"balance",title:"Transfer stock",description:"Change the batch size. Both locations and their total update together.",source:`const state={left:10,n:3};
<box title="Move stock">
  <slider label="Units per move" min={1} max={10} value={state.n} onChange={n=>({n})}/>
  <chart title="Stock" labels={["Left","Right","Total"]} values={[state.left,10-state.left,10]}/>
  <button onClick={()=>({left:Math.max(0,state.left-state.n)})}>Move batch</button>
  <button onClick={()=>({left:10})}>Reset</button>
</box>`},
  {id:"stages",title:"Review process",description:"Follow one set of state changes in two displays",source:`const state={stage:0};
<box title="Review">
  <text>{["Draft","Checking","Approved"][state.stage]}</text>
  <metric title="Checks" value={[0,2,3][state.stage]} note="/ 3"/>
  <button onClick={()=>({stage:(state.stage+1)%3})}>{state.stage===2?"Restart":"Next"}</button>
</box>`},
  {id:"inputs",title:"Independent inputs",description:"Shared values across tabs, with an optional action",source:`const state={name:"",note:"",count:2,date:"",plan:"",features:[],ready:false,priority:2};
<tabs title="Launch setup" labels={["Details","Options","Review"]}>
  <box title="Project details">
    <input id="name" type="text" label="Project" value={state.name} onChange={name=>({name})}/>
    <input id="note" type="textarea" label="Notes" value={state.note} onChange={note=>({note})}/>
    <input id="count" type="number" label="Seats" value={state.count} onChange={count=>({count})}/>
    <input id="date" type="date" label="Launch date" value={state.date} onChange={date=>({date})}/>
  </box>
  <box title="Configuration">
    <input id="plan" type="select" label="Tier" options={["Basic","Pro"]} value={state.plan} onChange={plan=>({plan})}/>
    <input id="features" type="multiselect" label="Features" options={["CSV","SSO","Audit log"]} value={state.features} onChange={features=>({features})}/>
    <slider id="priority" label="Priority" value={state.priority} min={0} max={5} onChange={priority=>({priority})}/>
    <input id="ready" type="checkbox" label="Ready for launch" value={state.ready} onChange={ready=>({ready})}/>
  </box>
  <box title="Review">
    <input label="Project name" value={state.name} onChange={name=>({name})}/>
    <button label="Use this configuration" fields={["name","note","count","date","plan","features","ready","priority"]}/>
  </box>
</tabs>`},
  {id:"guided",title:"Guided choice",description:"A recommendation without preselecting an answer",source:`<guidedchoice topic="Delivery format" options={[["summary","Short summary","Fast to read. Leaves out implementation details."],["table","Side-by-side table","Highlights trade-offs. Needs reliable criteria."]]} recommendedId="table"/>`},
  {id:"input-tabs",title:"Forms and tabs",description:"Multi-field answers and tab switching; preview sends nothing",source:`const state={answers:{}};
const questions=[["name","Your name","text",true],["notes","Release notes","textarea"],["features","Features","multiselect",false,["Dark mode","CSV export","SSO"]],["tier","Tier","select",false,["Standard","Pro"]],["seats","Seats","number"],["date","Target date","date"],["approved","Ready to proceed","checkbox",true]];
<tabs title="Release review" labels={["Answers","Overview"]}>
  <inputform id="release" title="Release decisions" answers={state.answers} fields={questions} onChange={answers=>({answers})}/>
  <box title="Overview"><text>Review the release before sharing your decisions.</text><metric title="Planned features" value={3}/></box>
</tabs>`},
  {id:"work",title:"Project workspace",description:"Editable checklist and milestones",source:`const state={tasks:[["t1","Confirm requirements",true],["t2","Build components",false],["t3","Verify in Paseo",false]],milestones:[["m1","Design review","2026-12-10","done"],["m2","Release candidate","2026-12-18","in-progress"]]};
<box>
  <table title="Tasks" fields="done" rows={state.tasks} onChange={tasks=>({tasks})}/>
  <table title="Milestones" fields="date status" rows={state.milestones} onChange={milestones=>({milestones})}/>
</box>`},
  {id:"plots",title:"Explore charts",description:"Line, stacked, scatter and heatmap with exact values",source:`const days=["Mon","Tue","Wed","Thu","Fri"];
<tabs title="Data explorer" labels={["Line","Stacked","Scatter","Heatmap"]}>
  <plot title="Daily volume" kind="line" labels={days} series={[["Orders",[10,8,14,13,18]],["Shipments",[9,8,12,14,16]]]} unit="units"/>
  <plot title="Net changes" kind="stacked" labels={days} series={[["New",[8,13,6,9,12]],["Returning",[2,3,4,5,2]],["Cancelled",[-2,-4,-1,-3,-3]]]}/>
  <plot title="Response time by load" kind="scatter" labels={[1,2,5,10,25,50]} series={[["P95",[41,39,44,62,87,166]],["P50",[33,32,33,37,45,56]]]} unit="ms"/>
  <plot title="Changes" kind="heatmap" labels={["Q1","Q2","Q3","Q4"]} series={[["North",[-5,2,3,7]],["South",[4,-2,0,-1]],["West",[6,5,-4,2]]]} unit="%"/>
</tabs>`},
  {id:"file",title:"Workspace data",description:"Explicit load and a linked search field, no reads in previews",source:`const state={filter:""};
<box>
  <input id="filter" type="text" label="Team filter" value={state.filter} onChange={filter=>({filter})}/>
  <dataview title="Team totals" path="data/teams.csv" x="day" series={["actual","target"]} kind="line" filter={state.filter}/>
</box>`},
  {id:"dashboard",title:"Dashboard",description:"Metrics, status, progress and comparison",source:`<box>
  <box row><metric title="Active projects" value={12} note="Across 3 teams"/><metric title="Sprint progress" value="7 / 10" note="70%"/></box>
  <text>On track</text>
  <chart title="Weekly throughput" labels={["Mon","Tue","Wed","Thu","Fri"]} values={[3,8,5,12,9]}/>
  <chart title="Response time (ms)" labels={["Baseline","Candidate"]} values={[320,190]}/>
  <box title="Review complete"><text>No blocking issues remain.</text></box>
</box>`},
  {id:"data",title:"Data and activity",description:"A responsive table and event timeline",source:`<box>
  <table title="Release checklist" columns={["Task","Owner","Effort","Target","Status"]} rows={[["Design","Mina","2d","Dec 10","Done"],["Build","Jin","5d","Dec 15","In progress"],["QA","Alex","3d","Dec 18","Pending"]]}/>
  <table title="Recent activity" columns={["Time","Event","Details"]} rows={[["09:00","Design approved","Ready for development"],["11:30","Build started","Component library updated"]]}/>
</box>`},
  {id:"organize",title:"Planning overview",description:"A board and calendar for project planning",source:`const state={date:"2026-12-10"};
const rows=[["2026-12-10","Review"],["2026-12-18","Release"]];
<box>
  <box row>
    <box title="To do (2)"><text>QA review</text><text>Write docs</text></box>
    <box title="In progress (1)"><text>Build components</text></box>
    <box title="Done (1)"><text>Design</text></box>
  </box>
  <input id="date" type="select" label="December milestones" options={["2026-12-10","2026-12-18"]} value={state.date} onChange={date=>({date})}/>
  <table title="Milestones" columns={["Date","Event"]} rows={rows.filter(row=>row[0]===state.date)}/>
</box>`},
  {id:"planning",title:"Editable planning",description:"Move cards and reschedule events without an agent turn",source:`const state={cards:[{id:"c1",text:"QA review",status:"To do"},{id:"c2",text:"Build UI",status:"In progress"},{id:"c3",text:"Design",status:"Done"}],events:[["e1","Design review","2026-12-10"],["e2","Release","2026-12-18"]]};
<box>
  <kanban title="Release board" columns={["To do","In progress","Done"]} items={state.cards} onChange={cards=>({cards})}/>
  <table title="Milestones" columns={{edit:["date"],month:"2026-12"}} rows={state.events} onChange={events=>({events})}/>
</box>`},
  {id:"mermaid-pie",title:"Traffic sources",description:"Select a slice or legend entry to inspect its definition",source:`<diagram mermaid={\`pie
    "Direct" : 45
    "Search" : 55\`} details={{nodes:{Direct:"Includes visits with no referrer.",Search:"Excludes paid campaigns."}}}/>`},
  {id:"mermaid",title:"Payment sequence",description:"Select participants and messages directly",source:`<diagram mermaid={\`sequenceDiagram
    Customer->>Shop: Order
    Shop->>Bank: Authorize
    Bank-->>Shop: Approved
    Shop-->>Customer: Confirmed\`} details={{nodes:{Bank:"Checks the available credit limit."},messages:["","The shop sends a payment token, not the card number."]}}/>`},
  {id:"diagram",title:"Flow diagram",description:"Explore a directed graph and inspect incoming and outgoing connections",source:`<diagram title="Build flow" nodes={[["a","Requirements","Define a measurable acceptance condition."],["b","Design","Choose an interface."],["c","Implementation","Connect data, UI and interactions."],["d","Tests","Verify the result independently."],["e","Release","Publish after both branches finish."]]} edges={[["a","b"],["b","c"],["b","d"],["c","e"],["d","e"]]}/>`},
  {id:"diagram-ko",title:"Multilingual diagram",description:"Korean and English labels in a flowchart",source:`<diagram title="배포 흐름" nodes={[["a","사용자 요구사항 분석"],["b","설계 및 구현"],["c","품질 검증 및 사용자 리뷰"],["d","Release"]]} edges={[["a","b"],["b","c"],["c","d"]]}/>`},
  {id:"forms",title:"Interactive controls",description:"Choice and calculator previews; nothing is sent",source:`const state={selected:{},quantity:4};
<box>
  <inputform id="tier" title="Choose a tier" fields={[["tier","Tier","select",true,["Standard","Pro","Team"]]]} answers={state.selected} onChange={selected=>({selected})}/>
  <input id="quantity" type="number" label="Quantity" value={state.quantity} onChange={quantity=>({quantity})}/>
  <metric title="Estimate" value={state.quantity*25}/>
</box>`},
  {id:"report",title:"Benchmark report",description:"Benchmark metrics, chart and compact responsive table",source:`<box>
  <box title="토큰 사용량">
    <metric title="일회성 UI" value="70.2%" tone="good"/>
    <metric title="지속 작업물" value="23.1%" tone="good"/>
    <chart title="전체 토큰 비교" labels={["GenUI","A2UI","기존 Interactive UI","개선 인라인","개선 작업물"]} values={[92296,189489,262477,78243,201911]} unit="토큰"/>
  </box>
  <table title="모델 호출 횟수" columns={["방식","모델 호출","UI 툴 호출"]} rows={[["기존",10,6],["개선 인라인",3,0],["개선 작업물",7.67,3.33]]}/>
</box>`},
  {id:"layout",title:"Layout",description:"Titled groups and status notes",source:`<box>
  <box title="Release summary"><text>One shared design system for chat and work panes.</text><text bold>Ready</text></box>
  <box title="Next step"><text>Review the component gallery.</text></box>
</box>`},
  {id:"combined",title:"One reply",description:"A decision, optional questions and a note with one shared button",source:`const state={note:""};
<box>
  <guidedchoice id="scope" topic="검증 범위" options={[["core","핵심 경로","결제까지 빠르게 확인하지만 예외 상황은 제외합니다."],["all","전체 회귀 검증","예외 상황도 확인하지만 이틀이 걸립니다."]]} recommendedId="core"/>
  <button id="questions" label={["예상 소요 시간은?","빠지는 검증 항목은?","실패하면 어떻게 대응하나요?"]}/>
  <input id="note" type="textarea" label="추가 의견" value={state.note} onChange={note=>({note})}/>
  <button label="한 번에 전달" fields={["scope","questions","note"]}/>
</box>`},
  {id:"unit-price",title:"Estimate an order",description:"Edit quantity and unit price to update the total",source:`const state={qty:3,price:12};
<box>
  <input id="qty" type="number" label="Quantity" value={state.qty} onChange={qty=>({qty})}/>
  <input id="price" type="number" label="Unit price" value={state.price} onChange={price=>({price})}/>
  <metric title="Order total" value={state.qty*state.price} note="USD"/>
</box>`},
  {id:"threshold",title:"When is shipping free?",description:"Move one slider across the free delivery threshold",source:`const state={n:2};
const goods=state.n*4;
const fee=goods>=20?0:3;
<box>
  <text>4 USD each. Delivery is free from 20 USD.</text>
  <slider label="Items" min={1} max={10} value={state.n} onChange={n=>({n})}/>
  <box row><metric title="Delivery" value={fee} note="USD"/><metric title="Total" value={goods+fee} note="USD"/></box>
</box>`},
  {id:"card-preview",title:"Tune a web card",description:"Preview typography, spacing and elevation before sending the settings",source:`const state={padding:16,radius:12,gap:8,font:14,width:320,shadow:"Soft"};
const shadow={None:"none",Soft:"0 2px 6px #0002",Medium:"0 4px 12px #0004",Strong:"0 6px 18px #0006"};
<box>
  <sample markup="<article style='display:flex;flex-direction:column;box-sizing:border-box;max-width:100%;border:1px solid currentColor'><strong>Release notes</strong><div>See what changed in this week’s update.</div></article>" styles={{padding:state.padding,borderRadius:state.radius,gap:state.gap,fontSize:state.font,width:state.width,boxShadow:shadow[state.shadow]}}/>
  <slider id="padding" label="Padding (px)" min={0} max={48} step={2} value={state.padding} onChange={padding=>({padding})}/>
  <slider id="radius" label="Corner radius (px)" min={0} max={32} step={2} value={state.radius} onChange={radius=>({radius})}/>
  <slider id="gap" label="Gap (px)" min={0} max={32} step={2} value={state.gap} onChange={gap=>({gap})}/>
  <slider id="font" label="Body font (px)" min={10} max={24} step={1} value={state.font} onChange={font=>({font})}/>
  <slider id="width" label="Width (px)" min={200} max={500} step={10} value={state.width} onChange={width=>({width})}/>
  <input id="shadow" type="select" label="Shadow" options={["None","Soft","Medium","Strong"]} value={state.shadow} onChange={shadow=>({shadow})}/>
  <button label="Use these styles" fields={["padding","radius","gap","font","width","shadow"]}/>
</box>`},
  {id:"cache-cost",title:"Explore cache costs",description:"Compare estimated cost to uncached requests using example rates",source:`const state={n:10000,h:60};
const base=state.n*0.002;
const saved=state.n*state.h/100*0.0015;
<box>
  <metric title="Estimated cost" value={base-saved} note="USD"/>
  <metric title="Without cache" value={base} note="USD"/>
  <metric title="Estimated savings" value={saved} note="USD"/>
  <slider id="n" label="Requests" min={0} max={100000} step={1000} value={state.n} onChange={n=>({n})}/>
  <slider id="h" label="Hit rate (%)" min={0} max={100} step={5} value={state.h} onChange={h=>({h})}/>
  <button label="Use this scenario" fields={["n","h"]}/>
</box>`},
  {id:"selection-sort",title:"Selection sort",description:"Compare each candidate and swap with the smallest remaining value",source:`const state={a:[100,71,10,50,34],i:0,j:1,best:0};
const a=state.a;
const i=state.i;
const autoplay=false;
const tick=dt=>{
  const j=state.j;
  const best=a[j]<a[state.best]?j:state.best;
  return i>=a.length-1?{}:j<a.length?{best,j:j+1}:{i:i+1,j:i+2,best:i+1,a:a.map((x,k)=>k===i?a[best]:k===best?a[i]:x)};
};
<box>
  <text>{a.join(", ")}</text>
  <text>{i>=a.length-1?"Sorted":state.j<a.length?"Compare "+a[state.j]+" with "+a[state.best]:"Place "+a[state.best]+" at index "+i}</text>
  <box row>
    <button onClick={()=>({$step:-1})}>Back</button>
    <button disabled={i>=a.length-1} onClick={()=>clock.position<clock.last?{$step:1}:tick(1/30)}>Next</button>
    <button onClick={()=>({$seek:0})}>Start over</button>
  </box>
</box>`},
  {id:"bubble-sort",title:"Bubble sort",description:"Follow comparisons and swaps, including a pass that keeps the list unchanged",source:`const state={a:[16,8,12],i:0,changed:false,sorted:false};
const a=state.a;
const i=state.i;
const autoplay=false;
const tick=dt=>{
  const swap=a[i]>a[i+1];
  const end=i===a.length-2;
  return state.sorted?{}:{i:end?0:i+1,changed:end?false:state.changed||swap,sorted:end&&!state.changed&&!swap,a:swap?a.map((x,k)=>k===i?a[i+1]:k===i+1?a[i]:x):a};
};
<box>
  <text>{a.join(", ")}</text>
  <text>{state.sorted?"Sorted: unchanged pass":"Compare "+a[i]+" and "+a[i+1]}</text>
  <box row>
    <button onClick={()=>({$step:-1})}>Back</button>
    <button disabled={state.sorted} onClick={()=>clock.position<clock.last?{$step:1}:tick(1/30)}>Next</button>
    <button onClick={()=>({$seek:0})}>Start over</button>
  </box>
</box>`},
  {id:"running-maximum",title:"Find the maximum",description:"Follow the largest value during a scan",source:`const state={a:[4,1,3,2],i:0,best:null};
const a=state.a;
const i=state.i;
const autoplay=false;
const tick=dt=>i>=a.length?{}:{i:i+1,best:i===0?a[i]:Math.max(state.best,a[i])};
<box>
  <text>{a.join(", ")}</text>
  <text>Scanned: {i} / {a.length}. Maximum: {i?state.best:"—"}</text>
  <box row>
    <button onClick={()=>({$step:-1})}>Back</button>
    <button disabled={i>=a.length} onClick={()=>clock.position<clock.last?{$step:1}:tick(1/30)}>Next</button>
    <button onClick={()=>({$seek:0})}>Start over</button>
  </box>
</box>`},
  {id:"prefix-sums",title:"Accumulate a sum",description:"See each running total replace the current number",source:`const state={a:[4,1,3,2],i:1};
const a=state.a;
const i=state.i;
const autoplay=false;
const tick=dt=>i>=a.length?{}:{i:i+1,a:a.map((x,k)=>k===i?x+a[k-1]:x)};
<box>
  <text>{a.join(", ")}</text>
  <text>Sum of first {i} terms: {a[i-1]}</text>
  <box row>
    <button onClick={()=>({$step:-1})}>Back</button>
    <button disabled={i>=a.length} onClick={()=>clock.position<clock.last?{$step:1}:tick(1/30)}>Next</button>
    <button onClick={()=>({$seek:0})}>Start over</button>
  </box>
</box>`},
  ...experienceGallery,
  {id:"links",title:"What if sales change?",description:"One slider updates a total and two bars. Show the math or filter the channel list.",source:`const state={qty:10,price:15,more:false,channel:"Online"};
const total=state.qty*state.price;
const rows=[["Online","Website"],["Store","Downtown"]];
<box>
  <slider id="qty" label="Orders" min={0} max={50} value={state.qty} onChange={qty=>({qty})}/>
  <input id="price" type="number" label="Price (USD)" value={state.price} onChange={price=>({price})}/>
  <metric title="Revenue (USD)" value={total}/>
  <chart title="Revenue by scenario" labels={["Current","+5 orders"]} values={[total,(state.qty+5)*state.price]} unit="USD"/>
  <input id="more" type="checkbox" label="Show formula" value={state.more} onChange={more=>({more})}/>
  {state.more?<math tex={"R="+state.qty+"\\\\times "+state.price+"="+total}/>:null}
  <input id="channel" type="select" label="Channel" options={["Online","Store"]} value={state.channel} onChange={channel=>({channel})}/>
  <table title="Sales channels" columns={["Channel","Location"]} rows={rows.filter(row=>row[0]===state.channel)}/>
  <button label="Send scenario" fields={["qty","price","channel"]}/>
</box>`},
] as const;
