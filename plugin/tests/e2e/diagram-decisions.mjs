import assert from 'node:assert/strict';

// Fictional scenarios. The final phrase is the evidence needed to answer the question,
// not a value printed by the diagram itself.
const cases=[
  ["agentflow","agentflow-beta\n Draft --> Review","Review","Review","초안을 바로 배포해도 될까요?","검토자 두 명 중 한 명만 승인했습니다. 두 번째 승인 전에는 배포를 보류합니다.","두 번째 승인"],
  ["architecture","architecture-beta\n service cache(server)[Cache]\n service db(database)[Orders]\n cache:R --> L:db","Cache","cache","캐시 장애 때 주문 조회를 중단해야 할까요?","원본 DB로 우회할 수 있습니다. 초당 200건을 넘는 요청만 대기열로 보냅니다.","원본 DB로 우회"],
  ["block","block-beta\n a[\"Ingress\"] b[\"Queue\"]","Queue","b","요청이 몰릴 때 어느 단계에서 지연이 생길까요?","초당 120건이 들어오지만 처리량은 80건입니다. 1분마다 2,400건이 밀립니다.","2,400건"],
  ["c4","C4Context\n Person(u, \"Reader\")\n System(app, \"Library\")\n Rel(u,app,\"Search\")","Reader","u","비회원도 도서를 예약할 수 있을까요?","검색에는 로그인이 필요 없지만 예약은 회원 인증 후에만 가능합니다.","회원 인증 후"],
  ["class","classDiagram\n Ticket <|-- DayPass","DayPass","DayPass","하루 이용권을 다음 날 다시 쓸 수 있나요?","최초 사용일 자정에 만료되며 남은 시간은 다음 날로 이월되지 않습니다.","자정에 만료"],
  ["cynefin","cynefin-beta\n title Work","Complex","complex","원인과 결과를 미리 확정하기 어렵다면 어떻게 시작할까요?","한 팀에서만 시험합니다. 오류가 줄고 작업 시간이 늘지 않을 때만 다른 팀으로 확대합니다.","작업 시간이 늘지 않을 때만"],
  ["er","erDiagram\n Buyer ||--o{ Order : places","Buyer","Buyer","주문 이력이 없는 회원도 목록에 남기려면?","회원 기준으로 주문을 LEFT JOIN합니다. 내부 조인은 주문이 없는 회원을 제외합니다.","LEFT JOIN"],
  ["eventmodeling","eventmodeling\n tf 1 evt Shipped","Shipped","1","발송 후 주소 변경 요청은 어디로 보내야 할까요?","운송장 인계가 끝나 주문 화면에서는 수정할 수 없습니다. 배송사에 전환 배송을 요청합니다.","배송사에 전환 배송"],
  ["flowchart","flowchart LR\n A[주문 접수] --> B[재고 확인] --> C[출고]","재고 확인","B","재고가 한 개 남았으면 출고해도 되나요?","안전 재고 두 개를 남겨야 하므로 출고하지 않고 입고를 기다립니다.","안전 재고 두 개"],
  ["gantt","gantt\n section Launch\n Review :r, 2026-04-01, 2d\n Deploy :d, after r, 1d","Deploy","d","검토가 하루 늦어지면 배포일은 언제일까요?","검토 종료가 시작 조건이라 4월 3일에서 4월 4일로 함께 밀립니다.","4월 4일"],
  ["gitGraph","gitGraph\n commit id: \"base\"\n commit id: \"patch\"","patch","patch","수정 사항이 릴리스에 포함됐나요?","배포 태그는 base를 가리킵니다. 수정 커밋을 포함한 새 태그가 필요합니다.","새 태그"],
  ["info","info","Pele","Pele","버전이 같은데 그림 배치가 다르면 무엇을 확인하나요?","렌더러 버전뿐 아니라 입력 원문, 사용 가능한 너비와 글자 크기를 맞춰야 줄바꿈을 비교할 수 있습니다.","사용 가능한 너비와 글자 크기"],
  ["ishikawa","ishikawa\n Delay\n   Staffing\n   Supply","Supply","Supply","납기 지연 원인 중 먼저 확인할 기록은?","자재 입고가 계획보다 사흘 늦었습니다. 공급사 출고 시각과 창고 도착 시각을 대조합니다.","사흘"],
  ["journey","journey\n section Checkout\n Payment: 2: Shopper\n Receipt: 5: Shopper","Payment","Payment","만족도가 낮은 결제부터 어떻게 개선할까요?","이탈자의 60%가 인증번호를 다시 요청했습니다. 대기 시간을 줄인 그룹과 기존 그룹의 완료율을 비교해 원인을 확인합니다.","완료율을 비교"],
  ["kanban","kanban\n todo[Pending]\n   a[Export]\n   b[Search]","Export","a","내보내기 작업을 지금 시작할 수 있나요?","열 이름이 아직 확정되지 않았습니다. 데이터팀이 형식을 승인할 때까지 검색 작업부터 진행합니다.","검색 작업부터"],
  ["mindmap","mindmap\n root((Trip))\n   Train\n   Hotel","Train","Train","일정을 바꿀 때 어떤 예약부터 처리해야 하나요?","기차표는 오늘까지만 무료로 취소할 수 있습니다. 숙박은 내일까지 가능합니다.","오늘까지만"],
  ["packet","packet-beta\n 0-7: \"Flags\"\n 8-15: \"Length\"","Length","8-15","길이 필드가 10이면 전체 크기는 몇 바이트인가요?","길이 값은 본문만 셉니다. 헤더 2바이트를 더하면 전체는 12바이트입니다.","12바이트"],
  ["pie","pie\n \"검색\" : 60\n \"직접 방문\" : 40","검색","검색","검색 유입에 유료 광고도 포함되나요?","유료 광고는 제외했습니다. 전체 500회 중 자연 검색으로 들어온 300회입니다.","자연 검색"],
  ["quadrantChart","quadrantChart\n Pilot: [0.2, 0.7]\n Rewrite: [0.8, 0.6]","Pilot","Pilot","가로축은 비용, 세로축은 효과입니다. 예산 500만원으로 어디까지 가능한가요?","시범 사업은 견적 400만원에 예비비 80만원을 더해도 20만원이 남습니다. 전면 개편 견적은 1,600만원입니다.","20만원이 남습니다"],
  ["radar","radar-beta\n axis Speed, Quality, Cost\n curve Plan{2,5,3}","Speed","Speed","일정을 맞추려면 어느 항목을 보완해야 하나요?","속도 목표는 4점인데 현재 2점입니다. 검수 단계를 병렬로 진행해 대기를 줄입니다.","검수 단계를 병렬"],
  ["railroad","railroad-beta\n word = terminal(\"POST\");","POST","POST","이 규칙에서 소문자 post도 허용되나요?","대소문자를 구분하는 리터럴이라 대문자 네 글자만 허용합니다.","대문자 네 글자"],
  ["requirement","requirementDiagram\n requirement Uptime {\n id: 1\n text: available\n risk: low\n verifymethod: test\n }","Uptime","Uptime","장애가 35분이면 월 가동률 99.9%를 지켰나요?","30일 기준 허용 중단 시간은 43분 12초입니다. 8분 12초가 남았습니다.","8분 12초"],
  ["sankey","sankey-beta\nVisit,Cart,80\nVisit,Exit,20","Cart","Cart","장바구니에 담은 뒤 24시간 안에 결제하지 않은 비율은?","같은 장바구니 80건을 추적한 결과 24시간 안에 50건이 결제됐습니다. 미결제는 30건으로 37.5%입니다.","37.5%"],
  ["sequence","sequenceDiagram\n 고객->>상점: 주문\n 상점->>카드사: 승인 요청\n 카드사-->>상점: 승인 완료","승인 요청","승인 요청","응답이 늦으면 같은 주문을 다시 결제해도 될까요?","중복 결제를 피하려면 기존 주문 번호로 승인 여부를 먼저 조회합니다.","승인 여부를 먼저"],
  ["state","stateDiagram-v2\n Draft --> Published\n Published --> Archived","Archived","Archived","보관한 글은 계속 검색되나요?","공개 검색에서는 제외됩니다. 작성자는 관리 화면에서 복원할 수 있습니다.","관리 화면에서 복원"],
  ["swimlane","swimlane-beta\n Intake --> Triage","Triage","Triage","긴급 문의는 누가 인계받나요?","분류 담당자가 긴급으로 지정하면 당직자에게 즉시 넘깁니다. 일반 문의는 다음 근무조가 처리합니다.","당직자에게"],
  ["timeline","timeline\n 2025 : Trial\n 2026 : Launch","Trial","Trial","정식 출시로 넘어간 근거는 무엇인가요?","시험 운영 재방문율은 48%로 출시 기준인 40%를 8%p 넘었습니다.","8%p"],
  ["treemap","treemap-beta\n \"Video\": 6\n \"Audio\": 4","Video","Video","저장 공간을 2GB 확보하려면 어디를 정리할까요?","동영상 6GB 중 재생성 가능한 미리보기가 3GB라서 원본을 지우지 않아도 됩니다.","미리보기가 3GB"],
  ["treeView","treeView-beta\n Project\n   Output\n   Source","Output","Output","다시 빌드해도 사라지면 안 되는 파일은 어디에 둘까요?","빌드할 때 이 폴더는 비웁니다. 직접 작성한 파일은 Source에 둡니다.","Source에"],
  ["usecase","usecase-beta\n Refund","Refund","Refund","환불을 요청하면 바로 처리되나요?","구매자 요청 후 운영자가 반품 도착을 확인해야 환불이 진행됩니다.","반품 도착"],
  ["venn","venn-beta\n set A[Email]\n set B[Push]\n union A,B[Both]","Both","A|B","두 채널에 모두 가입한 사람을 중복 집계하지 않으려면?","이메일 80명과 푸시 60명에서 공통 가입자 20명을 빼면 순인원은 120명입니다.","120명"],
  ["wardley","wardley-beta\n component Billing [0.4, 0.6]","Billing","Billing","결제 기능을 직접 구축할까요?","두 방식 모두 필수 기능을 충족합니다. 1년 총비용은 자체 구축 900만원, 외부 연동 600만원이라 연동하면 300만원을 절약합니다.","300만원을 절약"],
  ["xychart","xychart-beta\n x-axis [April, May]\n bar [40,55]","May","May","승인 대기분을 포함하면 5월 목표 60건을 달성할 수 있나요?","차트에 빠진 승인 대기분은 3건입니다. 모두 승인돼도 58건이라 2건이 더 필요합니다.","2건이 더 필요"],
];

