# IUI 실제 모델 검증

이 문서의 ‘현재’는 [축약형 도입 전 지침](pre-compact.json)을 가리킨다.
[후속 Gemini 및 Codex 검증](COMPACT.md)에서 입력 연동, 미리보기, 실제 도구 호출과 토큰 사용량을 다시 측정했다.

2026-12-17. Gemini 3.5 Flash Lite, temperature 0, MINIMAL, 최대 출력 4096. 질문별 독립 세션, 조건마다 1회.
현재 지침은 비용을 줄였지만 두 입력의 연동과 미리보기 생성에는 아직 신뢰하기 어렵다. 실험 지침은 배포하지 않았다.

## 비교 조건

기존 8문항과 카드, 캐시 비용, 표 서식, Diagram을 합쳐 12문항으로 구성했다.
[기존 지침](before-routing.json)과 현재 세션 열기 훅의 지침 및 툴 설명을 번갈아 직접 API에 제공했다.
Paseo 전체 시스템 지침은 포함하지 않았다.
기존 재귀 스키마는 Gemini에서 HTTP 400(순환 참조)으로 거절됐다.
그래서 양쪽 모두 같은 축소 스키마를 썼다. 이 비교로 스키마 축소의 효과를 추정할 수 없다.

| 조건 | 입력 | 출력 | 합계 | 툴 요청 | 툴 결과 본문¹ | UI 파싱² | 최소 동작 검사³ |
|---|---:|---:|---:|---:|---:|---:|---:|
| 기존 | 21,749 | 1,783 | 23,532 | 5 | 756 | 5/10 | 5/12 |
| 현재 | 16,197 | 1,923 | 18,120 | 2 | 36 | 6/10 | 5/12 |
| 문구 수정 후보 | 15,517 | 1,620 | 17,137 | 2 | 0 | 3/10 | 4/12 |

1. Gemini usageMetadata에서 후속 요청까지 합산했다. 결과 본문만 별도로 o200k_base로 센 값은 합계에 더하지 않는다.
   catalog만 실행했다. 기존은 기록된 응답을 우선 사용하고 누락된 work는 동일한 현재 그룹으로 재현했다.
   현재는 catalog 1회, render 요청 1회였다. render와 list 등은 실행하지 않고 해당 질문을 실패로 종료했다. 이후 발생할 수 있는 비용은 미포함이다.
   최초 호환성 점검, work 응답 누락으로 중단된 두 표본, 일시적 UNAVAILABLE은 비교에서 제외했다. 중단된 질문은 재실행했다. 전체 계정 사용량이 아니다.
2. 일반 설명 2건을 제외하고 완전한 채팅 블록을 오류 복구 없이 OpenUI와 A2UI 양쪽에서 읽었다.
   현재 최초 유효 블록까지 중앙값 1,116ms(성공 6건). 툴 후속 호출에는 요청 시작 간격 4.5초 제한이 포함된다. 첫 화면 시간이나 동일 성공 집합의 속도 비교가 아니다.
3. 설명 2건의 일반 답변 여부와 UI 10건의 과제별 조건이다. 설명의 사실 정확성이나 퀴즈 정답의 교육적 품질까지 채점한 것이 아니다.
   체크리스트는 원래 세 항목의 문구 보존을 엄격히 검사했다. 문구 확장을 허용하면 현재 답변은 체크박스 사용 자체는 가능하다.

## 현재 지침의 결과

| 질문 | 판정 근거 |
|---|---|
| 1, 2 | 설명에 불필요한 UI 없음 |
| 3 | 비교 화면은 생성했으나 없는 특징을 추가하고 가격을 문자열로 넣어 숫자 차이 계산 불가 |
| 4 | Calculator는 수량만 바꿀 수 있어 단가 변경 불가 |
| 5 | Step으로 진행 가능. 단, 근거 없는 2ms 예시 포함 |
| 6 | 선택지별 피드백이 있는 KnowledgeCheck |
| 7 | 직접 답변 대신 render 호출. 임의의 Select도 추가 |
| 8 | 체크리스트 생성, 원문 대신 프로덕션 빌드와 스토어 배포 등으로 범위 확장 |
| 9, 10 | Slider의 이름을 참조하는 대신 상태나 숫자를 직접 전달 |
| 11 | 표에 굵게와 기울임 적용. 불필요한 summary 조회와 ID 열 추가 |
| 12 | 명시한 Diagram 대신 잘못된 Step 생성 |

## 후속 실험

- [문구 수정](candidate-results.json): 지침만 강화해도 성공률은 개선되지 않았다.
- [실행 예시 추가](example-results.json): 실패 5건 중 카드, 비용, Diagram 3건 통과. 비교와 곱셈은 실패했다. 5건 8,382토큰, 툴 0회. 예시를 모든 요청에 넣기보다 형식 자체를 단순화하는 방안을 먼저 검토한다.
- [진단 후 재시도](retry-results.json): 현재 파싱 실패 3건에 오류 한 번씩 전달. 추가 4,359토큰. Diagram 대신 Step만 문법이 복구되어 동작 기준 0/3. 실제 제품에 자동 재시도를 켜지 않았다.
- 현재 파싱 성공 6건의 소스에서 문자열을 유지하고 공백, 사용하지 않는 초기값, 기본 false를 생략했다. 두 엔진의 화면 구성 결과가 같고 소스 1,081 → 971토큰(o200k_base). 이미 생성한 텍스트를 줄인 실험이므로 과금 절감이 아니다.
- Chromium 149와 격리 Paseo에서 예시 추가 조건의 실제 답변을 재생했다. Enter에서 지정 텍스트 표시까지 캐시 비용 267ms, 카드 215ms(각 1회, 모델 대기 제외). 적중률 40% → 41%에서 3,400원 → 3,360원 확인. Android 제외.

## 재현

저장 결과: [기존 및 현재](live-results.json). 저장소 루트에서 실행한다.
재생 검사는 실패도 관측값으로 출력한다.

~~~sh
python benchmark/answer-routing/summary.py
node --experimental-transform-types benchmark/answer-routing/replay-live.mjs
node --experimental-transform-types benchmark/answer-routing/replay-live.mjs candidate-results.json
node --experimental-transform-types benchmark/answer-routing/replay-live.mjs example-results.json
node --experimental-transform-types benchmark/answer-routing/replay-live.mjs retry-results.json
node benchmark/answer-routing/browser.mjs
~~~

새 API 측정은 GEMINI_API_KEY와 IUI_RESULTS(새 JSON 파일명)를 설정하고 node --experimental-transform-types benchmark/answer-routing/live.mjs 실행.
--candidate, --examples, --retry는 각각 별도 실험이다. --retry는 보관된 현재 답변에서 시작한다.
--resume은 중단된 파일의 남은 질문을 같은 조건으로 실행한다.
