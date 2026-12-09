# Interactive UI

[한국어](README.ko.md)

A Paseo plugin for interactive generated user interfaces in chat and dedicated work panes. It uses OpenUI Lang to generate and update persistent surfaces while keeping rendering and local interactions inside the plugin.

## Features

- Direct one-off inline UI in chat and persistent native work panes beside the conversation
- Partial declaration and targeted item updates with revision checks and stable identities
- Editable Todo lists, plans, Kanban boards, schedules, forms and calculators
- Metrics, progress, tables, charts, timelines, calendars, callouts and diagrams
- Three built-in visual themes (**Fieldwork**, **Ledger**, **Paseo**) with live preview in Settings, supporting both light and dark modes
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

### Appearance themes (`Fieldwork`, `Ledger`, `Paseo`)

Choose a visual presentation per device in Paseo Settings with clickable theme thumbnails and a live interactive preview:

![Interactive UI appearance settings](docs/images/appearance-settings.png)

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
