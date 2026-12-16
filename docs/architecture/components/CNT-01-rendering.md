# 타임라인과 작업 Pane 렌더링

컨테이너: CNT-01
책임 경계: 구독 범위, 입력 순서 및 데이터 탐색은 클라이언트 내부의 별도 계약이다.

## 타임라인과 설정 구독
<!-- am: {"id":"AM-48591581-7fab-4642-bd89-f7faabe75538","paths":["plugin/client/protocol-timeline.tsx","plugin/client/inline.tsx","plugin/client/appearance-settings.tsx"]} -->

**confirmed/current**

타임라인은 메시지당 한 번 에이전트의 실행 엔진과 Pane 복사에 필요한 작업공간만 구독한다. 설정·번역도 메시지나 Pane 경계에서 읽어 카드와 컨트롤에 공유한다. 설정값이 그대로이면 저장 함수나 revision의 변경만으로 카드를 다시 그리지 않되, 쓸 때는 최신 저장 함수를 사용한다. 닫힌 블록 뒤에 일반 텍스트만 늘면 파싱한 카드를 유지하고, 경계가 모호하면 전체 메시지를 다시 파싱한다. 초기 투영 캐시는 실행 엔진과 소스로 구분하며 사용자가 편집 중인 값은 공유하지 않는다.

## Pane 편집 순서와 메시지 전달
<!-- am: {"id":"AM-8265e5fc-83f3-4dfb-952e-f71d484d7c8e","paths":["plugin/client/surface-controller.ts","plugin/client/surface-content.tsx","plugin/client/form-delivery.ts"]} -->

**confirmed/current**

Todo는 쓰기 대기 중인 항목만 잠그고 다른 행의 연속 입력을 FIFO 대기열에 넣는다. Pane 쓰기는 앞 요청의 응답을 받은 뒤 최신 revision으로 시작한다. 앞 요청이 실패해도 다음 항목은 실행되며 후속 성공이 앞 오류를 지우지 않는다. 행별 렌더링을 분리해 변경되지 않은 항목은 다시 그리지 않는다.

명시적으로 제출한 답변이나 후속 질문은 일반 텍스트로 에이전트에 보내거나 컴포저 초안에 덧붙인다. 카드는 키 입력을 구독하지 않고 초안에 추가할 때만 해당 에이전트의 컴포저를 조회한다. 웹에서는 마지막 타이핑이 반영된 뒤 읽으므로 미전송 문장을 보존한다.

## 테마 렌더링과 데이터 탐색
<!-- am: {"id":"AM-6befcd3c-4cb9-4173-afa7-a7d63c97a835","paths":["plugin/client/motion.tsx","plugin/client/diagram.tsx","plugin/server/diagram-renderer.ts","plugin/client/explore-table.tsx"]} -->

**confirmed/current**

시스템의 동작 줄이기 설정은 공유 구독으로 관찰한다. 값을 알기 전이나 동작 줄이기가 켜진 동안은 누름·펼치기 등의 상태 전환을 애니메이션 없이 표시한다. 다이어그램은 클라이언트가 가용 폭, 테마 팔레트와 크기를 데몬에 보내고, 데몬이 Pele SVG와 테마·치수를 돌려준다. 클라이언트는 비율에 맞춰 프레임을 배치하고 노드 선택을 처리한다.

Table과 DataView는 행 수 옆의 탐색 버튼으로 전체 열 검색과 열별 필터 도구를 펼친다. 도구는 좁은 화면에서 줄바꿈한다. 행과 열은 표시할 범위만 나누고 검색·필터·정렬은 페이지를 자르기 전 데이터에 적용한다.
