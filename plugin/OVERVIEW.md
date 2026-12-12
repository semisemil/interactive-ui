# Interactive UI

Interactive UI lets agents reply with live visual interfaces in chat and maintain interactive work panes beside your conversation. Use it to view charts, metrics, tables, timelines, calendars, and diagrams, or to edit checklists, plans, Kanban boards, schedules, forms, and calculators directly inside Paseo.

## How it works

Quick one-off visuals appear directly inside a chat reply alongside normal Markdown. You can interact with sliders, calculators, and controls right in the message without saving a separate workspace surface.

For work that evolves across turns, such as a release checklist, project plan, or Kanban board, the agent opens a persistent work pane beside the chat and updates it in place as the conversation continues. You can edit items directly in the pane without triggering a new agent turn. Explicit form submissions either send answers as a normal message or add them to your message input, according to your setting.

Input forms combine text, multiline notes, numbers, dates, single and multiple choices, and checkboxes. Required fields are checked before delivery. Drafts save as you edit; persistent work-pane drafts are kept on the daemon, while one-off inline edits remain temporary. Tabs group content inside one UI and keep inputs when switching between tabs.

## Setup

- Requires Paseo 0.20.0 or later.
- Requires `npm` on the daemon host to install locked runtime dependencies during setup.
- Requires agent tools to be enabled for your chosen provider when using persistent work panes.
- No separate API key or external account is required.

## Settings and modes

- **Form responses**: In General settings, choose direct delivery to the agent (default) or adding answers to the message input for review and editing. Adding answers preserves existing message text and never sends automatically. This applies to input forms and existing choice forms on that device.
- **Themes and accent color**: Choose Fieldwork, Ledger, Paseo, Editorial, or Soft as the device theme. Follow Paseo's accent or pick a custom color for the automatically derived palette. Both light and dark modes are supported.
- **Components**: Use the seven groups to find a component and preview its theme. For example, setting Table to Ledger leaves Timeline unchanged. Earlier group settings still apply until you override them. Choose **Default** to restore the device theme for one type or **Reset all** for the 20 listed types only.
- **Work-pane location and language**: Open persistent work panes in Paseo's collapsible right Explorer sidebar (default) or as a split pane beside chat, and follow Paseo's language or pick English / Korean in Settings.
- **Component gallery**: Open **Interactive UI: Component gallery** from the Command Center to preview components and test narrow-pane layouts.
- **Default UI mode**: In General settings choose **Chat UI only** or **Chat UI + panels** (initial default) for new conversations on this host. Before starting a conversation, the composer can override the default with **UI: Chat only** or **UI: Chat + panels**. Chat-only mode omits persistent-panel tools. The chosen mode is saved on creation, so changing the default does not change existing conversations.
- **Per-agent opt-out**: Set the agent label `interactive-ui.enabled=false` to exclude Interactive UI instructions and tools from that agent.

## Data and privacy

- Work-pane state is stored locally on the owning Paseo daemon and remains available after you close the pane.
- The plugin adds compact UI instructions and work-pane tools to enabled agent sessions. Surface updates, tool results, and explicit form submissions are sent to your configured agent provider as part of the conversation.
- The plugin does not make separate external network requests or send data to third-party services.
