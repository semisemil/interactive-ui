# 프리셋과 Paseo 통합

## 단일 렌더러

기존 A2UI의 React Native Node, SurfaceContext, protocol, pointer, expr를 재사용 및 보강한다.
Basic catalog ID는 A2UI 표준 값을 사용하고, rich catalog는 플러그인의 별도 버전 ID를 사용한다.
두 catalog에 같은 기본 컴포넌트가 있을 때 A2UI 구조와 상태 의미를 유지한다.

GenUI의 프리셋 정의 및 React Native 구현은 가능한 한 원본 코드를 이전한다.
GenUI DSL의 파서/평가기 전체를 A2UI의 두 번째 상태 엔진으로 만들지 않는다.
새 에이전트 도구는 A2UI JSON 및 rich catalog 계약을 사용한다.
기존 ui 펜스와 app HTML의 완전 호환, 기존 타임라인 자동 이전은 본 요구의 기본 UI 통합과 별개의 후속 호환 기능이다.
그러나 선언형 GenUI 프리셋의 기능과 표현을 누락하지 않는다.
프리셋의 이름, 입력, 출력, 오류 처리 및 데이터 소스의 이전 결과를 검증 목록에 기록한다. 기존 Queue/Send처럼 복수 선택을 모아 한 번 제출하는 프리셋은 Surface별 대기 입력을 유지하고 명시적 제출로 원래 agent에게 한 번 전송한다.

카탈로그가 컴포넌트 타입, 속성 스키마, 바인딩/액션 지원, 간단한 사용 설명 및 예제를 소유한다.
렌더러 레지스트리는 카탈로그와 동일한 컴포넌트 이름을 사용한다.
기본/확장 컴포넌트는 동일한 SurfaceContext에서 dataModel을 읽고 편집 또는 제출을 요청한다.
GenUI에서 이미 사용하는 타입/함수를 최소한의 adapter로 호출한다. 예를 들어 Chart는 데이터 series를, Plan과 List는 안정적인 항목 ID 및 binding을 전달받는다.
에이전트는 프리셋 사용 시 컴포넌트 전체 구현 코드를 생성하지 않는다.

| GenUI 기능 그룹 | 이전 및 검증 |
| --- | --- |
| 레이아웃 및 콘텐츠 | Card, Row, Grid, Tabs, Text, Metric 등 동일한 표현과 자연스러운 컴포넌트 배치 |
| 데이터 시각화 | Table, Chart, Diagram, Calendar, Map, Tree, Gauge, Roadmap 등 |
| 입력과 액션 | Checklists, Form, Choice, ListEditor, EditableTable, Button, Slider, DateInput 등 |
| 관리/프로젝트 | Plan, Steps, Board, Status, Decision, Estimate, Changes, Commits, Threads 등 |
| 개발 및 증거 | Tests, Logs, Coverage, Benchmark, Waterfall, Findings, Acceptance, Compare, Transcript 등 |
| 미디어 및 위젯 | Image, Icon, Gallery, Hotspots, Audio/Quiz/Timer/Walkthrough 계열; 해당 플랫폼에서 원본과 동일한 지원 및 제한 공개 |

위 그룹은 대표 예시이며, GenUI 0.3.3의 COMPONENTS 및 갤러리 전체를 체크리스트로 사용한다.
파생 값은 A2UI의 제한된 함수 표현식을 확장한 rich catalog의 순수 함수로 클라이언트에서 즉시 평가한다. 입력에 따라 표시되는 계산기, 조건부 렌더링, 리스트 필터링, 요약 등은 GenUI의 검증된 함수 의미를 필요한 범위에서 이전하며 매 입력마다 agent turn을 요구하지 않는다. 표현식은 dataModel/유효 draft/interactionState 경로와 허용된 순수 함수 호출만 참조한다. SurfaceController가 revision 또는 pending 입력 변경마다 현재 유효 모델을 평가하고 변경된 prop을 렌더러에 전달한다. 순환 참조, 미지원 함수, 타입 오류 또는 평가 한도 초과는 도구 검증 오류 또는 해당 컴포넌트 진단으로 표시한다. 임의 JS 실행이나 범용 함수 호출은 지원하지 않는다.
GenUI Load, Snippet, 프로젝트 조회 등 데이터 RPC는 실제 프리셋과 함께 옮기고, 임의의 파일 경로 접근과 임의 코드 실행을 허용하지 않는다.
레거시 app HTML은 일반적인 선언형 프리셋과 별도의 샌드박스 및 플랫폼 검증이 필요하다.
확장 catalog는 이 플러그인의 자체 사양이며 다른 임의의 A2UI 렌더러에서 지원된다고 주장하지 않는다.

## 예시: Todo와 계획서

사용자가 "할 일 목록을 만들어 줘"라고 하면 에이전트는 createSurface로 todo-1 Surface를 등록한다.
title은 "할 일 목록", presentation은 inline, catalogId는 rich 버전이다.
root Card의 자식 Todo 프리셋은 /tasksById와 /taskOrder를 참조하고, 사용자 체크는 /tasksById/<id>/done을 갱신한다.
작업 Pane에서 열기 전후에는 같은 todo-1을 조회한다.

