# Interactive UI

[English](README.md)

Interactive UI는 Paseo용 **생성형 UI 플러그인**입니다. 평소처럼 질문하면 에이전트가 내용에 맞춰 글과 차트, 직접 조작할 수 있는 도구를 조합해 답변합니다.

> 내일 출시하려면 어디까지 테스트하는 게 좋을까요?

답변에 표시된 카드에서 각 방법의 소요 시간과 장단점을 비교하고, 원하는 테스트 범위와 후속 질문을 골라 한 번에 보내세요.

![테스트 범위와 후속 질문을 함께 선택한 답변](docs/images/choose-a-plan.png)

## 설치

Paseo 0.20.0 이상과 npm이 필요합니다. 별도 API 키는 필요하지 않습니다.

Paseo 데몬이 실행되는 기기에서 다음 명령을 실행하세요.

```sh
paseo plugin add git:semisemil/interactive-ui:plugin
```

앱에서 설치할 때는 플러그인 설치 화면에 `git:semisemil/interactive-ui:plugin`을 입력하세요.

업데이트: `paseo plugin update interactive-ui`

## 답변 안에서 조건 바꿔 보기

가격표에 없는 수량도 에이전트에게 다시 물어볼 필요가 없습니다. 답변 속 계산기에서 슬라이더로 수량을 바꾸면 예상 비용이 바로 계산됩니다.

| 일반 답변 | Interactive UI |
| --- | --- |
| ![수량별 비용을 정리한 표](docs/images/benchmark-inline-off.png) | ![비용 차트와 수량을 조절할 수 있는 계산기](docs/images/benchmark-inline-on.png) |

## 차트에서 데이터 탐색하기

차트에서 관심 있는 구간을 선택해 그 값에 대해 질문하거나, 표로 전환해 수치를 비교하세요. 작업 폴더의 CSV나 JSON을 불러오면 표와 차트에 같은 필터를 적용할 수 있습니다.

![월별 매출 차트에서 특정 플랫폼의 매출을 선택한 화면](plugin/assets/inline-ui.png)

## 대화 옆에서 계획 관리하기

에이전트에게 작업 패널에 계획을 만들어 달라고 요청하세요. 채팅이 길어져도 계획은 대화 옆에 남습니다. 직접 진행 상황을 표시하거나 에이전트에게 특정 항목만 수정해 달라고 할 수 있습니다.

![대화 옆 작업 패널에서 출시 계획을 관리하는 모습](docs/images/benchmark-work-pane.png)

기존 답변에서 **작업 패널에 복사**를 선택하면 입력값과 선택 내역도 함께 복사됩니다. 이후 패널에서 수정해도 원래 답변은 바뀌지 않습니다.

## 화면 설정

**Interactive UI → 테마**에서 기본 스타일과 강조 색상을 미리 볼 수 있습니다. 표나 타임라인처럼 자주 쓰는 컴포넌트는 **세부 스타일**에서 테마와 크기를 따로 지정하세요.

![테마와 강조 색상을 변경하면서 결과를 미리 보는 화면](docs/images/appearance-settings.png)

[대화 설정과 데이터 처리 안내](plugin/OVERVIEW.ko.md) · [OpenUI와 A2UI 실행 방식](docs/a2ui.md)

## 벤치마크

Paseo 0.21.1 · `codex/gpt-6.2-sol` · 추론 강도 낮음 · 조건별 3회 중앙값

| 시나리오 | 상태 | 응답 시간 | 입력 토큰 (캐시된 토큰) | 출력 토큰 | API 추정 비용 (USD) | 결과 |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| 일반 질문 (1턴) | 설치 전 | 7.46초 | 16,638 (6,016) | 68 | $0.0226 | 텍스트 |
| 일반 질문 (1턴) | 설치 후 | 7.18초 | 17,248 (7,552) | 67 | $0.0199 | 텍스트 |
| 비용 비교 (1턴) | 설치 전 | 9.05초 | 16,668 (7,552) | 172 | $0.0205 | 정적 Markdown |
| 비용 비교 (1턴) | 설치 후 | 8.78초 | 17,278 (7,552) | 137 | $0.0215 | 차트와 계산기 |
| 출시 계획 작성과 수정 2회 (3턴) | 설치 전 | 20.01초 | 50,783 (32,000) | 466 | $0.0455 | 정적 Markdown |
| 출시 계획 작성과 수정 2회 (3턴) | 설치 후 | 16.80초 | 52,409 (34,688) | 276 | $0.0416 | 같은 작업 패널을 두 번 갱신 |

[측정 방법과 비용 산정 근거](benchmark/results/paseo-tokens-20261214/README.md)

**비용 비교 답변을 다시 열 때의 표시 시간** · 2026-12-09 · 조건별 18회 중앙값

| 상태 | 화면 표시 시간 |
| --- | ---: |
| 설치 전 (일반 Markdown 표) | 159.6 ms |
| 설치 후 (Interactive UI 차트, 지표, 계산기) | 145.4 ms |

## 개발

Node.js 22 이상을 사용합니다. 저장소 루트에서 다음 명령을 실행하세요.

```sh
npm --prefix plugin ci
npm --prefix plugin run typecheck
npm --prefix plugin test
paseo plugin install ./plugin
```

로컬 변경 사항은 `paseo plugin reload interactive-ui`로 반영합니다.

이전 버전 호환성, 브라우저, 안드로이드 테스트는 [릴리즈 검증 안내](plugin/tests/README.md)를 참고하세요.

[컴포넌트 디자인](plugin/COMPONENT-DESIGN.md) · [아키텍처](docs/architecture/README.md)

## 라이선스

Interactive UI: [MIT License](LICENSE) · Copyright (c) 2026 semisemil

### 외부 라이브러리

[@openuidev/lang-core 1.3.0-no-telemetry.1](https://github.com/semisemil/openui/tree/6e7c1c3a8b2daa2d33419e466137cefadf05ab7b): [MIT License](plugin/shared/vendor/lang-core/LICENSE) · Copyright (c) 2011-2024 Thesys Inc.
