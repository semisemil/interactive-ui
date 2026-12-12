# Interactive UI

[한국어](README.ko.md)

A Paseo plugin for interactive generated user interfaces in chat and dedicated work panes. It uses OpenUI Lang to generate and update persistent surfaces while keeping rendering and local interactions inside the plugin.

## Features

- Direct one-off inline UI in chat and persistent native work panes beside the conversation
- Partial declaration and targeted item updates with revision checks and stable identities
- Editable Todo lists, plans, Kanban boards, schedules, forms and calculators
- Multi-field input forms with draft saving and direct-send or message-input delivery
- Tabs inside inline UI and work panes, preserving inputs while switching tabs
- Metrics, progress, tables, charts, timelines, calendars, callouts and diagrams
- Five light and dark themes with a live preview and per-component overrides in Settings
- Narrow-pane responsive layouts, including automatic table reflow in Fieldwork
- Built-in Component gallery with interactive previews and narrow-pane toggling

## Showcase

### Inline UI in chat

| Without plugin (static Markdown) | With Interactive UI (inline OpenUI) |
| --- | --- |
| ![Without plugin response](docs/images/benchmark-inline-off.png) | ![Inline Interactive UI response](docs/images/benchmark-inline-on.png) |

### Persistent work pane beside chat

Editable checklists and milestones stay open beside the conversation and update in place across turns:

![Persistent work pane beside chat](docs/images/benchmark-work-pane.png)

### Appearance themes

Choose Fieldwork, Ledger, Paseo, Editorial or Soft in **Theme**.
In **Components**, use the seven groups to find one of 20 component types and set its theme.
For example, choose Ledger for tables and Editorial for timelines.
Select **Default** to make just that type follow the device theme again.
**Reset all** applies only to the 20 types in this list.

![Interactive UI appearance settings](docs/images/appearance-settings.png)

## Benchmark (Before vs After Install)

Measured with identical prompts before and after installing Interactive UI (`codex/gpt-6.2-sol`, median of 3 runs).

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
