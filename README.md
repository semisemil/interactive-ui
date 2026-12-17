# Interactive UI

[한국어](README.ko.md)

Interactive UI brings **generative UI** to Paseo. The agent chooses how to combine text, visuals, and interactive controls based on your question. You don’t need to specify a chart or ask for a form.

> We launch tomorrow. How much testing should we do?

The agent can present each option as a card showing how long it takes and what it might miss. Pick a test scope and send it with your follow-up questions in one message.

![A reply with a test scope and a follow-up question selected](docs/images/choose-a-plan.png)

## Install

Requires Paseo 0.20.0 or later and npm on the machine running the Paseo daemon. No separate API key is needed.

```sh
paseo plugin add git:semisemil/interactive-ui:plugin
```

To install from the app instead, enter `git:semisemil/interactive-ui:plugin` on the plugin installation screen.

Update with `paseo plugin update interactive-ui`.

## Try different inputs in a reply

A static table shows prices for a few quantities. With a calculator in the reply, you can move the slider to check other quantities without asking again.

| Default reply | Interactive UI |
| --- | --- |
| ![A table of costs for fixed quantities](docs/images/benchmark-inline-off.png) | ![A cost chart and a calculator with a quantity slider](docs/images/benchmark-inline-on.png) |

## Explore data in a chart

Select a bar to ask about a particular sales figure, or switch to the table to compare exact values. When you load a CSV or JSON file from your workspace, you can filter the chart and table together.

![Monthly sales chart with one platform’s sales selected](plugin/assets/inline-ui.png)

## Keep a plan beside the conversation

Ask the agent to create a plan in a work pane. The plan stays in view as the chat grows. Mark tasks complete yourself or ask the agent to update specific items.

![A launch plan in a work pane beside the conversation](docs/images/benchmark-work-pane.png)

To keep a view from an earlier reply, choose **Copy to work pane**. The copy includes your inputs and selections. Edits in the pane leave the original reply unchanged.

## Appearance

Preview styles and accent colors in **Interactive UI → Theme**. In **Components**, set a different theme or size for individual components such as tables or timelines.

![Live preview of theme and accent color settings](docs/images/appearance-settings.png)

[Conversation settings and data handling](plugin/OVERVIEW.md) · [OpenUI and A2UI runtimes](docs/a2ui.md)

## Benchmark (Before vs After Install)

Paseo 0.21.1 · `codex/gpt-6.2-sol` · low reasoning · median of three runs per condition

| Scenario | State | Time | Input tokens (cached) | Output tokens | Est. API cost (USD) | Result |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| General question (1 turn) | Before install | 7.46 s | 16,638 (6,016) | 68 | $0.0226 | Text |
| General question (1 turn) | After install | 7.18 s | 17,248 (7,552) | 67 | $0.0199 | Text |
| Cost comparison (1 turn) | Before install | 9.05 s | 16,668 (7,552) | 172 | $0.0205 | Static Markdown |
| Cost comparison (1 turn) | After install | 8.78 s | 17,278 (7,552) | 137 | $0.0215 | Chart and calculator |
| Launch plan and two edits (3 turns) | Before install | 20.01 s | 50,783 (32,000) | 466 | $0.0455 | Static Markdown |
| Launch plan and two edits (3 turns) | After install | 16.80 s | 52,409 (34,688) | 276 | $0.0416 | One work pane updated twice |

[Methodology and cost estimates](benchmark/results/paseo-tokens-20261214/README.md)

**Time to reopen a cost comparison** · 2026-12-09 · median of 18 measurements per condition

| State | Display time |
| --- | ---: |
| Before install (Markdown table) | 159.6 ms |
| After install (Interactive UI chart, metrics, calculator) | 145.4 ms |

## Development

Use Node.js 22 or later. From the repository root:

```sh
npm --prefix plugin ci
npm --prefix plugin run typecheck
npm --prefix plugin test
paseo plugin install ./plugin
```

Run `paseo plugin reload interactive-ui` to pick up local changes.

See [Release checks](plugin/tests/README.md) for the upgrade, browser and Android tests.

[Component design](plugin/COMPONENT-DESIGN.md) · [Architecture](docs/architecture/README.md)

## License

Interactive UI: [MIT License](LICENSE) · Copyright (c) 2026 semisemil

### Third-party libraries

[@openuidev/lang-core 1.3.0-no-telemetry.1](https://github.com/semisemil/openui/tree/6e7c1c3a8b2daa2d33419e466137cefadf05ab7b): [MIT License](plugin/shared/vendor/lang-core/LICENSE) · Copyright (c) 2011-2024 Thesys Inc.
