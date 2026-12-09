# Interactive UI

[English](README.md)

에이전트와의 대화에서 인터랙티브 UI를 생성하고, 동일한 작업물을 독립된 작업 Pane에서 계속 편집할 수 있는 Paseo 플러그인입니다. OpenUI Lang으로 작업물을 생성하고 부분 갱신하며, UI 렌더링과 사용자 상호작용은 플러그인 내부에서 처리합니다.

## 주요 기능

- 채팅 인라인 UI와 대화 옆 영속적인 네이티브 작업 Pane
- 안정적인 항목 ID와 리비전 검사를 통한 부분 갱신
- 편집 가능한 할 일 목록, 계획서, 칸반 보드, 일정, 양식, 계산기
- 수치 요약, 진행률, 표, 차트, 타임라인, 캘린더, 콜아웃, 다이어그램
- 설정 화면의 실시간 미리보기와 함께 제공되는 3가지 테마(**Fieldwork**, **Ledger**, **Paseo**) 및 라이트/다크 모드 지원
- 좁은 Pane 반응형 배치(Fieldwork 테마의 다열 표 자동 재배치 포함)
- 인터랙티브 미리보기와 좁은 Pane 모드를 제공하는 컴포넌트 갤러리

## 화면 미리보기

### 채팅 인라인 UI

| 플러그인 없음 (정적 Markdown) | Interactive UI 사용 (인라인 OpenUI) |
| --- | --- |
| ![플러그인 없음 응답](docs/images/benchmark-inline-off.png) | ![인라인 Interactive UI 응답](docs/images/benchmark-inline-on.png) |

### 채팅 옆 영속 작업 Pane

체크리스트와 마일스톤을 대화 옆에 열어 두고 여러 턴에 걸쳐 제자리에서 계속 편집하고 갱신할 수 있습니다.

![채팅 옆 영속 작업 Pane](docs/images/benchmark-work-pane.png)

### 테마 설정 (`Fieldwork`, `Ledger`, `Paseo`)

Paseo 설정 화면에서 클릭 가능한 테마 썸네일과 라이브 미리보기를 보며 기기별 스타일을 즉시 전환할 수 있습니다.

![Interactive UI 테마 설정](docs/images/appearance-settings.png)

## Paseo에서 설치

Paseo 0.20.0 이상과 데몬 호스트의 npm이 필요합니다.

```sh
paseo plugin add git:semisemil/interactive-ui:plugin
```

Paseo 앱의 플러그인 설치 화면에서는 `git:semisemil/interactive-ui:plugin`을 입력하면 됩니다. 설치 과정에서 GitHub 저장소를 가져오고 고정된 런타임 의존성을 자동으로 설치합니다. 별도 API 키는 필요하지 않습니다.

Git으로 설치한 플러그인은 `paseo plugin update interactive-ui`로 업데이트할 수 있습니다.

## 개발

Paseo 0.20.0 이상, Node.js 22 이상, npm이 필요합니다.

저장소 루트에서 다음 명령을 실행합니다.

```sh
npm --prefix plugin ci
npm --prefix plugin run typecheck
npm --prefix plugin test
paseo plugin install ./plugin
```

Paseo의 Command Center에서 **Interactive UI: Component gallery**를 검색하면 컴포넌트 갤러리를 열 수 있습니다.

로컬 플러그인을 수정한 뒤 다음 명령을 실행합니다.

```sh
paseo plugin reload interactive-ui
```

## 프로젝트 문서

- [플러그인 소개](plugin/OVERVIEW.ko.md)
- [컴포넌트 디자인](plugin/COMPONENT-DESIGN.md)
- [아키텍처](docs/architecture/README.md)
