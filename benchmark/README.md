# A2UI Express / OpenUI Lang 기술 선정 벤치마크

## 실행

Node 22 이상, npm, `GEMINI_API_KEY`가 필요하다. API 키는 환경 변수에서 읽으며 결과에 기록하지 않는다.
`gemini-3.5-flash-lite`를 사용한다. 선택 시 모델과 설정을 변경하면 두 후보의 모든 세션을 같은 조건으로 다시 실행해야 한다.

```powershell
npm --prefix benchmark ci --ignore-scripts --no-audit --no-fund
node --test --experimental-test-isolation=none benchmark/adapters.test.mjs benchmark/profile.test.mjs benchmark/strict.test.mjs
node benchmark/run.mjs --trials=3 --formats=express,openui,direct --tag=protocol-new
node benchmark/replay.mjs benchmark/results/protocol-new/result.json
```

- `--tag`는 실행별 원본 결과 디렉터리다. 이전 결과를 덮어쓰지 않도록 새 태그를 사용한다.
- `--fromTrial`, `--trials`, `--workload`, `--formats`로 선택한 실험을 복구할 수 있다.
- `BENCHMARK_MIN_INTERVAL_MS` 기본값은 4,500ms다. 실제 모델 응답 지연에는 호출 전 대기를 제외하며 turn 완료 시간에는 포함한다.
- `node benchmark/baselines.mjs --dry-run`은 설치된 GenUI 0.3.3 코어 및 텍스트 사실 검증을 확인한다. `GENUI_PLUGIN_DIR`로 원본 설치 경로를 지정할 수 있다.
- `node benchmark/baselines.mjs --trials=3 --tag=baseline-new`는 일반 텍스트 및 설치된 GenUI의 전체 다시 그리기 기준선을 실행한다.
- `node benchmark/stream.mjs --tag=stream-new`는 실제 SSE 수신에서 첫 텍스트 청크와 완전한 요구를 만족하는 첫 UI 검증 시간을 비교한다. 새 태그 및 반복 수로 재실행할 수 있다.
- `node benchmark/summarize.mjs`는 이번 고정 실행 태그들의 원본 결과로부터 `results/selection-summary.json`을 갱신한다.

## 검증 범위

양쪽 공식 SDK 파서와 상태 계층을 사용하며 공통 의미 컴포넌트(Todo, Plan, Chart, Comparison, ChoiceForm, Calculator, Column)로 동일한 기대값을 확인한다.
이 벤치마크는 생성 언어 및 상태 갱신의 기술 선정용이다. 제품의 Paseo 네이티브 렌더러, 영속 저장, revision 동시성 및 모든 프리셋 검증은 이 코드가 구현하지 않는다.

실제 결과와 기술 선정 근거는 [REPORT.md](REPORT.md)에 있다.


## Paseo 토큰 사용량

[2026-12-14 측정 결과](results/paseo-tokens-20261214/README.md)는 Interactive UI 설치 전후의 응답 시간, 토큰 사용량, API 환산 비용을 다룬다.
[18개 세션의 측정 데이터](results/paseo-tokens-20261214/runs.json)에는 질문, 턴별 응답과 토큰 수, 세션별 환산 비용이 있다.

## Compact OpenUI

[Compact OpenUI comparison](results/compact-ui/README.md) measures session instructions separately from generated chat and pane code, with recorded responses for offline replay.

## Scoped surface reads

After installing the plugin dependencies, run "node --experimental-transform-types benchmark/scoped-read.mjs [output.json]" with GEMINI_API_KEY. This counts synthetic full and scoped tool argument/response JSON with the provider's countTokens API. It is not an end-to-end session token measurement. See results/scoped-read/summary.json (original), compact-summary.json (intermediate split JSON), and final-summary.json (current source-only snapshot).

Run node --experimental-transform-types benchmark/read-session.mjs [output.json] for actual Gemini tool-calling sessions using a synthetic repository with normal and concurrent-user-edit scenarios. BENCHMARK_TRIALS controls repetitions. session-summary.json retains the initial failed split-JSON experiment and quota errors; session-final.json measures the source-only design. These are controlled provider sessions, not Paseo host billing.
