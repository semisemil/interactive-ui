# ADR-0007: 상태 변화와 표시 요소를 분리해 같은 재생기를 사용한다

- Status: accepted
- Decision date: 2026-12-19
- Supersedes: ADR-0006
- Superseded by: none
- Current document: [Intelligent UI를 기준으로 한 사용자 경험 중심의 제한적 조합](../04-context.md)

## 결정 기록
<!-- am: {"id":"AM-8dcd19f7-e250-4142-ab6e-e8e2ac5d6b20","paths":["plugin/shared/play.ts","plugin/shared/links.ts","plugin/client/play.tsx","plugin/shared/sample.ts","plugin/shared/authoring.ts"]} -->

**confirmed/historical**

사용자는 배열 전용 구현을 범용 상호작용의 기준으로 삼는 것을 거부했다.
선택 정렬은 한 사례다.
사용자가 필요로 하는 것은 화면 코드를 다시 작성하지 않고도 조절할 입력, 상태 변화, 그 결과를 조합하는 답변이다.
이 선택은 [시각화 연구 목표](ADR-0005-visualization-research-priority.md)를 일반 상태에도 적용한다.

모델은 기존 입력과 계산식을 사용한다.
변화 과정을 탐색해야 할 때만 `Play`로 초기 상태와 변경 규칙을 지정한다.
각 갱신은 같은 시점의 상태를 읽는다. 다음 갱신은 앞의 결과를 읽는다.
따라서 두 곳의 재고를 동시에 옮길 때 수량이 보존되고, 전투에서는 체력과 누적 피해가 같은 시점을 가리킨다.
숫자 배열도 같은 방식으로 처리한다.
순회는 숫자뿐 아니라 입출고 내역 같은 레코드에도 쓰이며, 알고리즘 이름은 실행 방식을 고르지 않는다.

IUI가 계산량과 저장량을 제한하고, 단계 이동과 재생을 제공한다.
모델은 수치, 진행 막대, 차트 등 기존 표시 요소를 선택할 수 있다.
사용자가 제공한 정적 요소는 `Sample`로 표시하고 조절할 값만 연결한다.
사용자가 전송을 선택할 때만 지정한 입력을 전달한다.

배열 전용 문법은 짧지만 일반 상태나 서로 다른 표시를 연결할 수 없다.
기존 `Trace` 답변은 호환성을 위해 유지한다.
문서와 스크립트를 매번 생성하면 고유한 동작을 표현하기 쉽지만 모델이 표시와 실행까지 맡게 된다.
선언만으로 해결하기 어려운 화면과 동작에는 [제한된 맞춤 미리보기](ADR-0004-preview-execution-boundary.md)를 남긴다.

근거: 2026-12-19 범용 상호작용으로 다시 구현하라는 사용자 요청, [상태 재생 규약](../../ui-authoring.md#state-playback), [컴포넌트 샘플](../../ui-authoring.md#component-samples), 사례별 검증.
