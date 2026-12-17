# 타임라인과 작업 Pane 렌더링

컨테이너: CNT-01
책임 경계: 구독 범위, 입력 순서 및 데이터 탐색은 클라이언트 내부의 별도 계약이다.

## 타임라인과 설정 구독
<!-- am: {"id":"AM-48591581-7fab-4642-bd89-f7faabe75538","paths":["plugin/client/protocol-timeline.tsx","plugin/client/inline.tsx","plugin/client/inline-controller.ts","plugin/client/preferences.tsx","plugin/client/surfaces.tsx"]} -->

**confirmed/current**

타임라인은 메시지당 한 번 에이전트의 실행 엔진과 Pane 복사에 필요한 작업공간만 구독한다.
닫힌 블록 뒤에 일반 텍스트만 늘면 파싱한 카드를 유지하고 경계가 모호하면 전체 메시지를 다시 파싱한다.
초기 표시 데이터는 실행 엔진과 소스로 구분해 재사용하지만 서로 다른 카드의 편집값은 공유하지 않는다.

Paseo 0.20.0 웹 클라이언트는 좁은 화면과 넓은 화면 사이를 전환할 때 타임라인을 다시 만들고 같은 행의 `timestamp` 객체는 유지한다.
`inline-controller.ts`는 이 객체를 약한 키로 사용하고 호스트, 에이전트, 실행 엔진, 블록 위치, 소스로 카드를 구분한다.
같은 행을 다시 표시할 때 입력과 선택, 활성 탭, 인라인 표의 필터와 정렬을 복원한다.
시각의 숫자 값이나 소스만으로 다른 행의 초안을 불러오지 않으며, 이 상태를 파일에 저장하지 않는다.
스트리밍 중 시각만 바뀌면 복원에 쓰는 키를 갱신하되 완성된 카드를 다시 그리지 않는다.

`preferences.tsx`는 메시지나 Pane 경계에서 설정과 번역을 읽어 카드와 컨트롤에 공유한다.
설정값이 같으면 저장 함수나 버전이 바뀌어도 카드를 다시 그리지 않는다.
쓸 때는 최신 저장 함수를 사용한다.
이 구독을 설정 화면에서 분리해 답변 전달 코드가 설정 미리보기를 거쳐 렌더러를 다시 불러오지 않도록 한다.

## Pane 편집 순서와 메시지 전달
<!-- am: {"id":"AM-8265e5fc-83f3-4dfb-952e-f71d484d7c8e","paths":["plugin/client/edit-state.ts","plugin/client/inline-controller.ts","plugin/client/surface-controller.ts","plugin/client/work-editors.tsx","plugin/client/surface-submissions.ts","plugin/client/batch-state.ts","plugin/client/batch-submit.tsx","plugin/client/form-delivery.ts","plugin/shared/choices.ts"]} -->

**confirmed/current**

인라인 카드는 자신의 마지막 편집 결과를 기준으로 다음 입력을 처리한다.
Pane은 앞 요청의 응답을 받은 뒤 최신 버전으로 다음 쓰기를 시작한다.
Todo는 저장 대기 중인 항목만 잠그고 다른 행의 연속 입력은 요청 순서대로 처리한다.
앞 요청이 실패해도 다음 항목은 실행되며 후속 성공이 앞 오류를 지우지 않는다.
행별 렌더링을 분리해 변경되지 않은 항목은 다시 그리지 않는다.

`shared/choices.ts`는 제출할 질문과 입력을 묶고 답변을 일반 텍스트로 변환한다.
명시한 버튼, 한 카드의 묶음 제출과 여러 블록을 합친 제출은 같은 답변 준비 상태를 사용한다.
각 카드는 답변 수와 누락된 필수 입력을 확인하고, 메시지 안의 여러 카드가 함께 제출될 때는 표시 순서대로 답변을 합친다.

사용자가 제출한 답변이나 후속 질문은 에이전트에 보내거나 채팅 입력창의 초안에 덧붙인다.
카드는 키 입력을 구독하지 않고 초안에 추가할 때만 해당 에이전트의 입력창을 조회한다.
웹에서는 마지막 타이핑이 반영된 뒤 읽어 미전송 문장을 보존한다.

## 테마 렌더링과 데이터 탐색
<!-- am: {"id":"AM-6befcd3c-4cb9-4173-afa7-a7d63c97a835","paths":["plugin/client/surface-content.tsx","plugin/client/surface-layout.tsx","plugin/client/inline.tsx","plugin/client/presentation.tsx","plugin/client/form-styles.ts","plugin/client/form-controls.tsx","plugin/client/surface-context.ts","plugin/client/appearance-settings.tsx","plugin/client/theme.ts","plugin/client/palette.ts","plugin/client/motion.tsx","plugin/client/data-frame.tsx","plugin/client/plot.tsx","plugin/client/diagram.tsx","plugin/server/diagram-renderer.ts","plugin/client/explore-table.tsx","plugin/client/table.tsx","plugin/client/decisions.tsx","plugin/client/finish.ts","plugin/client/materials.ts","plugin/client/desktop.ts","plugin/client/field-controls.tsx"]} -->

**confirmed/current**

채팅 카드, Pane과 설정 미리보기는 같은 `SurfaceContent`로 컴포넌트를 표시한다.
`theme.ts`는 저장된 테마와 컴포넌트별 설정을 해석하고 `palette.ts`는 색상을 계산한다.
`surface-layout.tsx`는 컨테이너 배치와 복사 버튼 위치를 결정한다.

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
`SurfaceContent`는 현재 보이는 제목이나 제출 영역에 적용한 테마를 복사 버튼에도 전달한다.
컴포넌트에 별도 설정이 없으면 기본 테마를 따른다.
선택지에 `Button`을 연결하면 제출 버튼, 전송 방식 선택기와 복사 버튼이 `Button`의 테마를 함께 사용한다.
여러 블록을 한 번에 제출해서 해당 줄을 숨기면 복사 버튼은 제목의 테마를 따른다.

`paneCopyStyle`은 테마별 모양과 누른 상태를 정하고 `PromoteAction`은 공통 아이콘과 입력 처리를 맡는다.
모바일은 44dp 정사각형 터치 영역 안에 32dp 버튼을 표시한다.
웹과 데스크톱은 32px 정사각형 클릭 영역 안에 28px 버튼을 표시한다.
XP와 w99에서는 제목 표시줄에 맞춰 버튼 모양만 모바일 26dp, 웹과 데스크톱 22px로 줄인다.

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
`shared/markdown.ts`는 셀 표시와 연결된 필터에 같은 숫자 형식과 서식을 제외한 문구를 제공한다.
`DataView`로 읽은 파일의 문자열은 서식으로 해석하지 않는다.

`shared/decimal.ts`는 입력한 수의 십진 표현으로 계산한다.
연결된 수식, 계산기, 캐시 비용과 비교 차액은 중간 계산을 분수로 유지하고 최종 결과만 화면에 쓸 숫자로 변환한다.
