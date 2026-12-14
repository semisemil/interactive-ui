# OpenUI vs A2UI 1.0 · Paseo · 2026-12-14

## Follow-up: compact model syntax → A2UI runtime

After the original comparison below, we switched the A2UI backend to the same compact authoring instructions and catalog as OpenUI. [Separate recheck data](compact-recheck.json) includes three new launch sessions and one inline smoke test, not a rerun of all 18 sessions.

| Launch trial | Seconds | Input (cached) | Output | Model calls | Final revision |
|---|---:|---:|---:|---:|---:|
| 1 | 29.976 | 85,497 (65,024) | 346 | 5 | 3 |
| 2 | 13.878 | 47,656 (37,504) | 301 | 3 | 3 |
| 3 | 12.455 | 47,631 (37,504) | 267 | 3 | 3 |

All three saved a compiled A2UI 1.0 surface and both edits. Median output fell from 504 to 301 tokens; median request-to-idle time was 13.878 s. Trial 1 included catalog and read calls. The original 504-token attempts did not finish the edits, so this is not a matched time-to-success comparison. The new inline reply used 130 output tokens. In the Paseo web client we clicked the quantity control from 1 to 7 and observed 2,016.

## Original comparison: direct JSON authoring

**OpenUI completed all three launch plans. A2UI created all three but saved neither edit in any trial.** Both delivered working cost comparisons. These results describe this plugin and its prompts, not a general limitation of A2UI.

## Medians of three fresh sessions

| Prompt | Protocol | Seconds | Input (cached) | Output | Est. USD | Verified outcome |
|---|---|---:|---:|---:|---:|---|
| HTTP 401 vs 403 | OpenUI | 5.527 | 15,216 (7,552) | 67 | 0.0167332 | 3/3 correct; one Text wrapper |
| HTTP 401 vs 403 | A2UI | 5.906 | 15,654 (6,016) | 67 | 0.0206076 | 3/3 plain text |
| Cloud spend and seat calculator | OpenUI | 6.471 | 15,691 (6,016) | 127 | 0.0212216 | 3/3 chart and calculator |
| Cloud spend and seat calculator | A2UI | 9.235 | 15,684 (6,016) | 238 | 0.0218576 | 3/3 chart and calculator |
| Launch plan + two edits | OpenUI | 13.497 | 49,503 (38,144) | 290 | 0.0269524 | 3/3 revision 3 |
| Launch plan + two edits | A2UI | 17.610 | 47,924 (39,296) | 504 | 0.0261736 | 0/3 revision 3; all stayed at 1 |

The A2UI launch figures measure **attempts**, not cost or time to a successful result. Compared with OpenUI, the cost comparison took 42.7% longer and generated 87.4% more output tokens. Launch attempts took 30.5% longer with 73.8% more output tokens. Cache hits and host-supplied context varied; these small samples do not isolate a causal protocol effect.

## Checks

- Six charts contained 1,200 / 1,450 / 1,380 / 1,820. Changing quantity to seven in each actual plugin model produced 2,016 per year (24 × 12 × 7).
- OpenUI preserved the original IDs and unaffected rows while completing the load test, moving beta to December 18, renaming the billing task and adding the rollback task.
- In all three A2UI replies, the model created milestones as arrays. The plugin normalized those rows into objects. The second message addressed the date as `/milestones/1/2`, which the plugin rejected as an unknown property. The load-test change in the same transaction was not saved. The next message assumed revision 2 and conflicted with revision 1.
- **Offline diagnostic only:** changing just the date path to `/milestones/1/date` allowed the first edit in all three replays. Two then accepted the original final edit. Trial 1 also tried to append at `/tasks/4`, which the current index validator rejects. Replays are excluded from the table. No plugin changes or retries were mixed into the comparison.

## Completed-tab display

| Protocol | Samples | DOM median | Two-frame median | Two-frame p95 |
|---|---:|---:|---:|---:|
| OpenUI | 18 | 121 ms | 157.45 ms | 216.1 ms |
| A2UI | 18 | 120 ms | 165 ms | 200.7 ms |

Paseo 0.21.1 web bundle in headless Chromium, 1360 × 900 dark en-US, connected to the benchmark daemon. Each of the six completed cost tabs was warmed once, then opened six times in alternating forward/reverse order, returning to a 401 answer before each switch. Timed from click to selected tab with “Estimated total” visible and the 401 prompt gone, then two animation frames. This is a display proxy, not model latency or native Electron timing. The original harness formats the OpenUI median as 157.4 ms; 157.45 is the midpoint of the two central recorded samples.

## Method and evidence

Same [prompts and pricing basis](../paseo-tokens-20261214/README.md) as the installation benchmark. Windows, Paseo 0.21.1, Codex CLI 0.177.3, gpt-6.2-sol low, auto-review. One isolated test daemon and external workspace, Chat UI + panels, alternating protocol labels. Both arms used the same local plugin build with A2UI 1.0 support. Each run used a new session. All 30 turns used one model call each and no tools. Compared native token usage records with final thread totals. CLI request to idle includes CLI overhead. Sum turns first, then take each metric's median independently. USD per session = (2 × uncached input + 0.1 × cached input + 10 × output) / 1,000,000. Cached input and reasoning are included in input and output respectively. Estimates, not actual charges.

- [Prompts, replies, per-turn usage, errors and persisted states](runs.json)
- [Tab timing samples](render.json)
- [Offline checks](verify.mjs): from the repository root run `node --experimental-transform-types benchmark/results/paseo-protocols-20261214/verify.mjs` with plugin dependencies installed. Replay checks reflect the measured build; changing the adapter may change their outcomes.

## Compact pane storage

Run `node --experimental-transform-types benchmark/results/paseo-protocols-20261214/storage.mjs` from the repo root. Serialized program fields only (not the whole book): compiled snapshot vs. source plus live state and compiler descriptor. The 17 gallery samples went from 25,172 to 10,302 bytes; three recorded launch panes from 4,204 to 3,033 bytes. Local median of 30-iteration per-sample means for restoring and projecting was 0.48 ms and 0.72 ms respectively (already compiled: 0.12 ms and 0.24 ms). This measures CPU work, not disk, model latency or paint.
