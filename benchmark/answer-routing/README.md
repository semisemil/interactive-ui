# Answer routing and prompt cost

[Self-contained interaction: live arithmetic, editable walkthroughs, component code and browser checks](../interaction/README.md)

[Compact syntax: token boundaries, matched UI examples and saved-answer replay](SYNTAX.md)

[Compact controls: Gemini and Codex measurements, replay, and tradeoffs](COMPACT.md)

[Earlier Gemini experiment: failures and Chromium replay](VALIDATION.md)

## Tool schema comparison

The tool and routing tables below preserve the results at `8bff364`.
Rerunning the scripts measures the current checkout; see [the matched syntax comparison](SYNTAX.md) for subsequent changes.

`python benchmark/answer-routing/session_cost.py` also projects the registered tools with the
Paseo 0.21.5 serializer settings (Zod input, draft-7). It holds the prompt and descriptions fixed.
The control uses the original read contract and the complete render validator.

| o200k_base tokens | Original | Compact |
| --- | ---: | ---: |
| Read definition | 97 | 68 |
| Render definition | 398 | 220 |
| Four tools as one JSON array | 601 | 394 |
| Array plus 767-token panel instruction | 1,368 | 1,161 |

Tool JSON already includes descriptions. Individual totals can differ from the array because of token boundaries.
Provider wrappers, deferred tools, retries and caching are not modeled. No extra lookup is required.
Both inputs pass through the original validators before execution. Detailed limits are no longer advertised,
so malformed requests can still require correction.

Keep the render fallback: pane fences support create/update, but reject deletion and force pane presentation.
Removing the tool would lose behavior. The compact inputs preserve existing calls and operation IDs.

## Session hook and lookup cost

Run `python benchmark/answer-routing/session_cost.py` from the repository root.
The script compares [the pre-optimization hook output](before-routing.json) with the current plugin's registered open hook and catalog tool.
It counts o200k_base tokens for the appended instruction, each tool description, compact lookup arguments and returned text.
It excludes unchanged schemas, transport, host context, cache effects and generated answers.
This is a signature-availability check, not observed model behavior or billing.
It assumes one batched call for missing signatures, even if a model might guess or make repeated calls.

| Route | Before tokens / calls | After tokens / calls |
| --- | ---: | ---: |
| Inline | 669 / 0 | 722 / 0 |
| Panels, no lookup | 751 / 0 | 824 / 0 |
| Panels, Reveal | 789 / 1 | 824 / 0 |
| Panels, exploration | 961 / 1 | 824 / 0 |
| Panels, both | 996 / 1 | 824 / 0 |

The panels instruction grew from 639 to 767 tokens; the four descriptions fell from 112 to 57.
If a host defers descriptions, a no-lookup turn costs 128 more instruction tokens, not 73.
This routing baseline predates the [689-token instruction](pre-compact.json) used in the compact controls comparison.
The old links group supplied Reveal but no Metric signature, so the matched comparison uses Reveal.
An unknown group now returns an index (32 tokens) rather than the whole default catalog (1,242).

## Historical routing experiment

The reference is the PL-0008 [instruction snapshot](../live-preview/current.json), verified against both active defaults before editing. The [new snapshot](results.json) includes optional catalog responses.

| Default proactive hint | Before | After | Change |
| --- | ---: | ---: | ---: |
| Chat only | 676 | 673 | −3 |
| Chat + panels | 704 | 621 | −83 |

The historical script `measure.py` measures the current checkout and overwrites `results.json`; use the snapshot for the original numbers.
The deterministic counts use tiktoken 0.11.0 and o200k_base, not recorded API usage.
They exclude host instructions, tool schemas, user text, output and caching.
Panel sessions can request additional syntax: the links response alone adds 33 tokens and explore adds 229. A lookup can outweigh the initial saving. Chat-only sessions receive the compact syntax directly.

## One exploratory model sample per condition

Two fresh Codex agents (gpt-6.1-sol, medium) each received one chat-only hint and the same [eight questions](questions.json) in one batch. They were asked to choose a supported format, returning compact source or PLAIN for prose. The updated hint and questions were also relayed directly after a read delay. This is not a controlled provider benchmark.

| Intent | Before | After |
| --- | --- | --- |
| Short definition | Prose | Prose |
| Explanation without input | Text component | Prose |
| Change comparison baseline | Prose | Compare |
| Edit quantity and price | Prose | NumberInput and linked Metric |
| Walk through a cache miss | Prose | Step |
| Local quiz | Prose | KnowledgeCheck |
| Screenshot locations | Prose | AnnotatedVisual |
| Editable checklist | Todo | Todo |

Run `node --experimental-transform-types benchmark/answer-routing/verify.mjs` to replay the [recorded sources](probe.json) through both engines without error recovery.
All eight non-prose outputs projected identically. This verifies syntax, not answer quality.
The updated UI samples used 31, 55, 85, 133, 71 and 39 source tokens respectively, excluding fences.
The original Text and Todo samples used 75 and 39. PLAIN is a format marker, not a measured reply. These are different outputs, not evidence of generation savings.
For example, the comparison omitted the common shipping row and used text prices, so it did not demonstrate numeric deltas. The step example had explanations but no highlighted values.
The component set also changed, so differences cannot be attributed to prompt wording alone.
