# Interactive UI

Create interactive UI in agent conversations and open the same persistent surface as a work pane. Create dashboards, tables, charts, timelines and diagrams, and edit Todo lists, plans, Kanban boards, schedules, forms and calculators with OpenUI Lang. Open Interactive UI: Component gallery from Paseo's Command Center to explore live previews.

One-off chat UI uses a complete fenced openui-lang program directly, without an agent tool call. The daemon validates and projects it via an ephemeral RPC; its user edits are local to the mounted response, not saved work surfaces. Reusable work uses persisted per-agent surfaces. Agent mutations use expectedRevision and changed declarations or targeted item fields (stateEdits), preserving other values. Users can edit supported fields without sending a message until explicitly submitting a form.

The plugin uses the Paseo native workspace layout and the official OpenUI Lang core on the daemon. It does not depend on the existing Generative UI or A2UI plugins.

Requires Paseo 0.20.0 or later. Agent tools must be enabled for the chosen provider. Agent label `interactive-ui.enabled=false` excludes tool injection. Surface state remains on the owning local daemon, including after the pane closes. Explicit form submission sends selected data to the owning agent, as normal conversation input.
