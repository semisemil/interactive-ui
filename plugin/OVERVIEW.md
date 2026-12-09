# Interactive UI

Interactive UI lets agents reply with live visual interfaces in chat and maintain interactive work panes beside your conversation. Use it to view charts, metrics, tables, timelines, calendars, and diagrams, or to edit checklists, plans, Kanban boards, schedules, forms, and calculators directly inside Paseo.

## How it works

Quick one-off visuals appear directly inside a chat reply alongside normal Markdown. You can interact with sliders, calculators, and controls right in the message without saving a separate workspace surface.

For work that evolves across turns, such as a release checklist, project plan, or Kanban board, the agent opens a persistent work pane beside the chat and updates it in place as the conversation continues. You can edit items directly in the pane without triggering a new agent turn. Only explicit form submissions send your selected values back to the agent as a normal message.

## Setup

- Requires Paseo 0.20.0 or later.
- Requires `npm` on the daemon host to install locked runtime dependencies during setup.
- Requires agent tools to be enabled for your chosen provider when using persistent work panes.
- No separate API key or external account is required.

## Settings and modes

- **Visual themes, section styles and accent color**: Choose a base layout style (Fieldwork, Ledger, Paseo, Editorial, or Soft), override styles per component group, and match your Paseo UI accent color or pick a custom key color with an automatically derived palette in Paseo Settings. Both light and dark modes are supported.
- **Work-pane location and language**: Open persistent work panes in Paseo's collapsible right Explorer sidebar (default) or as a split pane beside chat, and follow Paseo's language or pick English / Korean in Settings.
- **Component gallery**: Open **Interactive UI: Component gallery** from the Command Center to preview components and test narrow-pane layouts.
- **Session mode**: Before starting an agent, pick **UI: Inline + work** (default) or **UI: Inline only** in the composer (`interactive-ui.mode=inline`) when you want inline chat UI without persistent work-pane tools.
- **Per-agent opt-out**: Set the agent label `interactive-ui.enabled=false` to exclude Interactive UI instructions and tools from that agent.

## Data and privacy

- Work-pane state is stored locally on the owning Paseo daemon and remains available after you close the pane.
- The plugin adds compact UI instructions and work-pane tools to enabled agent sessions. Surface updates, tool results, and explicit form submissions are sent to your configured agent provider as part of the conversation.
- The plugin does not make separate external network requests or send data to third-party services.
