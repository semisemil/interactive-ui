# Log analysis: prompt comparison

On 2026-12-22 we ran five rounds of three fresh Paseo 0.22.1 sessions on Windows. Each round launched the three conditions concurrently on separate loopback daemons with separate Codex homes. All used Codex 0.179.0, GPT-6.1 Terra, medium reasoning, auto-review and the same [nine-file workspace](../paseo-tokens-20261221/runs.json) (`fixture.files`). We verified the file hashes and checked each condition against the recorded developer messages. No sessions were resubmitted.

| Condition in [runs.json](runs.json) | Completed | First request for all worker rows | First request for all CSV rows | Median total tokens | Median estimated USD |
| --- | ---: | ---: | ---: | ---: | ---: |
| before: no plugin | 5/5 | 0/5 | 0/5 | 46,100 | $0.01332535 |
| full: 852-token draft | 4/5 | 5/5 | 4/5 | 72,917.5 | $0.022993125 |
| local: 858-token revision | 5/5 | 0/5 | 0/5 | 48,634 | $0.01313510 |

The two installed variants used Interactive UI 0.5.0 in panels mode with the same tools. Only the second prompt paragraph changed: it adds guidance on local aggregates and shortens the syntax explanation. The 852-token draft is **not** the 745-token build from the [earlier four-scenario benchmark](../paseo-tokens-20261221/README.md). This test does not isolate the effect of one sentence.

First requests count unrestricted PowerShell output requests in the first native tool call, not rows delivered after truncation. The draft's first session exceeded the 150-second CLI wait limit while waiting on shell work. It overlapped later rounds and was stopped. Its first request and recorded partial usage ($0.02778665) are retained, but it has no final answer and is excluded from completed-session medians. We do not compare latency under concurrency.

Compared with no plugin, the revision used 5.50% more median tokens and cost 1.43% less at the median. Across all five runs the estimated cost was $0.06733945 before and $0.06701665 after (−0.48%). Cache reuse affects these estimates. We sum each Terra session's input and output across calls, counting cached input once. The earlier benchmark's rates per million tokens are $1 uncached input, $0.05 cached input and $5 output. Guardian reviews are excluded. These are estimates, not charges.

For each installed answer we passed the original openui-lang block through `projectInline`, edited the slider and resolved the metric with `linkedDisplay`. Expected counts use strict p95 > threshold for endpoint values 140, 220, 410, 630, 1200 and 1450 ms. All 36 draft and 45 revision checks passed. These are engine checks, not browser or human tests.

The [data](runs.json) contains the question, both prompt texts, per-call usage, native command inputs, answers and checks as [threshold in ms, expected count, observed metric values]. Local workspace paths are abbreviated. Times are UTC.
