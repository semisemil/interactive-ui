# Compact OpenUI

Run from the repository root with Node 22.17, the plugin dependencies and Python with tiktoken 0.11:

```sh
node --experimental-transform-types benchmark/compact-ui.mjs benchmark/results/compact-ui/before.jsonl benchmark/results/compact-ui/after.jsonl
node --experimental-transform-types benchmark/compact-ui.mjs benchmark/results/compact-ui/instructions/before.jsonl benchmark/results/compact-ui/instructions/after.jsonl
node --experimental-transform-types benchmark/compact-ui.mjs benchmark/results/compact-ui/instructions/recheck-20261214.jsonl
```

## Session instructions

The second command replays the same five tasks with compact syntax on both sides.
The starting point is the [working prompts immediately before shortening](instructions/before.json), not the older syntax experiment below.
The runner also counts those prompts against the current source with `o200k_base`, without tool schemas or conversation history.

| Session | Before | Shortened | Reduction |
| --- | ---: | ---: | ---: |
| Chat and panes | 755 | 611 | 19.1% |
| Chat only | 625 | 583 | 6.7% |

Chat-only sessions have no catalog tool, so they keep the specialized signatures.
In panel mode, a catalog lookup for those signatures can add a tool turn.
Scoped replies now omit unrelated examples: for instance, `summary` fell from 118 to 36 tokens and `data` from 185 to 74.

With the settings below, both [before](instructions/before.jsonl) and [after](instructions/after.jsonl) passed 15/15 panel-mode generations.
Gemini reported 13,173 vs 10,698 input tokens across the 15 requests (165 fewer per request), and 654 vs 661 output tokens.
These counts include the task text but no tool calls, so they do not measure total Paseo session cost.
The tasks were reused during tuning, not held out.

On 2026-12-14, [15 fresh generations](instructions/recheck-20261214.jsonl) at `297ac5a` passed all 15 checks. Gemini reported 10,698 input and 661 output tokens.
For full sessions and API-equivalent costs, see the [Paseo benchmark](../paseo-tokens-20261214/README.md).

## Same UI, different syntax

The runner compares the projected components and state for each pair, including a two-item update.
Counts use o200k_base and include the fence, but not the instructions.
The old programs use compact object literals, not pretty-printed JSON.

| Example | Original | Compact |
| --- | ---: | ---: |
| Todo | 62 | 40 |
| GuidedChoice | 60 | 42 |
| Plot | 49 | 42 |
| Pane creation | 82 | 45 |
| Pane update | 61 | 29 |
| Plan | 61 | 45 |
| WeightedChoice | 87 | 54 |
| Total | 462 | 297 |

The same seven examples require 35.7% fewer output tokens.
This deterministic comparison isolates syntax from generation variability.

## Original syntax generation check

[Before](before.jsonl) uses the session hint from 302972e.
[After](after.jsonl) uses the integrated panel-mode hint (UTF-8 SHA-256: `a2ea6f26f54b6226db50af6f716f2930c7e5eef50b951de16d208fc5ec0d42c5`).
Run `node --experimental-transform-types benchmark/compact-ui.mjs --generate` with GEMINI_API_KEY to sample the current hint.
The five [synthetic tasks](../../compact-ui.mjs) run three times each, independently, with gemini-3.5-flash-lite, temperature 0 and minimal thinking.
No Paseo tools or conversation history are included.

The check requires a single valid response fence, the requested content, editable bindings and exact pane target or changes.
A displayed error placeholder is not a success.
The old implementation also reproduced the original 2/15 result.
The integrated hint passed 15/15.
Only two paired generations succeeded on both sides, both for Todo: 106 to 63 and 106 to 58 provider output tokens.
For the other tasks there is no matched generation cost comparison.
The original outputs frequently used named arguments or a generic JSON fence.
The integrated hint adds 179 provider input tokens per request on these tasks.
This is not a reduction in total session tokens.

These are development examples reused while refining the syntax guidance, not an independent holdout or a reliability estimate for other models.
An earlier hint passed 14/15 because a chart added an unspecified currency unit.
A subsequent version confused new checklists with pane updates and copied a sample state name into unrelated edits.
The integrated hint distinguishes new chat work from existing panes and specifies that patches must use the actual state names.
The last run resumed after rate limiting without replacing completed samples.
The results do not separate the effects of new syntax, examples and follow-up guidance on generation success.
