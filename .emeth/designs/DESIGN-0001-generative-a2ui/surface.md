# Surface 및 상태

## 데이터 모델

서버의 SurfaceRepository가 한 daemon에서 에이전트별 Surface 원본을 소유한다.
서버 내부의 키는 agentId와 surfaceId, 클라이언트의 키는 hostId와 agentId와 surfaceId다.
workspaceId는 해당 에이전트를 검증하고 Pane의 위치를 찾는 데만 쓰며 권한 공유 범위를 의미하지 않는다.

| 필드 | 형태 및 규칙 |
| --- | --- |
| schemaVersion | 정수, 저장 형식 버전 |
| surfaceId | 1~128자의 식별자, owner agent 안에서 유일, 삭제 후 재사용 금지 |
| title | 사용자에게 표시할 제목 |
| catalogId/version | OpenUI Lang 공식 카탈로그 계약과 플러그인 자체 프리셋 버전 |
| source | 정규화된 OpenUI Lang 프로그램; 안정적인 선언문 ID, root에서 유효한 참조 그래프 |
| dataModel | JSON으로 저장하는 OpenUI reactive store의 사용자/작업 상태. 선언의 초기값과 분리 |
| components | source와 유효 dataModel에서 공식 SDK로 해석한 read-only View projection. 별도 원본으로 저장하지 않는다. |
| revision | 서버 변경마다 증가하는 정수, 초기 생성은 1 |
| presentation | inline 또는 pane 선호 표시 방식, 화면 자체는 아님 |
| deleted | 삭제된 작업물의 tombstone |
| drafts | 입력 경로별 미제출 값, 편집 당시 기준값 및 충돌 상태 |
| interactionState | componentId별 사용자 의미 상태(위젯 진행, 필터, 대기 답변 등), 카탈로그 정책에 따라 검증 |
| updatedAt | UTC ISO 시간 |
| projection | 마지막 게시된 타임라인 행 ID 및 미게시 여부; 업무 데이터와 분리 |

Surface 선언과 데이터 모델은 공식 OpenUI 파서, 카탈로그, root 참조, statement/component ID, writable binding, 타입, 크기 및 순환 참조 검증을 통과해야 한다.
서버는 초기 상한으로 각 Surface의 직렬화된 정의와 데이터+draft+interactionState 합계 60 KiB를 적용하고, 초과 시 구체적인 오류를 반환한다.
대형 파일과 작업 결과는 검증된 파일/프로젝트 참조로 읽고 Surface 원본에 통째로 넣지 않는다.
타임라인 행에는 Surface 참조와 제목, revision 등 작은 메타데이터만 기록한다.

## 소유권 및 지속성

서버의 로컬 파일 저장소는 플러그인 관리 설치 디렉터리, 프로젝트 Git, 임시 디렉터리와 독립된 영속 데이터 폴더를 사용한다.
daemon 시작 시 PASEO_HOME을 사용할 수 있으면 해당 경로의 독립적인 generative-a2ui-data 하위 폴더를 사용하고, 없으면 사용자 홈의 .paseo/generative-a2ui-data를 사용한다.
실제 실행 환경의 홈 경로 확인 및 경로 충돌 여부는 초기 구현 검증에 포함한다.
에이전트 ID는 경로로 직접 해석하지 않고 해시한 파일명과 파일 안의 소유자 ID를 대조한다.
한 에이전트의 파일에 Surface map을 보관하고 같은 디렉터리의 임시 파일을 기록한 뒤 원자적으로 교체한다.
로드 시 버전 검증 실패, 디스크 오류 또는 저장 오류를 빈 작업물처럼 처리하지 않는다. 오류와 복구 경로를 사용자에게 표시한다.
에이전트별 직렬 실행으로 patch, 사용자 변경 및 turn 종료 처리의 순서를 보장한다.
문서가 성공적으로 기록된 이후에만 revision을 발행한다. 실패한 변경은 구독에 반영하지 않는다.

