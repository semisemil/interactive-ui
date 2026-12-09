# 프로젝트 맥락

기록한 주제만 포함한다. 코드베이스 전체를 분석한 상태는 아니다.

## Interactive UI의 작업물과 표시 위치
<!-- am: {"id":"AM-fb17a1d2-ddc9-495a-ad8f-a59a2e97c219","terms":["Interactive UI","Surface","작업 Pane","인라인 UI"]} -->

**confirmed/current**

Interactive UI는 채팅 인라인 UI와 대화 옆 독립 작업 Pane에서 동일한 OpenUI Lang 기반 작업물을 렌더링한다. 일회성 응답은 도구 호출 없이 채팅 인라인에 직접 표시하고, 지속 작업물은 Paseo의 기존 패널 추가, 닫기, 병렬 배치 체계를 따라 작업 Pane에서 계속 편집한다. 작업물 상태는 동일 에이전트 세션에 한정하며, 다른 세션이나 에이전트 간 공유는 후속 범위로 둔다.

## 참조 구현과 토큰 효율의 설계 전제
<!-- am: {"id":"AM-fcb26c55-fa0f-45aa-b590-a64488963a82","terms":["OpenUI","토큰 효율","프리셋","독립 구현"]} -->

**confirmed/current**

Interactive UI는 기존 Generative UI 또는 A2UI 플러그인 코드에 종속되지 않고 공식 OpenUI Lang 코어와 Paseo 플러그인 SDK를 기반으로 독립 구현한다. 갤러리와 카탈로그는 실용적인 컴포넌트 묶음을 중심으로 선별하고 확장한다. 생성 및 부분 갱신 문법으로 OpenUI Lang을 채택했으며, Surface 영속 저장, revision 제어 및 Paseo Pane 통합은 플러그인이 소유한다.

[ADR-0001](decisions/ADR-0001.md)
