// New public scenarios derived from DESIGN-0009 revision 3, not previous test cases.
export const fence = (language, source) => '```' + language + '\n' + source + '\n```';

export const compact = 'Card("Trip budget",[Slider("Distance",$km=5000,0,20000,5000),TextInput("Driver",$driver="Mina"),Text($km<10000?"A saves 500000 won":$km>10000?"B saves 500000 won":"Equal annual cost"),Metric("A annual cost",1000000+200*$km),Metric("B annual cost",2000000+100*$km)])';
export const comparison = `const state={km:5000,driver:"Mina"};
const a=1000000+200*state.km; const b=2000000+100*state.km;
<box title="Trip budget"><slider label="Distance" value={state.km} min={0} max={20000} step={5000} onChange={km=>({km})}/><input label="Driver" value={state.driver} onChange={driver=>({driver})}/><text>{a<b?"A saves 500000 won":a>b?"B saves 500000 won":"Equal annual cost"}</text><text>A annual cost {a}</text><text>B annual cost {b}</text></box>`;

export const formula = String.raw`const state={ratio:100,speed:20,domain:4};
const db=10*Math.log10(state.ratio); const energy=10*state.speed*state.speed/2; const root=Math.sqrt(state.domain);
<box title="Measurements"><slider label="Intensity ratio" value={state.ratio} min={100} max={1000} step={900} onChange={ratio=>({ratio})}/><slider label="Speed" value={state.speed} min={20} max={40} step={20} onChange={speed=>({speed})}/><slider label="Square root input" value={state.domain} min={-1} max={4} step={1} onChange={domain=>({domain})}/><text>Sound level {db} dB</text>{db>=25?<text>Hearing comparison available</text>:null}<text>Energy {energy} J</text><math tex="E=\frac{mv^2}{2}"/><math tex={"E=\\frac{10\\times "+state.speed+"^2}{2}="+energy}/><text>Root {root}</text><text>Unaffected observation</text><math tex="\notARealMathCommand{"/></box>`;

export const clockOnly = `const state={n:0}; const tick=dt=>state.n<8?({n:state.n+1}):({}); <box title="Elapsed observation"><text>Tick {state.n}</text></box>`;
export const oneButton = `const state={n:0}; const autoplay=false; const tick=dt=>state.n<8?({n:state.n+1}):({}); <box title="One requested control"><text>Progress {state.n}</text><button onClick={()=>({$play:!clock.running})}>Advance observation</button></box>`;

export const motion = `const state={x:40,other:10}; const autoplay=false;
const tick=dt=>state.other<200?({other:state.other+1}):({});
<box title="Motion desk"><drawing width={300} height={160} label="Space"><circle label="Ball" cx={state.x} cy={60} r={8} onDrag={(x,y)=>({x:Math.round(x)})}/><circle label="Companion" cx={state.other} cy={110} r={6}/></drawing><text>Ball x {state.x}</text><text>Companion x {state.other}</text><text>Cursor {clock.position}</text><button onClick={()=>({$play:!clock.running})}>{clock.running?"Pause motion":"Start motion"}</button><button onClick={()=>({$seek:0})}>Return to origin</button><button onClick={()=>({$step:1})}>Next record</button><button onClick={()=>({$step:-1})}>Previous record</button></box>`;

