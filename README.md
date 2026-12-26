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
Reopen the pane to continue from the last saved changes.

![Persistent work pane beside chat](docs/images/benchmark-work-pane.png)

Choose **Copy to work pane** on an existing reply to bring your current selections and inputs with you.
Editing the copy leaves the original reply unchanged.

## Settings

In **Interactive UI** settings, choose whether new conversations include work panes, set how proactively the agent uses interactive replies (Maximal, Proactive, or Conservative), and toggle automatic one-shot error repair.
Run `/iui` in chat to turn the previous reply into an interactive UI or request one directly.

Choose from 10 themes, adjust the accent color, or give tables and charts different themes and sizes.

![Interactive UI appearance settings](docs/images/appearance-settings.png)

## Benchmark

**Environment:** Windows, Paseo 0.22.4, Codex CLI 0.179.0, Node 22.17.1, Interactive UI 0.6.0<br>
**Model:** GPT-6.1 Terra / medium / auto-review<br>
**Measurement:** December 24, 2026, five paired runs per scenario, medians per session. Code review includes all three turns. Estimates use fixed token rates and observed cache hits, not actual billing.

| Scenario | Installed response | Condition | Time (s) | Total tokens | Estimated API cost (USD) |
|---|---|---|---:|---:|---:|
| Plain question | Text | Before | 5.424 | 12,407 | 0.00275180 |
|  |  | After | 4.887 | 13,392 | 0.00118320 |
|  |  | Change | -9.898% | +7.939% | -57.003% |
| Cost comparison | Seat calculator | Before | 6.335 | 12,541 | 0.00294180 |
|  |  | After | 7.162 | 13,581 | 0.00217320 |
|  |  | Change | +13.050% | +8.293% | -26.127% |
| Log analysis | p95 threshold slider | Before | 27.893 | 48,673 | 0.01338010 |
|  |  | After | 29.468 | 53,889 | 0.01596335 |
|  |  | Change | +5.646% | +10.716% | +19.307% |
| Code review and rollout | Choice and checklist | Before | 48.599 | 111,189 | 0.03137335 |
|  |  | After | 53.713 | 160,004 | 0.02987030 |
|  |  | Change | +10.522% | +43.903% | -4.791% |

In the installed sessions, the seat calculator passed 15/15 checks and the log threshold slider passed 85/85. Three of five cost replies included a chart. All five code reviews offered selectable alternatives. Four checklists updated; one pane read was blocked by automatic approval review. Two updates also reworded an existing step; the other two inserted an extra activation step. The table includes incomplete outcomes.

[Measurements and checks](benchmark/results/paseo-tokens-20261224-quickjs/README.md) | [Cost calculation](benchmark/PROTOCOL.md#집계)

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
