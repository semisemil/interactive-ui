# 프로젝트 맥락

기록한 주제만 포함한다. 코드베이스 전체를 분석한 상태는 아니다.

## Generative A2UI의 작업물과 표시 위치
<!-- am: {"id":"AM-fb17a1d2-ddc9-495a-ad8f-a59a2e97c219","terms":["Surface","작업 Pane","인라인 UI","GenUI","A2UI"]} -->

**confirmed/planned**

사용자가 원하는 플러그인은 Generative UI의 풍부한 프리셋과 A2UI의 렌더링 및 갱신을 결합한다. 채팅 인라인 UI와 작업 Pane에서 같은 작업물을 사용하며 인라인에서 Pane으로 전환할 때 기존 데이터와 상태를 유지한다. Pane은 Paseo의 기존 추가, 닫기 및 병렬 배치 체계를 따른다. 초기 버전은 동일 에이전트 세션의 작업물에 한정한다. 다른 세션이나 에이전트 간 작업물 공유는 후속 버전으로 합의했다. 구현 계약은 [DESIGN-0001](../../.emeth/designs/DESIGN-0001-generative-a2ui/DESIGN.md)에 있다. 설계는 완료했지만 실제 구현이나 실행 검증을 뜻하지 않는다.

## 참조 구현과 토큰 효율의 설계 전제
<!-- am: {"id":"AM-fcb26c55-fa0f-45aa-b590-a64488963a82","terms":["OpenUI","A2UI Express","토큰 효율","프리셋","참조 구현"]} -->

**confirmed/planned**

사용자와 합의한 변경: 기존 Generative UI 및 Paseo A2UI 플러그인의 전체 소스 이전이나 종속을 요구하지 않고 공식 사양/SDK와 UI 사례를 우선 참고해 독립적으로 구현한다. 기존 GenUI의 풍부함은 갤러리 등에서 실용 프리셋을 선별하고 확장하는 방향이며 모든 기존 항목의 호환을 요구하지 않는다. 토큰 효율은 UI 품질과 함께 필수 정량 평가 기준이다. 생성 및 부분 갱신 문법은 실제 비교에서 선택한 OpenUI Lang이며, Surface 영속 및 Paseo Pane 통합을 제품이 소유한다. [설계와 비교 근거](../../.emeth/designs/DESIGN-0001-generative-a2ui/protocol-choice.md).

[ADR-0001](decisions/ADR-0001.md)
