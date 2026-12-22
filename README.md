# Interactive UI

[한국어](README.ko.md)

Interactive UI is a Paseo plugin that lets you **work directly with an agent’s reply**.
Adjust what matters most in a comparison, then send your choice and follow-up questions together.
Keep a plan or checklist beside the chat and edit it with your agent.

![A test plan and a follow-up question selected for one reply](docs/images/choose-a-plan.png)

## Install in Paseo

Requires Paseo 0.20.0 or later.

Enter `git:semisemil/interactive-ui:plugin` in Paseo’s plugin installation screen or run:

```sh
paseo plugin add git:semisemil/interactive-ui:plugin
```

## Features

### Compare options and reply once

Start a new conversation and ask a question as usual.

> We ship tomorrow, but a full regression test takes two days.
> Should we run a one-hour smoke test or spend half a day testing login and payments?

The agent’s recommendation is separate from your choice.
If catching payment failures matters more than saving time, adjust the weights to see how the ranking changes.
Gather answers to several questions, add a follow-up, then send everything together or edit it in the composer.

### Change the numbers without asking again

At $24 per seat per month, what happens when your team grows from 75 to 82?
A static table only shows the quantities you asked about.
Move the slider in the reply to see the monthly cost rise from $1,800 to $1,968 without another agent call.

| Regular chat | With Interactive UI |
| --- | --- |
| ![Monthly cost for 50, 75 and 100 seats](docs/images/benchmark-inline-off.png) | ![Spend chart and a calculator set to 75 seats at $24 each](docs/images/benchmark-inline-on.png) |

### Ask about a specific data point

Select the December Steam bar to ask about that month’s sales, or switch to the table to sort the monthly figures.
When you open a CSV or JSON file from your workspace, you can filter the table and chart together.

![Moon Shop sales in a stacked chart with December Steam sales selected](plugin/assets/inline-ui.png)

### Explore how things work

Drag a meeting along a timeline to find scheduling conflicts, or step through a sorting algorithm to see which numbers it compares and swaps.

Open **Interactive UI: Component gallery** in Paseo’s Command Center to try examples without sending messages or reading files.

## Work panes beside chat

> Open a release checklist with deadlines in a work pane.

The plan stays in view as the conversation grows.
Check off tasks yourself or ask the agent to mark just the login and payment tests as done.
You can review the change history and undo edits.

![Persistent work pane beside chat](docs/images/benchmark-work-pane.png)

Choose **Copy to work pane** on an existing reply to bring your current selections and inputs with you.
Editing the copy leaves the original reply unchanged.

## Settings

In **Interactive UI** settings, choose whether new conversations include work panes and how often the agent suggests interactive replies.
You can turn off individual features such as quizzes.

Choose from 10 themes, adjust the accent color, or give tables and charts different themes and sizes.

![Interactive UI appearance settings](docs/images/appearance-settings.png)

## Benchmark

- **Environment:** Paseo 0.22.1 / Interactive UI 0.5.0
- **Model:** GPT-6.1 Terra (medium reasoning)
- **Measurement:** Median of five runs per setup, percentage change from baseline

| Scenario | Reply after installation | Setup | Time (s) | Total tokens | Estimated API cost (USD) |
| --- | --- | --- | ---: | ---: | ---: |
| General question | Plain text | Before | 5.732 | 12,408 | $0.00266880 |
|  |  | After | 5.433 | 13,260 | $0.00119380 |
|  |  | Change | -5.216% | +6.867% | -55.268% |
| Cost comparison | Seat cost calculator | Before | 13.322 | 25,093 | $0.00343380 |
|  |  | After | 7.279 | 13,394 | $0.00171880 |
|  |  | Change | -45.361% | -46.623% | -49.945% |
| Log analysis | Latency threshold slider | Before | 33.225 | 50,850 | $0.01427990 |
|  |  | After | 27.612 | 47,521 | $0.01276380 |
|  |  | Change | -16.894% | -6.547% | -10.617% |
| Code review and rollout | Rollout checklist | Before | 48.711 | 111,434 | $0.02984810 |
|  |  | After | 45.764 | 108,098 | $0.02468575 |
|  |  | Change | -6.050% | -2.994% | -17.295% |

[Data and cost assumptions](benchmark/results/paseo-tokens-20261222/runs.json)

## Developer resources

- [Architecture](docs/architecture/README.md)
- [UI design guidelines](plugin/COMPONENT-DESIGN.md)
- [UI Authoring Guide](docs/ui-authoring.md)
- [Tests and release checks](plugin/tests/README.md)

## License

Interactive UI is distributed under the [MIT License](LICENSE).
Copyright (c) 2026 semisemil

## Third-party licenses

This plugin includes a telemetry-free build of [@openuidev/lang-core 1.3.0-no-telemetry.1](https://github.com/semisemil/openui/tree/6e7c1c3a8b2daa2d33419e466137cefadf05ab7b).

Copyright (c) 2011-2024 Thesys Inc. ([MIT License](plugin/shared/vendor/lang-core/LICENSE))
