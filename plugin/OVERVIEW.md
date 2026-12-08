# Interactive UI

Create interactive UI in agent conversations and open the same persistent surface as a work pane. Create dashboards, tables, charts, timelines and diagrams, and edit Todo lists, plans, Kanban boards, schedules, forms and calculators with OpenUI Lang. Open Interactive UI: Component gallery from Paseo's Command Center to explore live previews.

Surface state is stored on the daemon for each agent session. An agent can change an existing surface by sending a patch. Users can edit supported fields in the pane or inline without sending a message until explicitly submitting a form.

The plugin uses the Paseo native workspace layout and the official OpenUI Lang core on the daemon. It does not depend on the existing Generative UI or A2UI plugins.

Requires Paseo 0.20.0 or later. Agent tools must be enabled for the chosen provider. Agent label `generative-a2ui.enabled=false` excludes tool injection. Surface state remains on the owning local daemon, including after the pane closes. Explicit form submission sends selected data to the owning agent, as normal conversation input.
