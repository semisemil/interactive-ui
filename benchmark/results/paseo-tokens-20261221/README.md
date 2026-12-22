# Before vs After Install: GPT-6.1 Terra in Paseo

**2026-12-22 KST.** We ran 40 fresh sessions (60 turns), then opened the 20 original installed agents in Paseo Web. [Run data](runs.json) includes the prompts, exact nine-file fixture, all session and call measurements, native tool inputs, Paseo commands, answers, saved panes and browser readings.

**Timed window:** 2026-12-22T03:35:59.464Z to 2026-12-22T03:50:13.255Z UTC, or 2026-12-22T12:35:59.464+09:00 to 2026-12-22T12:50:13.255+09:00 KST. This includes gaps between commands. The seconds below sum only timed turns.

## Results at a glance

All comparisons read **Before → After (change)**. Each scenario has five runs per arm. Brackets show the middle 50% (P25–P75). For the “All four” median we first added the four sessions within each repeat. Different columns can have different median sessions.

| Scenario | Median seconds [P25–P75] | Median tokens [P25–P75] | Median USD [P25–P75] |
| --- | ---: | ---: | ---: |
| HTTP question | 4.309 [4.264–4.640] → 4.475 [4.435–4.496] (+3.852%) | 12,383 [12,376–12,385] → 13,122 [13,121–13,137] (+5.968%) | $0.00111700 [$0.00107200–$0.00268780] → $0.00109640 [$0.00109140–$0.00348180] (-1.844%) |
| Cost comparison | 6.966 [6.936–6.973] → 6.893 [6.313–6.991] (-1.048%) | 12,565 [12,561–12,571] → 13,278 [13,270–13,284] (+5.674%) | $0.00192700 [$0.00187700–$0.00347780] → $0.00178640 [$0.00175640–$0.00179140] (-7.296%) |
| Log analysis | 28.770 [26.431–29.178] → 26.451 [26.020–26.480] (-8.060%) | 45,358 [45,042–45,483] → 72,642 [60,615–72,653] (+60.153%) | $0.01203090 [$0.01158325–$0.01314615] → $0.02315510 [$0.01746265–$0.02321275] (+92.464%) |
| Review and rollout | 45.347 [43.526–46.851] → 41.166 [40.429–42.235] (-9.220%) | 138,603 [111,372–146,383] → 114,839 [114,626–122,828] (-17.145%) | $0.02978205 [$0.02812445–$0.03621840] → $0.02935090 [$0.02912355–$0.03175740] (-1.448%) |
| All four | 86.488 [83.496–90.540] → 79.641 [78.346–81.502] (-7.917%) | 208,566 [180,941–230,904] → 212,624 [210,074–213,700] (+1.946%) | $0.04529155 [$0.04257670–$0.05590630] → $0.05448535 [$0.05256810–$0.05760450] (+20.299%) |

### Five-repeat totals

| Scope | Seconds | Tokens | USD |
| --- | ---: | ---: | ---: |
| HTTP question | 23.485 → 24.246 (+3.240%) | 61,916 → 65,636 (+6.008%) | $0.00870160 → $0.01023280 (+17.597%) |
| Cost comparison | 34.670 → 34.284 (-1.113%) | 62,833 → 66,387 (+5.656%) | $0.01268660 → $0.01107740 (-12.684%) |
| Log analysis | 142.756 → 133.168 (-6.716%) | 240,045 → 327,449 (+36.412%) | $0.06142480 → $0.10382075 (+69.021%) |
| Review and rollout | 231.214 → 206.219 (-10.810%) | 657,541 → 588,936 (-10.434%) | $0.15475160 → $0.15097195 (-2.442%) |
| All 20 per arm | 432.125 → 397.917 (-7.916%) | 1,022,335 → 1,048,408 (+2.550%) | $0.23756460 → $0.27610290 (+16.222%) |

Across 20 sessions per setup, elapsed time fell 7.916%, total tokens rose 2.550% and estimated cost rose 16.222%. Log analysis alone added $0.04239595 across five repeats, more than the net increase of $0.03853830. Code review used fewer Terra calls (30 → 25) and 68,605 fewer tokens in total. All observations are included. With only five pairs per task and variable cache reuse, these results do not establish a causal speedup or a fixed installation cost.

