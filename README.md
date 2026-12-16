# Interactive UI

[한국어](README.ko.md)

Compare options, change the seat count to recalculate costs, or pick a follow-up question right in a Paseo reply.
Choose **Copy to work pane** to keep a checklist or comparison beside the conversation.

![A test plan and a follow-up question selected for one reply](docs/images/choose-a-plan.png)

## Features

- Tabs for independent sections, with selectable text and inputs that survive tab switches
- Choice cards with trade-offs, optional weighted comparisons and follow-up questions
- Standalone text, number, date, choice, checkbox and slider controls, plus optional grouped forms
- Searchable, sortable tables, line charts, stacked bars, scatter plots, heatmaps and step-by-step diagrams
- On-demand CSV or JSON loading from the current workspace, with shared chart and table filters
- Checklists, plans, Kanban boards, schedules, calculators, metrics, progress, timelines and calendars
- Optional work panes with targeted updates, stale-edit checks, undo, redo and recent changes
- Six light and dark themes with a live preview and per-component overrides in Settings
- Narrow-pane responsive layouts, including automatic table reflow in Fieldwork
- Built-in Component gallery with interactive previews and narrow-pane toggling

## Try it in chat

> Compare a one-hour smoke test, a half-day check of sign-in and payments, and a two-day regression test.
> We launch tomorrow. Explain the trade-offs, let me pick one and suggest follow-up questions.

A recommendation is not a selection.
Choose an option, check any follow-up questions and include a note in one reply.
When an assistant asks several questions in one view, across tabs or across separate UI blocks in the same reply, their answers share one submit bar with a compact summary so you can send them together.
Standalone questions still deliver just the question you click.
Use the selector to the right of an action to send directly or append to your existing draft for review.
Set the default in **Form responses**.
Changing weights, editing a field or switching tabs does not start an agent turn.

For a hands-on preview, open **Interactive UI: Component gallery** and try **Choose a scope** or **Independent inputs**.
The gallery does not send messages or read your files.
See the [usage and data guide](plugin/OVERVIEW.md) for file limits and examples.

## Choose a mode and runtime for a new conversation

The defaults are **UI: Chat + panels** and **OpenUI**. The two buttons in the new conversation composer work independently.

- **UI: Chat only** keeps agent-generated UI in replies. With **UI: Chat + panels**, you can also ask the agent to create a launch plan in a work pane and edit individual tasks later.
- **OpenUI** runs OpenUI Lang directly. Choose **A2UI** to try A2UI 1.0 messages and data bindings. The plugin compiles the same OpenUI Lang into messages for its own A2UI catalog. You can use the same prompts and components with either runtime.

Set defaults in **Interactive UI → General**. Changes apply to new conversations. Existing conversations and saved panes keep their runtime. Conversations without a recorded choice use OpenUI.

**Proactive UI** is on by default. Turn it off in General to use UI only when needed. The change applies the next time a session opens on this host.

### Why both runtimes use the same syntax

In a launch-plan test, the agent had to create a plan and make two edits. When the model wrote A2UI JSON directly, all three trials saved the plan but neither edit. When the plugin compiled OpenUI Lang to A2UI, all three follow-up trials saved both edits. We did not rerun the full comparison after this change, so these results do not establish which runtime is faster.

[A2UI support and compilation examples](docs/a2ui.md) · [Runtime trials and replay instructions](benchmark/results/paseo-protocols-20261214/README.md)

## Showcase

### Explore sales in chat

Select a bar to ask about a specific month and platform, or switch to the table to sort the same figures.
In Table and DataView, select **Explore** beside the row count to search all columns or filter one column. The toolbar fits on one row when space allows and wraps to two in narrow views.

![Moon Shop sales in a stacked chart with December Steam sales selected](plugin/assets/inline-ui.png)

### Compare costs and try a different seat count

| Without plugin (static Markdown) | With Interactive UI (inline OpenUI) |
| --- | --- |
| ![Without plugin response](docs/images/benchmark-inline-off.png) | ![Inline Interactive UI response](docs/images/benchmark-inline-on.png) |

### Persistent work pane beside chat

In **Chat UI + panels** mode, copy a reply to a pane without another model call.
The copy keeps your inputs, checkmarks, selected options, weights and follow-up questions.
The pane and the original reply are independent after copying.
The agent can read ordinary inputs in the pane, but unsent form responses remain drafts.
File contents are not copied.

The second message marks sign-in and checkout as done. The December 22 launch date stays in place.

![Persistent work pane beside chat](docs/images/benchmark-work-pane.png)

### Appearance themes

Choose Fieldwork, Ledger, Paseo, Editorial, Soft or Studio in **Theme**.
Turn off **Match Paseo color** to pick a custom accent and preview it before returning to chat. The secondary accent is derived from the primary color unless you choose it separately.
In **Components**, use the seven groups to find one of 23 component types and set its theme and size (Compact, Default or Large).
For example, choose Ledger for tables and Editorial for timelines.
Select **Default** to make just that type follow the device theme again.
**Reset all** resets both theme and size overrides for the listed types.

![Interactive UI appearance settings](docs/images/appearance-settings.png)

## Benchmark (Before vs After Install)

On 2026-12-14, we ran the same prompts with and without Interactive UI in Paseo 0.21.1 (`codex/gpt-6.2-sol`, low reasoning).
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
API-equivalent cost uses [GPT-6.2 Sol Standard rates](https://developers.openai.com/api/docs/models/gpt-6.2-sol) per million tokens: $2.00 for uncached input, $0.10 for cached input and $10.00 for output.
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

In Paseo's plugin installation screen, enter the source `git:semisemil/interactive-ui:plugin`. Installation fetches the GitHub repository and prepares the locked runtime dependencies automatically. No API key is needed.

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
- [Component design](plugin/COMPONENT-DESIGN.md)
- [Architecture](docs/architecture/README.md)

## Third-party licenses

This plugin includes a telemetry-free build of [@openuidev/lang-core 1.3.0-no-telemetry.1](https://github.com/semisemil/openui/tree/6e7c1c3a8b2daa2d33419e466137cefadf05ab7b).

Copyright (c) 2011-2024 Thesys Inc. — [MIT License](plugin/shared/vendor/lang-core/LICENSE)