채팅 행은 projection이다. 진행 중에는 하나의 live 행, turn이 끝나면 답변 밑에 final 행을 게시하고 이전 행을 요약 참조로 대체한다.
같은 turn의 같은 Surface에 대한 도구 호출은 live 행을 갱신한다.
게시 실패는 작업물 저장을 취소하지 않는다. projection을 미게시 상태로 표시하고 다음 복구/갱신에서 같은 행 ID로 다시 게시한다.
Pane에서는 타임라인을 스캔하지 않고 Surface를 직접 조회한다.
앱/daemon/plugin reload 및 500개 이상의 후속 채팅에도 원본을 복원한다.
에이전트 archive는 메모리를 해제하고 작업물 접근을 읽기 전용/불가로 표시하되 자동으로 파일을 삭제하지 않는다.

## 에이전트와 사용자 명령

도구 입력은 Zod를 사용하고, 에이전트의 ID는 도구 실행 컨텍스트에서 결정한다.
도구 이름은 기존 플러그인과 충돌하지 않도록 generative_a2ui_ 접두사를 사용한다.

| 작업 | 입력 | 결과 |
| --- | --- | --- |
| generative_a2ui_catalog | catalog/group/component 선택 | 해당 타입의 지원 사양과 예제 |
| generative_a2ui_list | 없음, 현재 agent로 제한 | 활성 Surface의 ID, 제목, revision 요약 |
| generative_a2ui_read | surfaceId | 최신 스냅샷과 revision, 사용자 적용 상태 |
| generative_a2ui_render | operationId, surfaceId, operation(create/update/delete), OpenUI Lang source(생성 전체 프로그램 또는 변경된 선언만), update/delete의 expectedRevision, 생성의 title 및 presentation | 실제 변경 revision 및 표시 상태 또는 명확한 오류 |
| surface.list/get RPC | agentId, surfaceId(조회) | 인증된 daemon/agent scope의 결과 |
| surface.createPreset RPC | agentId, presetId(Todo/Plan), title, operationId | 기본 프리셋 정의 및 빈 모델을 새 Surface로 저장하고 ID/revision 반환 |
| surface.edit RPC | agentId, surfaceId, componentId, 허용된 binding path, value, expectedRevision, operationId | 유효한 새로운 상태와 revision 또는 conflict |
| surface.interact RPC | agentId, surfaceId, componentId, 허용된 interactionState field, value, expectedRevision, operationId | 사용자 의미 상태를 검증하고 원자적으로 저장 |
| surface.watch 구독 | agentId, surfaceId 또는 에이전트 목록 | 최초 현재 스냅샷과 변경 이벤트, 재연결 시 전체 재조회 |
| surface.submit RPC | agentId, surfaceId, componentId, expectedRevision, action name, operationId | 선언된 context로만 요청을 구성해 원래 에이전트에 전송; 전송 오류 반환 |

OpenUI Lang은 공식 @openuidev/lang-core 파서/mergeStatements/evaluation을 사용한다. 제품 수준의 expectedRevision, operationId, surfaceId, 제목과 표시 방식은 도구 envelope에서 관리한다. 입력 원본은 임의 JS가 아니라 허용된 OpenUI 선언이다.
생성은 root를 포함한 전체 프로그램을 만든다. 갱신은 기존 source에 변경된 statement와 reactive state 선언을 병합한다. 갱신 명령이 명시적으로 다시 선언하지 않은 변수의 저장된 값은 유지하고 변경을 명시한 변수를 새 값으로 갱신한다. 기존 컴포넌트 및 항목의 식별자를 유지한다. 삭제는 제품 Surface의 tombstone이며 OpenUI 파서 명령과 구분한다.
중복 create, 삭제 후 update, revision 불일치, 잘못된 ID, 알 수 없는 컴포넌트 및 검증되지 않은 동작은 변경하지 않고 오류를 반환한다.
서버는 source와 reactive state의 복사본에 변경을 적용하고 공식 SDK의 해석 결과와 writable binding, 예상 ID 등을 검증한 후 전체를 원자적으로 저장한다. 같은 operationId의 성공 결과는 중복 적용하지 않는다.
클라이언트는 구독과 RPC 응답의 revision을 비교하여 이전 revision이 늦게 도착해도 적용하지 않는다.

## 부분 갱신과 입력

작업물형 UI의 편집과 폼의 미제출 입력을 구분한다. 카탈로그의 각 입력/작업 템플릿이 둘 중 어느 의미인지 선언한다.

