# Live preview token measurement

| Text counted | Controls and Button | With preview | Extra tokens |
| --- | ---: | ---: | ---: |
| Chat only: session instructions | 602 | 676 | 74 |
| Chat + panels: session instructions | 630 | 704 | 74 |
| Web card: complete output fence | 159 | 189 | 30 |
| Cache estimate: complete output fence | 66 | 91 | 25 |

The instruction increase applies even to unrelated questions.
Each fixed request adds 59 tokens to both sides of its input comparison.
These are text counts, not a claim about cached tokens or API charges.
See [the measurements](results.json) and [the input and output text](current.json).

From the repository root, run `powershell -NoProfile -File benchmark/live-preview/run.ps1`.
This requires the installed Python `tiktoken` package and plugin dependencies.
The measurement does not call a model. The tokenizer may download its vocabulary on first use.

`baseline.json` was captured before the live-preview changes.
At capture time, `plugin/server/session.ts` matched the stored HEAD source after line-ending normalization.
The snapshot retains that source, commit and both proactive `buildHint` modes.
Do not replace this baseline when rerunning the comparison.

`samples.mjs` contains fixed, hand-written realistic compact output fixtures for a web card and cache cost.
The baseline has named controls and Button.
The current output retains those controls and Button and adds one live preview.
This measures additive feature overhead, not savings or functionality equivalence.
Neither output is recorded model generation.

`verify.mjs` verifies all four fixtures with both engines through `createProgram` and `project`, rejects recovered RenderError components, checks controls, preview and submit fields, and compares engine projections.
It writes current hint text, fenced fixture text and eight verification records to `current.json`.
It does not measure renderer performance or replace interaction tests.

`tokens.py` encodes exact UTF-8 text with `o200k_base`.
Input is the hint, one LF and the same user request for each mode and case.
Output is the entire compact fence, including newlines.
The counts exclude host prompts, tool schemas, provider framing and submission messages.
They are reproducible text-token counts, not API usage or billed cost.
Three identical runs and their spread are retained in `results.json` along with tokenizer version and all checks.
