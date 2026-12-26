# Interactive UI installation benchmark

**Environment:** Windows, Paseo 0.22.4, Codex CLI 0.179.0, Node 22.17.1, Interactive UI 0.6.0<br>
**Model:** GPT-6.1 Terra / medium / auto-review<br>
**Measurement:** December 24, 2026, five paired runs per scenario, medians per session. Code review includes all three turns. Estimates use fixed token rates and observed cache hits, not actual billing.

| Scenario | Installed response | Condition | Time (s) | Total tokens | Estimated API cost (USD) |
|---|---|---|---:|---:|---:|
| Plain question | Text | Before | 5.424 | 12,407 | 0.00275180 |
|  |  | After | 4.887 | 13,392 | 0.00118320 |
|  |  | Change | -9.898% | +7.939% | -57.003% |
| Cost comparison | Seat calculator | Before | 6.335 | 12,541 | 0.00294180 |
|  |  | After | 7.162 | 13,581 | 0.00217320 |
|  |  | Change | +13.050% | +8.293% | -26.127% |
| Log analysis | p95 threshold slider | Before | 27.893 | 48,673 | 0.01338010 |
|  |  | After | 29.468 | 53,889 | 0.01596335 |
|  |  | Change | +5.646% | +10.716% | +19.307% |
| Code review and rollout | Choice and checklist | Before | 48.599 | 111,189 | 0.03137335 |
|  |  | After | 53.713 | 160,004 | 0.02987030 |
|  |  | Change | +10.522% | +43.903% | -4.791% |

In the installed sessions, the seat calculator passed 15/15 checks and the log threshold slider passed 85/85. Three of five cost replies included a chart. All five code reviews offered selectable alternatives. Four checklists updated; one pane read was blocked by automatic approval review. Two updates also reworded an existing step. The table includes incomplete outcomes.

## Scope

The [protocol](../../PROTOCOL.md) compares an isolated Paseo instance without the plugin with a separate instance running only the frozen workspace plugin. This is not a comparison of JavaScript engines. Timing ran from 23:41:56 to 23:57:26 KST on December 24, 2026. Browser checks followed measurement. All nine [input files](../paseo-tokens-20261221/runs.json) matched their hashes before and after. Session instructions matched the assigned arm in all 40 sessions. All 60 turns settled idle. No answers were regenerated.

[Sample data](runs.json) includes the snapshot hashes, quartiles, per-turn token totals, cache use and installed-arm observations. The 114 Terra calls matched the corresponding token counts; reviewer calls are excluded. Fixed cost per million tokens: $1 uncached input, $0.05 cached input and $5 output. The two arms used different amounts of cached input. Five runs describe this sample, not a guaranteed speed or cost change.

| Sum across 20 sessions per arm | Seconds | Total tokens | Cached input | Estimated USD |
|---|---:|---:|---:|---:|
| Before | 450.122 | 1,044,891 | 890,298 | 0.25650390 |
| After | 480.198 | 1,173,713 | 1,025,275 | 0.26030575 |

The largest median token increase was in code review. In repeats 1, 2 and 4, the installed final turn used three Terra calls including pane lookup, versus one in all five control sessions. Repeats 3 and 5 used one installed call for that turn. The median of the five final-turn token totals was 69,876 after versus 29,344 before.

## Browser checks

Chromium opened all 20 original installed conversations in Paseo Web. No console errors, uncaught page errors or missing interactive surfaces were observed. Browser verification did not change measured model usage. Temporary daemons stopped, both test credentials were removed, and both ports were released.

- **Plain:** All five replies used three sentences, covered 401 and 403 with examples, and added no UI.
- **Cost:** Four replies gave all four quarterly amounts; three included a chart. The 75, 0 and 7 seat checks used each response's own baseline. Seven seats added $2,016 per year and 75 added $21,600 in all five cases.
- **Logs:** All five identified pool exhaustion and the timeout spike. The six endpoint p95 values were 140, 220, 410, 630, 1200 and 1450 ms. The displayed count matched strict exceedance at the initial setting, seven drag positions, release, Home, End, and 630, 1200 and 1450 ms plus one slider step below each. See the observed values and counts in the sample data.
- **Code:** Each cited source files and allowed selection among three alternatives. All five checklists opened. In repeat 1, automatic review rejected the pane read under the fixture's external-app restriction; no second version was stored. For repeats 2–5, the current, undone and redone checklists matched stored text and completion flags. Only the TTL guard was marked done, and the p95 load check preceded activation. All original IDs retained their relative order. Repeats 2 and 4 inserted a separate activation step as well as the p95 check; repeats 3 and 5 reworded an existing rollout step. None performed exactly one insertion while also leaving every other label unchanged.