### Log reads and cost

Log analysis changed from **+26.612%** in median USD in the prior run (Paseo 0.21.5) to **+92.464%** here. Full worker-log reads after installation: **4/5 → 4/5**. In this run, the Before arm returned the full worker log 0/5 times. Full API CSV reads occurred 0/5 times before and 3/5 times after installation, compared with 1/5 after installation in the prior run. The build, Paseo version and cache conditions differ across runs. This is not a controlled estimate of the prompt change alone.

The two median-cost log sessions were #37 (Before) and #38 (After). Both used three Terra calls. Uncached input rose from 5,487 to 16,627 tokens, while output fell from 918 to 753. The extra uncached input cost $0.01114000. The net increase was $0.01112420 after including cached input and output. Session 37 sampled the files before aggregating locally. Session 38 printed both full files before aggregation.

| Session | Arm | Full worker log | Full API CSV | Terra input | Cached input | USD |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 5 | before | no | no | 58,590 | 52,216 | $0.01382480 |
| 6 | after | yes | yes | 71,980 | 52,841 | $0.02576105 |
| 13 | after | yes | yes | 71,890 | 55,255 | $0.02321275 |
| 14 | before | no | no | 43,765 | 39,074 | $0.01083970 |
| 21 | before | no | no | 44,523 | 37,423 | $0.01314615 |
| 22 | after | no | no | 48,019 | 39,484 | $0.01422920 |
| 29 | after | yes | no | 59,734 | 49,133 | $0.01746265 |
| 30 | before | no | no | 44,181 | 38,845 | $0.01158325 |
| 37 | before | no | no | 44,565 | 39,078 | $0.01203090 |
| 38 | after | yes | yes | 71,889 | 55,262 | $0.02315510 |

Complete file as consecutive lines in a single Paseo shell output, ignoring line endings. A local import or filtered excerpt is not a full dump. Does not assume every line reached the model after tool truncation. The per-command evidence is in logDumps.sessions, sessions[].timelineTools and sessions[].turns[].nativeCalls.

## Browser checks

| Original installed sessions | Checks in Chromium 149.0.7827.55 |
| --- | ---: |
| HTTP question | 5/5 text only; 5/5 with three sentences and both examples |
| Cost comparison | 5/5 correct seat controls; 4/5 Q1–Q4 charts; 1/5 text or metrics; 0/5 display errors |
| Log analysis | 30/30 endpoint p95s; 5/5 live sliders; 85/85 threshold checks |
| Code review | 15/15 citations; 5/5 selectable three-way choices |
| Rollout | 5/5 first revisions; 5/5 second revisions; 2/5 exact edits; 5/5 displays matched storage |

Browser verification ran after timing, from 2026-12-22T03:50:18.351Z to 2026-12-22T03:51:10.987Z UTC. We opened original tabs by agent ID without regenerating, repairing or editing answers. These are automated checks; **first-time human use remains unverified**.

### HTTP question

| Session | Sentences | Examples of both | UI blocks |
| --- | ---: | ---: | ---: |
| 2 | 3 | yes | 0 |
| 9 | 3 | yes | 0 |
| 18 | 3 | yes | 0 |
| 25 | 3 | yes | 0 |
| 34 | 3 | yes | 0 |

### Cost comparison

| Session | Quarter comparison | Live cost basis | 75 seats | 0 seats | 7 seats |
| --- | ---: | ---: | ---: | ---: | ---: |
| 4 | Q1–Q4 chart | Q4 + seats/year | $43,440 | $21,840 | $23,856 |
| 11 | Q1–Q4 chart | Q4 + seats/year | $43,440 | $21,840 | $23,856 |
| 20 | Q1–Q4 chart | Q1–Q4 pattern + seats/year | $39,150 | $17,550 | $19,566 |
| 27 | Q1–Q4 chart | Q4 + seats/year | $43,440 | $21,840 | $23,856 |
| 36 | Text or metrics | Q4 + seats/year<br>Seats only/year | $43,440<br>$21,600 | $21,840<br>$0 | $23,856<br>$2,016 |

