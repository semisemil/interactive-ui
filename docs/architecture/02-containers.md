# 컨테이너

## 클라이언트와 데몬 런타임
<!-- am: {"id":"AM-7fb2bbf1-ffc3-48f5-898d-d511cbbae996","paths":["plugin/index.client.tsx","plugin/index.server.ts","plugin/client","plugin/server","plugin/shared","plugin/paseo-plugin.json","plugin/shared/answer.ts","plugin/shared/answer-script.ts","plugin/shared/answer-vm.ts","plugin/shared/answer-plan.ts","plugin/shared/answer-history.ts","plugin/scripts/build-answer-vm.mjs","plugin/shared/calculations.ts","plugin/shared/answer-state.ts","plugin/client/display-cache.ts",".github/workflows/verify-quickjs.yml","plugin/server/data.ts","plugin/server/image.ts","plugin/server/rpc.ts","plugin/server/workspace-file.ts","plugin/shared/exif.ts","plugin/shared/image.ts","plugin/shared/workspace-path.ts"],"terms":["image.read","dataset.read","QuickJS"]} -->

**confirmed/current**

| 컨테이너 | 책임과 경계 |
| --- | --- |
| CNT-01 Paseo 클라이언트 | 채팅 카드와 작업 패널(Pane)을 같은 React Native 컴포넌트로 표시한다. `/iui` 명령, 갤러리, 설정 화면과 새 대화의 모드 선택기를 등록하고, 원격 호출(RPC)과 구독으로 데몬과 통신한다. |
| CNT-02 플러그인 데몬 | 세션 지침과 도구를 제공하고 UI 선언을 검증해 표시할 데이터를 만든다. 에이전트 도구와 대화 이벤트는 `server/agent.ts`에서, 클라이언트 호출과 구독은 `server/rpc.ts`에서 처리한다. |
| CNT-03 로컬 저장소 | 에이전트별로 소스, 상태, 버전(revision), 요청 식별자를 보관한다. Pane을 닫아도 작업물은 유지된다. |

Paseo 0.20 이상이 필요하다.
새 답변은 `answer` JSX로 작성한다. 기존 OpenUI와 A2UI 대화 및 Pane은 진입점에서 저장된 프로토콜에 맞게 복원한다. `shared/engine.ts`는 두 호환 형식과 `answer`를 공통 `AnswerPlan`으로 변환한다.
데몬과 클라이언트는 계획에서 상태와 조작을 복원한다. 원문은 기존 선언 수정과 호환 입력에 필요하지만 화면을 그리거나 변환된 값을 편집할 때 다시 해석하지 않는다.
`answer-script.ts`는 JSX를 변환하고 `answer-vm.ts`는 동기 JavaScript를 실행마다 새 QuickJS 환경에서 평가한다. WebAssembly 사용이 불가능하면 같은 엔진의 JavaScript 빌드를 사용한다.
`Verify QuickJS bundle`은 잠금 파일로 설치한 패키지에서 `plugin/scripts/build-answer-vm.mjs`로 번들을 다시 만들고 `plugin/shared/vendor/quickjs.js`의 Git 원본과 바이트 단위로 비교한다.
계산에는 상태 사본과 논리 시간을 제공한다. 호스트 함수는 전달하지 않고 메모리, 스택, 실행량과 출력 크기를 제한한다. 결과와 이벤트 식별자는 JSON으로 전달한다.

