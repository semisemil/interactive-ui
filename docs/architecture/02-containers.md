# 컨테이너

## 클라이언트와 데몬 런타임
<!-- am: {"id":"AM-7fb2bbf1-ffc3-48f5-898d-d511cbbae996","paths":["plugin/index.client.tsx","plugin/index.server.ts","plugin/client","plugin/server","plugin/shared","plugin/paseo-plugin.json","plugin/scripts/build-answer-vm.mjs",".github/workflows/verify-quickjs.yml"],"terms":["image.read","dataset.read","QuickJS"]} -->

**confirmed/current**

Paseo 0.20 이상이 필요하다.

| 컨테이너 | 책임과 경계 |
| --- | --- |
| CNT-01 Paseo 클라이언트 | 같은 React Native 컴포넌트로 채팅 카드와 작업 패널(Pane) 표시. `/iui`, 갤러리, 설정 화면과 새 대화 모드 선택기 등록. 데몬과 RPC 및 구독으로 통신 |
| CNT-02 플러그인 데몬 | 세션 지침과 도구 제공, UI 선언 검증과 표시 데이터 생성. 에이전트 도구와 대화 이벤트는 `server/agent.ts`, 클라이언트 호출과 구독은 `server/rpc.ts` 담당 |
| CNT-03 로컬 저장소 | 에이전트별 소스, 상태, 버전(revision), 요청 식별자 보관. Pane을 닫아도 유지 |

### 실행 계획과 계산

새 답변은 `answer` JSX다. 기존 OpenUI와 A2UI 대화 및 Pane은 진입점에서 저장된 프로토콜로 복원한다. `shared/engine.ts`는 세 형식을 `AnswerPlan`으로 변환한다. 데몬과 클라이언트는 계획에서 상태와 조작을 복원한다. 기존 선언 수정과 호환 입력에는 원문이 필요하지만 표시나 변환값 편집에는 재해석하지 않는다.

`answer-script.ts`는 JSX를 변환하고 `answer-vm.ts`는 매번 새 QuickJS에서 동기 JavaScript를 실행한다. WebAssembly가 불가능하면 같은 엔진의 JavaScript 빌드를 쓴다. 호스트 함수 없이 상태 사본과 논리 시간을 제공하고 메모리, 스택, 실행량과 출력 크기를 제한한다. 결과와 이벤트 ID는 JSON으로 보낸다.
`Verify QuickJS bundle`은 잠금 파일대로 설치 후 `plugin/scripts/build-answer-vm.mjs`로 재생성한 번들과 Git 원본 `plugin/shared/vendor/quickjs.js`를 바이트 단위로 비교한다.

`shared/calculations.ts`는 최초 컴파일 때 원본 구문 트리에서 수식 의존성과 콜백 재사용 가능성을 분석한다. `shared/answer-script.ts`는 재사용할 수식 범위와 의존성을 계획에 기록한다. 콜백 동작이 불명확하거나 구형 계획에 수식 정보가 없으면 재실행한다. 복원한 인스턴스별로 재사용 가능한 결과와 콜백 실행 횟수를 보관해 다음 실행에 넣고 재사용 호출도 한도에 산입한다.
`shared/answer-state.ts`는 불변 상태 사본을 만들고 공유 필드 크기와 검증 비용을 관리한다. `client/display-cache.ts`는 표시 요소와 지표 그룹의 재사용을 판단한다. 클라이언트는 재생 시 되감기와 분기용 이력을 제한해 두고 비재생 `live` 모드에선 현재 상태와 논리 위치만 둔다.

### 데몬의 파일 읽기

데몬은 Pele 다이어그램도 렌더링한다. 두 읽기 경로는 `server/rpc.ts`에서 보관되지 않은 에이전트의 작업공간을 찾는다. `shared/workspace-path.ts`는 상대 경로의 각 부분을, `server/workspace-file.ts`는 링크 해석 후 실제 경로가 작업공간 안인지 검사한다. 크기 제한 안의 일반 파일만 열고 읽기 전후 경로, 파일 식별자, 크기와 수정 시각을 재확인한다.

