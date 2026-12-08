---
{
  "schema_version": 2,
  "id": "DESIGN-0001",
  "title": "Generative A2UI",
  "kind": "feature",
  "status": "ready",
  "revision": 2,
  "supersedes": [],
  "superseded_by": null,
  "related_issues": [],
  "documents": [
    "surface.md",
    "integration.md",
    "ground.md",
    "verification.md",
    "protocol-choice.md"
  ]
}
---

# Generative A2UI

## 목적과 범위

Generative A2UI는 에이전트가 생성한 인터랙티브 UI를 대화에서 표시하거나 Paseo의 네이티브 작업 Pane에서 계속 수정하는 플러그인이다.
풍부한 UI 프리셋과 선언형 렌더링, 안정적인 식별자 및 부분 갱신을 결합한다. 기존 Generative UI 및 Paseo A2UI 플러그인의 소스에 종속되지 않는 독립 구현으로 설계한다.
별도 플러그인 내부 창 관리자를 만들지 않는다. Paseo 0.20.0의 공개 플러그인 SDK를 사용한다.
토큰 효율은 UI의 정확성과 작업물의 상태 보존을 약화하지 않는 조건에서 핵심 설계 및 검증 기준이다.

초기 버전은 같은 에이전트 세션 내의 작업물에 한정한다.
다른 세션 또는 에이전트가 작업물을 공유하는 기능은 후속 버전이다.
이 설계에 기존 플러그인 설치 변경이나 Paseo 본체 수정 권한은 포함되지 않는다.

## 사용자 경험

- 에이전트가 UI를 만들면 채팅에 카드, 차트, 다이어그램, 폼, 작업 목록 등의 UI를 표시한다.
- 사용자가 **작업 Pane에서 열기**를 누르면 현재 입력과 UI 상태를 그대로 옆 창에서 사용한다.
- 사용자가 채팅에서 "계획서를 작업 Pane으로 만들어 줘"라고 요청하면 에이전트가 처음부터 작업 Pane용 Surface를 생성한다.
- 동일 세션의 Todo와 계획서를 별개의 Pane에 배치할 수 있다. 사용자는 Paseo의 탭 추가, 닫기, 분할, 이동, 재열기를 사용한다.
- 에이전트가 "설계 항목을 완료 처리하고 구현 일정을 수정"하면 기존 컴포넌트 또는 데이터만 수정한다. UI를 매번 새로 생성하지 않는다.
- 사용자가 Todo를 체크하거나 계획서 내용을 수정하면 같은 Surface를 보는 채팅과 Pane에 반영된다. 에이전트에게 메시지를 보내는 동작은 별도의 명시적 제출로 구분한다.
- Pane 닫기는 보기만 제거한다. 사용자는 같은 에이전트의 작업물 목록에서 다시 열 수 있다.

## 시스템 구조

Surface는 하나의 에이전트가 소유하는 UI 정의, 데이터 및 갱신 가능한 상태가 담긴 작업 객체다.
Surface View는 Surface를 표시하는 채팅 인라인 행 또는 네이티브 작업 Pane이다.
프리셋은 Surface를 구성하는 검증된 UI 컴포넌트 및 템플릿이다.

```mermaid
flowchart LR
  Agent[에이전트] -->|생성, 읽기, 부분 갱신| Tools[Surface 도구 / OpenUI Lang]
  Tools --> Store[Surface 저장 및 갱신]
  Store <--> Disk[(에이전트별 영속 저장)]
  Store -->|타임라인 참조| Timeline[채팅 인라인 View]
  Store <-->|RPC, 구독| Binding[공통 Surface Controller]
  Timeline --> Renderer[React Native 공통 렌더러]
  Pane[Paseo 네이티브 작업 Pane] --> Renderer
  Renderer <--> Binding
  Catalog[선별된 프리셋 카탈로그] --> Renderer
  Layout[Paseo workspaceLayout] --> Pane
  Timeline -->|작업 Pane에서 열기| Layout
```

### 주요 결정

1. Surface 모델을 단일 원본으로 사용한다. UI 정의와 데이터 모델을 분리하고 안정적인 컴포넌트 ID 및 데이터 경로를 통해 부분 갱신한다.
2. 공식 표준/SDK와 GenUI 갤러리, 외부 UI 컴포넌트 사례를 참고해 필요한 프리셋을 선별하며 기존 플러그인의 전체 코드나 카탈로그 이전을 요구하지 않는다.
3. 생성 및 부분 갱신 문법은 OpenUI Lang을 사용한다. 공식 @openuidev/lang-core를 daemon에서 사용하며, 표준 A2UI wire protocol은 제품 필수 의존성이 아니다. 동일한 의미 UI 및 반복 갱신 benchmark에서 OpenUI가 A2UI Express보다 보고된 누적 토큰을 20.6% 줄였고 별도 확인에서도 19.8% 감소했다. 자세한 조건은 [벤치마크](../../../benchmark/REPORT.md) 참조.
4. 플러그인 daemon이 Surface와 입력을 영속 저장한다. 타임라인이나 탭 상태는 작업물 원본이 아니다.
5. Paseo의 addAgentPanel과 workspaceLayout로 실제 Pane을 조작한다. 플러그인은 탭 본문과 작업물 선택 UI만 제공한다.
6. 기존 플러그인과 별도 ID를 사용하고 서로의 새 메시지/도구/데이터를 변경하지 않는다. 새로운 도구를 에이전트별로 켜고 끌 수 있다.

구현 계약은 [Surface 및 상태](surface.md), [프리셋과 Paseo 통합](integration.md)에 정의한다.
[조사 근거](ground.md)에서 기존 두 플러그인과 공개 API의 구현 및 제약을 확인할 수 있다.
[선택 및 검증](verification.md)은 대안 비교, 구현 시 검증할 불확실성과 완료 조건을 정의한다.
[프로토콜 및 생성 문법 선택](protocol-choice.md)은 최종 기술 선택과 직접 비교의 관측 근거 및 범위를 설명한다.
