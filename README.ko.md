# Interactive UI

[English](README.md)

에이전트와의 대화에서 인터랙티브 UI를 생성하고, 동일한 작업물을 독립된 작업 Pane에서 계속 편집할 수 있는 Paseo 플러그인입니다. OpenUI Lang으로 작업물을 생성하고 부분 갱신하며, UI 렌더링과 사용자 상호작용은 플러그인 내부에서 처리합니다.

## 주요 기능

- 채팅 인라인 UI와 대화 옆 영속적인 네이티브 작업 Pane
- 안정적인 항목 ID와 리비전 검사를 통한 부분 갱신
- 편집 가능한 할 일 목록, 계획서, 칸반 보드, 일정, 양식, 계산기
- 자유 입력·선택·체크박스를 묶은 입력폼, 초안 저장 및 바로 전송/메시지 입력창 전달 설정
- 채팅 인라인 UI와 작업 Pane 안에서 입력을 유지하며 전환하는 탭
- 수치 요약, 진행률, 표, 차트, 타임라인, 캘린더, 콜아웃, 다이어그램
- 라이트 모드와 다크 모드를 지원하는 테마 5종, 컴포넌트별 설정과 실시간 미리보기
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

### 테마 설정

**테마**에서 기기의 기본 테마로 Fieldwork, Ledger, Paseo, Editorial, Soft 중 하나를 선택합니다.
**세부 스타일**에서는 7개 분류에서 컴포넌트 20종을 찾아 각각 테마를 지정합니다.
예를 들어 표에는 Ledger를, 타임라인에는 Editorial을 적용할 수 있습니다.
**기본값**을 선택하면 해당 종류만 다시 기기의 기본 테마를 따릅니다.
**모두 초기화**는 목록에 있는 20종에만 적용됩니다.

![Interactive UI 테마 설정](docs/images/appearance-settings.png)

## 벤치마크 (설치 전 vs 설치 후)

동일한 질문으로 Interactive UI 설치 전과 설치 후를 비교했습니다(`codex/gpt-6.2-sol`, 3회 측정 중앙값).

### 응답 시간 및 토큰 사용량

| 시나리오 | 상태 | 응답 시간 | 입력 토큰 (캐시) | 출력 토큰 | 결과 |
| --- | --- | ---: | ---: | ---: | --- |
| 일반 질문 (1턴) | 설치 전 | 5.82초 | 20,978 (20,864) | 73 | 일반 텍스트 |
| 일반 질문 (1턴) | 설치 후 | 5.51초 | 22,277 (11,904) | 73 | 일반 텍스트 |
| 시각화 / 계산기 질문 (1턴) | 설치 전 | 8.52초 | 21,008 (20,864) | 222 | 정적 Markdown |
| 시각화 / 계산기 질문 (1턴) | 설치 후 | 7.30초 | 22,307 (22,144) | 149 | 인라인 UI |
| 지속 계획 관리 + 수정 2회 (3턴) | 설치 전 | 22.98초 | 67,093 (65,792) | 607 | 정적 Markdown |
| 지속 계획 관리 + 수정 2회 (3턴) | 설치 후 (선언형) | 27.25초 | 69,402 (45,899) | 767 | 영속 Pane 생성 및 제자리 갱신 |

- **일반 질문**: UI가 필요 없는 질문에는 그대로 일반 텍스트로 답하며 응답 시간과 출력 토큰이 거의 같습니다.
- **시각화 / 계산기 질문**: 인터랙티브 차트와 계산기를 그리면서도 출력 토큰이 **33% 줄고**(149 vs 222) 응답이 **1.2초 더 빠릅니다**.
- **지속 계획 관리 + 수정**: 선언형 Pane 갱신은 턴당 모델 호출 1회로 동작합니다. 기존 도구 방식(입력 166,113 토큰, 39.58초, 모델 호출 7회) 대비 입력 토큰은 **58.2%**, 응답 시간은 **31.2%** 감소했습니다. 캐시 적중률은 실험마다 달랐습니다.

### 화면 표시 속도

완료된 시각화 / 계산기 응답 탭을 열 때 화면에 표시되기까지의 시간입니다(18회 측정 중앙값).

| 상태 | 화면 표시 시간 |
| --- | ---: |
| 설치 전 (일반 Markdown 표) | 159.6 ms |
| 설치 후 (Interactive UI 차트, 지표, 계산기) | 145.4 ms |

인터랙티브 UI를 표시해도 일반 Markdown과 같은 수준의 속도를 유지하며 체감 지연이 없습니다.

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