사용자가 "계획서도 작업 Pane으로 만들어 줘"라고 하면 에이전트는 plan-1을 새 Surface로 생성한다.
title은 "계획서", presentation은 pane, Plan 프리셋은 /milestonesById와 /milestoneOrder를 참조한다.
사용자가 설계 일정을 수정하고 에이전트가 완료 작업의 상태를 갱신해도 두 Surface는 별도로 살아 있다.

## Paseo client 통합

플러그인 ID generative-a2ui, 지원 기준 Paseo 0.20.0에서 개발하고 실제 사용 API의 minimum을 manifest에 확정한다.
공개 workspaceLayout는 Paseo 0.19.0 이상에서 제공된다.
파일은 index.client.tsx/index.server.ts 및 client/, server/, shared/ 경계에 따라 배치한다.
client는 React Native, Paseo theme/layout, SDK 및 Zod를 사용한다. server는 저장, native RPC 및 에이전트 도구를 담당한다.
플러그인이나 agent reload 과정에서 등록/구독을 해제한다.

### 기본 Pane

```ts
client.addAgentPanel({
  id: "surface",
  title: "Generated work",
  icon: "PanelsTopLeft",
  params: z.object({ surfaceId: z.string() }),
  identity: p => JSON.stringify([p.agentId, p.surfaceId]),
  Component: SurfacePanel,
});
```

위 코드는 SDK 계약을 설명하는 예시이지 구현 결과가 아니다.
SurfacePanel은 params에서 owner와 surfaceId를 받아 동일한 SurfaceController와 렌더러를 사용한다.
tab.setTitle을 Surface 제목으로 지정하고, tab.state에는 스크롤이나 패널 배치 등 순수한 보기 전용 설정만 기록한다. 사용자 의미가 있는 필터와 위젯 상태는 Surface interactionState에 저장한다.
수정이 아직 서버에 저장되지 않은 경우 tab.setModified로 닫기 전 확인을 제공한다.

필수 surfaceId를 요구하는 panel은 Paseo의 parameterless launcher에서 제외될 수 있다.
따라서 추가 가능한 agent panel "작업물"을 별도로 등록한다. 이 패널은 현재 에이전트의 작업물 목록을 보여주며 기존 Surface 열기 및 새 Todo/Plan 생성을 제공한다.
Command Center의 agent-context "작업물 열기"에서도 같은 목록을 연다.

### 직접 생성 또는 전환

```mermaid
sequenceDiagram
  actor User as 사용자
  participant Chat as 인라인 View
  participant Store as SurfaceRepository
  participant Layout as Paseo workspaceLayout
  participant Pane as SurfacePanel
  User->>Chat: 작업 Pane에서 열기
  Chat->>Store: 대기 중인 편집 저장
  Store-->>Chat: 동일 ID / 최신 revision
  Chat->>Layout: 신규 탭이면 scroll anchor handoff 후 open(surfaceId, beside)
  Layout->>Pane: 기존 또는 새 탭 표시
  Pane->>Store: get / watch(surfaceId)
  Store-->>Pane: 기존 정의와 데이터
```

실시간 Surface 생성 요청이 presentation=pane이면 서버는 저장 후 에이전트별 구독에 일회성 open request를 발행한다.
클라이언트의 활성 에이전트 영역에서 수신하고 해당 workspaceLayout의 focusedTabId가 동일 agent인지 확인한 뒤 once-per-request로 열기를 시도한다.
초기 구독 스냅샷, 과거 행 재렌더, 다른 에이전트 활성 상태, 닫힌 앱에서는 자동으로 Pane을 열지 않는다.
직접 생성의 타임라인 행에는 언제든 열 수 있는 버튼을 남긴다.
이 흐름이 실제 0.20.0의 활성 클라이언트와 구독 API에서 가능한지 초기 vertical slice에서 검증한다.

기본 배치는 옆 Pane이며 이미 열린 identity는 reveal로 초점을 맞춘다.
명시적인 이동 또는 새 분할 요청은 workspaceLayout.move와 split을 사용한다. open의 placement만 바꾸면 이미 열린 tab은 이동하지 않기 때문이다.
Paseo가 탭 분할, 드래그, 닫기, 화면 복원 등을 담당한다.
사용자가 닫은 작업물은 자동 재오픈하지 않는다.
모바일 또는 분할 불가 상황은 Paseo의 단일 Pane/탭으로 표시한다. 레이아웃 사용할 수 없는 경우 작업물과 열기 버튼은 남고 오류 및 재시도를 표시한다.

## 에이전트 입력 및 충돌 방지

agent.open.before에서 interactive agent에만 생성, 조회, 갱신, 프리셋 조회 도구와 짧은 사용 설명을 붙인다.
설정 또는 agent label로 제외 가능하다.
권한 요청을 자동 승인하지 않으며, 기존 GenUI/A2UI 도구와 이름이 겹치지 않는다.
새 도구를 사용하도록 안내하되 기존 플러그인 펜스 및 기존 타임라인 행을 가로채지 않는다.
agent.turn.after에서 수정 완료된 Surface를 채팅 마지막 응답 아래에 정착시킨다.
도구가 거부한 스키마 오류는 에이전트에 반환한다. 검증 전 잘못된 Surface를 게시하거나 무한 재생성하지 않는다.