- Todo 항목 체크, 편집 가능한 계획의 일정, 제목 등 작업물 자체의 데이터: 검증된 path를 통해 즉시 서버 dataModel에 저장한다. 에이전트에게 자동 메시지를 보내지 않는다.
- 질의 폼 및 선택지의 임시 입력: drafts에 저장한다. 사용자가 제출을 눌러야 액션과 선언된 context가 전송된다.
- 다른 path의 에이전트 업데이트는 미제출 입력을 유지한다. 같은 path, 상위/하위 path 또는 배열 구조가 변경되면 draft를 충돌 상태에 두고 기존 입력과 새 값 중 선택할 수 있다. 충돌 해소 전 자동 제출하지 않는다.
- 서버 revision이 오래되면 자동 덮어쓰지 않는다. 최신 값 조회 후 겹치지 않는 변경은 재시도하고 겹치는 값은 충돌 UI에서 해결한다.
- 컬렉션 작업은 배열 인덱스 대신 안정적인 항목 ID로 저장하거나 변경 시 ID를 검증한다. 에이전트가 항목을 삽입하여 배열 위치가 변해도 다른 항목이 수정되지 않는다.

버튼 이벤트는 surfaceId, sourceComponentId, revision, event name, context를 포함하는 메시지다.
렌더링과 제출 context 모두 dataModel에 충돌 없는 draft를 overlay한 유효 모델을 읽는다. 충돌한 값은 별도 표시하고 자동 제출하지 않는다. 서버는 제출 시점의 유효 모델을 고정하고, 해당 컴포넌트가 선언한 context를 그 모델에서 평가한다. action에 명시된 draft 경로만 제출 대상으로 지정하고, 전체 모델 전송이 명시되면 그 모델에 포함된 draft를 대상으로 한다. sendDataModel 옵션을 명시한 경우에만 유효 모델 전체를 포함한다.
서버는 operationId와 제출 시점의 revision, 사용한 draft 경로/값/버전을 저장하고 전송 진행 상태를 추적한다. 성공이 확정된 후 제출한 값과 버전이 여전히 같은 draft만 제거 또는 제출 완료 상태로 전환한다. 전송 중에 사용자가 추가로 편집했다면 그 값은 남긴다. 전송 실패 시 모든 입력을 유지하며, 전송 결과를 알 수 없는 경우 상태를 표시하고 자동 재전송하지 않는다.
가져오기/열기/URL/복사 등은 명시적인 사용자의 액션으로 제한하고 원래 host/agent 컨텍스트를 유지한다.

## 사용자가 의미 있는 UI 상태

interactionState는 카탈로그가 명시한 재사용 가능한 구성요소 상태다. 예를 들어 Timer의 시작 시각, 경과 시간/실행 여부, Walkthrough의 현재 step, Quiz의 답변, 필터, 제출 대기 항목은 componentId 아래 저장한다. 타이머의 tick마다 기록하지 않고 저장한 시각으로 경과를 계산한다. DOM/React 마운트 수명과 독립적으로 서버에 저장하거나 공유 controller에서 저장 완료까지 보유한다.
컴포넌트가 제거되거나 타입이 바뀌면 호환되는 상태만 유지하고, 알 수 없는 버전은 진단한다. 순수한 뷰 표현(스크롤 위치와 포커스)은 각 위치별 설정이다. 인라인→Pane 최초 전환은 화면에서 얻은 scroll anchor(컴포넌트 ID)와 현재 포커스 ID를 클라이언트의 transient handoff에 담아 target Pane이 처음 마운트될 때 1회 적용하고, 이미 열린 Pane은 기존 tab.state를 보존하며 동일한 Surface를 reveal한다. 크기에 따라 의도적으로 달라지는 배치는 복제하지 않는다.

## 상태 전환

```mermaid
stateDiagram-v2
  [*] --> Active: create
  Active --> Active: agent patch / user edit / submit
  Active --> Deleted: 명시적 delete
  Deleted --> [*]
```

인라인과 Pane 표시 여부는 Surface의 생명주기와 별개다.
작업 Pane 열기, 위치 변경, 닫기 및 재열기는 저장된 작업물의 데이터 또는 identity를 변경하지 않는다.



