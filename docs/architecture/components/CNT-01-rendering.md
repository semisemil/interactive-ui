# 타임라인과 작업 Pane 렌더링

컨테이너: CNT-01
책임 경계: 구독 범위, 입력 순서 및 데이터 탐색은 클라이언트 내부의 별도 계약이다.

## 타임라인과 설정 구독
<!-- am: {"id":"AM-48591581-7fab-4642-bd89-f7faabe75538","paths":["plugin/client/protocol-timeline.tsx","plugin/client/inline.tsx","plugin/client/inline-controller.ts","plugin/client/preferences.tsx","plugin/client/surfaces.tsx","plugin/client/stream-preview.ts","plugin/client/answer.tsx","plugin/shared/answer-history.ts","plugin/shared/pane-fence.ts","plugin/client/surface-context.ts","plugin/shared/inline.ts"],"terms":["스트리밍 미리보기","autoplay","latch","알림 인용","열린 블록"]} -->

**confirmed/current**

타임라인은 메시지당 한 번 에이전트의 호환 프로토콜과 Pane 복사에 필요한 작업공간만 구독한다.
닫힌 블록 뒤에 일반 텍스트만 늘면 파싱한 카드를 유지하고 경계가 모호하면 전체 메시지를 다시 파싱한다.
`shared/pane-fence.ts`가 구분한 [알림 안의 인용 블록](../02-containers.md#인라인과-지속-작업물의-분리)은 카드나 스트리밍 미리보기로 만들지 않는다.
열린 블록은 표시 전용이다. 닫힌 블록은 답변이 계속되는 동안에도 조작할 수 있다.

`stream-preview.ts`는 열린 `answer`의 작성 중인 마지막 줄을 제외하고 완성된 자식 경계까지 접두사를 취한다. 열린 JSX 태그만 역순으로 닫고 미완성 JavaScript는 추측하지 않는다. 열린 `drawing` 안에서는 완성된 자식 요소가 있어야 미리보기 후보로 삼는다. `inline-controller.ts`는 스트리밍 여부를 미리보기 여부와 별도로 전달한다. 둘 중 하나라도 해당하면 이미지를 읽지 않는다.
`inline.tsx`는 같은 미완성 구간에서 새 후보가 잠시 없어도 직전 후보를 유지한다. `inline-controller.ts`는 `inline.project` 호출 빈도를 제한하고 검증 실패 시 마지막으로 성공한 화면을 유지한다.
미리보기용 `shared/answer-history.ts`의 `AnswerHistory`는 `autoplay`와 무관하게 정지 상태로 시작한다. 구간이 바뀌거나 블록이 닫히면 후보를 버리고 완성된 원문에 별도 이력과 재생 정책을 적용한다.

Paseo가 답변 아래쪽을 따라가면 이어진 글 한 줄만으로도 조작부가 움직일 수 있다.
마지막 카드 뒤에 첫 줄 자리를 확보한다. 사용자가 손잡이를 끄는 동안 도착한 설명은 손을 놓거나 조작을 취소한 뒤 표시한다.
이 처리는 채팅 전체의 스크롤을 막거나 다른 카드의 입력을 보류하지 않는다.
초기 표시 데이터는 프로토콜과 소스로 구분해 재사용하지만 서로 다른 카드의 편집값은 공유하지 않는다.

Paseo 0.20.0 웹 클라이언트는 좁은 화면과 넓은 화면 사이를 전환할 때 타임라인을 다시 만들고 같은 행의 `timestamp` 객체는 유지한다.
`inline-controller.ts`는 이 객체를 약한 키로 사용하고 호스트, 에이전트, 프로토콜, 블록 위치, 소스로 카드를 구분한다.
같은 행을 다시 표시할 때 입력과 선택, 활성 탭, 펼침 여부와 로컬 단계 선택, 인라인 표의 필터와 정렬을 복원한다.
시각의 숫자 값이나 소스만으로 다른 행의 초안을 불러오지 않으며, 이 상태를 파일에 저장하지 않는다.
스트리밍 중 시각만 바뀌면 복원에 쓰는 키를 갱신하되 완성된 카드를 다시 그리지 않는다.

`preferences.tsx`는 메시지나 Pane 경계에서 설정과 번역을 읽어 카드와 컨트롤에 공유한다.
설정값이 같으면 저장 함수나 버전이 바뀌어도 카드를 다시 그리지 않는다.
쓸 때는 최신 저장 함수를 사용한다.
이 구독을 설정 화면에서 분리해 답변 전달 코드가 설정 미리보기를 거쳐 렌더러를 다시 불러오지 않도록 한다.

## Pane 편집 순서와 메시지 전달
<!-- am: {"id":"AM-8265e5fc-83f3-4dfb-952e-f71d484d7c8e","paths":["plugin/client/edit-state.ts","plugin/client/inline-controller.ts","plugin/client/surface-controller.ts","plugin/client/work-editors.tsx","plugin/client/surface-submissions.ts","plugin/client/batch-state.ts","plugin/client/batch-submit.tsx","plugin/client/form-delivery.ts","plugin/shared/choices.ts","plugin/client/placement-edit.tsx","plugin/client/decisions.tsx","plugin/client/surface-context.ts","plugin/client/answer.tsx","plugin/server/surface-changes.ts","plugin/server/surface-record.ts","plugin/client/surfaces.tsx"],"terms":["확정 전 비교","편집 취소","편집 충돌","editingBasis","usePaneEditQueue","질문 선택","selectionDefinition","묶음 제출"]} -->

**confirmed/current**

인라인 카드는 자신의 마지막 편집 결과를 기준으로 다음 입력을 처리한다.
Pane의 `edit-state.ts`는 `usePaneEditQueue`로 쓰기를 직렬화한다. 입력을 받은 화면의 버전에서 출발해 앞선 쓰기가 같은 버전이나 바로 다음 버전으로 확인될 때만 후속 편집을 이어 간다.
`surface-controller.ts`는 다른 변경이 끼어들거나 확인이 끊기면 편집 기준 또는 원래 필드 값이 그대로인지 확인한다. 버전 충돌이 확정되면 이 조건을 만족하는 편집만 최신 버전에서 한 번 다시 시도한다. 상태 패치와 충돌 해결 요청은 새 버전에 자동 적용하지 않는다. 다른 필드의 재시도가 성공해도 끊긴 순서를 복원하지 않는다.
Todo는 저장 대기 중인 항목만 잠그고 다른 행의 연속 입력은 요청 순서대로 처리한다.
앞 요청이 실패해도 다음 항목은 실행되며 후속 성공이 앞 오류를 지우지 않는다.
행별 렌더링을 분리해 변경되지 않은 항목은 다시 그리지 않는다.

Pane에서 먼저 화면에 반영한 값이나 재생 위치의 저장이 거절되면 마지막으로 확인한 실행 계획에서 화면과 이력을 복원한다. 이후 입력이 있으면 이전 요청의 실패로 되돌리지 않는다.
재시도 후에도 응답이 없으면 거절로 단정하지 않는다. 새로 고침으로 확인한 버전이 쓰기 직전과 같을 때만 해당 입력을 되돌린다.

`shared/choices.ts`는 선택의 유효 범위를 버전이 아니라 질문 정의로 정한다. 선택형 질문은 ID, 주제, 선택지, 평가 기준과 근거를 비교하고, 묶음에 연결된 후속 질문은 ID와 문구 목록을 비교한다. 질문이 바뀌거나 사라지면 그 선택을 버린다.
`surface-submissions.ts`의 `useQuestionSelections`와 `batch-state.ts`는 복원한 선택을 검증하고 사용자가 직접 고르거나 해제한 값을 우선한다. `decisions.tsx`의 표시와 제출, 여러 블록의 답변 집계는 같은 선택을 사용한다. 폼 저장을 기다리는 동안 선택이 달라지면 이전 묶음을 보내지 않는다. `inline-controller.ts`는 Pane으로 복사할 때 대기 중이던 편집을 반영한 화면에서 선택을 다시 확인한다.

`shared/choices.ts`는 제출할 질문과 입력을 묶고 답변을 일반 텍스트로 변환한다. 대상을 지정하지 않은 제출 버튼 하나가 맨 끝에 있고 별도 제출 버튼이 없으면, 연결 가능한 질문이 둘 이상이고 후속 질문 묶음이 최대 하나일 때 이 버튼으로 함께 제출한다.
명시한 버튼, 한 카드의 묶음 제출과 여러 블록을 합친 제출은 같은 답변 준비 상태를 사용한다.
각 카드는 답변 수와 누락된 필수 입력을 확인하고, 메시지 안의 여러 카드가 함께 제출될 때는 표시 순서대로 답변을 합친다.

사용자가 제출한 답변이나 후속 질문은 에이전트에 보내거나 채팅 입력창의 초안에 덧붙인다.
카드는 키 입력을 구독하지 않고 초안에 추가할 때만 해당 에이전트의 입력창을 조회한다.
웹에서는 마지막 타이핑이 반영된 뒤 읽어 미전송 문장을 보존한다.

목록을 바꾸는 배치와 구간 편집은 항목을 선택하고 변경 결과를 비교한 다음 적용한다.
취소하면 저장하지 않는다. 적용하면 목록 한 필드를 한 번 쓴다. 격자 창은 화살표를 누를 때마다 원점을 한 번 쓴다.
인라인에서만 마지막으로 바뀐 필드를 이전 값으로 되돌릴 수 있다.
비교 중인 값은 저장하거나 전송하지 않는다. 적용하거나 취소한 뒤에만 채팅에서 Pane으로 복사할 수 있다.
여러 표시가 한 상태를 편집할 때는 [공유 값과 직접 조작](../../ui-authoring.md#direct-manipulation-and-time)의 확정 단위를 따른다.
`editingBasis`는 편집할 대상과 바인딩, 눈금과 현재 값을 기록한다. 창 제목으로 옮겨질 수 있는 부모 제목은 제외한다.
`Scene`은 순서가 있는 자식 정의도 기준에 포함한다. 같은 숫자라도 눈금이나 조작 방법이 바뀌면 같은 편집이 아니기 때문이다.
앞선 요청을 처리한 뒤나 버전 충돌로 다시 시도할 때 이 기준이 바뀌었으면 이전 후보로 덮어쓰지 않는다.

## 테마 렌더링과 데이터 탐색
<!-- am: {"id":"AM-6befcd3c-4cb9-4173-afa7-a7d63c97a835","paths":["plugin/client/answer-renderer.tsx","plugin/client/answer-layout.tsx","plugin/client/inline.tsx","plugin/client/presentation.tsx","plugin/client/form-styles.ts","plugin/client/form-controls.tsx","plugin/client/surface-context.ts","plugin/client/appearance-settings.tsx","plugin/client/theme.ts","plugin/client/palette.ts","plugin/client/motion.tsx","plugin/client/data-frame.tsx","plugin/client/plot.tsx","plugin/client/diagram.tsx","plugin/server/diagram-renderer.ts","plugin/client/explore-table.tsx","plugin/client/table.tsx","plugin/client/decisions.tsx","plugin/client/finish.ts","plugin/client/materials.ts","plugin/client/desktop.ts","plugin/client/field-controls.tsx","plugin/client/axis.tsx","plugin/client/scaled-board.tsx","plugin/client/intervals.tsx","plugin/client/grid-window.tsx","plugin/client/visuals.tsx","plugin/shared/placement.ts","plugin/shared/coordinates.ts","plugin/shared/links.ts","plugin/client/frame-channel.ts","plugin/client/native-markup.ts","plugin/client/plot-document.ts","plugin/client/sample.tsx","plugin/client/answer-math.tsx","plugin/shared/number-format.ts","plugin/shared/markdown.ts","plugin/shared/answer-script.ts","plugin/client/responsive.ts","plugin/client/answer-view.tsx"],"terms":["Kanban","Track","Grid","Diagram","Swatch","축척","직접 편집","도달 가능성","간격","구간","layoutRules","복사 버튼","DataFrame","표시 정밀도"]} -->

**confirmed/current**

채팅 카드와 Pane은 `answer-renderer.tsx`에서 `AnswerNode`의 자식과 조작을 직접 렌더링한다. 호환 RPC의 컴포넌트 목록은 렌더링 입력이 아니다.
구형 재생과 배치 선언도 개별 버튼과 입력 노드로 변환한다. 테마는 변환된 요소의 표시 역할에 따라 적용한다.
`theme.ts`는 저장된 테마와 컴포넌트별 설정을 해석하고 `palette.ts`는 색상을 계산한다.
`answer-layout.tsx`의 `layoutRules`는 요소별 테두리와 제목, 복사 버튼을 둘 수 있는 자리, 탐색할 자식과 묶음 기준을 선언한다. `componentLayout`은 이 규칙에 테마와 중첩 위치를 적용한다. `actionPath`는 활성 탭과 펼친 내용만 따라가며, 묶음 제출로 숨긴 버튼은 건너뛴다. 제목이나 제출 줄에 자리가 없으면 본문 옆에 복사 버튼을 둔다.
`<image>`와 `<drawing src>`는 `Chart` 테마를 쓰되 자체 창을 만들지 않는다. 복사 버튼이 옮겨져도 같은 표시 위치의 [이미지 요청과 승인](#작업공간-이미지-요청과-도형-투영)을 유지한다.

입력 초안과 선택한 데이터를 보존하기 위해 비활성 탭의 패널도 유지한다.
모바일에서는 패널을 숨길 때도 내부 스크롤 영역의 부모 뷰를 바꾸지 않는다.
현재 패널만 메시지 높이에 반영하고 터치와 화면 읽기 대상에 포함한다.
탭을 떠날 때는 숨은 입력란에 글자가 들어가지 않도록 그 패널 안에서만 입력 포커스를 해제한다.

안드로이드에서 탭이나 테마를 바꿀 때 기존 테두리의 한쪽 두께를 제거하면 그라데이션을 그리는 중에 앱이 종료될 수 있다.
`finish.ts`의 `borderEdges`는 네 변의 두께를 숫자로 지정한다.
네이티브 그라데이션을 그릴 때와 일반 입력란이나 버튼의 테두리로 돌아갈 때 같은 규칙을 적용한다.
XP 탭의 위쪽 테두리는 선택한 탭에서 3dp이고 선택이 풀려 그라데이션이 돌아오면 1dp이다.
안드로이드에서 테마가 바뀌면 이전 테두리가 글자를 가리지 않도록 탭 표시줄을 새로 그린다.
선택한 탭과 입력값을 가진 패널은 교체하지 않는다.

작업 패널을 사용할 수 있는 대화에서는 답변의 각 UI 블록에 `작업 패널에 복사` 버튼을 하나만 표시한다.
공통 렌더러는 현재 보이는 제목이나 제출 영역에 적용한 테마를 복사 버튼에도 전달한다.
컴포넌트에 별도 설정이 없으면 기본 테마를 따른다.
선택지에 `Button`을 연결하면 제출 버튼, 전송 방식 선택기와 복사 버튼이 `Button`의 테마를 함께 사용한다.
여러 블록을 한 번에 제출해서 해당 줄을 숨기면 복사 버튼은 제목의 테마를 따른다.

`paneCopyStyle`은 테마별 모양과 누른 상태를 정하고 `PromoteAction`은 공통 아이콘과 입력 처리를 맡는다.
모바일은 44dp 정사각형 터치 영역 안에 32dp 버튼을 표시한다.
웹과 데스크톱은 32px 정사각형 클릭 영역 안에 28px 버튼을 표시한다.
XP와 w99에서는 제목 표시줄에 맞춰 버튼 모양만 모바일 26dp, 웹과 데스크톱 22px로 줄인다.

`DataFrame`은 그림과 선택 상태를 `frame-channel.ts`를 통해 표시 문서에 전달한다. 문서나 내용이 바뀌면 버전을 올리고 선택만 바뀌면 같은 버전에서 선택만 보낸다. 문서가 준비되면 최신 내용과 선택을 다시 보내고 현재 버전의 응답만 받는다.
차트, 다이어그램과 `Sample`은 고정된 표시 코드에 데이터를 전달한다. `native-markup.ts`는 네이티브 수식의 MathML과 벡터 그림의 SVG를 표시하고 요청한 글자 치수를 돌려준다. 이 경로는 [모델이 작성한 독립 문서](../decisions/ADR-0008-remove-custom-preview.md)를 실행하지 않는다.
탭이나 상위 탭을 숨기면 차트와 다이어그램은 선택 상태를 유지하고 문서를 표시하는 `DataFrame`만 제거한다.
탭을 다시 열면 새 문서에 선택한 값이나 노드를 복원한다.
이전 문서에서 늦게 도착한 선택, 높이 측정값과 로드 오류는 새 문서에 적용하지 않는다.

시스템의 동작 줄이기 설정은 공유 구독으로 관찰한다.
값을 알기 전이나 동작 줄이기가 켜진 동안은 누르기와 펼치기 등 상태 전환을 애니메이션 없이 표시한다.
다이어그램은 클라이언트가 가용 폭, 테마 팔레트와 크기를 데몬에 보내고 데몬이 Pele SVG와 테마 및 치수를 돌려준다.
클라이언트는 비율에 맞춰 프레임을 배치하고 노드 선택을 처리한다.

`Table`과 `DataView`에서 탐색을 펼치면 전체 검색 입력란과 정렬, 필터 메뉴가 한 줄에 나타난다.
필터 열을 선택한 뒤에만 해당 열의 입력란을 추가한다.
폭이 좁으면 열 선택기와 입력란을 함께 다음 줄로 넘긴다.
열 필터를 해제하면 전체 검색어와 정렬은 유지한다.
XP와 w99의 독립 표는 제목 표시줄에 행 수와 탐색 버튼을 함께 배치한다.
제목이 길면 도구 묶음을 다음 줄로 넘기고 복사 버튼의 터치 영역은 유지한다.
`ExploreTable`은 전체 데이터에 검색, 필터와 정렬을 적용한 뒤 표시할 행과 열을 고른다.
`Table`은 선택된 데이터와 가용 폭에 맞춰 표나 행별 카드를 그린다.
행별 카드와 차트에서는 열마다 정렬 버튼을 늘어놓지 않고 정렬 메뉴에서 열과 방향을 고른다.
표에서는 열 제목을 눌러도 정렬할 수 있다.
열 제목의 화살표는 현재 정렬 기준과 방향을 나타내므로 정렬 중인 열에만 표시한다.
도구를 접어도 정렬 순서와 필터는 유지한다.
`shared/number-format.ts`는 계산 결과의 불필요하게 긴 소수 꼬리를 표시할 때만 줄인다. 상태값이나 작성한 문자열을 다시 쓰지 않는다. 슬라이더는 표시 오차가 눈금 간격의 절반보다 작을 때만 줄인다.
일반 표의 셀과 연결된 필터는 `displayValue`와 `shared/markdown.ts`의 서식 제거 규칙을 사용한다. `DataView`는 파일의 문자열을 서식으로 해석하지 않고 숫자에는 소수 표현을 줄이지 않는 `sourceValue`를 사용한다.

`shared/decimal.ts`는 입력한 수의 십진 표현으로 계산한다.
연결된 수식, 계산기, 캐시 비용과 비교 차액은 중간 계산을 분수로 유지하고 최종 결과만 화면에 쓸 숫자로 변환한다.

직접 편집할 대상이 순서대로 붙는 경우에만 `Kanban`의 `axis:true`로 길이를 표시한다.
`shared/placement.ts`는 원본과 후보의 순서, 소속, 크기로 시작점과 끝점을 구한다.
초과는 금지하지 않고 한도를 넘은 부분만 표시한다.
독립 구간을 편집하는 `Track`은 각 행에 두 끝점을 저장한다. 재생에 쓰던 한 점과 한 구간은 읽기 전용이다.
두 편집기는 같은 눈금과 위치 표시를 사용한다.
`Grid`의 이동 창은 좌상단 한 칸만 편집하고 고정된 표식과 창의 크기는 유지한다.

`Diagram`에 출발점이 있으면 열린 연결을 따라 도달하는 노드를 계산한다.
`diagram-renderer.ts`에서 선언 순서로 부여한 연결 ID로 같은 두 노드를 잇는 연결도 구별한다.
체크박스를 바꾸면 기존 그래프에 연결 상태를 보내고 경로별 문구를 바꾼다.
`Swatch`는 세 입력이나 식의 결과를 색과 숫자로 표시한다. 테마나 마크다운의 색상 규칙을 바꾸지 않는다.

## 공유 값과 직접 조작의 경계
<!-- am: {"id":"AM-55b60069-ed21-4bed-8930-5c9aa268322c","paths":["plugin/shared/scene.ts","plugin/client/scene.tsx","plugin/client/marked-track.tsx","plugin/shared/coordinates.ts","plugin/client/drag-area.tsx","plugin/shared/links.ts","plugin/client/answer-layout.tsx","plugin/client/scene-size.ts","plugin/client/display-text.tsx"],"terms":["Scene","Track","공통 눈금","직접 조작","조작 대상","고정 중심","공유 상태","구간 편집","읽기 전용 수식","조건부 설명","연결된 표시"]} -->

**confirmed/current**

[모델이 표현과 조작을 설계한다는 원칙](../decisions/ADR-0010-model-interaction-intent.md)에 따라, 같은 값이 여러 곳에 보인다는 이유만으로 조작 방법을 정하지 않는다.
기존 `Scene` 선언에서는 함께 바꿀 수치와 표시 순서를 정하고, `Track`의 점과 구간에 읽을 값과 허용할 동작을 지정한다.
위치를 계산하는 수식은 쓰기 규칙이 아니다. 손잡이는 직접 연결한 값만 바꾼다.
예를 들어 중심이 고정된 구간은 양 끝을 같은 거리만큼 벌리거나 좁히고, 다른 구간은 한쪽 끝만 조절하거나 길이를 유지하며 옮길 수 있다.
눈금의 표시 범위와 넘친 길이를 재는 기준 구간도 별개다.

엔진은 처음 잡은 위치를 기준으로 이동량을 눈금 단위에 맞추고 연결된 표시를 함께 계산한다.
공유 상태를 쓰는 동안에는 읽기 전용 눈금을 포함해 모든 표시가 유효해야 한다.
한 표시라도 결과를 낼 수 없으면 그 값을 미리 보여 주거나 저장하지 않는다. 서버는 최초 표시와 복원에도 같은 검사를 적용한다.
단독 표시는 기존처럼 그 자리에서 오류를 알릴 수 있다.
조건부 설명이나 수치 대신 표시하는 문구가 길어져도 손잡이와 버튼이 밀리지 않도록, 같은 폭과 글꼴에서 가장 높은 문구만큼 공간을 잡는다.
수치의 폭은 현재 값이 아니라 선언한 범위와 식으로 정한다. 적은 수의 조합은 실제 표시 수식으로 재고, 조합이 많으면 자릿수 상한을 사용한다.
폭 계산은 조작할 때마다 하지 않는다. 두 수가 함께 변하는 진행률처럼 줄이 바뀔 수 있는 표시는 실제 글꼴과 가용 폭에서 필요한 높이도 함께 확보한다.
자리를 맞추기 위해 결과를 반올림하거나 표시 순서를 바꾸지 않는다. 눈금의 폭을 재기 전에는 포커스를 받을 수 있는 손잡이를 노출하지 않는다.
기본 모드는 손을 놓거나 한 단계를 조절할 때, 적용 모드는 여러 조작을 마치고 적용할 때 공유 값 한 묶음을 확정한다.
길이가 고정된 구간을 변경하거나 복사할 때는 서버에서도 이전 길이와 비교한다.
표시 추가만 필요하면 편집 상태를 새로 만들지 않고 같은 눈금에 고정값이나 기존 입력을 연결한다.

[작성 규약과 예시](../../ui-authoring.md#direct-manipulation-and-time)

## 접기와 단계 탐색의 상태 소유권
<!-- am: {"id":"AM-18ade2a5-62af-441f-8eff-cc78f38e7497","paths":["plugin/client/structured-views.tsx","plugin/client/answer-renderer.tsx","plugin/shared/answer-semantics.ts","plugin/shared/answer-tree.ts"],"terms":["details","steps"]} -->

**confirmed/current**

`client/structured-views.tsx`는 인라인 카드와 Pane에서 같은 접기와 단계 탐색을 제공한다. `answer-renderer.tsx`가 노드별로 관리하는 화면 상태는 답변의 데이터 편집과 구분한다.

| 요소 | 상태와 조작 |
| --- | --- |
| `<details>` | `open`은 초기 펼침 여부다. 기본은 접힌 상태이며 제목으로 전환해도 자식 입력을 제거하지 않는다. |
| `<steps>` | `current`가 없으면 화면에서만 단계를 탐색한다. 처음에는 `active`인 첫 단계를 표시하고 선택한 단계를 다시 누르면 선택을 해제한다. `current`만 지정하면 읽기 전용이고 `onChange`로 연결하면 선택한 단계의 0부터 시작하는 인덱스를 답변 상태에 반영한다. |

두 요소는 `answer` 전용으로 검증한다. `shared/answer-semantics.ts`의 호환용 `schemas`에 넣지 않아 OpenUI Lang의 `catalog.ts`와 `isolateLeaves`가 인식하는 요소 집합을 바꾸지 않는다.

## 작업공간 이미지 요청과 도형 투영
<!-- am: {"id":"AM-27b6479b-a707-478b-8d4c-eacdd6e20fa1","paths":["plugin/client/workspace-image.tsx","plugin/client/image-requests.ts","plugin/client/image-orientation.ts","plugin/client/image-layout.ts","plugin/client/drawing.tsx","plugin/client/drawing-overlay.tsx","plugin/client/drag-area.tsx","plugin/client/answer-renderer.tsx","plugin/client/answer-layout.tsx","plugin/client/surface-context.ts","plugin/shared/answer-semantics.ts","plugin/shared/answer-tree.ts","plugin/shared/answer.ts","plugin/shared/image.ts","plugin/shared/exif.ts"],"terms":["WorkspaceImage","ImageRequests","DrawingOverlay","image.read","drawing src","rect","EXIF","이미지 승인","논리 좌표"]} -->

**confirmed/current**

`answer-renderer.tsx`는 표시 전용 `<image>`와 배경이 있는 `<drawing src>`를 같은 `WorkspaceImage`로 보낸다. 배경 없는 `<drawing>`은 파일을 읽지 않고 바로 그린다. `shared/answer.ts`와 `shared/answer-semantics.ts`는 이미지와 배경 경로, 그림의 직접 자식인 `rect`를 JSX에서만 허용한다.

### 표시 위치별 읽기

`image-requests.ts`는 [호스트의 읽기 정책](../04-context.md#작업공간-이미지-표시와-도형-합성)을 표시 위치마다 적용한다. 미리보기, 열린 스트림, 숨은 내용과 실제 에이전트가 없는 화면에서는 읽지 않는다. 자동 읽기는 호스트에서 확인된 설정만 따른다. 직접 승인한 경로는 메모리에만 두고 호스트나 에이전트가 바뀌거나 해당 요소가 사라지면 폐기한다.

진행 중인 `image.read`는 한 건이다. 경로나 표시 조건이 바뀌면 기존 호출을 중단했다고 가정하지 않고 최신 요청 하나만 대기시킨다. 앞선 호출이 끝나면 대기 요청의 표시 조건과 승인을 다시 확인한다. 이전 세대의 응답과 디코딩 결과는 같은 경로로 돌아와도 쓰지 않는다. 현재 이미지가 디코딩된 뒤에만 도형과 입력을 활성화하고, 실패하면 오류와 재시도 동작만 표시한다.

### 표시와 입력의 좌표계

`image-orientation.ts`는 플랫폼과 형식에 따라 디코더에 방향 처리를 맡기거나 EXIF 방향을 정규화한 뒤 회전과 반전을 적용한다. `image-layout.ts`는 방향을 반영한 비율을 유지하면서 가용 폭과 화면 높이에 맞춰 표시 크기를 정한다. 배경 그림은 왼쪽 위가 원점이고 오른쪽과 아래로 갈수록 값이 커진다. 논리 폭과 높이는 함께 지정하며 생략하면 각각 100이다.

`drawing.tsx`는 배경 유무와 관계없이 `drawing-overlay.tsx`에서 원, 선, 글자와 사각형을 같은 방식으로 투영한다. 웹의 SVG와 네이티브 뷰는 같은 투영 결과를 사용한다. 위치와 사각형 크기는 축별 배율을 따르고 원의 반지름은 더 작은 배율을 따른다. 누르거나 옮길 수 있는 도형은 보이는 부분을 기준으로 가로와 세로가 각각 최소 44인 입력 영역을 확보하되 그림 자체를 늘리지 않는다. 빈 곳을 누른 위치와 원의 이동량은 논리 좌표로 환산한다. 답변에는 선언한 동작의 논리값만 전달한다.