export const decisionSource=`const state={n:0};
const examples=${JSON.stringify(cases.map(([type,source,,key,question,detail])=>[source,question,type==='sequence'?{messages:['',detail]}:{nodes:{[key]:detail}}]))};
const example=examples[state.n];
<box>
  <slider label="Scenario" min={0} max={examples.length-1} step={1} value={state.n} onChange={n=>({n})}/>
  <diagram title={example[1]} mermaid={example[0]} details={example[2]}/>
</box>`;

export async function diagramDecisions(t,{open,theme,allThemes,visible,role,until,types}){
  const {page}=t;
  assert.deepEqual(cases.map(c=>c[0]).sort(),Object.keys(types).sort());
  await open(t,'DiagramDecisions');
  let reverse=false;
  for(const scheme of ['light','dark']){
    await page.emulateMedia({colorScheme:scheme});
    const root=visible(page.getByTestId('iui-'+scheme)).first();
    await root.waitFor();
    for(const style of allThemes){
      await theme(page,style);
      await page.setViewportSize({width:360,height:900});
      const slider=role(root,'slider','Scenario');
      const diagram=root.frameLocator('iframe');
      await until(page,async()=>await root.evaluate(el=>el.getBoundingClientRect().width<=360),'narrow layout');
      for(const [n,[type,,label,,question,detail,evidence]] of (reverse?[...cases].reverse():cases).entries()){
        const id=style+' '+scheme+' '+type;
        try{
          if(n)await slider.press(reverse?'ArrowLeft':'ArrowRight');
          const svg=diagram.locator('svg.pele-'+type);
          const target=svg.locator('text').filter({hasText:label}).first();
          await target.waitFor();
          await root.getByText(question,{exact:true}).first().waitFor();
          await until(page,async()=>await root.locator('[aria-busy=true]').count()===0,id+' ready');
          const before=await root.innerText();
          assert(!before.includes(evidence)&&!(await svg.textContent()).includes(evidence),id+' answer leaked before selection');
          await target.click();
          const fact=root.getByText(evidence,{exact:false}).first();
          await fact.waitFor();
          await until(page,()=>target.evaluate(el=>!!el.closest('[data-pick].selected')),id+' selected the intended item');
          assert.equal(await fact.innerText(),detail,id+' wrong explanation');
          const rect=await fact.boundingBox();
          assert(rect&&rect.x>=-1&&rect.x+rect.width<=361&&rect.height>0,id+' detail overflows '+JSON.stringify(rect));
          assert(await fact.evaluate(el=>el.scrollWidth<=el.clientWidth+1&&el.scrollHeight<=el.clientHeight+1),id+' clipped detail');
          assert(await target.evaluate(el=>{
            const r=el.getBoundingClientRect();
            return r.width>0&&r.height>0&&r.left>=-1&&r.right<=innerWidth+1&&r.top>=-1&&r.bottom<=innerHeight+1;
          }),id+' label clipped inside frame');
          await target.click();
          await fact.waitFor({state:'hidden'});
          await until(page,async()=>await svg.locator('[aria-pressed=true]').count()===0,id+' clear');
          assert.equal(await root.innerText(),before,id+' unexpected text after deselection');
        }catch(error){console.error('FAILED',id,await root.innerText());throw error;}
      }
      console.log('PASS',style,scheme,cases.length);
      reverse=!reverse;
      await page.setViewportSize({width:1280,height:1000});
    }
  }
}
