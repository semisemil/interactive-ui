# IUI 축약 문법과 모델 지침 검증

2026-12-17. Gemini와 Codex 모두 최종 지침으로 12문항의 최소 동작 검사를 통과했다.
두 모델 모두 IUI 도구를 호출하지 않았다.
변경 전과 비교해 12개 답변을 받는 데 쓴 총 토큰은 Gemini에서 5.0%, Codex에서 31.5% 줄었다.
반면 매번 제공하는 지침과 도구 정의를 합친 고정 입력은 늘었다.
짧은 질문 하나에서도 같은 절감률을 기대할 수는 없다.

## 비교 조건

| 항목 | 조건 |
| --- | --- |
| 대상 | 채팅과 작업 패널을 함께 쓰는 기본 세션. [변경 전 지침과 도구 설명](pre-compact.json)과 [현재 세션 훅](../../plugin/server/session.ts)을 비교했다. 양쪽 모두 같은 축소 입력 스키마를 사용했다. |
| 변경 | 입력의 상태 변수로 연결할 수 있게 했다. 수량과 단가, 캐시 비용, 웹 카드에 독립 실행 예시를 넣었다. 비교에서 공통 행과 숫자를 보존하고 체크리스트 문구를 유지하도록 했다. |
| 입력과 반복 | [한국어 질문 12개](live-results.json)의 `questions` 배열. 모델별로 질문마다 새 세션을 열었다. 조건별로 각 질문에 대한 완료 응답 1개를 집계했다. |
| Gemini | [직접 스트리밍 API](live.mjs), `gemini-3.5-flash-lite`, temperature 0, MINIMAL, 최대 출력 4,096토큰. Paseo 전체 지침 없이 IUI 지침과 도구 4개를 제공했다. |
| Codex | [CLI 0.178.0 app-server](codex.mjs), `gpt-6.1-sol`, medium. 임시 읽기 전용 스레드, 모델 대체 없음. 셸, 앱, 플러그인, 웹 검색을 끄고 IUI 도구 4개를 직접 등록했다. |
| 도구 | 모델의 IUI 도구 요청 수를 세고 문법 조회(`interactive_ui_catalog`)만 실행했다. 다른 도구를 요청하면 해당 문항은 실패로 처리한다. |
| 판정 | [저장 답변 재생](replay-live.mjs). 현재 OpenUI와 A2UI 엔진 양쪽에서 복구 없이 같은 화면 구성을 만드는지 검사했다. 파싱과 동작을 구분했다. |

## 모델이 보고한 토큰과 호출

| 모델과 조건 | 입력 토큰 | 이 중 캐시 | 출력 토큰 | 총 토큰 | 도구 요청 | UI 파싱 | 최소 동작 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Gemini [변경 전](gemini-verified.json) `baseline` | 16,186 | 미보고 | 1,805 | 17,991 | 1 | 6/10 | 5/12 |
| Gemini [최종](gemini-field.json) | 15,709 | 미보고 | 1,383 | 17,092 | 0 | 10/10 | 12/12 |
| Codex [변경 전](codex-baseline.json) | 180,568 | 79,211 | 3,249 | 183,817 | 5 | 9/10 | 10/12 |
| Codex [최종](codex-field.json) | 123,795 | 31,616 | 2,058 | 125,853 | 0 | 10/10 | 12/12 |

Gemini는 후속 요청까지 각 응답의 `usageMetadata.totalTokenCount`를 합산했다.
응답에 캐시 입력량 필드가 없어 캐시 사용 여부는 알 수 없다.
변경 전에는 표 문법을 조회했으나 해당 그룹이 없어 목록만 받았다.
[앞선 실험](VALIDATION.md)의 18,120토큰과 2회 호출은 별도 표본이다.
이번 비교에는 같은 변경 전 지침으로 다시 얻은 17,991토큰을 썼다.

Codex는 스레드별 마지막 `tokenUsage.total`을 합산했다.
도구 후속 문맥과 호스트 지침이 입력에 포함된다.
캐시 입력은 입력 토큰 안에 이미 들어 있다.
캐시를 제외한 입력만 보면 101,357에서 92,179토큰으로 9.1% 줄었다.
변경 전에는 비교와 카드에 각각 두 번, Diagram에 한 번 문법을 조회했다.
조회 결과 본문만 별도로 세면 Gemini 32토큰, Codex 5,740토큰이다(`o200k_base`).
이 수를 총 토큰에 더하지 않았다.
두 모델은 실행 환경과 토큰 계산법이 다르다.
총량을 모델 간 비용이나 청구액으로 비교할 수 없다.

### 무엇이 통과했나

- 설명 2문항은 비어 있지 않은 일반 답변인지 확인했다. 나머지 10문항은 UI 블록이 있어야 했다.
- 비교의 공통 행과 가격 차이, 두 입력을 바꾼 합계, 단계 수, 퀴즈 선택지별 피드백, 이미지 경로와 좌표, 체크리스트 원문을 확인했다.
- 카드의 여섯 입력과 전송 범위, 캐시 비용과 절감액, 표의 굵게 및 기울임 표기, 두 노드의 설명과 연결을 확인했다.
- 최종 답변은 `--verify`로 실제 지침 및 도구 정의의 해시와 12문항 일치 여부도 검사했다. 선택지 원문, 가격 단위, 퀴즈 힌트, 임의 완료 여부, 카드 여섯 값 편집 후 전달, 요청 수 조정, 검토에서 승인으로 향하는 방향도 통과했다.