`shared/calculations.ts`는 최초 컴파일 때 원본 구문 트리에서 수식의 의존성과 콜백의 재사용 가능성을 분석한다.
`shared/answer-script.ts`는 재사용할 수식의 범위와 의존성을 실행 계획에 기록한다. 콜백의 동작을 확인할 수 없거나 기존 계획에 수식 정보가 없으면 해당 코드를 다시 실행한다.
실행 계획을 복원한 인스턴스마다 재사용할 수 있다고 판정한 수식의 결과와 콜백 실행 횟수를 보관한다.
`shared/answer-script.ts`는 이 결과를 다음 실행에 넣고 재사용한 호출도 실행 한도에 포함한다.
`shared/answer-state.ts`는 불변 상태 사본을 만들고 공유하는 필드의 크기와 검증 비용을 관리한다.
`client/display-cache.ts`는 표시 요소와 지표 그룹의 재사용 여부를 판단한다.
클라이언트의 `live` 모드는 재생이 없는 답변에서 현재 상태와 논리 위치만 유지한다.
재생이 있는 답변은 되감기와 분기를 위해 제한된 이력을 유지한다.

데몬은 Pele 다이어그램을 렌더링하고 `DataView` 데이터셋과 작업공간 이미지를 읽는다.
두 읽기 경로는 `server/rpc.ts`에서 보관되지 않은 에이전트의 작업공간을 찾는다. `shared/workspace-path.ts`는 상대 경로의 각 부분을 검사하고 `server/workspace-file.ts`는 링크를 해석한 실제 경로가 작업공간 안에 있는지 확인한다. 크기 제한을 통과한 일반 파일만 열고 읽기 전후에 경로, 파일 식별자, 크기와 수정 시각을 다시 확인한다.
`DataView`는 UTF-8 CSV 또는 JSON을 최대 100,000셀까지 읽는다. 데이터셋의 파일 크기 제한은 호스트별로 기본 2 MiB이며 1 MiB에서 10 MiB까지 설정할 수 있다.
클라이언트 전용 RPC `image.read`는 PNG, JPEG, GIF, WebP를 읽는다. 요청 경로와 실제 경로의 확장자가 같은 이미지 형식을 가리켜야 한다. `server/image.ts`는 해당 형식의 바이트 구조와 치수를 검사하고 방향을 반영한 폭과 높이, 표시용 데이터 URI를 반환한다. 이미지 한도는 파일당 8 MiB, 한 변 20,000 px, 전체 20 MP다. 디코딩과 입력 처리는 [클라이언트 렌더러](components/CNT-01-rendering.md#작업공간-이미지-요청과-도형-투영)가 맡는다.

## 인라인과 지속 작업물의 분리
<!-- am: {"id":"AM-dd3800df-e595-4e4b-94e2-9cd99c7e0652","paths":["plugin/client/inline.tsx","plugin/client/inline-controller.ts","plugin/client/surfaces.tsx","plugin/server/inline.ts","plugin/server/agent.ts","plugin/server/repository.ts","plugin/server/surface-record.ts","plugin/server/surface-changes.ts","plugin/server/projection.ts","plugin/server/storage.ts","plugin/shared/engine.ts","plugin/shared/compact.ts","plugin/shared/control-presets.ts","plugin/shared/openui.ts","plugin/shared/a2ui.ts","plugin/shared/links.ts","plugin/shared/decimal.ts","plugin/shared/inline.ts","plugin/shared/pane-fence.ts","plugin/client/answer-renderer.tsx","plugin/server/operation-ledger.ts","plugin/server/pane-store.ts","plugin/shared/choices.ts","plugin/server/repair.ts","plugin/client/protocol-timeline.tsx"],"terms":["알림 인용","agent-response","user_request","openui-pane"]} -->

**confirmed/current**

클라이언트는 `answer` 블록과 호환용 `openui-lang` 블록을 인라인 RPC로 열고 공통 실행 계획을 받는다.
같은 소스라도 카드마다 입력 상태를 따로 유지한다.
인라인 호출은 원본 선언과 현재 데이터를 전달하지만 편집 순서는 남기지 않는다.
네이티브 화면에서 선택지를 바꿨다가 되돌리면 그 사이에 편집한 폼이 숨겨질 수 있다.
`shared/a2ui.ts`는 루트부터 표시할 수 있는 입력을 추적한다.
연결되지 않은 폼이 같은 경로를 쓴다는 이유만으로 일반 입력을 초안으로 바꾸지 않는다.
자유 입력으로 어떤 폼이든 표시할 수 있어 출처가 모호하면 미전송 답변 보호를 우선한다.
패널 모드에서 사용자가 복사하면 현재 상태와 선택값으로 별도 Pane을 만든다.
`surface-record.ts`는 숨은 폼의 미전송 답변도 초안으로 분리하고, 사용자가 그 폼을 다시 열면 답변을 보여 준다.
복사한 선택은 `shared/choices.ts`가 정의한 질문에 속한다. 데몬은 복사할 때 선택값을 검증하고 Pane 편집 전후에 질문이 사라지거나 정의가 바뀌면 해당 선택을 저장 기록에서 제거한다. 같은 ID가 다시 나타나도 이전 답을 복원하지 않는다.
파일 내용과 이미지 읽기 승인은 복사하지 않으며 이후 원본과 복사본의 편집은 동기화하지 않는다.

`shared/pane-fence.ts`의 `openUiFences`는 타임라인, 인라인 오류 복구와 Pane 명령이 공통으로 쓰는 블록 경계를 찾는다. `<agent-response>`와 `<user_request>` 알림 안에 인용된 블록은 중첩된 경우에도 표시 후보, 복구 대상 번호와 실행할 명령 수에서 제외한다. 인라인 코드와 완결된 코드 블록 안의 태그는 알림 경계와 구분한다.
데몬은 완료된 응답에서 `openui-pane` 블록이 하나뿐이고 닫혀 있을 때만 해당 명령을 처리한다.
생성 명령은 ID, 제목과 선언을 받는다.
수정 명령은 ID, 예상 버전과 변경 선언 또는 항목 ID 기반 상태 편집을 받는다.
A2UI 세션에서는 네이티브 메시지 블록도 지원한다.
명령과 도구는 같은 저장소를 사용하며 예상 버전이 맞지 않으면 기존 편집을 덮어쓰지 않는다.

[ADR-0008](decisions/ADR-0008-remove-custom-preview.md)에 따라 모델이 작성한 독립 문서를 실행하지 않는다.
채팅 호스트가 보관한 이전 답변의 문서 블록은 플러그인에서 처리하지 않는다.
`shared/engine.ts`는 문서를 컴포넌트 입력으로 받지 않으며 표시 복구 때도 일부 선언을 추출하지 않는다.
데몬은 이전 문서의 원문과 입력을 파일에 보존한다.
`surface-record.ts`는 해당 패널을 열 때 내용 대신 지원 종료 안내만 반환한다.
`repository.ts`는 편집과 제출을 허용하지 않는다. 에이전트는 목록에서 제목과 버전을 볼 수 있지만 내용을 읽을 수 없다.
같은 대화의 다른 컴포넌트 패널은 계속 읽고 수정할 수 있다.

호환 입력은 진입점에서 기존 선언과 저장값을 공통 계획의 편집 대상에 연결한다.
같은 상태를 편집하는 입력이 여럿이면 컴포넌트 ID로 구분한다.
`Chart`가 상태에서 숫자를 직접 읽을 때는 편집기를 지정할 필요가 없다.

`shared/engine.ts`는 사용자가 바꿀 수 있는 목록의 출처를 상태와 함께 보관한다.
편집기를 제거하거나 항목 순서가 바뀌어도 기존 입력값을 전송 대상 ID 목록으로 해석하지 않는다.
`shared/a2ui.ts`는 네이티브 패널에서 축약 선언을 교체할 때 그 선언이 만든 컴포넌트와 데이터 중 다른 정의가 참조하지 않는 것만 정리한다.
화면에서 분리된 네이티브 정의도 참조를 유지한다.
목록 출처와 생성 정보는 저장하되 에이전트가 읽는 선언에는 포함하지 않는다.

`SurfaceRepository`는 에이전트별 요청 순서를 지키고 편집과 제출, 구독자 알림을 조정한다.
`surface-changes.ts`는 편집과 제출 규칙을 적용한다.
`surface-record.ts`는 같은 저장 데이터에서 사용자에게 보이는 초안과 에이전트가 읽을 수 있는 제출된 상태를 구분한다.
메시지 전송 중에도 편집은 계속할 수 있다.
한 답변이 다른 입력의 선택지나 표시 여부를 결정할 수 있다.
초안을 하나씩 검증하면 유효한 선택도 순서에 따라 거부된다.
모든 초안을 반영한 사용자 화면에서 입력을 검증하고, 에이전트가 읽는 상태에는 일반 입력과 제출된 답변만 저장한다.
전송 성공 시 실제로 전달한 경로, 속성, 값이 일치하고 제출 때와 버전이 같은 초안만 한 번에 반영한다.

`server/pane-store.ts`는 단일 패널을 에이전트 파일에 저장한다.
패널이 여러 개이면 첫 저장 시 형식 3으로 전환한다. 패널 본문은 내용 해시로 구분한 파일에 저장하고 에이전트 파일은 요약과 본문 참조를 담은 색인으로 사용한다.
`server/storage.ts`는 새 본문 쓰기가 끝난 뒤 색인을 원자적으로 교체한다. 읽을 때는 선택한 본문의 해시와 요약을 검사한다.
`server/operation-ledger.ts`는 중복 요청과 제출 상태를 관리한다. 패널 목록과 본문 조회에는 요청 기록이 필요하지 않다.
저장된 요청 기록을 검증할 수 없으면 변경과 전송을 거부한다.
처리가 끝난 요청 기록은 512건 이상 모이면 별도 파일로 분리한다. 전송 대기 중인 요청은 확인 결과를 반영할 때까지 에이전트 파일에 남긴다.
저장소를 복원하려면 색인과 참조된 패널 파일, 요청 기록 파일이 모두 필요하다.

데몬은 저장에 성공한 뒤 변경을 구독자에게 알린다.
타임라인은 명령 원문 대신 설명이나 실패를 표시한다.
작업물 저장과 타임라인 기록은 대기열을 분리한다.
타임라인 기록이 지연돼도 Pane 편집을 막지 않으며, 기록을 재시도할 때 같은 행 ID를 사용한다.

## 화면 설정과 세션 지침의 소유권
<!-- am: {"id":"AM-2e2395cd-27af-4c09-9981-e9635d52f649","paths":["plugin/client/preferences.tsx","plugin/client/general-settings.tsx","plugin/client/appearance-settings.tsx","plugin/client/theme.ts","plugin/client/session-mode.tsx","plugin/shared/session-mode.ts","plugin/shared/authoring.ts","plugin/server/agent.ts","plugin/server/session.ts","plugin/client/slash-command.ts","plugin/shared/image.ts","plugin/server/rpc.ts","plugin/shared/authoring-source.ts","plugin/shared/gallery.ts"],"terms":["proactiveUi","/iui","적극성","imageLoadMode","catalogVersion"]} -->

**confirmed/current**

기기별 화면 설정에는 표시 언어, Pane을 여는 위치, 답변 전달 위치, 기본 테마, 기본 및 보조 강조색, 컴포넌트별 테마와 크기를 저장한다.
기본 테마는 Fieldwork, Ledger, Paseo, Editorial, Soft, Studio, Aurora, Glass, XP, w99 중에서 고른다.
보조색은 기본 강조색에서 자동 생성하거나 직접 지정한다.

`imageLoadMode`는 기기별 테마나 세션 지침이 아니라 호스트별 설정이다. `client/general-settings.tsx`에서 선택하며 [작업공간 이미지 표시와 도형 합성](04-context.md#작업공간-이미지-표시와-도형-합성)의 읽기 시점을 정한다. 데몬의 파일 검사는 두 모드에서 같다.

호스트의 기본 모드는 채팅+패널이다. 사용자는 새 대화의 입력창에서 채팅 전용 또는 패널 모드를 선택한다.
세션을 열 때 `proactiveUi`는 모델이 UI를 제안하는 기준과 예시를 정한다. 사용할 수 있는 요소나 저장 형식을 제한하지 않는다.
`shared/session-mode.ts`는 세션 라벨, 메타데이터, 호스트 기본값 순으로 적극성을 결정한다. 이전 불리언과 문자열 `true`는 `max`, `false`는 `conservative`로 읽는다.

| 수준 | 답변 지침 |
| --- | --- |
| `max` (기본값) | 짧은 목록과 코드 설명에도 Markdown 템플릿보다 UI를 우선하고 응답 전에 형식을 점검한다. 단순 사실이나 명시적인 평문 요청은 글로 답한다. |
| `proactive` | 비교, 계산, 흐름 설명, 선택과 입력에는 UI를 우선하되 짧은 설명은 글로 답한다. |
| `conservative` | 글을 기본으로 하고 사용자가 요청하거나 직접 조작이 분명히 필요할 때 UI를 쓴다. |

`client/slash-command.ts`는 UI가 활성화된 대화에서 `/iui`를 직전 답변이나 현재 주제의 재구성 요청으로, `/iui <질문>`을 새 질문에 대한 `answer` 작성 요청으로 바꾼다. 새 대화는 `shared/authoring-source.ts`의 카탈로그 버전 `7`을 메타데이터에 기록한다. 버전이 다르거나 없는 대화에서만 `/iui`에 이미지 경로와 도형을 포함한 짧은 작성 지침을 덧붙인다.

패널을 읽고 쓰는 도구의 전달 여부와 답변의 패널 명령을 처리하는 경로는 독립적이다.
`server/session.ts`는 패널 모드에서 호스트가 허용한 도구만 추가하고 해당 도구만 지침에 나열한다. 시스템 지침을 추가할 수 없는 경우에도 도구 등록 여부는 별도로 결정한다.

## 완료된 인라인 답변의 자동 오류 복구
<!-- am: {"id":"AM-3fc5e68c-6fe7-435c-98d2-b0e05eb5fa6b","paths":["plugin/server/agent.ts","plugin/server/repair.ts","plugin/shared/session-mode.ts","plugin/shared/pane-fence.ts"],"terms":["autoRepair","RepairTracker"]} -->

**confirmed/current**

데몬은 전경의 최상위 에이전트가 턴을 완료하면 `agent.turn.after`에서 호스트의 `autoRepair` 설정(기본 켜짐)을 읽는다. `server/agent.ts`는 플러그인 재로드로 세션 캐시가 비었을 때 Paseo에서 에이전트를 다시 조회한다. 보관되거나 백그라운드인 대화와 UI를 끈 대화는 제외하고 라벨과 메타데이터에서 모드와 프로토콜을 복원한다.

`server/repair.ts`는 채팅 전용과 패널 모드 모두에서 닫힌 인라인 블록만 검증한다. [공통 블록 경계](#인라인과-지속-작업물의-분리)에 따라 알림 속 예시, 미완성 블록과 별도로 처리하는 `openui-pane`은 제외한다. 스키마 오류는 필드 경로와 메시지로 정리한다. 블록마다 공백을 정리한 진단을 240자까지 담아 실패한 블록 번호와 함께 한 요청으로 묶는다. 수정한 `answer` 블록만 반환하도록 요청하며, 같은 에이전트가 대기 중인지 다시 확인한 뒤 `activeTurnBehavior: "queue"`로 전송한다.

새 사용자 입력이나 다른 턴이 이어졌으면 보내지 않는다. 메모리의 `RepairTracker`는 에이전트와 턴별로 중복 시도를 막는다. 복구 요청으로 시작한 턴은 대화 기록의 `[interactive-ui-repair]` 표식으로 구별해 다시 수정을 요청하지 않는다.
