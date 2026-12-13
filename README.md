# Interactive UI

[한국어](README.ko.md)

Compare options, try different priorities and ask the next question in one Paseo reply.
Interactive UI uses OpenUI Lang to render controls and visualizations directly in chat.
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
- Five light and dark themes with a live preview and per-component overrides in Settings
- Narrow-pane responsive layouts, including automatic table reflow in Fieldwork
- Built-in Component gallery with interactive previews and narrow-pane toggling

## Try it in chat

> Compare a one-hour smoke test, a half-day check of sign-in and payments, and a two-day regression test.
> We launch tomorrow. Explain the trade-offs, let me pick one and suggest follow-up questions.

A recommendation is not a selection.
Choose an option, check any follow-up questions and include a note in one reply.
Standalone questions still deliver just the question you click.
Use the selector to the right of an action to send directly or append to your existing draft for review.
Set the default in **Form responses**.
Changing weights, editing a field or switching tabs does not start an agent turn.

For a hands-on preview, open **Interactive UI: Component gallery** and try **Choose a scope** or **Independent inputs**.
The gallery does not send messages or read your files.
See the [usage and data guide](plugin/OVERVIEW.md) for file limits and examples.

## Showcase

### Explore sales in chat

Select a bar to ask about a specific month and platform, or switch to the table to sort the same figures.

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

Choose Fieldwork, Ledger, Paseo, Editorial or Soft in **Theme**.
Turn off **Match Paseo color** to pick a custom accent and preview it before returning to chat.
In **Components**, use the seven groups to find one of 20 component types and set its theme.
For example, choose Ledger for tables and Editorial for timelines.
Select **Default** to make just that type follow the device theme again.
**Reset all** applies only to the 20 types in this list.

![Interactive UI appearance settings](docs/images/appearance-settings.png)

## Benchmark (Before vs After Install)

These historical measurements predate the decision controls and their session instructions.
They compare identical prompts before and after installing Interactive UI (`codex/gpt-6.2-sol`, median of 3 runs).

### Response time and token usage

| Scenario | State | Response time | Input tokens (cached) | Output tokens | Result |
| --- | --- | ---: | ---: | ---: | --- |
| Ordinary Q&A (1 turn) | Before install | 5.82s | 20,978 (20,864) | 73 | Plain text |
| Ordinary Q&A (1 turn) | After install | 5.51s | 22,277 (11,904) | 73 | Plain text |
| Visual & interactive reply (1 turn) | Before install | 8.52s | 21,008 (20,864) | 222 | Static Markdown |
| Visual & interactive reply (1 turn) | After install | 7.30s | 22,307 (22,144) | 149 | Inline UI |
| Multi-turn plan + 2 edits (3 turns) | Before install | 22.98s | 67,093 (65,792) | 607 | Static Markdown |
| Multi-turn plan + 2 edits (3 turns) | After install (declarative) | 27.25s | 69,402 (45,899) | 767 | Persistent work pane updated in place |

- **Ordinary Q&A**: Normal questions still return plain text with no added delay or extra output.
- **Visual & interactive reply**: Cuts output tokens by **33%** (149 vs 222) and responds **1.2s faster** while rendering interactive charts and calculators.
- **Multi-turn plan + edits**: Declarative pane updates use one model call per turn. Compared with the earlier tool-based pane benchmark (166,113 input tokens, 39.58s, seven model calls), input tokens fell by **58.2%** and response time by **31.2%**. Cache hits varied across runs.

### Display speed

Time to display the completed visual & interactive response when opening its tab (median across 18 runs):

| State | Display time |
| --- | ---: |
| Before install (Markdown table) | 159.6 ms |
| After install (Interactive UI chart, metrics, calculator) | 145.4 ms |

Interactive UI renders just as fast as standard Markdown, with no noticeable lag.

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
