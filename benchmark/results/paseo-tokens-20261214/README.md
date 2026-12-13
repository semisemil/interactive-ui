# Interactive UI in Paseo, 2026-12-14

[Response time and token usage](../../../README.md#benchmark-before-vs-after-install) come from 18 fresh sessions with the same prompts, three per scenario and installation state.
[Session data](runs.json) includes prompts, replies, per-turn usage and session costs.

## API-equivalent cost (USD)

| Scenario | Interactive UI | Run 1 | Run 2 | Run 3 | Median |
| --- | --- | ---: | ---: | ---: | ---: |
| General question | Not installed | $0.0339560 | $0.0225656 | $0.0224756 | $0.0226 |
| General question | Installed | $0.0125884 | $0.0237356 | $0.0198572 | $0.0199 |
| Cost comparison | Not installed | $0.0227356 | $0.0127284 | $0.0204872 | $0.0205 |
| Cost comparison | Installed | $0.0245556 | $0.0214672 | $0.0133084 | $0.0215 |
| Launch plan and two edits | Not installed | $0.0334532 | $0.0455160 | $0.0511932 | $0.0455 |
| Launch plan and two edits | Installed | $0.0519152 | $0.0302364 | $0.0416008 | $0.0416 |

We applied [GPT-6.2 Sol Standard API rates](https://developers.openai.com/api/docs/models/gpt-6.2-sol) to the token counts recorded by Codex.
All 30 requests were below the long-context threshold and recorded zero cache-write tokens.
Cached input is already part of input and reasoning is already part of output.

`USD = (2.00 × (input − cached) + 0.10 × cached + 10.00 × output) / 1,000,000`

We summed the turns in each session, took the median of three sessions for each metric and rounded only for display.
The median cost can differ from the cost of the median token counts.
Cache hits varied across runs.
These are API-equivalent estimates, not charges on a Codex account.

## Setup and checks

- Windows, Paseo 0.21.1, Codex CLI 0.177.3, `gpt-6.2-sol`, low reasoning, auto-review. Separate daemon homes used no plugin or Interactive UI `297ac5a` in **Chat UI + panels** mode.
- Both setups used the same workspace outside the repository, with external apps and memories disabled. The size of the skill list supplied by Codex varied by session (`skillChars` in the data).
- Each turn used one model call and no tools. We checked Codex `token_usage_record` counts against final thread usage. Time runs from the Paseo CLI request to idle, including CLI overhead but not tab display.
- **General question:** All six replies explained HTTP 401 and 403. One installed run wrapped its text in an OpenUI `Text` component.
- **Cost comparison:** The three installed runs produced a chart with all four values and an editable calculator. Setting the quantity to seven seats in the plugin's UI model returned $2,016 per year.
- **Launch plan:** The three installed sessions each saved one pane with three revisions. We verified the load test status, revised beta date, renamed billing task, new rollback task and preservation of the other tasks, IDs and milestones. Without the plugin, both the cost comparison and launch plan used static Markdown.
