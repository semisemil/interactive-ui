# Interactive UI

[한국어](README.ko.md)

A Paseo plugin for interactive generated user interfaces in chat and dedicated work panes. It uses OpenUI Lang to generate and update persistent surfaces while keeping rendering and local interactions inside the plugin.

## Features

- Generated inline UI and persistent native work panes
- Partial updates with revision checks and stable item identities
- Editable Todo lists, plans, Kanban boards, schedules, forms and calculators
- Metrics, progress, tables, charts, timelines, calendars and diagrams
- Component gallery with interactive previews and a narrow-pane mode
- Paseo theme integration

## Install in Paseo

Requires Paseo 0.20.0 or later and npm on the daemon host.

```sh
paseo plugin add git:semisemil/interactive-ui:plugin
```

In Paseo's plugin installation screen, enter the source `git:semisemil/interactive-ui:plugin`. Installation fetches the GitHub repository and prepares the locked runtime dependencies automatically. No Gemini API key is needed.

Update a Git-installed copy with `paseo plugin update generative-a2ui`.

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
paseo plugin reload generative-a2ui
```

The installed runtime ID remains `generative-a2ui` for compatibility with existing surfaces. The user-facing name is Interactive UI.

## Project documentation

- [Plugin overview](plugin/OVERVIEW.md)
- [Component design](plugin/COMPONENT-DESIGN.md)
- [Architecture](docs/architecture/README.md)
- [Protocol benchmark](benchmark/README.md) and [selection report](benchmark/REPORT.md)

The benchmark uses a separate package and synthetic workloads. It requires a Gemini API key only when running live model trials, not when using the plugin.
