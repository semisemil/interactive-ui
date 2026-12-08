# Interactive UI component design

Use Paseo's active theme, not plugin-specific hard-coded colors. Surface 0 is the page, surface 1 is the component card, and surface 2 is a nested control or track. Accent indicates the main action or selected state. Status colors communicate success, warning and danger alongside text. Shared spacing uses 4, 8, 12, 16 and 24 pixels; control corners use 6px and grouped work surfaces use 8px. Use tabular numbers for quantitative values. Distinguish primary actions, selected controls, and status pills. Explicit Card declarations establish a ruled section rather than a nested filled box. Metrics put the value ahead of the label; adjacent values use a thin dividing rule. Quantitative comparisons use a point-and-stem scale with shared tick marks, muted stems, and an accent endpoint; signed values share one zero baseline. Tables use horizontal rules and right-aligned numeric cells rather than alternating filled stripes. Row groups wrap in narrow panes, tables and boards share available width and scroll horizontally only below their minimum widths, and calendars keep seven visible columns.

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
