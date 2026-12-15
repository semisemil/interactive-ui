# Interactive UI component design

## Input forms and tabs

UI mode defaults use the host-scoped `session` settings document, separate from device-scoped appearance settings. `agent.create.before` stores the default in metadata only when no explicit mode is present. `agent.open.before` resolves labels before metadata and keeps legacy `work` values compatible with `panels`; existing mode-less conversations retain their prior panel-enabled behavior. Composer overrides write explicit `inline` or `panels` values, including when overriding an inline host default. The Matching colors swatch section is not shown in settings; semantic derived colors continue to render components.

Input forms and tabs have a separate `forms` style family in Settings > Components, independent of tasks and plans. Missing `forms` overrides inherit the stored `work` override for compatibility. Both Theme and Components previews include an interactive tabbed form with local-only edits and submission. Family previews include the full descendant tree, not just direct children.

The six presentations share circular radios and rounded-square checkboxes aligned to the first text line. Fieldwork uses structured cards with a selection rail; Ledger uses indexed rows and ruled label bands; Paseo uses quiet controls with distinct section rules; Editorial uses open underlined inputs and typographic actions; Soft uses layered pastel washes with restrained 10–12px corners; Studio uses recessed controls with thin tinted selection borders. Attached questions and explicit grouped buttons resolve their own styles. Settings previews use the same controls as live surfaces.

`InputForm(title, fields, $answers, submitLabel?)` groups up to 30 fields. Each field has a stable `id`, `label`, `type`, optional `required`, `hint`, and `options`. Types are `text`, `textarea`, `number`, `date` (YYYY-MM-DD), `select`, `multiselect`, and `checkbox`. `$answers` is an object keyed by field ID; `{}` is a valid initial draft. Choice options are strings. A required checkbox must be checked. Shape and choice validation also run on the daemon, and required checks run before delivery. Existing `Form` and `ChoiceForm` syntax remains unchanged.

`Tabs(title, labels, children)` takes one child per unique label, with up to 12 tabs. Use `Card(title, children)` for grouped tab content. Tabs are supported as a root or directly inside `Column`; they are not workspace tabs. Inactive panels remain mounted but are hidden from layout and accessibility, preserving local inputs. Tab selection is local view state, not an agent update.

The device's General setting `formDestination` selects `send` (existing default) or `composer`. Composer preparation validates the current server revision and conflicts without sending or acknowledging a submission. The client appends answers to the owning agent's latest draft and focuses its end. A focus failure after insertion reports that the answers are already in the input, avoiding duplicate retries. No fallback silently sends an answer. Input-form drafts share existing persistent revision and conflict handling; inline drafts remain temporary.

Use Paseo's active theme, not plugin-specific hard-coded colors. Surface 0 is the page, surface 1 is the component card, and surface 2 is a nested control or track. Accent indicates the main action or selected state. Status colors communicate success, warning and danger alongside text and geometric indicators. Shared spacing uses 4, 8, 12, 16 and 24 pixels; control corners vary by theme from square rules to 10px curves. Use tabular numbers for quantitative values. Distinguish primary actions, selected controls, and status pills. Explicit Card declarations establish a ruled section rather than a nested filled box. Metrics put the value ahead of the label; adjacent values use a thin dividing rule. Chart always uses horizontal bars with a common zero baseline for signed values. Narrow views stack labels above the same bars. Themes vary only the finish: Fieldwork uses 12px tracks with 3px corners, Ledger adds ticks and end caps, Paseo and Studio use thin tracks, Editorial adds end dots, and Soft uses broad tracks with 4px corners. Callouts pair a geometric tone emblem with hairline framing instead of heavy filled stripes. Tables use horizontal rules and right-aligned numeric cells rather than alternating filled stripes, keeping numeric columns compact on wide screens and reflowing multi-column tables on narrow Fieldwork panes. Row groups wrap in narrow panes, boards share available width and scroll horizontally only below their minimum widths, and calendars keep seven visible columns.

## Catalog

The same native renderer is used in both agent timelines and work panes. The gallery uses production OpenUI parsing and a temporary local interaction state. It does not create a session surface, persist data or send messages to an agent.

- Layout: Column, Row, Card, Text.
- Summary: Metric, Badge, Callout, Progress.
- Work: Todo, Plan, Kanban, Schedule (editable).
- Data: Chart, Comparison, Table, Timeline.
- Organize: Board, Calendar (read-only overview); Diagram (selectable directed links).
- Forms: ChoiceForm, Form alias, Calculator (editable).

Gallery examples combine these components into project workspace, dashboard, data and activity, planning overview, interactive controls and layout previews. Command Center: Interactive UI: Component gallery. Source is available on demand for each example. The gallery offers available-width and 360-pixel narrow-pane previews without changing the saved surface.

The agent requests compact component syntax by group. New UI appearance stays entirely inside the renderer and does not add style properties to OpenUI declarations. Full instructions remain opt-in. Kanban and Schedule bind stable item IDs and save item edits without an agent message. Schedule validates real dates; Kanban validates column membership. Diagram uses Pele on the daemon to render directed graphs with left-to-right or top-to-bottom layout, including cycles. The client displays themeable SVG in Paseo HtmlFrame, with local node selection; the same graph declarations work in wide and narrow panes. Existing Board and Calendar programs stay compatible as read-only overviews.

Inline responses use ruled sections without an extra outer frame. Adjacent metrics share a responsive row, numeric values retain precision with digit grouping, optional tone and chart unit are semantic (not style instructions). Remove routine counts, redundant scales, and persistent local-state notices; show action feedback only at the affected control.