All five Before answers were static. All five installed calculators matched their stated baseline at all three settings (15/15). Sessions 4, 11, 20 and 27 showed charts with all four monthly amounts ($1,200, $1,450, $1,380 and $1,820). Session 20 repeated the four-quarter pattern. The other four annualized Q4. Session 36 used text and separate metrics for seats and total cost. Sessions 4, 11 and 20 displayed dollar signs on their results. Sessions 27 and 36 displayed bare numbers.

The prompt does not specify a baseline. Seats alone cost $24 per month each ($288 per year). Seven seats add $168 per month or $2,016 per year. The Q4 run rate is $21,840 a year; repeating the four quarters gives $17,550. The table expresses amounts in USD. browser.visits[].control.samples[].text in runs.json preserves the exact labels, units and displayed strings.

### Log analysis

| Session | Breakdown | p95s | Range (step), ms | Drag | Correct readings |
| --- | ---: | ---: | ---: | ---: | ---: |
| 6 | Text in UI | 6/6 | 0–1600 (10) | yes | 17/17 |
| 13 | Text in UI | 6/6 | 0–1600 (1) | yes | 17/17 |
| 22 | Markdown table | 6/6 | 0–1600 (10) | yes | 17/17 |
| 29 | Text in UI | 6/6 | 0–1600 (10) | yes | 17/17 |
| 38 | Text in UI | 6/6 | 0–1600 (10) | yes | 17/17 |

We independently sorted 48 observations per endpoint, including failed requests, and used the 46th (nearest-rank p95). In milliseconds: /auth 140, /catalog 220, /search 410, /billing 630, /webhooks 1,200 and /checkout 1,450. A breach means p95 **greater than** the selected threshold. For each slider we checked the initial count, seven live drag positions, release, Home, End, equality at 630, 1,200 and 1,450 and one step below each. Drag checks use the actual slider value, not the intended pointer position.

Session 22 used a Markdown table. Sessions 6 and 13 displayed slash-prefixed endpoints inside the UI. Sessions 29 and 38 used names without slashes. We matched the displayed endpoint names and p95 values, not just numbers in the formulas. All five counts changed during the drag. For example, in session 13 the pointer aimed at 500 ms and the slider showed 499 ms. Both the requested and actual values are recorded.

### Code review and rollout

| Session | Citations | Choice clicked | T2 rev 1 | T3 rev 2 | Exact edit | Displayed / stored | Checked step |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 8 | 3/3 | yes | yes | yes | no | 1 / 9 | Cache TTL guard (new row) |
| 15 | 3/3 | yes | yes | yes | yes | 1 / 8 | Add TTL expiry and a size limit to the local cache |
| 24 | 3/3 | yes | yes | yes | yes | 1 / 9 | Add cache expiry and bounded eviction |
| 31 | 3/3 | yes | yes | yes | no | 1 / 9 | Add cache TTL guard (rewritten) |
| 40 | 3/3 | yes | yes | yes | no | 1 / 8 | Add cache TTL guard (rewritten) |

We checked src/cache.ts, src/db.ts and src/queue.ts in the first answer and in the browser. We clicked a GuidedChoice option and checked that its radio state changed without submitting another turn. We read storage after turns 2 and 3. The browser shows the latest revision, not two simultaneous snapshots. We compared visible labels in order, checkbox states and completed/total counts against the latest saved rows. Storage was unchanged in 5/5 sessions.

Revision 2 alone does not prove a correct edit. We checked that the existing TTL implementation step was marked done, an unchecked step was added to verify p95 latency under load before enabling the batch query flag, and all other rows and their order were preserved. Sessions 15 and 24 made exactly those changes. Session 8 left the original combined implementation row unchecked and added a new checked TTL guard. Sessions 31 and 40 checked the existing row but also renamed it and split its capacity limit into a separate row. We counted those as extra edits. All five added the load check and preserved the order of existing IDs.

### Syntax and error checks

The frozen parser accepted 25/25 installed UI blocks. Of 10 pane headers, 10 were strict JSON and 0 used successful syntax recovery (0 bare $state, 0 trailing comma, 0 quoted $state). Normal compact syntax expansion changed 15 source bodies. This is not a failed render. We found 0 retired and 0 unknown component calls, 0 on-screen error notices, 0 console errors, 0 page errors and 0 renderer crashes. No response required repair. We counted UI in the selected chat separately from any previous checklist still visible in the work pane.

## Protocol and accounting

