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
- **Try a change.** Check how items fit, adjust an interval, or change an input and see the result. You can also adjust a supplied button and send just the selected values.
- **Explore explanations.** Step through a solution or check your understanding with a quiz.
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

> My rectangle is 9 cm wide and 4 cm tall. Use two number inputs and formulas to show its area and perimeter as I edit.

Change the dimensions to 7 cm and 3 cm. The area becomes 21 cm² and the perimeter becomes 20 cm.

> Here is my button: `<button style="background:#2453ac;color:white;padding:8px 16px">Add</button>`.
> Let me adjust the vertical and horizontal padding with two sliders, then send you my choice.

For a static button with inline styles, the reply can show your button immediately.
Move the sliders to change its padding and use the action below them to send only the chosen values.
Moving the sliders does not run the project, edit its files or start a new agent turn.

In Paseo's Command Center, open **Interactive UI: Component gallery**.
In **Size a component**, adjust the padding of the supplied button.
In **Selection sort**, change the numbers and replay comparisons and swaps.
In **Boss damage**, adjust attack, defense or hits per second and step through the fight. Remaining health, damage and elapsed time change together.
In **Shelf space**, select a tool and a destination to see how much room would remain. Apply or cancel the change.
In **Shared room**, drag a booking to move it or drag either end to resize it. Check for overlaps before applying your changes.
In **Two fixed centers**, drag either edge to change how far the paint spreads on both sides of a fixed point.
In **Move and trim**, keep the voice fixed, move the sound effect or trim one end, then apply the edits together.
Both examples use [the same scale and shared values](docs/a2ui.md#direct-manipulation-with-shared-values).
**Alternate routes**, **Move the frame** and **Choose a color** let you test connections, drag a frame over fixed points and see a color as you mix it.
In **Cargo route**, choose a stop or a chart point to move the route, distance and cargo together.
In **Place paired pins**, toggle a cell and its reflection with one press. See [linked views](docs/a2ui.md#linked-views) and [direct editing](docs/a2ui.md#direct-editing) for the syntax.
Select **Source** to see the code for that example.
Select **Narrow pane** to preview the layout at a smaller width.
The gallery does not send messages or read your files.
In a chat reply, you can send the settings you choose to the agent or add them to your message draft.

<details>
<summary>Supported inputs and display formats</summary>

- **Inputs:** Text, number and date fields, single and multiple selections, and checkboxes can appear on their own or together in a form. Sliders let you adjust a value directly.
- **Comparisons:** Choice cards show trade-offs. Comparison tables let you switch the baseline or hide matching rows.
- **Visualizations:** Line charts, stacked bars, scatter plots, heatmaps and step-by-step diagrams.
- **Calculations:** Change an input to see a total with conditional shipping or compare damage per second against time to defeat a boss.
- **Explanations:** Expand supporting notes or get hints and feedback on a quiz.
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

**Proactive UI** is on by default. Turn it off in General to use UI only when needed, starting with the next session.

In **Interactive UI → Component usage**, search for a component by name and switch it on or off.
For example, turn off **Quiz** to keep step-by-step explanations without knowledge checks.
Existing conversations and work panes are unaffected.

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
The example uses a fixed price of $24 per seat. Two number inputs can make both quantity and unit price editable.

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

On 2026-12-22 we compared Paseo 0.22.1 with and without Interactive UI 0.5.0 using GPT-6.1 Terra, medium reasoning and auto-review. We ran each scenario five times per setup in fresh chats, alternating which setup went first.

Each cell shows the median **before → after installation (change)**. Code review includes three turns: review, rollout checklist and edit. The other scenarios use one turn each. For all four, we summed the four sessions per repeat before taking the median.

| Scenario | Time (s) | Total tokens | API equivalent (USD) |
| --- | ---: | ---: | ---: |
| General question | 4.309 → 4.475 (+3.852%) | 12,383 → 13,122 (+5.968%) | $0.00111700 → $0.00109640 (-1.844%) |
| Cost comparison | 6.966 → 6.893 (-1.048%) | 12,565 → 13,278 (+5.674%) | $0.00192700 → $0.00178640 (-7.296%) |
| Log analysis | 28.770 → 26.451 (-8.060%) | 45,358 → 72,642 (+60.153%) | $0.01203090 → $0.02315510 (+92.464%) |
| Code review and rollout | 45.347 → 41.166 (-9.220%) | 138,603 → 114,839 (-17.145%) | $0.02978205 → $0.02935090 (-1.448%) |
| All four | 86.488 → 79.641 (-7.917%) | 208,566 → 212,624 (+1.946%) | $0.04529155 → $0.05448535 (+20.299%) |

Log analysis had the largest cost increase. The full worker log appeared in four of five installed sessions and the full API CSV in three. Neither appeared in full before installation. These runs do not isolate the effect of the plugin instructions.

**Chromium 149 checks:** We opened all 20 installed chats. All five HTTP answers had three sentences, both examples and no UI. All five seat calculators matched their stated baselines at 75, 0 and 7 seats. Four showed quarterly charts. Seven seats added $2,016 per year, for a total of $23,856 at the Q4 rate or $19,566 if the same four quarters repeat.

The five log sliders passed all 85 threshold checks. All five code reviews had selectable choices and saved both checklist revisions. Two made only the requested edit. One added a separate checked row, and two split an existing row. We saw no display errors or browser crashes. These were automated checks, not a first-time user study.

Total tokens include input and output. We used [standard rates](https://developers.openai.com/api/docs/pricing#text-tokens) of $1.00 for uncached input, $0.05 for cached input and $5.00 for output per million tokens, calculated each session’s cost, then took the median. These estimates are not actual charges. [See interquartile ranges, five-run totals and all 40 sessions.](benchmark/results/paseo-tokens-20261221/README.md)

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
