# 프로토콜 및 생성 문법 선택

## 비교 기준

현재 요구에서 토큰 효율은 필수 품질 기준이다. 토큰을 줄이기 위해 UI의 정확성, 상태 유지, Pane 통합을 약화하지 않는다.
기존 Paseo A2UI 및 Generative UI 소스에 의존하지 않고 각 공식 사양/SDK와 갤러리 등에서 필요한 기능을 선별한다.

검토는 다음 세 층을 구분한다.

- LLM 생성 문법: 모델이 입력 지시를 읽고 UI와 수정 명령을 만드는 표현.
- UI 교환 계약: 컴포넌트 또는 선언문 ID, Data Model, 부분 갱신 및 사용자 이벤트.
- Paseo 제품 런타임: 에이전트별 영속 Surface, 동시 View와 draft/revision 충돌, Pane 레이아웃.

A2UI와 OpenUI 모두 마지막 층 전체를 대신하지 않는다.

## 후보

| 후보 | 생성 문법 | 교환 및 갱신 | 제품 적합성 |
| --- | --- | --- | --- |
| A2UI v1.0 Direct JSON | 표준 JSON 직접 생성 | 표준 Surface, JSON Pointer와 컴포넌트 ID | 정확한 기준선, 모델의 JSON 반복 비용 |
| A2UI v1.0 Express | 공식 함수형 생성 문법을 표준 JSON으로 컴파일 | 동일 표준 Surface 및 부분 갱신 | 데이터/렌더러 계약을 유지하며 간결한 생성, 공식 TypeScript SDK 우선 검토 |
| OpenUI Lang | 줄 단위 선언, 변수, 참조, reactive state | OpenUI 프로그램과 상태; 프로그램 편집 지원 | 대화형 생성 및 로컬 계산 강점, Paseo의 지속 Surface 계약과 결합 필요 |
| OpenUI Lang + @openuidev/a2ui | OpenUI statement를 A2UI 계열 envelope로 전달 | Surface 생성/삭제, JSON Pointer, statement ID 기준 부분 갱신 | 두 장점을 결합하는 공식 OpenUI 패키지; components payload가 표준 A2UI JSON과 달라 직접 호환 아님 |

Paseo 클라이언트는 허용된 런타임 모듈과 React Native만 사용해야 한다. 일반적인 웹용 React 컴포넌트 및 SDK의 native 사례는 Paseo 내 직접 import 가능성의 증거가 아니다.
두 후보의 공식 SDK를 사용할 수 있는지 확인하고, 서버에서 파싱/검증하는 방식과 React Native renderer의 의존성 경계를 대조한다.
OpenUI의 React Native 예제는 참고 사례이며 Paseo 0.20.0의 호환성은 별도 검증한다.

## 공개 측정 결과와 한계

A2UI 공식 문서의 core_v1_0 54개 샘플, Gemini 3.8 Flash, temperature=0.0, thinking_budget=0 조건에서 Direct JSON 대비 Express의 중앙값 입력 토큰은 10,980→6,000, 생성 코드 토큰은 807→297로 감소했다. 두 방식의 Pass@1은 53/54(98.1%)였다. 사고 예산을 제한하지 않은 조건에서 코드 감소와 전체 출력 감소는 달랐다. 이 수치는 Generative A2UI의 측정 결과가 아니다.

OpenUI의 46개 화면, 6개 모델, 4회 생성, 70개 동등 컴포넌트 벤치마크는 OpenUI Lang과 JSON 기반 A2UI를 비교한다. 공개된 시스템 프롬프트+평균 출력의 합은 OpenUI 6,393, A2UI 15,433 tokens이며 구조 유효성은 각각 96.9%, 95.6%였다. 공급사 자체 벤치마크이며 UI 시각 품질이나 영속 작업물 수정 성공을 직접 측정하지 않는다.
두 공식 벤치마크는 과제, 모델, 카탈로그와 통계 방식이 서로 다르며 OpenUI 대 A2UI Express의 직접 비교를 제공하지 않는다. 서로 나누어 우열이나 예상 절감률을 산출하지 않는다.

## 선정 실험 계획과 실제 검증 범위

동일 기준으로 A2UI Express와 OpenUI Lang(필요하면 @openuidev/a2ui Surface envelope)을 비교한다. Direct JSON은 표준 기준선, 일반 텍스트와 기존 GenUI는 제품 비용 기준선이다.
두 후보는 동일한 작고 대표적인 카탈로그(Todo, Plan, Chart, Form, Slider/Metric)를 사용한다.
동일 모델/설정/실질적 과제/예제/지원 능력, 동일 세션 초기화 및 최대 생성 토큰을 적용하고 순서를 교차하며 반복한다.
독립 검증은 공식 SDK의 의미 UI 생성, 동일 작업의 수정, 기존 값/ID 보존, 사용자 입력 및 해석 결과를 판정한다.
서버 코드가 만든 JSON 바이트 수를 모델 토큰으로 취급하지 않는다.