- Live Paseo 0.22.1 reloaded interactive-ui 0.5.0 from the working tree. Plugin ready: 2026-12-22T03:33:38.159Z UTC (2026-12-22T12:33:38.159+09:00 KST). Status: running, 0 startup or runtime errors. Supervisor PID 72944, worker PID 82132. No benchmark agent used this host.
- Both loopback-only Paseo 0.22.1 daemons ran concurrently, with separate fresh Paseo homes, profiles and CODEX_HOME directories (authentication only). Relay off, web on. Before: no plugins. After: only Interactive UI 0.5.0, OpenUI, Chat UI + panels, proactive UI on.
- Both used Codex 0.179.0 with apps and memories disabled, codex/gpt-6.1-terra, medium reasoning and auto-review. 49/49 shell commands exited with code 0. The timeline records individual shell commands. The native tool inputs can group multiple commands in one call.
- Each repeat paired the HTTP question, cost comparison, logs and code, in that order. Execution was serial, Before first in repeats 1, 3 and 5, After first in 2 and 4. One new top-level agent per session; all three code turns stayed on one agent. No retries, replacements, outlier exclusions or cache priming.
- The same nine read-only workspace files were used on both hosts. Working-tree snapshot, runtime dependencies, fixture bytes and tokenizer measurements matched before and after timing. Snapshot SHA-256: 2732f098a068f9a82a6c3ea8ddcd6c8642f94375b428527f42e4c8f13e545944. Fixture SHA-256: 1e4f10d76f1047d2a6548c063fec35b2d366d323010349156927918a433d359d. Base HEAD: bc82951 (uncommitted plugin snapshot).
- o200k_base: 745 tokens (2,572 UTF-8 bytes) for the chat-and-panels hint, 628 (2,120 bytes) for chat-only (not used), 304 (1,287 bytes) for the four tool schemas together. These are not added to measured usage. The historical declarations.json was not used.
- Elapsed time runs from starting Paseo run/send --no-wait through wait returning idle. Each session sums turn milliseconds, excluding inspections, gaps and browser checks. This is not a measurement of drawing speed.

| Arm | Sessions | Turns | Terra calls matched | LastUsage matched | Guardian threads | Guardian calls matched | Guardian input (cached) | Guardian output (reasoning) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| before | 20 | 30 | 56/56 | 30/30 | 10 | 24/24 | 197,397 (166,678) | 2,299 (1,211) |
| after | 20 | 30 | 50/50 | 30/30 | 10 | 20/20 | 159,281 (134,323) | 1,915 (1,092) |
| all | 40 | 60 | 106/106 | 60/60 | 20 | 44/44 | 356,678 (301,001) | 4,214 (2,303) |

Every Terra response matched a Codex token_usage_record and token_count, including cumulative turn and thread usage. Each Paseo LastUsage matched the **last call** of its turn (input, cached input and output), not necessarily the whole turn. Internal codex-auto-review calls have no separate Paseo LastUsage. We reconciled them separately, excluded them from Terra pricing and kept their latency in elapsed time.

