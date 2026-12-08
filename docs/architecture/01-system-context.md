# 시스템 맥락

## 시스템 경계와 사용자
<!-- am: {"id":"AM-74b4a06c-300a-43a0-ba70-f9bc8a77deaf","paths":["plugin/index.client.tsx","plugin/index.server.ts"]} -->

**confirmed/current**

Interactive UI(SYS-01)는 Paseo 안에서 에이전트 응답을 시각화하고 지속 작업물을 편집하는 플러그인이다. PER-01(사용자)은 읽기, 직접 편집, 작업 Pane 배치를 수행한다. EXT-01(Paseo)은 에이전트 세션, 타임라인, 패널 배치 및 플러그인 SDK를 소유한다. EXT-02(모델 공급자)는 에이전트의 OpenUI Lang 생성과 도구 호출을 담당한다. 독립 채팅 앱이나 에이전트 간 공유 작업물은 범위 밖이다.
