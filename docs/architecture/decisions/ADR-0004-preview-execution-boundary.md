# ADR-0004: AI가 만든 미리보기는 브라우저와 분리해 실행한다

- Status: accepted
- Decision date: 2026-12-19
- Supersedes: none
- Superseded by: none
- Current document: [인라인과 지속 작업물의 분리](../02-containers.md)

## 결정 기록
<!-- am: {"id":"AM-92686abf-7086-4462-8f7e-e64d95a03884","paths":["plugin/client/preview.tsx","plugin/client/isolated-preview","plugin/client/preview-page.ts","plugin/shared/preview-document.ts","plugin/scripts/build-preview.mjs"]} -->

**confirmed/historical**

### 결정 배경

[미리보기의 목적](ADR-0003-self-contained-interaction.md)은 사용자 코드의 일부와 사용자가 정한 계산을 답변 안에서 조작하는 것이다.
외부 연결 목록을 비워도 [Paseo의 웹 프레임](https://paseo.sh/docs/plugins/reference.md#htmlframe)은 프레임 자체의 페이지 이동 요청을 항상 사전에 막지는 못한다.
브라우저에서 생성 코드를 직접 실행하면 같은 스레드의 타이머나 중지 버튼이 긴 연산을 제때 중단할 수도 없다.
또한 기존 부분 수정은 삭제된 필드의 값까지 다음 문서로 넘겼다.

### 선택과 대안

일반 산수와 고정 단계는 기존 선언을 우선한다. 독립 문서는 사용자 실행을 기본으로 하고, 기기별로 자동 실행을 허용한다.
플러그인 제어부만 브라우저에서 실행한다. 생성된 JavaScript는 내장 QuickJS에서 허용한 화면 조작을 요청한다.
URL 문자열을 검사하거나 확인 버튼만 추가하는 방식은 실행 중 만들어진 동작을 제한하지 못한다.
별도 브라우저나 원본 프로젝트를 설치하는 방식은 자체 완결형 답변이라는 범위와 맞지 않는다.
부분 수정 후에도 조절을 이어갈 수 있게 같은 키와 같은 종류의 입력만 복원한다. 이전 버전은 실행 취소로 복원할 수 있다.

### 결과와 재검토 조건

사용자는 같은 화면에서 값을 조절하고, 화면 밖에서 전송할 값을 검토한다.
스크립트의 실행 시간과 힙, 예약 작업 및 화면 조작을 제한한다. 이는 브라우저 전체의 자원 한도가 아니다.
브라우저 API 전체를 지원하지 않으며 엔진이 추가되어 설치 크기가 늘어난다.
새 조작이 필요하면 원문을 직접 실행하는 대신 필요한 화면 권한과 [격리 검사](../../../plugin/tests/README.md)를 함께 재검토한다.

근거: 2026-12-19 사용자의 미리보기 안전성 보강 승인, [실행 범위와 복원 규약](../../ui-authoring.md#custom-previews).