export const streamSource = `const state={n:3}; <box title="Live shipment"><slider label="Crates" value={state.n} min={1} max={9} step={1} onChange={n=>({n})}/><text>Capacity {state.n*7} liters</text></box>`;
export const detailsSource = `const state={memo:""};
<details title="추가 세부 설정 및 검토 항목">
  <text>세부 내용 확인</text>
  <input label="메모" value={state.memo} onChange={memo=>({memo})}/>
</details>`;
const detailsChoiceSource = `<details title="Feedback" open={true}>
  <guidedchoice topic="Mode" options={[["a","A","Alpha"],["b","B","Beta"]]}/>
  <button label={["Compare modes"]}/>
</details>`;
export const stepsSource = `const state={ro:0,step:0};
<box>
  <steps items={[["요청 검증","토큰 만료 여부를 먼저 확인합니다.","done"],["권한 확인","역할별 접근 정책을 조회합니다.","active"],["세션 발급","30일 쿠키를 설정합니다.","pending"]]}/>
  <box title="Readonly flow">
    <steps items={[["준비","환경 점검"],["실행","마이그레이션 적용"],["검증","헬스체크"]]} current={state.ro}/>
    <button onClick={()=>({ro:2})}>Set step 3</button>
  </box>
  <box title="Controlled walkthrough">
    <steps title="배포 단계" items={[["빌드","아티팩트 생성"],["카나리","10% 트래픽 검증"],["전체 전환","100% 라우팅"]]} current={state.step} onChange={step=>({step})}/>
    <metric title="선택 단계" value={state.step+1}/>
    <text>현재 선택: {["빌드","카나리","전체 전환"][state.step]}</text>
  </box>
</box>`;
export const themedStructuredSource = `<box title="인증 및 결제 서비스 장애 복구 절차 종합 점검">
  <steps title="단계별 장애 대응 점검 목록" items={[
    ["인증 게이트웨이 지연 원인 분석 및 토큰 검증 서버 상태 확인","장시간 누적된 타임아웃 로그와 백엔드 연결 풀 점유율을 먼저 점검합니다.","done"],
    ["결제 승인 재시도 정책 완화 및 서킷 브레이커 임계치 조정","중복 결제 방지를 위한 멱등성 키 검증 결과를 확인합니다.","active"],
    ["정상 트래픽 단계적 복귀 및 오류율 안정화 모니터링","최근 15분 오류율이 0.1% 미만인지 확인합니다.","pending"]
  ]}/>
  <details title="세부 로그 및 장기 대응 참고 사항 (클릭해서 펼치기)" open={true}>
    <text>긴 한글 상세 설명: 인증 서버와 결제 게이트웨이 간 타임아웃 임계치를 초과할 때 재시도 폭주를 막기 위한 서킷 브레이커 정책을 점검합니다.</text>
  </details>
</box>`;
export const titlelessStepsSource = `<steps items={[["1단계 확인","제목 없는 단독 단계 목록입니다.","done"],["2단계 실행","임의 창 제목이 생기지 않아야 합니다.","active"]]}/>`;
export const slashPromptText = 'Reply using a closed ```answer interactive UI block for this request:\ncompare A and B';

