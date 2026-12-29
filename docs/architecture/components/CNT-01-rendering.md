# 타임라인과 작업 Pane 렌더링

컨테이너: CNT-01
책임 경계: 구독 범위, 입력 순서 및 데이터 탐색은 클라이언트 내부의 별도 계약이다.

## 타임라인과 설정 구독
<!-- am: {"id":"AM-48591581-7fab-4642-bd89-f7faabe75538","paths":["plugin/client/protocol-timeline.tsx","plugin/client/inline.tsx","plugin/client/inline-controller.ts","plugin/client/preferences.tsx","plugin/client/surfaces.tsx","plugin/client/stream-preview.ts","plugin/client/answer.tsx","plugin/shared/answer-history.ts","plugin/shared/pane-fence.ts","plugin/client/surface-context.ts","plugin/shared/inline.ts"],"terms":["스트리밍 미리보기","autoplay","latch","알림 인용","열린 블록"]} -->

**confirmed/current**

타임라인은 메시지당 한 번 에이전트의 호환 프로토콜과 Pane 복사용 작업공간만 구독한다. 닫힌 블록 뒤에 글만 늘면 파싱한 카드를 유지하고 경계가 모호하면 전체 메시지를 다시 파싱한다. `shared/pane-fence.ts`가 가려낸 [알림 속 인용 블록](../02-containers.md#인라인과-지속-작업물의-분리)은 카드와 스트리밍 미리보기에서 제외한다. 답변 중에도 닫힌 블록은 조작할 수 있고 열린 블록은 표시만 한다.

### 미리보기와 조작

`stream-preview.ts`는 열린 `answer`의 작성 중인 마지막 줄을 빼고 완성된 자식 경계까지 취한다. 열린 JSX 태그만 역순으로 닫고 미완성 JavaScript는 추측하지 않는다. 열린 `drawing`은 자식 하나 이상이 완성돼야 후보다.
`inline.tsx`는 같은 미완성 구간에 새 후보가 잠시 없으면 직전 후보를 유지한다. `inline-controller.ts`는 `inline.project` 빈도를 제한하고 검증 실패 시 마지막 성공 화면을 유지한다. 임시 후보의 오류는 카드로 표시하지 않는다. 완성된 블록의 초기 요청에서 전송이 실패하면 한 번 더 요청한다. 데몬이 반환한 원문 오류는 전송 실패와 구분해 재시도하지 않는다. 스트리밍과 미리보기 여부는 따로 전달하며 하나라도 해당하면 이미지를 읽지 않는다.
`shared/answer-history.ts`의 미리보기 `AnswerHistory`는 `autoplay`와 무관하게 정지 상태로 시작한다. 구간이 바뀌면 후보를 버린다. 같은 구간에서 블록과 응답이 함께 끝나도 완성본이나 최종 오류가 표시될 때까지 마지막 미리보기를 조작 불가 상태로 유지한다. 완성 원문에는 별도 이력과 재생 정책을 적용한다.

Paseo가 하단을 따라가면 한 줄에도 조작부가 움직이므로 마지막 카드 뒤에 첫 줄 자리를 확보한다. 손잡이를 끄는 중 도착한 설명은 놓거나 취소한 뒤 표시한다. 채팅 스크롤과 다른 카드 입력은 막지 않는다.

### 복원과 설정

초기 표시 데이터는 프로토콜과 소스별로 재사용하되 카드 간 편집값은 공유하지 않는다. Paseo 0.20.0 웹은 좁은 화면과 넓은 화면 전환 시 타임라인을 다시 만들지만 같은 행의 `timestamp` 객체를 유지한다. `inline-controller.ts`는 이를 약한 키로 삼아 호스트, 에이전트, 프로토콜, 블록 위치와 소스로 구분한다. 같은 행의 입력과 선택, 활성 탭, 펼침, 로컬 단계, 인라인 표 필터와 정렬을 복원한다. 시각 숫자나 소스만으로 다른 행의 초안을 가져오거나 파일로 저장하지 않는다. 스트리밍 중 시각만 바뀌면 키만 갱신하고 완성 카드는 다시 그리지 않는다.

`preferences.tsx`는 메시지나 Pane 경계에서 설정과 번역을 읽어 카드와 컨트롤에 공유한다. 설정값이 같으면 버전이나 저장 함수가 바뀌어도 다시 그리지 않되 최신 함수로 저장한다. 설정 화면과 구독을 분리해 답변 전달 코드가 설정 미리보기를 거쳐 렌더러를 다시 불러오지 않게 한다.

## Pane 편집 순서와 메시지 전달
<!-- am: {"id":"AM-8265e5fc-83f3-4dfb-952e-f71d484d7c8e","paths":["plugin/client/edit-state.ts","plugin/client/inline-controller.ts","plugin/client/surface-controller.ts","plugin/client/work-editors.tsx","plugin/client/surface-submissions.ts","plugin/client/batch-state.ts","plugin/client/batch-submit.tsx","plugin/client/form-delivery.ts","plugin/shared/choices.ts","plugin/client/placement-edit.tsx","plugin/client/decisions.tsx","plugin/client/surface-context.ts","plugin/client/answer.tsx","plugin/server/surface-changes.ts","plugin/server/surface-record.ts","plugin/client/surfaces.tsx"],"terms":["확정 전 비교","편집 취소","편집 충돌","editingBasis","usePaneEditQueue","질문 선택","selectionDefinition","묶음 제출","부분 제출"]} -->

**confirmed/current**

인라인 카드는 직전 편집 결과를 기준으로 입력을 받는다. Pane은 `edit-state.ts`의 `usePaneEditQueue`로 쓰기를 직렬화한다. 입력 시 화면 버전에서 시작해 앞선 쓰기가 같은 버전이나 바로 다음 버전으로 확인될 때만 순서를 잇는다.

### 충돌과 복원

다른 변경이 끼거나 확인이 끊기면 `surface-controller.ts`는 편집 기준 또는 원래 필드 값이 그대로인지 검사한다. 버전 충돌이 확정되면 이 조건을 만족한 편집만 최신 버전에서 한 번 재시도한다. 상태 패치와 충돌 해결 요청은 자동 이월하지 않는다. 다른 필드 재시도에 성공해도 끊긴 순서는 복원하지 않는다.
Todo는 저장 대기 항목만 잠그고 다른 행은 요청 순서대로 처리한다. 앞 요청 실패도 다음 실행을 막지 않고 후속 성공도 앞 오류를 지우지 않는다. 행별로 렌더링해 그대로인 항목은 다시 그리지 않는다.

Pane에 미리 표시한 값이나 재생 위치의 저장이 거절되면 마지막 확인 계획에서 화면과 이력을 복원한다. 이후 입력이 있으면 되돌리지 않는다. 재시도 후 무응답은 거절이 아니다. 새로 고침 결과가 쓰기 직전 버전일 때만 되돌린다.

### 비교 후 적용

배치와 구간은 항목을 골라 결과를 비교한 뒤 적용하면 목록 한 필드를 한 번 쓴다. 취소하면 저장하지 않는다. 비교값은 저장하거나 보내지 않으며 적용 또는 취소 후에만 채팅에서 Pane으로 복사한다. 격자 창은 화살표마다 원점을 한 번 쓴다. 마지막 변경 필드의 되돌리기는 인라인 전용이다. 여러 표시가 한 상태를 편집하면 [공유 값과 직접 조작](../../ui-authoring.md#direct-manipulation-and-time)의 확정 단위를 따른다.

`editingBasis`는 대상, 바인딩, 눈금과 현재 값을 기록하되 창 제목으로 옮길 수 있는 부모 제목은 뺀다. 숫자가 같아도 눈금이나 조작법이 다르면 다른 편집이므로 `Scene`은 순서 있는 자식 정의도 포함한다. 앞 요청 처리 후나 충돌 재시도 때 기준이 달라졌으면 이전 후보로 덮어쓰지 않는다.

### 선택과 제출

선택은 화면 버전이 아니라 질문 정의에 속한다. 선택형은 ID, 주제, 선택지, 평가 기준과 근거로, 후속 질문은 ID와 문구 목록으로 구분한다. 질문이 바뀌거나 삭제되면 선택을 버린다. 복원값보다 직접 선택과 해제를 우선하며 Pane 복사 시 대기 편집을 반영해 다시 검증한다.

- **범위:** 제출 버튼은 같은 답변 블록의 질문을 ID로 지정한다. 하위 상자는 배치일 뿐이다. 후속 질문은 탭과 세부 정보 경계를 넘지 않는다. 질문 제출 버튼이 있는 블록은 다른 블록과 합치지 않는다.
- **기본 묶음:** 대상 없는 단일 제출 버튼이 맨 끝에 있으면 연결 가능한 질문이 둘 이상이고 후속 질문 묶음이 최대 하나일 때 함께 제출한다.
- **부분 제출:** 답한 질문이 하나 이상이면 미응답 질문과 빈 폼은 건너뛴다. 작성 중인 폼의 필수값 누락, 유효하지 않은 값이나 미확정 입력은 제출을 막는다. 폼 저장 중 선택이 바뀌면 이전 묶음을 보내지 않는다.
- **전달:** 화면과 같은 선택을 표시 순서대로 일반 텍스트로 합쳐 에이전트에 보내거나 해당 채팅 초안에 덧붙인다. 웹에서는 키 입력을 구독하지 않고 마지막 타이핑이 반영된 뒤 추가 시점에 입력창을 읽는다.

## 테마 렌더링과 데이터 탐색
<!-- am: {"id":"AM-6befcd3c-4cb9-4173-afa7-a7d63c97a835","paths":["plugin/client/answer-renderer.tsx","plugin/client/answer-layout.tsx","plugin/client/inline.tsx","plugin/client/presentation.tsx","plugin/client/form-styles.ts","plugin/client/form-controls.tsx","plugin/client/surface-context.ts","plugin/client/appearance-settings.tsx","plugin/client/theme.ts","plugin/client/palette.ts","plugin/client/motion.tsx","plugin/client/data-frame.tsx","plugin/client/plot.tsx","plugin/client/diagram.tsx","plugin/server/diagram-renderer.ts","plugin/client/explore-table.tsx","plugin/client/table.tsx","plugin/client/decisions.tsx","plugin/client/finish.ts","plugin/client/materials.ts","plugin/client/desktop.ts","plugin/client/field-controls.tsx","plugin/client/axis.tsx","plugin/client/scaled-board.tsx","plugin/client/intervals.tsx","plugin/client/grid-window.tsx","plugin/client/visuals.tsx","plugin/shared/placement.ts","plugin/shared/coordinates.ts","plugin/shared/links.ts","plugin/client/frame-channel.ts","plugin/client/native-markup.ts","plugin/client/plot-document.ts","plugin/client/sample.tsx","plugin/client/answer-math.tsx","plugin/shared/number-format.ts","plugin/shared/markdown.ts","plugin/shared/answer-script.ts","plugin/client/responsive.ts","plugin/client/answer-view.tsx","plugin/server/diagram-build.mjs","plugin/shared/diagram.ts"],"terms":["Kanban","Track","Grid","Diagram","Swatch","축척","직접 편집","도달 가능성","간격","구간","layoutRules","복사 버튼","DataFrame","표시 정밀도","테마","Mermaid","Pele"]} -->

**confirmed/current**

채팅 카드와 Pane의 `answer-renderer.tsx`는 호환 RPC의 컴포넌트 목록 대신 `AnswerNode`의 자식과 조작을 직접 그린다. 구형 재생과 배치 선언도 버튼과 입력 노드로 변환해 표시 역할별로 테마를 입힌다. `theme.ts`는 저장한 테마와 컴포넌트 설정을 해석하고 `palette.ts`는 색을 계산한다.

### 배치와 복사

테마와 중첩 위치에 따라 배치와 복사 위치를 정한다. 활성 탭과 펼친 내용만 탐색하고 묶음 제출로 숨긴 버튼은 건너뛴다.

작업 패널을 쓸 수 있는 대화에서는 답변 UI 블록마다 `작업 패널에 복사` 버튼을 하나 둔다. 제목이나 제출 줄에 자리가 없으면 본문 옆에 둔다. 공통 렌더러는 보이는 제목이나 제출 영역의 테마를 전달한다. 별도 설정이 없으면 기본 테마, 선택지에 `Button`을 연결하면 제출 버튼과 전송 방식 선택기처럼 `Button` 테마를 쓴다. 여러 블록의 일괄 제출로 그 줄이 숨으면 제목 테마를 따른다.
`<image>`와 `<drawing src>`는 별도 창 없이 `Chart` 테마를 쓰며 버튼 이동에도 같은 표시 위치의 [이미지 요청과 승인](#작업공간-이미지-요청과-도형-투영)을 유지한다.

복사 버튼은 테마별 외형과 공통 입력 영역을 분리한다. XP와 w99의 좁은 제목 표시줄에서도 버튼만 줄이고 터치 영역은 유지한다.

### 탭과 전환

초안과 데이터 선택을 위해 비활성 패널도 유지한다. 모바일에서는 숨겨도 내부 스크롤의 부모 뷰를 바꾸지 않는다. 메시지 높이, 터치와 화면 읽기에는 현재 패널만 포함한다. 떠나는 패널 안에서만 포커스를 풀어 숨은 입력을 막는다.

안드로이드에서는 그라데이션 전환 중 한쪽 테두리 두께가 빠지면 앱이 종료될 수 있다. 네 변의 두께를 항상 숫자로 지정한다. 테마 전환 시 이전 테두리가 글자를 가리지 않도록 표시줄만 다시 그리고 패널과 입력값은 유지한다.
시스템 동작 줄이기 설정은 공유 구독하며 미확인 또는 켜짐이면 누르기와 펼치기 등 전환을 애니메이션 없이 표시한다.

### 표시 문서와 그래프

`DataFrame`은 `frame-channel.ts`로 그림과 선택을 보낸다. 문서나 내용이 바뀌면 버전을 올린다. 선택만 바뀌면 같은 버전에서 선택만 보낸다. 문서 준비 시 최신 내용과 선택을 재전송하고 현 버전 응답만 받는다.
차트, 다이어그램과 `Sample`은 고정 표시 코드에 데이터를 보낸다. `native-markup.ts`는 네이티브 수식 MathML과 벡터 그림 SVG를 표시하고 요청한 글자 치수를 반환한다. [모델이 작성한 독립 문서](../decisions/ADR-0008-remove-custom-preview.md)는 실행하지 않는다.

웹 다이어그램은 상위 탭이나 세부 정보가 숨겨져도 이미 표시한 `DataFrame`을 유지한다. 숨은 동안 이벤트와 갱신을 중지하고, 다시 보이면 새 버전으로 최신 그림과 선택을 전송해 이전 선택 이벤트를 무시한다. 차트와 네이티브 다이어그램은 숨을 때 `DataFrame`을 제거하고 재개 시 새 문서에 선택을 복원한다.
독립된 정적 그림은 Paseo의 Mermaid 블록으로 표시한다.
채팅 UI나 Pane 안의 `Diagram`은 두 입력 형식 중 하나를 가용 폭, 테마 팔레트, 크기와 함께 데몬에 보내 Pele SVG와 테마, 치수를 받는다.

두 입력 모두 `diagram-renderer.ts`의 같은 Pele 워커에서 시간과 메모리 한도 안에 렌더링한다. 설치 시 고정 버전의 Pele 배포본만 생성 파일에 담는다. 워커와 호출 측이 서로 다른 응답 형식으로 로드되지 않도록 워커 코드는 서버 모듈에 둔다. 데몬은 검증한 SVG와 연결 정보를 함께 반환한다.

- `mermaid`는 시퀀스의 분기, 자기 호출과 메시지를 포함한 원문을 그대로 파싱한다. 폭이 부족하면 가로로 이동한다.
- `nodes`와 `edges`는 순서도 입력으로 변환한다. 방향은 가용 폭에 맞추고, 같은 두 노드 사이의 연결은 선언 순서에 따른 ID로 구별한다. 출발점이 있으면 열린 연결을 따라 도달 가능성을 계산한다.

`Diagram`은 33개 유형에 같은 선택 규칙을 적용한다. 항목의 ID를 우선하고 표시된 이름으로도 상세 설명을 찾는다. 시퀀스의 메시지는 주석과 분기를 제외한 화살표 순서로 식별한다. 같은 항목의 도형과 범례는 선택 상태와 키보드 초점을 공유한다. 클릭, Enter, Space로 선택하고 다시 선택하면 해제한다. 선택만 바뀌면 다시 렌더링하지 않는다. 선택한 대상에 모델이 작성한 상세 설명이 있을 때만 그림 아래에 표시한다. 입력이 바뀌면 기존 그림을 유지하다가 최신 결과로 교체하며 오류는 그림 안에 표시한다.

### 표 탐색과 수치

`Table`과 `DataView`는 열을 선택한 뒤에만 열 필터 입력을 표시한다. 열 필터 해제 시 전체 검색과 정렬을, 탐색을 접을 때 정렬과 필터를 유지한다. 좁은 화면에서는 필터와 제목 도구를 줄바꿈해 복사 터치 영역을 확보한다.

`ExploreTable`은 전체 데이터에 검색, 필터와 정렬을 적용한 뒤 표시할 행과 열을 고른다. `Table`은 선택 데이터와 폭에 따라 표나 행별 카드로 그린다. 카드와 차트는 열별 버튼 대신 메뉴에서 정렬 열과 방향을 고른다. 표는 열 제목으로도 정렬하며 정렬 중인 열에만 방향 화살표를 보인다.

`shared/number-format.ts`는 계산 결과의 긴 소수 꼬리만 표시할 때 줄인다. 상태와 작성한 문자열은 그대로 두고 슬라이더는 오차가 눈금 간격의 절반 미만일 때만 줄인다. 일반 표의 셀과 연결된 필터는 `displayValue`와 `shared/markdown.ts`의 서식 제거 규칙을 쓴다. `DataView`는 파일 문자열을 서식으로 해석하지 않고 숫자는 소수를 줄이지 않는 `sourceValue`로 표시한다.
`shared/decimal.ts`는 입력의 십진 표현으로 계산한다. 연결된 수식, 계산기, 캐시 비용과 비교 차액은 중간값을 분수로 유지해 최종 결과만 표시용 숫자로 바꾼다.

### 눈금과 색

직접 편집할 대상이 순서대로 붙을 때만 `Kanban`의 `axis:true`로 길이를 표시한다. `shared/placement.ts`는 원본과 후보의 순서, 소속, 크기로 양 끝을 구한다. 초과를 허용하고 한도를 넘은 부분만 표시한다. 같은 눈금과 위치 표시를 쓰는 `Track`은 독립 구간의 양 끝을 행마다 저장한다. 재생용 한 점과 한 구간은 읽기 전용이다.
`Grid`의 이동 창은 좌상단 한 칸만 편집하고 고정 표식과 창 크기를 유지한다. `Swatch`는 세 입력이나 식의 결과를 색과 숫자로 표시하되 테마와 마크다운 색상 규칙은 바꾸지 않는다.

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

## 편집 표의 열과 행 식별
<!-- am: {"id":"AM-ab5d5c9f-b90c-48e4-8bcb-a29c1ab73298","paths":["plugin/shared/records.ts","plugin/shared/engine.ts","plugin/client/work-editors.tsx","plugin/client/table.tsx"]} -->

**confirmed/current**

열 제목과 fields를 함께 지정한 표는 숨긴 행 ID 뒤에 제목 열, 표시 전용 열, 편집 열 순으로 값을 저장한다. 열 제목은 ID를 제외한 셀과 일대일로 대응한다. 계산식과 변경 콜백은 같은 순서의 배열을 받는다. 열 제목이 없는 기존 체크리스트는 이름이 있는 레코드로 변환한다.

표를 정렬해도 저장 순서는 바뀌지 않는다. 클라이언트는 행 ID와 필드 이름으로 변경을 보내고 데몬은 저장한 행과 해당 열의 위치를 찾아 값을 바꾼다. Pane의 행 단위 패치에도 같은 열 순서를 적용한다.
여러 표가 같은 행을 공유하면 Pane 패치는 요청한 필드를 편집할 수 있는 표에서만 열 위치를 찾는다. 같은 필드가 서로 다른 열을 가리키면 패치 전체를 거부하고 저장된 값과 버전을 유지한다.
