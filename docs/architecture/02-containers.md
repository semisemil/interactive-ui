# 컨테이너

## 클라이언트와 데몬 런타임
<!-- am: {"id":"AM-7fb2bbf1-ffc3-48f5-898d-d511cbbae996","paths":["plugin/client","plugin/server","plugin/shared","plugin/paseo-plugin.json"]} -->

**confirmed/current**

| 컨테이너 | 책임과 경계 |
| --- | --- |
| CNT-01 · Paseo 클라이언트 | 타임라인 카드와 작업 Pane을 같은 React Native 컴포넌트로 표시한다. 갤러리, 기기별 화면 설정과 새 대화의 모드·엔진 선택기를 등록하고 RPC 및 구독으로 데몬과 통신한다. |
| CNT-02 · 플러그인 데몬 | 세션 모드에 맞는 지침과 도구를 제공하고 UI 선언을 검증·투영한다. 기본 엔진은 MIT 라이선스와 함께 패키지에 포함된 원격 측정 없는 OpenUI 코어다. 선택형 A2UI 엔진은 같은 선언을 자체 카탈로그의 A2UI 1.0 그래프로 변환하며 네이티브 메시지도 처리한다. 두 엔진은 렌더러와 Pane 저장소를 공유한다. |
| CNT-03 · 로컬 저장소 | 데몬이 에이전트별 작업물의 소스·상태, revision, 작업 식별자와 실행 취소·다시 실행 이력을 보관한다. Pane을 닫거나 호스트 기본 엔진을 바꿔도 저장된 작업물은 유지된다. |

Paseo 0.20 이상이 필요하다. DataView 파일 읽기와 Pele 다이어그램 렌더링은 데몬이 담당한다. 파일 읽기는 에이전트 작업공간 안의 UTF-8 CSV·JSON 일반 파일로 한정한다. 크기 제한은 호스트 설정(기본 2 MiB, 범위 1–10 MiB)이며 표는 최대 100,000셀이다.

## 인라인과 지속 작업물의 분리
<!-- am: {"id":"AM-dd3800df-e595-4e4b-94e2-9cd99c7e0652","paths":["plugin/client/inline.tsx","plugin/client/surfaces.tsx","plugin/server/repository.ts","plugin/shared/engine.ts"]} -->

**confirmed/current**

채팅의 완결된 `openui-lang` 블록은 임시 RPC로 투영한다. 같은 소스라도 입력 상태는 카드마다 독립적이다. 패널 모드에서 사용자가 복사하면 현재 상태와 선택값으로 별도 Pane을 만든다. 파일 내용은 복사하지 않으며 이후 원본과 복사본의 편집은 동기화하지 않는다.

데몬은 완료된 응답의 `openui-pane` 블록을 처리한다. 생성은 ID·제목과 선언으로, 수정은 ID·예상 revision과 변경 선언 또는 항목 ID 기반 상태 편집으로 표현한다. A2UI 세션에서는 네이티브 메시지 블록도 지원한다. 명령과 도구는 같은 저장소를 사용한다. 오래된 revision은 기존 편집을 덮어쓰지 않으며, 타임라인은 명령 원문 대신 설명이나 실패를 표시한다. 폼 초안은 제출 전까지 에이전트가 읽는 일반 입력 상태와 구분한다.

## 화면 설정과 세션 지침의 소유권
<!-- am: {"id":"AM-2e2395cd-27af-4c09-9981-e9635d52f649","paths":["plugin/client/theme.ts","plugin/client/appearance-settings.tsx","plugin/shared/session-mode.ts","plugin/server/session.ts"]} -->

**confirmed/current**

기기별 Appearance에는 기본 테마(Fieldwork, Ledger, Paseo, Editorial, Soft, Studio), 기본·보조 강조색과 컴포넌트 종류별 테마·크기를 저장한다. 보조색은 기본 강조색에서 자동 생성하거나 직접 지정한다. 반면 적극적 UI 사용(Proactive UI)은 호스트 세션 설정이며 기본값은 켜짐이다. 세션을 열 때 켜져 있으면 Markdown 템플릿보다 인터랙티브 UI를 우선하는 지침을 추가한다. 꺼도 해당 지침만 빠지고 UI 기능이나 실행 엔진은 바뀌지 않는다.
