# Interactive UI

Interactive UI lets agents reply with interactive views inside Paseo chat and open work panes beside the conversation.

## How it works

- **In chat:** Agents render interactive views inside chat replies.
  Submitting a form, choice, or follow-up question sends your answer to the agent or adds it to your message input.
  **Proactive UI** is on by default. Turn it off in General to use UI only when needed, starting the next time a session opens on this host.

- **Work panes:** Agents can open a work pane beside chat and update individual items across turns.
  You can also copy a chat view and its current edits into a separate work pane.

- **Runtimes:** Interactive UI uses **OpenUI** by default and also supports **A2UI**.

## Requirements

Requires **Paseo 0.20.0 or later**.

## Capabilities

- **Data and charts:** Explore interactive tables, charts, diagrams, and workspace CSV or JSON files.
  In Table and DataView, select **Explore** beside the row count to search or filter. The toolbar wraps from one row to two in narrow views.

- **Decisions and forms:** Compare options, pick follow-up questions, fill out forms, and use calculators.
  Multiple questions in one view, across tabs, or across separate UI blocks in the same reply share a single submit bar with a compact summary of your selections.

- **Planning:** Track checklists, plans, Kanban boards, calendars, schedules, and timelines.

- **Customization:** Preview components in the gallery and choose from six themes, including Studio, in Settings. Set the theme and size for individual component types, and let the secondary accent follow the primary color or choose it separately.

## Data and limits

- **Workspace files:** Files are read only when you load or refresh data, and their contents are not sent to the model.
  CSV and JSON files inside the workspace have a default limit of 2 MiB per file. You can raise it to 10 MiB in General settings.
  Each dataset can contain up to 100,000 cells.

- **Local storage:** Work-pane state and history are stored locally on the Paseo daemon.

- **Agent provider:** Enabled sessions add UI instructions to the system prompt, and panel mode adds work-pane tools.
  Submitted messages, tool results, and pane updates can be sent to your configured agent provider.

- **Network:** The plugin makes no external network requests and sends no data to third-party services.

## Third-party licenses

This plugin includes a telemetry-free build of [@openuidev/lang-core 1.3.0-no-telemetry.1](https://github.com/semisemil/openui/tree/6e7c1c3a8b2daa2d33419e466137cefadf05ab7b).

Copyright (c) 2011-2024 Thesys Inc. — [MIT License](shared/vendor/lang-core/LICENSE)