1. 일회성 UI: 동일 데이터의 Chart, 비교표, 선택 폼을 인라인 생성.
2. 작업물 초기 생성: Todo와 Plan을 생성해 표시.
3. 반복 갱신: 같은 작업물에 최소 5회 수정(추가, 삭제, 순서 변경, 상태 변경, 일정 변경)하고 사용자 편집을 섞는다.
4. 반응형 계산: 입력과 필터를 바꾸되 추가 모델 호출 없이 UI를 갱신한다.
5. 오류 및 복구: 유효하지 않은 생성, 오래된 revision, 구조화된 수정 질의를 처리하고 재시도 및 대화 비용을 기록한다.

각 세션에서 초기 고정 prompt/tool schema, 캐시 hit/miss 가능 시 분리, 실제 입력/출력/추론(제공자가 보고할 때), 카탈로그 조회·도구 결과·재시도·대화 누적을 모두 포함한다.
생성 성공률 및 수정 성공률, UI/상호작용 평가, time-to-first-valid-UI 및 전체 완료 시간을 같은 단위로 기록한다.
누락되거나 비용 집계가 불완전한 실행은 표시한다.
실질 품질 및 지속 작업물 수용 조건을 먼저 통과한 후보 중 성공 과제당 누적 토큰이 낮은 후보를 선택한다. 단순 일회 응답과 반복 작업물의 토큰은 별도 집계하고 판단 근거를 기록한다.
토큰 목표는 비교 대상과 측정 조건에 따라 확정하며 출처가 다른 벤치마크로 임의의 절감률을 약속하지 않는다.

### 실행 결과와 제품 단계로 분리한 항목

- 선정 실험에서는 공식 SDK 파서/상태/의미 투영으로 인라인 생성, Todo/Plan 5회 수정, 사용자 편집, 계산값 및 잘못된 갱신 거부를 실제 검증했다. 직접 모델 호출의 사용량과 SSE에서 완전한 요구를 만족하는 최초 유효 UI 시점을 수집했다.
- 모델과 별도로 서버 영속 Surface를 구현해야 동작하는 stale revision, daemon 재시작, 실제 Pane, native paint 및 일반 동적 필터는 개발 수용 기준으로 유지한다. 이번 실험은 이러한 제품 수준의 동작을 입증하지 않는다.
- Text 및 GenUI 기준선은 지속형 Surface 호환 후보가 아니라 전체 다시 그리기 방식의 참고 비용이다.
- 동일 예시에 대한 보완은 별도 확인 실행으로 수행했으며 기존 주 비교 원본을 변경하지 않았다.

## 최종 선택: OpenUI Lang

Gemini 3.5 Flash Lite의 동일 workload 및 실제 SDK 비교를 수행했다. 세 차례 주 비교에서 Express와 OpenUI는 각각 21/21 turn, 6/6 세션을 통과했다. 입력 및 출력 누적 보고 토큰은 Express 49,458, OpenUI 39,265로 OpenUI가 20.6% 적었다. 엄격한 재검증에서도 모두 통과했다.
추가로 대응 data-only 예시와 동일한 강화 평가 조건을 적용한 독립 실행은 양쪽 각각 7/7 turn 성공, Express 16,576 / OpenUI 13,292 tokens로 19.8% 절감이다.
OpenUI Lang을 제품 생성/부분 갱신 문법으로 채택한다. 제품 수준의 Surface 수명주기와 durable storage, 편집/충돌 정책, Paseo Pane 레이아웃은 플러그인이 소유한다. 기존 A2UI JSON을 제품 wire 형식으로 강제하거나 두 생성 언어를 영구 병행하지 않는다. 공식 @openuidev/a2ui 0.5.0의 실험적 프로파일에 대해서는 독립 Surface의 생성/부분 갱신/데이터 패치/액션/삭제 smoke test를 통과했으나 표준 호환이 아니고 이번 성능 비교의 기본 경로도 아니므로 핵심 런타임의 필수 조건으로 삼지 않는다.
이번 결과는 한 모델, 동일한 작은 대표 카탈로그와 시나리오의 비교다. 제공자가 실패 요청의 usage를 반환하지 않은 경우는 따로 공개하며 토큰 절감을 보장하지 않는다. 네이티브 UI 및 daemon 저장 복구, 스테일 revision, 전체 프리셋 검증은 [남은 구현 수용 기준](verification.md)에 따른다.

[벤치마크 보고서 및 원본 근거](../../../benchmark/REPORT.md)

## 참고 자료

- https://a2ui.org/specification/v0.8-a2ui/ : A2UI v1.0 공식 사양
- https://a2ui.org/concepts/inference-formats/ : Express 및 비교 벤치마크
- https://a2ui.org/concepts/catalogs/ : 커스텀 카탈로그, 생성 지시 및 함수
- https://a2ui.org/guides/macros/ : 복합 프리셋과 토큰 절감
- https://www.openui.com/docs/openui-lang : OpenUI Lang
- https://www.openui.com/docs/openui-lang/reactive-state : 로컬 반응형 상태
- https://www.openui.com/docs/api-reference/a2ui : OpenUI와 A2UI 형식의 결합(표준 payload 차이)
- https://www.openui.com/benchmarks/framework : OpenUI 비교 결과
- https://www.openui.com/benchmarks/methodology : OpenUI 측정 조건
- https://paseo.sh/docs/plugins/reference#client-runtime : Paseo 실행 환경의 제약
