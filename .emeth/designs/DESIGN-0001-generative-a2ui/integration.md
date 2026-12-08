# 프리셋과 Paseo 통합

## 단일 렌더러

생성 문법은 OpenUI Lang으로 확정했다. 공식 @openuidev/lang-core 1.3.0의 createLibrary, generateSystemPrompt, parser, mergeStatements, evaluateRoot 및 reactive store를 daemon에 적용한다. [선정 근거](protocol-choice.md). 기존 Paseo A2UI 소스와 GenUI 플러그인 코드/DSL/데이터 로더 전체 이전을 요구하지 않는다.

카탈로그는 React Native 렌더러와 컴포넌트 이름, 속성 스키마, 바인딩/액션, 사용 설명 및 예제를 공유한다. 모든 프리셋은 같은 Surface Controller에서 데이터를 읽고 편집 또는 제출을 요청한다.
OpenUI SDK는 daemon의 Node 모듈에서 사용하고 클라이언트는 검증/해석된 component projection을 Paseo React Native 프리셋으로 렌더한다. SDK를 클라이언트에 직접 import하거나 별도의 OpenUI 문법 파서를 작성하지 않는다. 반응형 입력은 RPC 및 구독으로 평가 결과를 갱신하고, 프리셋의 확정된 로컬 계산은 즉시 미리 볼 수 있게 한다. 실제 SDK 번들과 앱 호환성, 상호작용 지연은 제품 구현에서 검증한다.
프리셋의 선정은 GenUI 갤러리, 공식 기본 카탈로그, React UI 컴포넌트 사례, Paseo SDK를 참고하며 실제 활용도, 모델 생성 토큰, 플랫폼 제약과 렌더링/상호작용 품질로 결정한다. 필요한 코드 재사용은 라이선스, 호스트 호환성과 유지비를 검토한 뒤 개별 판단한다. 기존 전체 프리셋 호환은 목표가 아니다.

| 우선 고려할 유형 | 예시 |
| --- | --- |
| 기본 레이아웃/콘텐츠 | Card, Row, Stack, Text, Metric |
| 시각화 | Table, Chart, Diagram, Calendar |
| 입력 | Form, Choice, Slider, Checklist |
| 지속 작업물 | Todo, Plan, Board, Steps |
| 이후 선별 | 개발 결과, 로그, 테스트, 지도, 미디어, 위젯 |

첫 수직 검증은 Todo, Plan, Chart, Form, Slider/Metric 위주로 진행한다. 그 외 프리셋의 발굴과 확장은 제품 가치를 기준으로 한다.
앞으로 반복되는 다중 컴포넌트 UI는 고수준 프리셋으로 묶어 모델이 전체 UI를 다시 작성하지 않게 한다. 모델에게 모든 상세 정의를 매번 전달하지 않으며 짧은 기본 카탈로그와 필요한 그룹만 조회하는 접근을 비교 검증한다.
입력에 따른 계산, 조건부 렌더링, 정렬, 필터 및 집계는 OpenUI Lang의 검증된 순수 함수/반응형 표현식 또는 등록한 프리셋 자체의 로직으로 수행한다. 각 revision/대기 입력 변경에 따라 의존 prop을 다시 평가한다. 미지원 표현식이나 한도 초과는 진단하며 임의 JS 실행을 허용하지 않는다.
대용량 로그, 파일, 프로젝트 결과는 검증된 참조를 통해 읽고 모델이 자료 전체를 복제하거나 재작성하지 않게 한다. 클라이언트에서 사용할 라이브러리는 Paseo의 공개 API와 허용된 런타임 모듈 제약을 충족해야 한다.

## 예시: Todo와 계획서

사용자가 "할 일 목록을 만들어 줘"라고 하면 에이전트는 tool envelope의 operation=create와 OpenUI Lang 전체 프로그램으로 todo-1 Surface 생성을 요청한다.
title은 "할 일 목록", presentation은 inline, 카탈로그는 채택한 프리셋 버전이다.
Todo 프리셋은 안정적인 ID를 가진 항목의 reactive state를 참조하고, 사용자의 체크는 그 항목의 바인딩된 상태를 갱신한다.
작업 Pane에서 열기 전후에는 같은 todo-1을 조회한다.

사용자가 "계획서도 작업 Pane으로 만들어 줘"라고 하면 에이전트는 plan-1을 새 Surface로 생성한다.
title은 "계획서", presentation은 pane, Plan 프리셋은 안정적인 ID를 가진 일정 항목의 reactive state를 참조한다.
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

agent.open.before에서 interactive agent에만 생성, 조회, 갱신, 프리셋 조회 도구와 generateSystemPrompt 기반의 짧은 사용 설명을 붙인다. editMode 및 bindings를 활성화하고 데이터 전용 갱신 예시를 제공한다. 토큰 성능은 실제 도구 schema, 지시, 조회 결과, 재시도까지 포함해 검증한다.
설정 또는 agent label로 제외 가능하다.
권한 요청을 자동 승인하지 않으며, 기존 GenUI/A2UI 도구와 이름이 겹치지 않는다.
새 도구를 사용하도록 안내하되 기존 플러그인 펜스 및 기존 타임라인 행을 가로채지 않는다.
agent.turn.after에서 수정 완료된 Surface를 채팅 마지막 응답 아래에 정착시킨다.
도구가 거부한 스키마 오류는 에이전트에 반환한다. 검증 전 잘못된 Surface를 게시하거나 무한 재생성하지 않는다.