- `DataView`: UTF-8 CSV 또는 JSON, 최대 100,000셀. 호스트별 기본 2 MiB, 설정 범위 1~10 MiB.
- 클라이언트 전용 `image.read`: PNG, JPEG, GIF, WebP. 요청과 실제 경로의 확장자가 같은 형식을 가리켜야 한다. `server/image.ts`는 바이트 구조와 치수를 검사해 방향 보정 폭과 높이, 표시용 데이터 URI를 반환한다. 파일당 8 MiB, 한 변 20,000 px, 전체 20 MP가 한도다. 디코딩과 입력은 [클라이언트 렌더러](components/CNT-01-rendering.md#작업공간-이미지-요청과-도형-투영)가 맡는다.

## 인라인과 지속 작업물의 분리
<!-- am: {"id":"AM-dd3800df-e595-4e4b-94e2-9cd99c7e0652","paths":["plugin/client/inline.tsx","plugin/client/inline-controller.ts","plugin/client/surfaces.tsx","plugin/server/inline.ts","plugin/server/agent.ts","plugin/server/repository.ts","plugin/server/surface-record.ts","plugin/server/surface-changes.ts","plugin/server/projection.ts","plugin/shared/engine.ts","plugin/shared/compact.ts","plugin/shared/control-presets.ts","plugin/shared/openui.ts","plugin/shared/a2ui.ts","plugin/shared/links.ts","plugin/shared/decimal.ts","plugin/shared/inline.ts","plugin/shared/pane-fence.ts","plugin/client/answer-renderer.tsx","plugin/shared/choices.ts","plugin/server/repair.ts","plugin/client/protocol-timeline.tsx"],"terms":["알림 인용","agent-response","user_request","openui-pane"]} -->

**confirmed/current**

인라인 RPC는 `answer`와 호환용 `openui-lang` 블록을 공통 실행 계획으로 연다. 소스가 같아도 카드별로 상태를 둔다. 원본 선언과 현재 데이터를 보내되 편집 순서는 남기지 않는다. 패널 모드에서 복사하면 현재 상태와 선택으로 독립 Pane을 만든다. 파일 내용과 이미지 읽기 승인은 복사하지 않고 이후 편집도 동기화하지 않는다.

### 복사와 호환 입력

네이티브 화면에서 선택을 바꿨다 되돌리면 그 사이 편집한 폼이 숨을 수 있다. `shared/a2ui.ts`는 루트부터 표시 가능한 입력을 추적한다. 연결되지 않은 폼과 경로가 같아도 일반 입력을 초안으로 바꾸지 않는다. 자유 입력으로 어떤 폼이든 열 수 있어 출처가 모호하면 미전송 답변을 우선 보호한다. `surface-record.ts`는 숨은 폼의 미전송 답변도 초안으로 분리해 다시 열 때 보여 준다.
데몬은 복사 시 `shared/choices.ts`의 질문 정의로 선택을 검증한다. Pane 편집 전후 질문이 사라지거나 정의가 바뀌면 저장한 선택을 지우며 같은 ID가 돌아와도 복원하지 않는다.

진입점은 호환 선언과 저장값을 공통 계획의 편집 대상에 연결한다. 같은 상태의 여러 입력은 컴포넌트 ID로 구분한다. 상태에서 숫자를 직접 읽는 `Chart`는 편집기 지정이 필요 없다.
`shared/engine.ts`는 편집 가능한 목록의 출처를 상태와 보관해 편집기 제거 또는 재정렬 후에도 기존 입력을 전송 대상 ID 목록으로 해석하지 않는다. `shared/a2ui.ts`는 네이티브 패널의 축약 선언 교체 시 그 선언이 만든 컴포넌트와 데이터 중 다른 정의가 참조하지 않는 것만 정리한다. 화면에서 분리된 정의의 참조도 유지한다. 목록 출처와 생성 정보는 저장하되 에이전트용 선언에서 뺀다.

### 블록 경계와 명령

`shared/pane-fence.ts`의 `openUiFences`는 타임라인, 인라인 오류 복구와 Pane 명령의 공통 경계다. `<agent-response>`와 `<user_request>` 알림 속 인용 블록은 중첩돼도 표시 후보, 복구 대상 번호와 명령 수에서 뺀다. 인라인 코드와 완결된 코드 블록 속 태그는 알림 경계가 아니다.
데몬은 완료된 응답에 `openui-pane` 블록이 하나뿐이고 닫혀야 처리한다. 생성은 ID, 제목과 선언을, 수정은 ID, 예상 버전과 변경 선언 또는 항목 ID 기반 상태 편집을 받는다. A2UI 세션은 네이티브 메시지 블록도 지원한다. 명령과 도구는 저장소를 공유하며 예상 버전 불일치 시 덮어쓰지 않는다.

[ADR-0008](decisions/ADR-0008-remove-custom-preview.md)에 따라 모델이 작성한 독립 문서는 실행하지 않는다. 플러그인은 호스트의 이전 답변 속 문서 블록을 무시하고 `shared/engine.ts`는 컴포넌트 입력으로 받거나 표시 복구용 선언을 추출하지 않는다. 데몬은 원문과 입력을 파일에 보존한다. 열면 `surface-record.ts`는 지원 종료 안내만 반환하고 `repository.ts`는 편집과 제출을 막는다. 에이전트는 목록에서 제목과 버전만 본다. 같은 대화의 다른 컴포넌트 패널은 계속 읽고 수정할 수 있다.

### 제출

`surface-changes.ts`는 편집과 제출 규칙을 적용한다. 전송 중에도 편집할 수 있다.
`surface-record.ts`는 같은 저장 데이터에서 사용자 초안과 에이전트용 상태를 구분한다. 답변에 따라 다른 입력의 선택지나 표시 여부가 바뀌므로 개별 검증은 순서에 따라 유효한 선택도 거부한다. 모든 초안을 반영한 화면에서 검증하되 에이전트용 상태에는 일반 입력과 제출한 답변만 저장한다. 전송 성공 시 실제 전달한 경로, 속성, 값과 일치하고 제출 시점과 버전이 같은 초안만 일괄 반영한다.

[Pane 저장과 요청 순서](#pane-저장과-요청-순서)는 편집과 제출이 공유한다.

## 화면 설정과 세션 지침의 소유권
<!-- am: {"id":"AM-2e2395cd-27af-4c09-9981-e9635d52f649","paths":["plugin/client/preferences.tsx","plugin/client/general-settings.tsx","plugin/client/appearance-settings.tsx","plugin/client/theme.ts","plugin/client/session-mode.tsx","plugin/shared/session-mode.ts","plugin/shared/authoring.ts","plugin/server/agent.ts","plugin/server/session.ts","plugin/client/slash-command.ts","plugin/shared/image.ts","plugin/server/rpc.ts","plugin/shared/authoring-source.ts","plugin/shared/gallery.ts"],"terms":["proactiveUi","/iui","적극성","imageLoadMode","catalogVersion"]} -->

**confirmed/current**

기기별로 표시 언어, Pane 위치, 답변 전달 위치, 컴포넌트별 테마와 크기, 강조색과 기본 테마(Fieldwork, Ledger, Paseo, Editorial, Soft, Studio, Aurora, Glass, XP, w99)를 저장한다. 보조색은 직접 지정하거나 기본 강조색에서 자동 생성한다.

`client/general-settings.tsx`의 `imageLoadMode`는 호스트별 [이미지 읽기 시점](04-context.md#작업공간-이미지-표시와-도형-합성) 설정이다. 두 모드의 데몬 검사는 같다.

새 대화 입력창에서 채팅 전용과 채팅+패널(호스트 기본) 중 고른다. 세션 시작 시 `proactiveUi`는 요소나 저장 형식이 아닌 UI 제안 기준과 예시를 정한다. `shared/session-mode.ts`는 세션 라벨, 메타데이터, 호스트 기본값 순이다. 구형 불리언과 문자열 모두 `true`는 `max`, `false`는 `conservative`다.

| 수준 | 지침 |
| --- | --- |
| `max` (기본) | 짧은 목록과 코드 설명도 Markdown 템플릿보다 UI 우선. 응답 전 형식 점검. 단순 사실과 평문 명시 요청은 글 |
| `proactive` | 비교, 계산, 흐름 설명, 선택과 입력은 UI 우선. 짧은 설명은 글 |
| `conservative` | 글이 기본. 사용자 요청이나 직접 조작이 분명히 필요할 때 UI |

선택 질문이 여러 개면 모델이 제출 단위별로 탭을 작성한다. 탭마다 주제가 구분되는 질문 하나를 두고 탭 아래에 공통 입력과 전체 대상 ID를 명시한 제출 버튼을 둔다.

UI 활성 시 `client/slash-command.ts`는 `/iui`로 직전 답변이나 현재 주제 재구성을, `/iui <질문>`으로 새 `answer` 작성을 요청한다. 새 대화 메타데이터에 `shared/authoring-source.ts`의 카탈로그 버전 `8`을 기록한다. 누락이나 불일치 때만 `/iui`에 이미지 경로와 도형을 포함한 짧은 작성 지침을 붙인다.

`server/session.ts`는 패널 모드에서 호스트가 허용한 읽기와 쓰기 도구만 등록해 지침에 나열한다. 등록은 시스템 지침 추가 가능 여부 및 답변의 패널 명령 처리와 독립적이다.

## 완료된 인라인 답변의 자동 오류 복구
<!-- am: {"id":"AM-3fc5e68c-6fe7-435c-98d2-b0e05eb5fa6b","paths":["plugin/server/agent.ts","plugin/server/repair.ts","plugin/shared/session-mode.ts","plugin/shared/pane-fence.ts"],"terms":["autoRepair","RepairTracker"]} -->

**confirmed/current**

데몬은 전경의 최상위 에이전트가 턴을 완료하면 `agent.turn.after`에서 호스트의 `autoRepair` 설정(기본 켜짐)을 읽는다. `server/agent.ts`는 플러그인 재로드로 세션 캐시가 비었을 때 Paseo에서 에이전트를 다시 조회한다. 보관되거나 백그라운드인 대화와 UI를 끈 대화는 제외하고 라벨과 메타데이터에서 모드와 프로토콜을 복원한다.

`server/repair.ts`는 채팅 전용과 패널 모드 모두에서 닫힌 인라인 블록만 검증한다. [공통 블록 경계](#인라인과-지속-작업물의-분리)에 따라 알림 속 예시, 미완성 블록과 별도로 처리하는 `openui-pane`은 제외한다. 선택 질문이 여러 개인 `answer`는 탭 배치, 제출 그룹 안의 주제 중복, 제출 대상에서 빠진 질문과 공통 텍스트 입력도 검사한다. 렌더러가 탭이나 전송 대상을 추측해 바꾸지 않는다. 스키마 오류는 필드 경로와 메시지로 정리한다. 블록마다 공백을 정리한 진단을 240자까지 담아 실패한 블록 번호와 함께 한 요청으로 묶는다. 수정한 `answer` 블록만 반환하도록 요청하며, 같은 에이전트가 대기 중인지 다시 확인한 뒤 `activeTurnBehavior: "queue"`로 전송한다.

새 사용자 입력이나 다른 턴이 이어졌으면 보내지 않는다. 메모리의 `RepairTracker`는 에이전트와 턴별로 중복 시도를 막는다. 복구 요청으로 시작한 턴은 대화 기록의 `[interactive-ui-repair]` 표식으로 구별해 다시 수정을 요청하지 않는다.

## Pane 저장과 요청 순서
<!-- am: {"id":"AM-c6681e27-a6bf-4e63-b78b-e8c41d3eb924","paths":["plugin/server/repository.ts","plugin/server/storage.ts","plugin/server/operation-ledger.ts","plugin/server/pane-store.ts"],"terms":["패널 저장","요청 기록","저장소 복원"]} -->

**confirmed/current**

`SurfaceRepository`는 에이전트별 요청 순서를 지키며 편집, 제출과 구독자 알림을 조정한다.

- `server/pane-store.ts`: 단일 패널은 에이전트 파일에 둔다. 여러 패널의 첫 저장부터 형식 3으로 전환해 본문은 내용 해시별 파일에, 요약과 본문 참조는 에이전트 색인에 둔다. `server/storage.ts`는 새 본문을 쓴 뒤 색인을 원자적으로 교체하고 읽을 때 선택한 본문 해시와 요약을 검사한다.
- `server/operation-ledger.ts`: 중복 요청과 제출 상태를 관리한다. 목록과 본문 조회에는 요청 기록이 필요 없지만 기록을 검증할 수 없으면 변경과 전송을 거부한다. 완료 기록 512건 이상은 별도 파일로 분리하고 전송 대기 요청은 확인 결과 반영까지 에이전트 파일에 둔다. 복원에는 색인, 참조한 패널 파일과 요청 기록 파일이 모두 필요하다.

데몬은 저장 성공 후 구독자에게 변경을 알린다. 타임라인은 명령 원문 대신 설명이나 실패를 표시한다. 기록 지연이 Pane 편집을 막지 않도록 저장과 타임라인 대기열을 분리하고 기록 재시도에는 같은 행 ID를 쓴다.
