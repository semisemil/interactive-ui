# Current-install measurement — validation failed

2026-12-24; Paseo 0.22.4; Interactive UI 0.6.0; GPT-6.1 Terra / medium / auto-review.

This report describes the frozen snapshot identified by the source hashes in runs.json, not any subsequent fixes. The prescribed 40 sessions / 60 turns completed. Every Terra call was reconciled against token_count; reviewer calls were excluded. The original 20 installed-arm conversations were opened in the real web host. No answers were regenerated.

**These timings measure the observed outputs, including failures. They do not establish a successful four-scenario feature comparison.**

| Scenario | Before median (s) | After median (s) | Before tokens | After tokens | Before estimated USD | After estimated USD |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| plain | 4.592 | 4.330 | 12,407 | 13,291 | $0.00130600 | $0.00120880 |
| inline | 6.498 | 7.012 | 12,550 | 13,473 | $0.00183100 | $0.00206380 |
| logs | 29.369 | 28.006 | 64,974 | 60,621 | $0.01636650 | $0.01452895 |
| code | 45.818 | 43.245 | 111,046 | 114,502 | $0.03113505 | $0.02973005 |

## Observed outcomes

- Plain text: 5/5 without unnecessary UI.
- Cost calculators: 15/15 displayed seat values matched keyboard input (75, 0, 7). Seven additional seats increased annual cost by $2,016. Four runs used the Q4 baseline; one explicitly used the four-quarter average.
- Logs: 5/5 blocks failed display. Generated tables omitted required `title`; production compilation reproduced the same validation failure. None of the required 85 threshold observations could be exercised.
- Code alternatives: 0/5 selectable; all were static tables.
- Panes: 5/5 had two saved versions; current panes were opened. Only the TTL guard was completed and unrelated rows were retained. All five generated operations explicitly requested append (`+`), placing the p95 item after rollout. Its label states the prerequisite, but the ordered checklist does not place it before activation; this is not evidence of a renderer ignoring an insertion request. Prior pane versions were checked in storage, not displayed.
- No uncaught browser page errors. Both isolated daemons stopped, authentication copies removed, and both loopback ports released. Post-browser token reconciliation found no additional Terra calls.
- Android remained explicitly deferred.

## Evidence and interpretation

### Post-fix replay, not a new generation benchmark

After the rendering fix, the same five log responses were replayed unchanged in actual Paseo. All **85/85 threshold checks passed**, including drag, release, keyboard endpoints and exact boundaries; the replay receipt (`generated-logs-checks.json`) records no factual mismatches or failures. This verifies the repaired handling of those existing responses, not newly generated answers or new latency/token measurements. The original snapshot's failures and measurements above remain unchanged.

Choice and checklist-ordering guidance was also improved, but those answers were not regenerated. No post-change generation success is claimed.

[Compact measurements, quartiles and quality counts](runs.json). Exact generated outputs, original rollouts, pane snapshots and screenshots are retained in the private local campaign evidence directory, not copied into this public report. It contains no remaining authentication copies.

USD uses the protocol’s fixed comparison rates: uncached input $1, cached input $0.05, output $5 per million tokens. It is an estimate, not an invoice. Cache was not manipulated. [Protocol](../../PROTOCOL.md).
