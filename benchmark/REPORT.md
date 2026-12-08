# A2UI Express와 OpenUI Lang 비교 결과

## 결정

**OpenUI Lang을 Generative A2UI의 생성 언어로 선정한다.**

A2UI의 Surface 수명주기에서 얻은 설계 원칙(작업물 ID, 데이터와 UI 분리, 부분 갱신, 사용자 이벤트)을 유지한다.
다만 제품의 유일한 생성 및 편집 문법은 OpenUI Lang이고, 공식 `@openuidev/lang-core`를 사용하는 독립 구현이다.
`@openuidev/a2ui`는 OpenUI와 A2UI 형식을 연결할 수 있는 실험적 프로파일이다. 독립 Surface와 패치/데이터 갱신/액션/삭제 동작을 확인했지만 표준 A2UI component JSON과 호환된다고 가정하지 않으며 초기 제품의 필수 런타임 의존성으로 선정하지 않는다.

## 방법

| 항목 | 조건 |
| --- | --- |
| 실제 모델 | Gemini 3.5 Flash Lite, `gemini-3.5-flash-lite` |
| 생성 설정 | temperature 0, thinkingLevel MINIMAL, 최대 출력 4,096 tokens |
| SDK | @a2ui/agent 0.3.0, @a2ui/web_core 0.17.0, @openuidev/lang-core 1.3.0 |
| 실행 기반 | Windows, Node 22.17.1, 공식 SDK로 구성한 headless 상태/평가 계층 |
| 주 비교 | 후보별 인라인 1 turn과 작업물 6 turns를 3회씩, 교차 순서, 매 workload는 새 세션 |
| 공통 카탈로그 | Column, Chart, Comparison, ChoiceForm, Todo, Plan, Calculator |
| 검증 | 독립 기대값과 SDK 실제 해석 데이터를 비교. 데이터, ID, 순서, local edit, 변경되지 않은 값, 계산값, 잘못된 패치의 원자적 거부 |
| 계수 | Gemini API usageMetadata의 입력, 출력, 전체 및 캐시/추론 보고값. 전체 history와 SDK 프롬프트 및 repair를 포함. 서버 내부 JSON 바이트는 제외. |
| 보완 비교 | 동일 data-only 예시와 엄격한 게이트를 반영한 별도 1회씩의 확인 실행. 주 비교에 합산하지 않는다. |

작업물 workload는 Todo와 Plan을 생성하고 같은 작업물을 5회 수정한다.
생성 후 사용자 체크, 중간의 사용자 milestone 완료 등 모델 API 호출 없이 생기는 입력 변경을 섞고 데이터/ID의 보존 여부를 확인했다.
첫 작업물 갱신부터 Express는 공식 SDK 지원 문법인 `surface("main", update=true)`를 사용했다. 주 비교의 Express prompt에는 이 문법을 설명하는 한 개의 추가 예시가 있었고 OpenUI에는 별도의 대응 예시가 없었다.
이를 보완한 확인 실행에서 OpenUI에도 같은 의미의 데이터 전용 패치 예시를 추가했다.

## 주요 결과

원본: [주 비교 결과](results/protocol-final-20261208/result.json), [엄격 재검증 결과](results/protocol-final-20261208/replay.json), [별도 확인 실행](results/protocol-confirm-20261208/result.json).

| workload | Express 평균 전체 토큰 | OpenUI 평균 전체 토큰 | OpenUI 감소 |
| --- | ---: | ---: | ---: |
| 인라인 생성 | 1,973 | 1,623.3 | 17.7% |
| 지속 작업물 생성 및 5차례 수정 | 14,513 | 11,465 | 21.0% |
| 두 workload 3회씩 누적 | 49,458 | 39,265 | 20.6% |

두 후보는 각각 21/21 model turn 및 6/6 workload 성공, 예정된 사용자 편집 모두 통과했다. 각 인라인 세션의 전체 토큰 범위는 Express 1,973~1,973 / OpenUI 1,622~1,624, 각 지속 작업물 세션은 Express 14,493~14,523 / OpenUI 11,465~11,465였다.
주 비교에서 두 후보의 총 보고된 입력은 Express 46,727 / OpenUI 37,500 tokens, 출력은 Express 2,731 / OpenUI 1,765 tokens였다.
Express와 OpenUI 각각의 제공자 실패 2건은 재시도 후 복구했지만 실패 응답의 사용량은 보고되지 않았다. 위 수치는 보고된 사용량으로서 모든 실패 요청의 비용을 추정한 값이 아니다.
모델 출력의 수정용 repair turn은 발생하지 않았다.
주 비교의 결과는 처음부터 동일 프롬프트 길이를 강제한 실험이 아니라 같은 작업과 카탈로그에서 각 SDK가 요구하는 실제 생성 프롬프트를 비교한 것이다.

엄격한 검증을 추가한 후 기록된 모든 모델 응답을 SDK로 다시 실행하여 OpenUI와 Express의 12개 세션을 모두 통과했고, 최종 데이터 바인딩을 재편집할 수 있는지도 검증했다.
동일 원본 출력에 대한 사후 검증이며 다른 repair trajectory를 생성한 실험은 아니다.

### 확인 실행

| workload | Express | OpenUI | OpenUI 감소 |
| --- | ---: | ---: | ---: |
| 인라인 | 1,971 | 1,653 | 16.1% |
| 지속 작업물 | 14,605 | 11,639 | 20.3% |
| 합계 | 16,576 | 13,292 | 19.8% |

두 후보 모두 7/7 model turn, 2/2 workload를 통과했고 provider 실패가 없었다.
OpenUI에도 대응 패치 예시를 넣고 바인딩과 계산값 검증을 엄격히 한 조건에서도 19.8% 절감 방향이 유지됐다.