변경 전 Gemini는 비교, 퀴즈, 이미지 주석, 카드 생성에 실패했다.
수량과 단가 중 하나만 편집할 수 있었고 체크리스트 문구를 바꿨으며 Diagram 대신 다른 구성을 냈다.
변경 전 Codex는 무료 배송 행을 생략하고 가격을 문자열로 넣었다.
또 캐시 비용에 필요한 슬라이더 대신 숫자 입력을 연결했다.

### 실제 웹 화면 재생

[브라우저 검사](browser.mjs)는 저장된 최종 답변을 격리된 Paseo 0.21.5와 Chromium 149.0.7827.55에서 재생했다.
새로 모델을 호출하지 않았다.
양쪽 모두 다음 결과를 확인했다.

| 조작 | 화면과 전달 결과 |
| --- | --- |
| 공통 행 숨기기, 기준 변경 | 무료 배송 행이 사라지고 가격 차이가 +3에서 −3으로 바뀌었다. |
| 수량 3 → 4, 단가 12 → 13 | 합계가 36 → 48 → 52로 바뀌었다. |
| 캐시 적중률 40% → 41% | 1,000건의 비용이 3,400원에서 3,360원으로 바뀌고 절감액은 1,640원이 됐다. |
| 390px 폭에서 여백과 그림자 변경 | 채팅 입력창에 여백 17px과 그림자 Strong을 포함한 여섯 설정만 버튼 제목 아래에 들어갔다. |

별도 [Compact 시나리오](../../plugin/tests/browser/live-preview.cjs)는 탭 전환 후 값 유지와 로컬 테스트 수신자에게 직접 보내는 경로를 확인한다.
[작업 패널 검사](../../plugin/tests/compact-transfer.test.ts)는 복사, 재시작, 버전별 수정 후의 값을 비교한다.
좁은 브라우저 화면은 Android 실기기 검증을 대신하지 않는다.

[추가 회귀 검사](../../plugin/tests/compact-bindings.test.ts)에서 단가 입력을 읽기 전용으로 바꾸면 합계가 초기값으로 돌아가고, 일부 교체한 패널이 교체 전 입력을 참조하는 오류가 드러났다.
현재는 교체 후 화면에서 입력을 찾고 편집기 없는 숫자도 최신 값으로 계산한다.
축약 선언을 펼칠 때 새로 만든 입력의 ID가 기존 네이티브 컴포넌트의 ID와 겹쳐도 그 컴포넌트를 덮어쓰지 않는다.
[전달 범위 검사](../../plugin/tests/compact-controls.test.ts)는 사용자가 선택한 문자열이 다른 입력의 ID로 해석되지 않는지 확인한다.
[패널 갱신 검사](../../plugin/tests/pane-isolation.test.ts)는 편집기를 제거하거나 패널을 다시 열어도 사용자의 선택값이 다른 입력의 전송 여부를 결정하지 못하는지 확인한다.

### 같은 패널을 반복 갱신할 때의 읽기 비용

네이티브 A2UI 패널에서 `root=CardPreview("Layout","Example","Send")`를 반복 적용했다.
아래 수치는 [측정 코드](control-cost.mjs)가 지정한 시점에 패널 전체를 한 번 읽을 때의 `interactive_ui_read` 응답 본문 길이다.
응답을 JSON으로 직렬화한 뒤 `o200k_base`로 토큰 수를 셌다.
모델 사용량이나 누적 토큰 수가 아니다.

| 갱신 횟수 | 수정 전, 토큰 | 수정 후, 토큰 |
| ---: | ---: | ---: |
| 1 | 674 | 674 |
| 10 | 1,202 | 674 |
| 50 | 3,632 | 674 |
| 100 | 6,842 | 674 |
| 117 | 7,988 | 674 |
| 125 | 118회째 저장 한도 초과 | 674 |

수정 후에는 같은 카드를 125회 교체해도 현재 설정 여섯 개만 남았다.
갱신할 때 읽기 도구를 추가로 호출하지 않는다.

## 고정 입력과 선언 길이

[세션 측정](session_cost.py)은 tiktoken 0.11.0의 `o200k_base`로 직렬화한 문자를 센다.
도구 4개의 JSON 배열에는 설명이 포함된다.
호스트나 모델의 실제 사용량과는 별도다.

| 기본 세션, 토큰 | 변경 전 | 최종 | 차이 |
| --- | ---: | ---: | ---: |
| 채팅 전용 지침 | 662 | 722 | +60 |
| 패널 사용 지침 | 689 | 767 | +78 |
| 도구 4개 | 398 | 394 | −4 |
| 패널 지침과 도구 합계 | 1,087 | 1,161 | +74 |

