# Interactive UI

[한국어](README.ko.md)

Interactive UI brings **generative UI** to Paseo.
Ask a question as usual. The agent can combine text, charts and interactive controls in the same reply.
Compare options, change a value to recalculate a total or choose a follow-up question without leaving chat.
Choose **Copy to work pane** to keep a checklist or comparison beside the conversation.

[Install in Paseo](#install-in-paseo) | [Features](#features) | [Try it in chat](#try-it-in-chat) | [Showcase](#showcase)

![A test plan and a follow-up question selected for one reply](docs/images/choose-a-plan.png)

## Features

- **Compare options.** Adjust the weight of each criterion or show only the differences between options.
- **Answer several questions at once.** Send your selections, written answers and follow-up questions in a single message.
- **Explore data.** Find values in tables and charts and ask about a specific data point.
- **Calculate and preview.** Adjust inputs, see the results immediately and send your chosen settings to the agent.
- **Explore explanations.** Step through a solution, explore an annotated image or check your understanding with a quiz.
- **Manage work.** Keep a plan or checklist beside the conversation. Edit it yourself or ask the agent to update individual items.

## Try it in chat

> Compare a one-hour smoke test, a half-day check of sign-in and payments, and a two-day regression test.
> We launch tomorrow. Explain the trade-offs, let me pick one and suggest follow-up questions.

The agent can recommend an option, but it is not selected until you choose it.
Choose an option, check any follow-up questions and include a note in one reply.

Questions in one view, across tabs or in separate UI blocks in the same reply share a single submit bar.
It summarizes your answers so you can send them together.
Standalone follow-up questions send only the question you select.

Use the selector to the right of an action to send directly or append to your existing draft for review.
Set the default in **Form responses**.
Switching tabs preserves your inputs.
Changing weights, editing a field or switching tabs does not start an agent turn.

In Paseo's Command Center, open **Interactive UI: Component gallery** and try **Choose a scope** or **Independent inputs**.
In **Tune a web card**, you can adjust padding, corner radius, spacing, font size, width and shadow.
Select **Narrow pane** to preview the layout at a smaller width.
The gallery does not send messages or read your files.
In a chat reply, you can send the settings you choose to the agent or add them to your message draft.

<details>
<summary>Supported inputs and display formats</summary>

- **Inputs:** Text, number and date fields, single and multiple selections, and checkboxes can appear on their own or together in a form. Sliders let you adjust a value directly.
- **Comparisons:** Choice cards show trade-offs. Comparison tables let you switch the baseline or hide matching rows.
- **Visualizations:** Line charts, stacked bars, scatter plots, heatmaps and step-by-step diagrams.
- **Calculations:** Inputs can update metrics and charts. The cache cost calculator estimates spending and savings as request volume and hit rate change.
- **Explanations:** Expand supporting notes or get hints and feedback on a quiz. On a workspace image, select a numbered marker to read the agent's explanation for that area.
- **Text:** Table cells, tab labels and other display text support bold, italics, underline, strikethrough and inline code. You can select and copy text from a reply.

</details>

See the [usage and data guide](plugin/OVERVIEW.md) for file limits and examples.

## Choose a mode and runtime for a new conversation

In **Interactive UI → General**, choose the default UI mode and runtime independently.
The defaults are **Chat UI + panels** and **OpenUI**.

- **Default UI mode:** **Chat UI only** keeps agent-generated UI in replies. With **Chat UI + panels**, you can also ask the agent to create a launch plan in a work pane and edit individual tasks later.
  Use the speech bubble in the new conversation composer to change the mode for that conversation.
  A vertical line on the right means panels are enabled.
- **Default UI runtime:** **OpenUI** runs OpenUI Lang directly. With **A2UI**, the plugin converts the same instructions into [A2UI 1.0 messages and data bindings](docs/a2ui.md).
  Both runtimes support the same prompts and components.

Changes to these defaults apply to new conversations.
Existing conversations and saved panes keep their runtime. Conversations without a recorded choice use OpenUI.

**Proactive UI** is on by default. Turn it off in General to use UI only when needed. The change applies the next time a session opens on this host.

## Showcase

### Explore sales in chat

Select a bar to ask about a specific month and platform, or switch to the table to sort the same figures.

In Table and DataView, **Explore** beside the row count opens a single row of controls.
You can search across all columns, choose a sort order or filter a specific column.
A filter field appears when you choose a column.
In a grid, selecting a column heading cycles through ascending, descending and original order. Only the sorted column shows an arrow.
When rows stack into cards on a narrow screen, sorting is available in **Explore**.
For a CSV or JSON file from your workspace, the chart and table share the same filters.

![Moon Shop sales in a stacked chart with December Steam sales selected](plugin/assets/inline-ui.png)

### Compare costs and try a different seat count

The table lists costs for 50, 75 and 100 seats.
The slider in the interactive reply recalculates the monthly cost for other quantities without a new message.
The example uses a fixed price of $24 per seat. A calculator can also make both quantity and unit price editable.

| Without plugin (static Markdown) | With Interactive UI (inline OpenUI) |
| --- | --- |
| ![Monthly cost for 50, 75 and 100 seats](docs/images/benchmark-inline-off.png) | ![Spend chart and a calculator set to 75 seats at $24 each](docs/images/benchmark-inline-on.png) |

### Persistent work pane beside chat

A work pane keeps a plan in view as the chat grows.
Track tasks and progress, organize work on a Kanban board or review schedules on a timeline or calendar.
Work panes check for conflicting edits and let you review the change history, undo and redo.

In **Chat UI + panels** mode, choose **Copy to work pane** to copy a reply without another model call.
The copy keeps your inputs, checkmarks, selected options, weights and follow-up questions.
The pane and the original reply are independent after copying.
The agent can read ordinary inputs in the pane, but unsent form responses remain drafts.
File contents are not copied.

The second message marks sign-in and checkout as done. The December 22 launch date stays in place.

![Persistent work pane beside chat](docs/images/benchmark-work-pane.png)

### Appearance themes

In **Interactive UI → Theme**, choose Fieldwork, Ledger, Paseo, Editorial, Soft, Studio, Aurora, Glass, XP or w99.
All ten themes support light and dark modes.
Turn off **Match Paseo color** to pick a custom accent and preview it before returning to chat. The secondary accent is derived from the primary color unless you choose it separately.

In **Components**, use the seven groups to find one of 23 component types and set its theme and size (Compact, Default or Large).
For example, choose Ledger for tables and Editorial for timelines.
Select **Default** to make just that type follow the device theme again.
**Reset all** resets both theme and size overrides for the listed types.

![Interactive UI appearance settings](docs/images/appearance-settings.png)

## Benchmark (Before vs After Install)

On 2026-12-14, we ran the same prompts in Paseo 0.21.1 with and without Interactive UI [`297ac5a`](https://github.com/semisemil/interactive-ui/commit/297ac5aac5bb4a04ac54dbe5599199a497063275).
Both conditions used `codex/gpt-6.2-sol` with low reasoning.
Each value is the median of three fresh sessions.
For the launch plan, each session includes all three turns.

### Response time, token usage and API-equivalent cost

| Scenario | State | Time | Input tokens (cached) | Output tokens | API equivalent (USD) | Result |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| General question (1 turn) | Before install | 7.46 s | 16,638 (6,016) | 68 | $0.0226 | Text |
| General question (1 turn) | After install | 7.18 s | 17,248 (7,552) | 67 | $0.0199 | Text |
| Cost comparison (1 turn) | Before install | 9.05 s | 16,668 (7,552) | 172 | $0.0205 | Static Markdown |
| Cost comparison (1 turn) | After install | 8.78 s | 17,278 (7,552) | 137 | $0.0215 | Chart and calculator |
| Launch plan and two edits (3 turns) | Before install | 20.01 s | 50,783 (32,000) | 466 | $0.0455 | Static Markdown |
| Launch plan and two edits (3 turns) | After install | 16.80 s | 52,409 (34,688) | 276 | $0.0416 | One work pane updated twice |

Cached tokens are part of the input total.
The benchmark used these [GPT-6.2 Sol Standard rates](https://developers.openai.com/api/docs/models/gpt-6.2-sol) per million tokens: $2.00 for uncached input, $0.10 for cached input and $10.00 for output.
We calculated [each session's cost](benchmark/results/paseo-tokens-20261214/README.md) before taking the median.
These estimates are not actual charges.

### Display speed

Time to display a completed cost comparison when opening its tab, measured separately on 2026-12-09 (median of 18 measurements per state):

| State | Display time |
| --- | ---: |
| Before install (Markdown table) | 159.6 ms |
| After install (Interactive UI chart, metrics, calculator) | 145.4 ms |

## Install in Paseo

Requires Paseo 0.20.0 or later and npm on the daemon host.

```sh
paseo plugin add git:semisemil/interactive-ui:plugin
```

In Paseo's plugin installation screen, enter the source `git:semisemil/interactive-ui:plugin`. Installation fetches the GitHub repository and prepares the locked runtime dependencies automatically. The plugin needs no separate API key.

Update a Git-installed copy with `paseo plugin update interactive-ui`.

## Development

Requires Paseo 0.20.0 or later, Node.js 22 or later, and npm.

From the repository root:

```sh
npm --prefix plugin ci
npm --prefix plugin run typecheck
npm --prefix plugin test
paseo plugin install ./plugin
```

Open Paseo's Command Center and search for **Interactive UI: Component gallery**.

When making changes to the local plugin:

```sh
paseo plugin reload interactive-ui
```

## Project documentation

- [Plugin overview](plugin/OVERVIEW.md)
- [OpenUI and A2UI runtimes](docs/a2ui.md)
- [Component design](plugin/COMPONENT-DESIGN.md)
- [Architecture](docs/architecture/README.md)
- [Release checks: upgrades, browsers and Android](plugin/tests/README.md)

## License

Interactive UI is distributed under the [MIT License](LICENSE).
Copyright (c) 2026 semisemil

## Third-party licenses

This plugin includes a telemetry-free build of [@openuidev/lang-core 1.3.0-no-telemetry.1](https://github.com/semisemil/openui/tree/6e7c1c3a8b2daa2d33419e466137cefadf05ab7b).

Copyright (c) 2011-2024 Thesys Inc. — [MIT License](plugin/shared/vendor/lang-core/LICENSE)