## 품질과 검증 범위

- 공식 SDK의 생성된 프로그램과 데이터 바인딩을 실제 평가해 공통 프리셋의 의미 데이터가 정확한지 검증했다.
- 7개 자동 테스트가 통과했다. 초기 생성, 부분 갱신, 사용자 편집, 부적합한 패치 거부, 잘못된 파생 합계의 검출, OpenUI A2UI-profile의 두 Surface 분리를 포함한다.
- 실제 Daemon 재시작, revision 경쟁 제어, 구체적인 Pane 생성/이동/닫기, 임의 반응형 표현식과 동적 필터, 네이티브 렌더링 시각 품질은 제품 구현에서 검증할 항목이다.
- 주 비교는 한 모델과 작은 대표 카탈로그에 한정된다. 임의 모델/카탈로그의 일반 우열, 실제 요금 감소 또는 최종 동작 지연을 약속하지 않는다.
- 일반적인 React 라이브러리의 Paseo 클라이언트 직접 import는 허용 런타임 제약이 있으므로, 공식 SDK를 daemon에서 실행하는 구조와 React Native 프리셋을 실제 환경에서 검증한다.
- 첫 번째 사전 실행 `results/protocol-20261208/result.json`에는 벤치마크 파생값 검증 오류 및 Express update 문법 안내 부족으로 인한 시도/실패가 보존되어 있다. 해당 실행은 비교 집계에 넣지 않았다. 최초 Direct JSON의 provider-incomplete session도 보존했다.

## 추가 기준선 및 스트리밍

A2UI Direct JSON은 동일 공식 카탈로그/의미 검증을 사용했다.
첫 실행의 지속 작업물 trial 2는 API 제한으로 첫 turn에서 중단됐고, 전체 실패 메타데이터를 보존했다. 같은 trial을 호출 속도를 조절하여 별도 복구 실행했고 6/6 turn 및 엄격 재검증에 성공했다.
완료된 3세션씩의 평균 전체 토큰은 인라인 4,500, 지속 작업물 30,406.3이다.
실패한 원본 시도를 조용히 삭제하거나 0 토큰 세션으로 평균에 포함하지 않았다.
[복구 실행 원본](results/direct-recovery-20261208/result.json), [복구 재검증](results/direct-recovery-20261208/replay.json).

별도의 SSE 확인에서 두 후보는 각각 2/2 인라인 생성에 성공했다.
수신한 텍스트 prefix를 공식 SDK로 검사해 전체 요구사항을 만족하는 최초 UI까지의 시간을 기록했다.
Express의 최초 완전한 유효 UI 시간은 1,393ms와 7,378ms, OpenUI는 1,206ms와 8,242ms였다.
외부 모델 응답 변동이 크고 두 번씩만 실행했기 때문에 지연 우열은 확정하지 않는다.
이 수치는 최초 일부 컴포넌트 렌더링 시간 또는 네이티브 Pane paint 시간을 측정한 것이 아니다.
[스트리밍 원본](results/stream-confirmation-20261208/result.json).


### 일반 텍스트와 기존 Generative UI 0.3.3

동일 모델/입력 사실/작업 순서를 사용하여 전체 다시 그리기를 기준으로 보조 측정했다.
텍스트는 UI 생성 없이 현재 사실을 Markdown 또는 텍스트로 반환하고, GenUI는 설치된 0.3.3의 실제 `buildFullInstructions(true)`와 공식 원본 컴파일러/평가기에서 기존 UI 펜스를 평가했다.
동일 값과 순서를 비교했으나 지속 Surface의 부분 갱신, 현지 사용자 입력 처리나 시각 품질의 기능 동등성을 주장하지 않는다.

| 방식 | 인라인 평균 보고 토큰 | 반복 수정 평균 보고 토큰 | 의미 결과 성공 |
| --- | ---: | ---: | ---: |
| 일반 텍스트 | 509 | 4,696.3 | 21/21 turns |
| 기존 GenUI 전체 다시 그리기 | 11,052 | 46,164 | 21/21 turns (수정된 사실 기준) |
| 기존 GenUI, 최초 실제 유효 인라인 응답까지만 계산 | 7,243 | 해당 없음 | 3/3 세션 |

GenUI 인라인의 원본 관측값 33,156 tokens에는 검증기의 숫자 표기 오판에 의한 불필요한 후속 호출이 포함되어 있다.
동일 원본 응답에서 달러/소수 표기를 수치상 동일하게 재검증했으며 실제 유효했던 첫 응답까지 보고된 토큰만 합한 보조 값은 21,729 tokens(3개 세션)이다.
이 값은 관측한 호출 prefix의 합이며 원래 호출 비용을 덮어쓰거나 새 실행을 가정한 추정치가 아니다.
GenUI의 초기 중단 실행 및 원본 결과, 수정 점수 모두 보존한다.
반복 작업에서는 GenUI 16/18 first-pass, 20회 모델 응답이 기록됐고 텍스트는 18/18 first-pass이며 복구된 제공자 오류 1건의 사용량은 보고되지 않았다.
GenUI 입력에는 기존 전 카탈로그 지시가 포함되어 있고 캐시 사용량은 인라인 12,192, 반복 작업 60,861 tokens로 보고되었다. 토큰 총량은 과금액 산정이 아니다.
최종 생성 언어는 동등한 기능과 카탈로그를 가진 두 주 후보만으로 선정했다.

[보조 기준선 원본](results/baselines-verified-20261208/result.json), [수정된 점수](results/baselines-verified-20261208/corrected-scoring.json), [수정된 요약](results/baselines-verified-20261208/corrected-summary.json), [이전 실행](results/baselines-20261208/result.json).
