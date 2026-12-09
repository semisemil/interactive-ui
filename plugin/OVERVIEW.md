# Interactive UI

Create interactive UI in agent conversations and open the same persistent surface as a work pane. Create dashboards, tables, charts, timelines and diagrams, and edit Todo lists, plans, Kanban boards, schedules, forms and calculators with OpenUI Lang. Choose between Fieldwork, Ledger and Paseo visual themes in Paseo Settings, or open Interactive UI: Component gallery from Paseo's Command Center to explore live previews.

One-off chat UI uses complete fenced openui-lang programs directly, without an agent tool call. Multiple programs in one response render independently, preserving surrounding Markdown. The daemon validates and projects each via an ephemeral RPC; its user edits are local to the mounted response, not saved work surfaces. Reusable work uses persisted per-agent surfaces. Agent mutations use expectedRevision and changed declarations or targeted item fields (stateEdits), preserving other values. Users can edit supported fields without sending a message until explicitly submitting a form.

For a new agent that only needs temporary chat UI, select **UI: Inline only** in the composer (CLI label `interactive-ui.mode=inline`). None of the four persistent-work tools is registered with that session. The default **UI: Inline + work** retains both capabilities. Paseo registers tools when a session opens, not on individual turns, so choose the mode before starting the agent.

The plugin uses the Paseo native workspace layout and the official OpenUI Lang core on the daemon. It does not depend on the existing Generative UI or A2UI plugins.

Requires Paseo 0.20.0 or later. Agent tools must be enabled for the chosen provider. Agent label `interactive-ui.enabled=false` excludes tool injection. Surface state remains on the owning local daemon, including after the pane closes. Explicit form submission sends selected data to the owning agent, as normal conversation input.
