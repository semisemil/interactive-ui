# ADR-0006: 편집 가능한 배열의 재생은 화면 코드 대신 IUI의 상태 변화 규칙으로 표현한다

- Status: superseded
- Decision date: 2026-12-19
- Supersedes: none
- Superseded by: ADR-0007
- Current document: [Intelligent UI를 기준으로 한 사용자 경험 중심의 제한적 조합](../04-context.md)

## 결정 기록
<!-- am: {"id":"AM-4a5fec92-ed2d-40e2-ba80-1d3b1803f92d","paths":["plugin/shared/trace.ts","plugin/client/trace.tsx","plugin/shared/authoring.ts"]} -->

**confirmed/historical**

사용자는 선택 정렬 답변에 HTML 문서와 JavaScript 반복문이 남아 있는 이유를 지적했다.
기존 IUI 문법으로 데이터와 상태 변화를 표현하고 재생은 플러그인이 담당하는 방향으로 구현을 요청했다.
이 선택은 [시각화 연구 목표](ADR-0005-visualization-research-priority.md)를 편집 가능한 숫자 배열에 적용한다.

모델은 배열과 연산을 선언한다.
IUI는 입력이 바뀔 때 단계를 다시 계산하고 같은 항목의 이동과 강조를 앞뒤로 보여 준다.
예를 들어 선택 정렬은 각 위치에서 남은 구간의 최솟값을 찾아 교환하는 연산의 조합이다.
정렬 이름은 화면의 제목일 뿐 실행할 알고리즘을 지정하지 않는다.

고정 단계는 새 입력에 맞게 바뀌지 않는다.
알고리즘마다 전용 기능을 추가하면 새로운 조합을 표현하려고 플러그인을 수정해야 한다.
스크립트 재생기는 화면 코드의 양을 줄였지만 단순한 배열 조작에도 모델이 실행 코드를 작성해야 했다.
기존 스크립트 답변은 맞춤 미리보기로 계속 열 수 있다.

이 결정은 임의의 시뮬레이션을 모두 선언으로 옮기라는 뜻이 아니다.
현재 연산으로 해결할 수 없는 경우에는 여러 사례가 공유하는 상태 변화가 있는지 확인하고, 개별 화면과 계산은 맞춤 미리보기를 사용한다.

근거: 2026-12-19 선택 정렬에 대한 사용자 요청, [배열 재생 규약](../../ui-authoring.md#editable-array-playback), 비교 실험.
