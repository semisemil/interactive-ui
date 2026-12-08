# 요구사항과 조사 근거

- 풍부한 프리셋과 선언형 렌더링 및 부분 갱신을 결합한다. 기존 플러그인 소스가 구현의 기준이 되지 않으며 공식 규약/SDK와 갤러리 등에서 필요한 기능을 선별한다. 토큰 사용량은 필수 평가 기준이며 최종 생성 문법은 [실측 비교](protocol-choice.md)에 따라 OpenUI Lang으로 선택했다.
- 인라인 UI와 지속적인 작업 Pane을 같은 시스템에서 사용할 수 있어야 한다.
- Todo와 계획서의 초기 생성과 기존 상태 갱신, 인라인에서 Pane으로 전환할 때 데이터 및 상태 보존, 여러 작업 Pane을 Paseo 기본 레이아웃에서 추가/닫기/병렬 배치하는 기능을 포함한다.
- 다른 채팅 또는 에이전트 간 작업물 공유는 후속 버전이다.
- 사용자 요청은 설계이며 구현이나 기존 플러그인의 수정/설치가 아니다.

## 근거

### Generative UI 0.3.3
설치된 원본: C:/Users/semif/.paseo/plugins/genui/c62ce74c-54fc-4f8d-b179-16c62a77589d/node_modules/paseo-plugin-genui
공개 저장소: https://github.com/anh-chu/paseo-plugin-genui (Apache-2.0)
- shared/core/catalog.ts: 각 컴포넌트의 이름, 타입, 인자, 상태 바인딩과 설명의 단일 카탈로그. 레이아웃, 시각화, 입력, 개발, 프로젝트 및 관리 프리셋을 포함한다.
- shared/core/{parser,evaluate,validate,types}.ts: 제한된 표현식 DSL을 파싱/검증/평가하여 UiNode, Binding, Action을 만든다. 렌더러에 임의 JS를 실행시키지 않는다.
- client/node-renderer.tsx 및 client/components: 컴포넌트 등록, React Native 렌더링.
- shared/segment.ts, index.client.tsx: assistant_message의 ui/app 펜스를 분리하고 스트리밍 중 렌더한다.
- client/live-ui.tsx: 상태 변경을 컴포넌트별 로컬 상태에 보관하고 웹 저장소에 기록; 기존 상태 키는 메시지/펜스 위치에 의존한다.
- server/render-tool.ts: render_ui 도구는 사전 검증 후 새 타임라인 행을 생성한다. 새 행 ID는 시간과 순번이다.
- index.server.ts: 자동 프롬프트 주입과 유효하지 않은 UI에 대한 제한된 재시도. 현 SDK의 addHook로 전환하는 편이 적절하다.
- Load, File, Code, Changes 등은 단순 정적 컴포넌트가 아니라 데이터/RPC 의존성이 있으므로 해당 기능도 인수 기준으로 관리해야 한다.
- app HTML iframe은 선언형 UI 프리셋과 별개다.

### A2UI
등록 리비전 ec49e3dbc2af240fa33d787e2dbd844f447737b2를 임시 폴더에서 checkout하여 조사했다.
https://github.com/JoeHutchinson/paseo-a2ui/tree/ec49e3dbc2af240fa33d787e2dbd844f447737b2 (Apache-2.0)
https://paseo.sh/plugins/joehutchinson/a2ui
- index.server.ts: agent.open.before에서 interactive agent에 a2ui_render 도구 및 간결한 힌트를 주입, agent.turn.after에서 settleTurn.
- shared/protocol.ts: createSurface, updateComponents, updateDataModel, deleteSurface; surfaceId와 컴포넌트 ID에 따른 병합 및 revision 증가; 스냅샷 60 KiB 제한.
- shared/pointer.ts, expr.ts: JSON Pointer, 바인딩 및 제한된 표현식 평가. shared/local-data.ts: base와 edits를 구분하고 변경되지 않은 경로에 대해 로컬 변경을 보존.
- client/surface.tsx: host/agent/surface 키의 로컬 캐시, SurfaceContext로 Node 렌더, 액션을 원래 에이전트에게 구조화된 user message로 전달. 캐시는 프로세스 내에 있고 뷰 인스턴스마다 useState를 사용하므로 지속적인 다중 뷰 동기화의 원본으로 쓸 수 없다.
- server/render-tool.ts: 에이전트별 상태, live/final row 처리, 타임라인에서 복구. 복구 스캔은 tail limit 500이므로 오래된 작업물이 항상 복구된다고 주장할 수 없다.
- index.client.tsx: 렌더러 등록, tool_call을 대기 행으로 변환, 최신 행 아래에 정착시키고 superseded 표시.
- 기존 A2UI는 기본 카탈로그에 제한된다. 커스텀 카탈로그 및 고급 프리셋은 새 플러그인이 소유한다.

### Paseo
로컬 CLI와 데몬은 0.20.0. 공식 API 문서:
https://paseo.sh/docs/plugins/reference#workspace-layout
https://paseo.sh/docs/plugins/reference#workspace-panels
https://paseo.sh/docs/plugins/reference#subscriptions
https://paseo.sh/docs/plugins/hooks#attach-tools-to-agents
- addAgentPanel은 agentId와 flat params, identity를 사용한다. workspaceLayout.open은 탭을 반환하고 기존 identity면 reveal한다.
- open의 placement는 새 탭에만 적용된다. 기존 탭의 위치 변경에는 move를 사용한다.
- placement split/beside/focused; close/closePane은 네이티브 동작. 모바일은 분할을 가정하지 않고 별도 탭/overlay로 표시한다.
- tab.state는 뷰의 JSON 상태이고 탭마다 독립이다. 공통 작업물의 원본으로 쓰면 닫기 및 다른 뷰를 지원할 수 없다.
- server.handle(defineRpc/defineSubscription), useSubscription은 서버 상태 공유에 사용 가능하다. timeline.append 동일 plugin/id는 기존 행 대체; 데이터 한 행 한도 64 KiB.
- agent.open.before의 도구 추가는 실제 에이전트의 permission 설정을 존중해야 한다.
- 설치된 GenUI는 running, A2UI는 설치되지 않음. 조사 작업은 플러그인 설치 및 설정 변경 없이 진행했다.
- 확인 범위: 코드와 공개 API 계약의 정적 조사. 실제 Pane 열기/이동/복원은 구현 단계의 검증 대상이다.
