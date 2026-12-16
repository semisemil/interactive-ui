# 시스템 맥락

## 시스템 경계와 사용자
<!-- am: {"id":"AM-74b4a06c-300a-43a0-ba70-f9bc8a77deaf","paths":["plugin/index.client.tsx","plugin/index.server.ts"]} -->

**confirmed/current**

Interactive UI(SYS-01)는 Paseo의 에이전트 응답을 채팅 카드와 지속 작업 Pane으로 표시한다. 사용자(PER-01)는 값을 편집하고 제출 내용과 전달 위치를 선택한다. 모델 공급자(EXT-02)는 에이전트를 통해 UI 선언과 도구 호출을 생성한다. Paseo(EXT-01)는 세션, 타임라인, 컴포저와 패널 배치를 소유하고, 플러그인은 선언 해석과 작업물 저장을 맡는다. 독립 채팅 앱과 에이전트 간 작업물 공유는 범위 밖이다.
