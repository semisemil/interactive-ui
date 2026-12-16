# 컨테이너

## 클라이언트와 데몬 런타임
<!-- am: {"id":"AM-7fb2bbf1-ffc3-48f5-898d-d511cbbae996","paths":["plugin/client","plugin/server","plugin/shared","plugin/paseo-plugin.json"]} -->

**confirmed/current**

CNT-01(Paseo 플러그인 클라이언트)은 타임라인 변환, React Native UI, 갤러리, 기기별 Appearance 설정(테마 6종: Fieldwork, Ledger, Paseo, Editorial, Soft, Studio), 컴포저 세션 모드·실행 엔진 선택기 및 작업 패널을 등록한다. Appearance는 기본·보조 강조 색상과 컴포넌트 종류별 테마·크기를 저장한다. 적극적 UI 사용 여부는 기기별 Appearance가 아닌 호스트 세션 설정이며 기본값은 켜짐이다. CNT-02(플러그인 데몬)는 OpenUI Lang core로 프로그램을 검증 및 평가하고 세션 모드별 도구 주입, RPC, 에이전트 도구 및 Pele 그래프 렌더링을 제공한다. CNT-03(로컬 저장소)은 에이전트별 작업물 상태와 revision, operation ID를 보관한다. CNT-01은 RPC 및 구독으로 CNT-02에 접근하고 CNT-02가 CNT-03의 쓰기와 타임라인 투영을 담당한다. Paseo 0.20 이상을 요구한다.

## 인라인과 지속 작업물의 분리
<!-- am: {"id":"AM-dd3800df-e595-4e4b-94e2-9cd99c7e0652","paths":["plugin/client/inline.tsx","plugin/client/surfaces.tsx","plugin/server/repository.ts","plugin/shared/engine.ts"]} -->

**confirmed/current**

일회성 인라인은 완료된 응답의 openui-lang 코드 블록을 변환하고 ephemeral RPC로 투영한다. 로컬 편집은 지속 저장하지 않는다. 지속 작업물은 에이전트별 surface ID로 식별하며 revision 충돌 시 갱신을 거부하고 현재 상태를 기준으로 재적용한다. 일반 생성·수정은 완료된 응답의 openui-pane JSON 블록을 서버 훅에서 처리하며 기존 저장소와 revision 검사를 재사용한다. 충돌은 기존 편집을 보존하고 오류를 타임라인에 표시한다. 클라이언트는 명령 블록을 제외한 설명만 렌더링하며, 기존 agent tool은 changed declarations와 stateEdits를 지원한다. 명시적 폼 제출만 대화 입력으로 전달한다. Pane을 닫아도 저장된 작업물이 남는다.