export const sources = {
  LegacyImages:['Play','Scene'].flatMap(component=>[
    {component:'Image',path:'stream.png',alt:'Forged image'},
    {component:'Drawing',src:'stream.png'},
  ].map(leaf=>{
    const play=component==='Play';
    const fields=play?{playback:{'@path':'/playback'},initial:{n:0},next:[{n:1}]}:
      {values:{'@path':'/s'},ranges:{x:[0,10]},mode:'apply',
        rules:[{on:'action',target:'inc',label:'Increment',set:{x:['+','@x',1]}}]};
    return fence('answer',JSON.stringify([{version:'1.0',createSurface:{surfaceId:'inline',
      dataModel:play?{playback:{}}:{s:{x:2}},components:[
        {id:'root',component,title:'Counter',...fields,children:['count','owned']},
        {id:'count',component:'Text',text:play?'@n':'@x'},
        {id:'owned',owner:'root',...leaf},
      ]}}]));
  })).join('\n\n'),
  ImageStream:['```answer\n<image path="stream.png" alt="Streamed image"/>\n// partial','\n```\nImage finished.'],
  ImageLeaf:fence('answer','<image path="긴이름이여러번반복되는사진파일의이름을표시하는예제입니다.png" alt="Plain image"/>'),
  Image:fence('answer',`const state={path:"map.png",index:0,hits:0,x:25,y:75,region:0};
<box title="Image checks">
  <text>Hits {state.hits} region {state.region} at {Math.round(state.x)}:{Math.round(state.y)}</text>
  <drawing src={state.path} label="Floor" onClick={(x,y)=>({hits:state.hits+1,x,y})}>
    <rect x={-100} y={50} width={10} height={10} label="Outside" onClick={()=>({hits:99})}/>
    <rect x={-5} y={45} width={10} height={5} label="Edge" stroke="#123456" onClick={()=>({region:state.region+1})}/>
    <circle cx={state.x} cy={state.y} r={3.5} label="Pin" onDrag={(x,y)=>({x,y})}/>
  </drawing>
  <box row wrap>{["map.png","map.jpg","map.webp","map.gif","lossless.webp","animated.webp","large.webp","missing.png","broken.png","raw.webp","compressed.webp","empty.webp"].map(path=><button onClick={()=>({path})}>Open {path}</button>)}</box>
  <button onClick={()=>({index:state.index+1,path:(state.index<24?200:400)+"-"+(state.index%8+1)+"."+["png","jpg","webp"][Math.floor(state.index/8)%3]})}>Next orientation</button>
  <details title="Another image"><image path="map.jpg" alt="Still"/></details>
</box>`),
  BlankNumber:fence('answer',`const state={a:"",b:"",checked:false};
    const x=Number(state.a),y=Number(state.b);
    <box>
      <input label="Factor A" type="number" value={state.a} onChange={a=>({a,checked:false})}/>
      <input label="Factor B" type="number" value={state.b} onChange={b=>({b,checked:false})}/>
      <button onClick={()=>({checked:true})}>Grade</button>
      <button onClick={()=>({a:"",b:"",checked:false})}>Retry quiz</button>
      <text>{state.checked?(x+y===7&&x*y===12?"Correct":"Incorrect"):state.a===""&&state.b===""?"Empty factors":"Editing"}</text>
    </box>`),
  MultiChoice:fence('answer',`const state={note:''};
  <box>
    <tabs labels={["Scope","Unit","Order"]}>
      <guidedchoice id="scope" topic="Scope" options={[["a","Shared","One setup"],["b","Separate","Per page"]]}/>
      <guidedchoice id="unit" topic="Unit" options={[["a","Percent","Ratio"],["b","Count","Total"]]}/>
      <guidedchoice id="order" topic="Order" options={[["a","Dashboard","First page"],["b","Overview","Second page"]]}/>
    </tabs>
    <box title="Requests">
      <input id="note" label="수정할 부분 (선택)" type="textarea" value={state.note} onChange={note=>({note})}/>
      <button label="Build mockup" fields={["scope","unit","order","note"]}/>
    </box>
  </box>`)+'\n\n'+fence('answer',`<box>
    <guidedchoice id="release" topic="Deployment" options={[["a","Staging","Preview"],["b","Production","Live"]]}/>
    <button label="Deploy separately" fields={["release"]}/>
  </box>`),
  FrameUpdates:fence('answer',`const state={flip:false};
<box title="Live data">
  <button onClick={()=>({flip:!state.flip})}>Reorder</button>
  <plot kind="line" labels={state.flip?["B","A"]:["A","B"]} series={state.flip?[["Cost",[12,9]],["Revenue",[45,32]]]:[["Revenue",[30,40]],["Cost",[8,11]]]}/>
  <sample markup="<strong>Preview</strong>" styles={{padding:state.flip?14:4}}/>
</box>`),
  LiveDiagram:fence('answer',`const state={n:1};
<box title="실시간 요청">
  <slider label="요청 수" min={1} max={5} step={1} value={state.n} onChange={n=>({n})}/>
  <diagram title="요청 흐름" nodes={[["a","요청 "+state.n,"입력 수"],["b","처리","완료"]]} edges={[["a","b"]]}/>
</box>`),
  Tangent:fence('answer',`const state={x:1};
const xs=Array.from({length:state.x===0?21:41},(_,i)=>(i-20)/10);
<box title="함수 y = x²의 미분">
  <plot title={"접선 x = "+state.x} kind="line" labels={xs} series={[["원래 함수",xs.map(x=>x*x)],["접선",xs.map(x=>2*state.x*x-state.x*state.x)]]}/>
  <slider label="접점의 x 좌표" min={-2} max={2} step={0.1} value={state.x} onChange={x=>({x})}/>
</box>`),
  PlotControls:fence('answer',`const state={x:1};
<box title="함수 y = x²의 미분">
  <plot kind="line" labels={[0.1+0.2,1,2]} series={[["원래 함수",[6.0000000001,1,4]],["접선",[-1,1,3]]]}/>
  <slider label="접점의 x 좌표" min={-2} max={2} step={0.1} value={state.x} onChange={x=>({x})}/>
  <text>합계 {6.0000000001}</text>
  <metric title="계산 결과" value={6.0000000001}/>
</box>`),
  Buttons:fence('answer',`const state={active:true};
    <box title="스트리밍 동작 예시">
      <box title="채팅 화면 예시">
        <box row><button primary onClick={()=>({active:true})}>Primary</button><button onClick={()=>({active:false})}>Secondary</button></box>
        <box row><button selected={state.active} onClick={()=>({active:!state.active})}>Selected</button><button disabled onClick={()=>({active:false})}>Disabled</button></box>
      </box>
      <details title="전송 기록 확인">
        <card title="전송 내역"><table columns={["Channel","Status"]} rows={[["Chat","Ready"]]}/></card>
        <box row><button selected disabled onClick={()=>({active:false})}>Locked</button><button primary selected onClick={()=>({active:true})}>Confirm</button></box>
      </details>
    </box>`),
  RejectedEdit:fence('answer',`const state={n:1,data:""};
    <box title="Saved counter"><text>Count {state.n}</text>
      <button onClick={()=>({n:state.n+1,data:"가".repeat(22000)})}>Add large entry</button>
      <button onClick={()=>({n:state.n+1})}>Add one</button></box>`),
  OpenTrip:fence('openui-lang',compact),
  ATrip:fence('openui-lang',compact),
  AnswerTrip:fence('answer',comparison),
  Math:fence('answer',formula),
  Clock:fence('answer',clockOnly),
  Toggle:fence('answer',oneButton),
  Motion:fence('answer',motion),
  DetailsChoice:fence('answer',detailsChoiceSource),
  Details:fence('answer',detailsSource),
  EditableTable:fence('answer',`const state={rows:[["a","Review","Needs evidence",false],["b","Deploy","Ready",true]]};
    <box><text>{state.rows.filter(r=>r[3]).length+"/2"}</text>
    <table columns={["Task","Notes","Done"]} fields="done" rows={state.rows} onChange={rows=>({rows})}/></box>`),
  TableHeader:fence('answer','<table columns={["Previous approach","Updated approach"]} rows={[["Generic claims","Specific evidence"],["Repetition","Variation"],["Same tone","Different tones"],["Long text","Short text"],["Guess","Check"],["Static","Interactive"]]}/>'),
  FollowUps:fence('answer','<button label={["Start implementation","Review security","Check budget"]}/>'),
  DetailsMarkdown:fence('answer',`<details title="Documents">
    - [DESIGN.md](file:///D:/Projects/Generative%20A2UI/DESIGN.md#L1)
    - More notes
    <text>{"1. **Windows** and \`realpath\`\\n2. Verification"}</text>
    <text>**Summary**</text>
    <text italic>**Styled**</text>
  </details>`),
  DetailsStack:fence('answer','<box><details title="설정 분리에 따라 달라지는 점"><text>설정 설명</text></details><details title="이번 목업에서 뺀 것"><text>제외 설명</text></details></box>'),
  Steps:fence('answer',stepsSource),
  TitlelessSteps:fence('answer',titlelessStepsSource),
  TitlelessTabs:fence('answer','<tabs labels={["요약","상세"]}><text>첫 화면</text><text>두 번째 화면</text></tabs>'),
  TitlelessBoard:fence('answer','const state={cards:[["a","First","Todo"]]}; <kanban columns={["Todo","Done"]} items={state.cards} onChange={cards=>({cards})}/>'),
  TitlelessQuick:fence('answer','const state={cards:[["a","First","Todo"]]}; <kanban columns={["Todo","Done"]} items={state.cards} onChange={cards=>({cards})} quick={{order:true}}/>'),
  TitlelessTrack:fence('answer','const state={slots:[["a","Booking",9,12]]}; <track min={8} max={18} mark={{step:0.5,unit:"h"}} spans={state.slots} onChange={slots=>({slots})}/>'),
  ThemedStructured:fence('answer',themedStructuredSource),
  Seed:'Ready for a new observation.',
  FailedStream:['```answer\n<box><text>Last valid preview</text>\n','<text>{</text></box>\n```\nStill writing.','\nFinal text.'],
  ClosedStream:[fence('answer',streamSource),'\nShipment explanation finished.'],
  OpenStream:['```answer\n'+streamSource,'\n```\nShipment explanation finished.'],
  MultiLineStream:[
    '```answer\nconst state={v:1};\n<box title="Live report">\n  <metric title="Checks" value={state.v}/>\n  <text>First ready</text>\n  <text>still typing',
    ' done</text>\n  <details title="Pending">\n    <text>half',
    ' done</text>\n  </details>\n  <slider label="Level" min={1} max={5} step={1} value={state.v} onChange={v=>({v})}/>\n</box>\n```\nAll done.',
  ],
  [slashPromptText]:fence('answer','<box title="Slash UI"><text>Built via /iui</text></box>'),
};