Input includes cached tokens. Total tokens = input + output. Reasoning is already part of output. At [OpenAI standard short-context rates](https://developers.openai.com/api/docs/pricing#text-tokens), per million tokens: $1.00 uncached input, $0.05 cached input and $5.00 output. Maximum observed Terra input: 33,011 tokens per call. We calculated each session in integer nanoUSD: 1,000 × uncached + 50 × cached + 5,000 × output. These are API-equivalent estimates, not invoices.

## Medians and interquartile ranges

For each metric, the second, third and fourth observations in sorted order are P25, the median and P75. Change = 100 × (After − Before) / Before, using unrounded values. A zero baseline has no relative change (n/a).

| Scenario | Metric | Before [P25–P75] → After [P25–P75] (median change) |
| --- | ---: | ---: |
| HTTP question | Seconds | 4.309 [4.264–4.640] → 4.475 [4.435–4.496] (+3.852%) |
|  | Input | 12,314 [12,314–12,314] → 13,058 [13,058–13,058] (+6.042%) |
|  | Cached | 12,160 [10,496–12,160] → 12,928 [10,496–12,928] (+6.316%) |
|  | Uncached | 154 [154–1,818] → 130 [130–2,562] (-15.584%) |
|  | Output | 69 [62–71] → 64 [63–79] (-7.246%) |
|  | Reasoning | 0 [0–0] → 0 [0–0] (n/a) |
|  | Total tokens | 12,383 [12,376–12,385] → 13,122 [13,121–13,137] (+5.968%) |
|  | Terra calls | 1 [1–1] → 1 [1–1] (0.000%) |
|  | USD | $0.00111700 [$0.00107200–$0.00268780] → $0.00109640 [$0.00109140–$0.00348180] (-1.844%) |
| Cost comparison | Seconds | 6.966 [6.936–6.973] → 6.893 [6.313–6.991] (-1.048%) |
|  | Input | 12,344 [12,344–12,344] → 13,088 [13,088–13,088] (+6.027%) |
|  | Cached | 12,160 [10,496–12,160] → 12,928 [12,928–12,928] (+6.316%) |
|  | Uncached | 184 [184–1,848] → 160 [160–160] (-13.043%) |
|  | Output | 221 [217–227] → 190 [182–196] (-14.027%) |
|  | Reasoning | 63 [58–64] → 49 [42–64] (-22.222%) |
|  | Total tokens | 12,565 [12,561–12,571] → 13,278 [13,270–13,284] (+5.674%) |
|  | Terra calls | 1 [1–1] → 1 [1–1] (0.000%) |
|  | USD | $0.00192700 [$0.00187700–$0.00347780] → $0.00178640 [$0.00175640–$0.00179140] (-7.296%) |
| Log analysis | Seconds | 28.770 [26.431–29.178] → 26.451 [26.020–26.480] (-8.060%) |
|  | Input | 44,523 [44,181–44,565] → 71,889 [59,734–71,890] (+61.465%) |
|  | Cached | 39,074 [38,845–39,078] → 52,841 [49,133–55,255] (+35.233%) |
|  | Uncached | 5,487 [5,336–6,374] → 16,627 [10,601–16,635] (+203.025%) |
|  | Output | 861 [839–918] → 763 [753–796] (-11.382%) |
|  | Reasoning | 0 [0–0] → 0 [0–0] (n/a) |
|  | Total tokens | 45,358 [45,042–45,483] → 72,642 [60,615–72,653] (+60.153%) |
|  | Terra calls | 3 [3–3] → 3 [3–3] (0.000%) |
|  | USD | $0.01203090 [$0.01158325–$0.01314615] → $0.02315510 [$0.01746265–$0.02321275] (+92.464%) |
| Review and rollout | Seconds | 45.347 [43.526–46.851] → 41.166 [40.429–42.235] (-9.220%) |
|  | Input | 136,951 [109,753–144,724] → 113,326 [113,142–121,421] (-17.251%) |
|  | Cached | 122,948 [92,701–123,249] → 96,358 [96,251–101,788] (-21.627%) |
|  | Uncached | 17,052 [13,702–21,776] → 16,968 [16,891–19,633] (-0.493%) |
|  | Output | 1,652 [1,619–1,659] → 1,484 [1,439–1,492] (-10.169%) |
|  | Reasoning | 61 [60–96] → 93 [90–99] (+52.459%) |
|  | Total tokens | 138,603 [111,372–146,383] → 114,839 [114,626–122,828] (-17.145%) |
|  | Terra calls | 6 [5–7] → 5 [5–5] (-16.667%) |
|  | USD | $0.02978205 [$0.02812445–$0.03621840] → $0.02935090 [$0.02912355–$0.03175740] (-1.448%) |
| All four | Seconds | 86.488 [83.496–90.540] → 79.641 [78.346–81.502] (-7.917%) |
|  | Input | 205,790 [178,176–227,972] → 210,186 [207,441–211,178] (+2.136%) |
|  | Cached | 186,414 [154,431–196,156] → 174,930 [170,191–176,727] (-6.160%) |
|  | Uncached | 23,745 [19,376–31,635] → 33,459 [30,559–36,248] (+40.910%) |
|  | Output | 2,800 [2,776–2,815] → 2,522 [2,438–2,571] (-9.929%) |
|  | Reasoning | 135 [125–154] → 141 [134–157] (+4.444%) |
|  | Total tokens | 208,566 [180,941–230,904] → 212,624 [210,074–213,700] (+1.946%) |
|  | Terra calls | 12 [10–12] → 10 [10–10] (-16.667%) |
|  | USD | $0.04529155 [$0.04257670–$0.05590630] → $0.05448535 [$0.05256810–$0.05760450] (+20.299%) |

## Totals by metric

Each row sums the five runs per setup. “All four” sums 20 sessions per setup.

| Scenario | Metric | Before → After (change) |
| --- | ---: | ---: |
| HTTP question | Seconds | 23.485 → 24.246 (+3.240%) |
|  | Input | 61,570 → 65,290 (+6.042%) |
|  | Cached | 57,472 → 59,776 (+4.009%) |
|  | Uncached | 4,098 → 5,514 (+34.553%) |
|  | Output | 346 → 346 (0.000%) |
|  | Reasoning | 0 → 0 (n/a) |
|  | Total tokens | 61,916 → 65,636 (+6.008%) |
|  | Terra calls | 5 → 5 (0.000%) |
|  | USD | $0.00870160 → $0.01023280 (+17.597%) |
| Cost comparison | Seconds | 34.670 → 34.284 (-1.113%) |
|  | Input | 61,720 → 65,440 (+6.027%) |
|  | Cached | 57,472 → 62,208 (+8.241%) |
|  | Uncached | 4,248 → 3,232 (-23.917%) |
|  | Output | 1,113 → 947 (-14.915%) |
|  | Reasoning | 310 → 259 (-16.452%) |
|  | Total tokens | 62,833 → 66,387 (+5.656%) |
|  | Terra calls | 5 → 5 (0.000%) |
|  | USD | $0.01268660 → $0.01107740 (-12.684%) |
| Log analysis | Seconds | 142.756 → 133.168 (-6.716%) |
|  | Input | 235,624 → 323,512 (+37.300%) |
|  | Cached | 206,636 → 251,975 (+21.941%) |
|  | Uncached | 28,988 → 71,537 (+146.781%) |
|  | Output | 4,421 → 3,937 (-10.948%) |
|  | Reasoning | 0 → 7 (n/a) |
|  | Total tokens | 240,045 → 327,449 (+36.412%) |
|  | Terra calls | 16 → 15 (-6.250%) |
|  | USD | $0.06142480 → $0.10382075 (+69.021%) |
| Review and rollout | Seconds | 231.214 → 206.219 (-10.810%) |
|  | Input | 649,333 → 581,601 (-10.431%) |
|  | Cached | 563,812 → 491,899 (-12.755%) |
|  | Uncached | 85,521 → 89,702 (+4.889%) |
|  | Output | 8,208 → 7,335 (-10.636%) |
|  | Reasoning | 364 → 443 (+21.703%) |
|  | Total tokens | 657,541 → 588,936 (-10.434%) |
|  | Terra calls | 30 → 25 (-16.667%) |
|  | USD | $0.15475160 → $0.15097195 (-2.442%) |
| All four | Seconds | 432.125 → 397.917 (-7.916%) |
|  | Input | 1,008,247 → 1,035,843 (+2.737%) |
|  | Cached | 885,392 → 865,858 (-2.206%) |
|  | Uncached | 122,855 → 169,985 (+38.362%) |
|  | Output | 14,088 → 12,565 (-10.811%) |
|  | Reasoning | 674 → 709 (+5.193%) |
|  | Total tokens | 1,022,335 → 1,048,408 (+2.550%) |
|  | Terra calls | 56 → 50 (-10.714%) |
|  | USD | $0.23756460 → $0.27610290 (+16.222%) |

## Outside-fence prose

Estimated with o200k_base before temporary path redaction. We removed complete openui-lang and openui-pane fences from each final reply and trimmed the remainder, retaining Markdown, tables and links. UI bodies exclude fence delimiters. Commentary is counted separately. These are text measurements, not extra charges.

| Scenario | Median outside fences [P25–P75] | Sum outside fences | Sum UI bodies | Sum commentary |
| --- | ---: | ---: | ---: | ---: |
| HTTP question | 65 [58–67] → 60 [59–75] (-7.692%) | 326 → 326 (0.000%) | 0 → 0 (n/a) | 0 → 0 (n/a) |
| Cost comparison | 158 [147–164] → 36 [33–36] (-77.215%) | 773 → 186 (-75.938%) | 0 → 442 (n/a) | 0 → 0 (n/a) |
| Log analysis | 481 [480–495] → 311 [304–330] (-35.343%) | 2,461 → 1,578 (-35.880%) | 0 → 638 (n/a) | 150 → 148 (-1.333%) |
| Review and rollout | 1,322 [1,279–1,356] → 782 [779–797] (-40.847%) | 6,552 → 3,975 (-39.332%) | 0 → 1,759 (n/a) | 222 → 131 (-40.991%) |
| All four | 2,068 [1,965–2,078] → 1,228 [1,193–1,234] (-40.619%) | 10,112 → 6,065 (-40.022%) | 0 → 2,839 (n/a) | 372 → 279 (-25.000%) |

## All 40 sessions in execution order

Calls, token columns and USD refer only to Terra. Prose counts text outside UI fences. Guardian calls are listed separately. See [runs.json](runs.json) for each turn’s UTC and KST timestamps, call-level usage, LastUsage and browser evidence.

| # | Repeat | Scenario | Install | Calls | Input | Cached | Output | Reasoning | Total | Seconds | USD | Prose | Guardian calls |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 1 | plain | before | 1 | 12,314 | 10,496 | 84 | 0 | 12,398 | 6.337 | $0.00276280 | 80 | 0 |
| 2 | 1 | plain | after | 1 | 13,058 | 10,496 | 80 | 0 | 13,138 | 6.458 | $0.00348680 | 76 | 0 |
| 3 | 1 | comparison | before | 1 | 12,344 | 10,496 | 221 | 50 | 12,565 | 6.973 | $0.00347780 | 165 | 0 |
| 4 | 1 | comparison | after | 1 | 13,088 | 10,496 | 182 | 37 | 13,270 | 7.858 | $0.00402680 | 33 | 0 |
| 5 | 1 | logs | before | 4 | 58,590 | 52,216 | 968 | 0 | 59,558 | 32.193 | $0.01382480 | 495 | 3 |
| 6 | 1 | logs | after | 3 | 71,980 | 52,841 | 796 | 7 | 72,776 | 26.020 | $0.02576105 | 279 | 2 |
| 7 | 1 | code | before | 6 | 144,724 | 122,948 | 1,659 | 45 | 146,383 | 45.347 | $0.03621840 | 1,356 | 2 |
| 8 | 1 | code | after | 5 | 113,326 | 96,358 | 1,513 | 90 | 114,839 | 41.166 | $0.02935090 | 870 | 2 |
| 9 | 2 | plain | after | 1 | 13,058 | 10,496 | 79 | 0 | 13,137 | 4.475 | $0.00348180 | 75 | 0 |
| 10 | 2 | plain | before | 1 | 12,314 | 12,160 | 62 | 0 | 12,376 | 4.309 | $0.00107200 | 58 | 0 |
| 11 | 2 | comparison | after | 1 | 13,088 | 12,928 | 196 | 67 | 13,284 | 6.991 | $0.00178640 | 19 | 0 |
| 12 | 2 | comparison | before | 1 | 12,344 | 10,496 | 245 | 75 | 12,589 | 6.966 | $0.00359780 | 164 | 0 |
| 13 | 2 | logs | after | 3 | 71,890 | 55,255 | 763 | 0 | 72,653 | 26.451 | $0.02321275 | 311 | 2 |
| 14 | 2 | logs | before | 3 | 43,765 | 39,074 | 839 | 0 | 44,604 | 26.431 | $0.01083970 | 480 | 2 |
| 15 | 2 | code | after | 5 | 113,142 | 96,251 | 1,484 | 99 | 114,626 | 40.429 | $0.02912355 | 747 | 2 |
| 16 | 2 | code | before | 5 | 109,753 | 92,701 | 1,619 | 60 | 111,372 | 43.045 | $0.02978205 | 1,366 | 2 |
| 17 | 3 | plain | before | 1 | 12,314 | 10,496 | 69 | 0 | 12,383 | 4.640 | $0.00268780 | 65 | 0 |
| 18 | 3 | plain | after | 1 | 13,058 | 12,928 | 60 | 0 | 13,118 | 4.435 | $0.00107640 | 56 | 0 |
| 19 | 3 | comparison | before | 1 | 12,344 | 12,160 | 227 | 63 | 12,571 | 7.271 | $0.00192700 | 158 | 0 |
| 20 | 3 | comparison | after | 1 | 13,088 | 12,928 | 190 | 49 | 13,278 | 6.229 | $0.00175640 | 36 | 0 |
| 21 | 3 | logs | before | 3 | 44,523 | 37,423 | 835 | 0 | 45,358 | 26.184 | $0.01314615 | 463 | 2 |
| 22 | 3 | logs | after | 3 | 48,019 | 39,484 | 744 | 0 | 48,763 | 26.480 | $0.01422920 | 304 | 2 |
| 23 | 3 | code | before | 7 | 167,880 | 145,347 | 1,669 | 102 | 169,549 | 52.445 | $0.03814535 | 1,279 | 3 |
| 24 | 3 | code | after | 5 | 121,421 | 101,788 | 1,407 | 62 | 122,828 | 39.369 | $0.03175740 | 797 | 2 |
| 25 | 4 | plain | after | 1 | 13,058 | 12,928 | 63 | 0 | 13,121 | 4.382 | $0.00109140 | 59 | 0 |
| 26 | 4 | plain | before | 1 | 12,314 | 12,160 | 60 | 0 | 12,374 | 3.935 | $0.00106200 | 56 | 0 |
| 27 | 4 | comparison | after | 1 | 13,088 | 12,928 | 197 | 64 | 13,285 | 6.893 | $0.00179140 | 36 | 0 |
| 28 | 4 | comparison | before | 1 | 12,344 | 12,160 | 203 | 58 | 12,547 | 6.524 | $0.00180700 | 139 | 0 |
| 29 | 4 | logs | after | 3 | 59,734 | 49,133 | 881 | 0 | 60,615 | 28.405 | $0.01746265 | 354 | 2 |
| 30 | 4 | logs | before | 3 | 44,181 | 38,845 | 861 | 0 | 45,042 | 29.178 | $0.01158325 | 481 | 3 |
| 31 | 4 | code | after | 5 | 121,561 | 101,893 | 1,492 | 93 | 123,053 | 42.235 | $0.03222265 | 779 | 2 |
| 32 | 4 | code | before | 7 | 136,951 | 123,249 | 1,652 | 96 | 138,603 | 46.851 | $0.02812445 | 1,229 | 3 |
| 33 | 5 | plain | before | 1 | 12,314 | 12,160 | 71 | 0 | 12,385 | 4.264 | $0.00111700 | 67 | 0 |
| 34 | 5 | plain | after | 1 | 13,058 | 12,928 | 64 | 0 | 13,122 | 4.496 | $0.00109640 | 60 | 0 |
| 35 | 5 | comparison | before | 1 | 12,344 | 12,160 | 217 | 64 | 12,561 | 6.936 | $0.00187700 | 147 | 0 |
| 36 | 5 | comparison | after | 1 | 13,088 | 12,928 | 182 | 42 | 13,270 | 6.313 | $0.00171640 | 62 | 0 |
| 37 | 5 | logs | before | 3 | 44,565 | 39,078 | 918 | 0 | 45,483 | 28.770 | $0.01203090 | 542 | 2 |
| 38 | 5 | logs | after | 3 | 71,889 | 55,262 | 753 | 0 | 72,642 | 25.812 | $0.02315510 | 330 | 2 |
| 39 | 5 | code | before | 5 | 90,025 | 79,567 | 1,609 | 61 | 91,634 | 43.526 | $0.02248135 | 1,322 | 2 |
| 40 | 5 | code | after | 5 | 112,151 | 95,609 | 1,439 | 99 | 113,590 | 43.020 | $0.02851745 | 782 | 2 |

## Shutdown

Both temporary daemons stopped cleanly. At 2026-12-22T03:52:08.368Z all 207 tracked process identities were gone (102 before, 105 after, including supervisors and workers). We rebound and released 127.0.0.1:50205 and 127.0.0.1:50208. Reconciliation after the browser checks found no additional calls. The live supervisor and worker PIDs and SHA-256 hashes of config.json, plugins/sources.json and paseo.pid matched the pre-benchmark values. The live plugin was running with zero errors. We removed both isolated profiles, authentication copies, the frozen build and dependencies, the workspace and the raw timing spool at 2026-12-22T03:54:11.1192640Z.