[같은 동작의 선언 쌍](control-cost.mjs)은 사람이 작성했다.
긴 쪽도 짧은 ID를 사용했고 코드 블록 표시는 제외했다.
두 엔진에서 초기 화면, 값 변경 후 계산과 전달 내용, 저장한 선언을 다시 열었을 때의 결과가 같은지 검사했다.

| 사례 | 처음 작성한 소스, 토큰 | 편집 후 읽은 소스, 토큰 |
| --- | ---: | ---: |
| 수량과 단가 | 51 → 12 | 53 → 12 |
| 캐시 비용 | 63 → 19 | 65 → 19 |
| 웹 카드와 전송 | 181 → 13 | 187 → 26 |
| 합계 | 295 → 44 | 305 → 57 |

세 선언을 합치면 처음 작성하는 소스는 85.1% 짧아졌다.
그러나 도구 조회 없이 패널 지침을 매번 한 번 더하고 각 사례를 하나씩만 생성한다고 가정하면, 수량과 단가는 35토큰, 캐시 비용은 30토큰 늘고 웹 카드는 94토큰 줄어든다.
따라서 지침 길이, 생성 길이, 실제 후속 호출을 함께 봐야 한다.

## 해석의 한계

같은 12문항으로 문법과 지침을 조정했다.
별도 평가 세트나 무작위 반복 실험은 아니다.
[초기 Codex 후보](codex-compact.json)는 5회 조회와 184,568토큰을 기록해 오히려 총량이 늘었다.
[Gemini 교차 실행](gemini-verified.json)의 `compact`는 직전 후보로, 최소 동작 11/12였다.
체크리스트 문구를 바꾸고 비교의 ‘확장형’을 ‘拡張型’으로 바꿨다.
최종 지침은 `Todo`의 `text`를 `verbatimText`로 바꿔 3토큰을 더 썼다.
먼저 Gemini의 두 문항을 확인한 뒤 같은 지침으로 나머지를 실행했다.
최종 수치는 저장된 대조군과 비교했으므로 차이를 특정 문구 하나의 효과로 볼 수 없다.
최종 두 기록의 지침 본문과 도구 정의 해시는 현재 세션 훅과 일치한다.
기존 Codex 대조군은 지침 본문만 저장했고 Gemini 교차 실행의 해시는 당시 후보에만 해당한다.
따라서 과거 대조군에 주입한 전체 도구 정의의 일치 여부는 해시로 재확인할 수 없다.
새 교차 실행은 두 조건의 해시를 따로 저장한다.

서비스 일시 장애로 끝나지 않은 요청은 재시도했고 완료 응답만 집계했다.
실패한 답변을 고치기 위한 자동 재호출은 없었다.
수치는 전체 개발 실험의 누적 사용량이 아니다.
검사는 설명의 교육 효과나 이미지 내용을 판단하지 않는다.
예를 들어 Gemini의 계산기 제목은 한국어 대신 ‘Total’이었다.

## 재현

저장소 루트에서 실행한다.
아래 명령은 모델을 호출하지 않는다.
브라우저 재생에는 [Paseo와 Chromium](../../plugin/tests/README.md)이 필요하다.
이 보고서의 `--verify`는 [지침 변경 전](SYNTAX.md) 커밋 `8bff364`에서 실행한다.
현재 코드에서 저장 답변의 동작만 재생할 때는 `--verify`를 빼면 된다.

~~~sh
python benchmark/answer-routing/session_cost.py
python benchmark/answer-routing/summary.py gemini-verified.json gemini-field.json codex-baseline.json codex-field.json
node --experimental-transform-types benchmark/answer-routing/replay-live.mjs gemini-verified.json
node --experimental-transform-types benchmark/answer-routing/replay-live.mjs codex-baseline.json
node --experimental-transform-types benchmark/answer-routing/replay-live.mjs gemini-field.json --verify
node --experimental-transform-types benchmark/answer-routing/replay-live.mjs codex-field.json --verify
node --experimental-transform-types benchmark/answer-routing/browser.mjs codex-field.json gemini-field.json
~~~

새 측정은 모델을 호출한다.
실행마다 `IUI_RESULTS`에 이 폴더에 없는 새 JSON 파일명을 지정한다.
일부 문항만 실행할 때는 `IUI_CASES`에 쉼표로 구분한 문항 번호를 지정한다.

- Gemini: `GEMINI_API_KEY`를 설정하고 `node --experimental-transform-types benchmark/answer-routing/live.mjs --paired`로 대조군과 현재 지침을 번갈아 실행한다. 현재 지침만 실행하려면 `--paired` 대신 `--compact`를 쓴다. 같은 조건의 중단된 실행은 `--resume`으로 이어간다.
- Codex: 로그인된 CLI에서 `node --experimental-transform-types benchmark/answer-routing/codex.mjs --baseline`과 `node --experimental-transform-types benchmark/answer-routing/codex.mjs`를 서로 다른 파일명으로 실행한다. 같은 조건과 파일명으로 재실행하면 완료 문항을 건너뛴다.
