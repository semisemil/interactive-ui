# Interactive UI

Interactive UI lets agents reply with interactive views inside Paseo chat and open work panes beside the conversation.

## How it works

- **In chat:** Agents render interactive views inside chat replies.
  Submitting a form, choice, or follow-up question sends your answer to the agent or adds it to your message input.

- **Work panes:** Agents can open a work pane beside chat and update individual items across turns.
  You can also copy a chat view and its current edits into a separate work pane.

- **Runtimes:** Interactive UI uses **OpenUI** by default and also supports **A2UI**.

## Requirements

Requires **Paseo 0.20.0 or later**.

## Capabilities

- **Data and charts:** Explore interactive tables, charts, diagrams, and workspace CSV or JSON files.

- **Decisions and forms:** Compare options, pick follow-up questions, fill out forms, and use calculators.

- **Planning:** Track checklists, plans, Kanban boards, calendars, schedules, and timelines.

- **Customization:** Preview components in the gallery and customize themes, layout, and behavior in Settings.

## Data and limits

- **Workspace files:** Files are read only when you load or refresh data, and their contents are not sent to the model.
  CSV and JSON files inside the workspace have a default limit of 2 MiB per file. You can raise it to 10 MiB in General settings.
  Each dataset can contain up to 100,000 cells.

- **Local storage:** Work-pane state and history are stored locally on the Paseo daemon.

- **Agent provider:** Enabled sessions add UI instructions to the system prompt, and panel mode adds work-pane tools.
  Submitted messages, tool results, and pane updates can be sent to your configured agent provider.

- **Network:** The plugin makes no external network requests and sends no data to third-party services.
