# Interactive UI component design

## Input forms and tabs

UI mode defaults use the host-scoped `session` settings document, separate from device-scoped appearance settings. `agent.create.before` stores the default in metadata only when no explicit mode is present. `agent.open.before` resolves labels before metadata and keeps legacy `work` values compatible with `panels`; existing mode-less conversations retain their prior panel-enabled behavior. Composer overrides write explicit `inline` or `panels` values, including when overriding an inline host default. The Matching colors swatch section is not shown in settings; semantic derived colors continue to render components.

Input forms and tabs have a separate `forms` style family in Settings > Components, independent of tasks and plans. Missing `forms` overrides inherit the stored `work` override for compatibility. Both Theme and Components previews include an interactive tabbed form with local-only edits and submission. Family previews include the full descendant tree, not just direct children.

The presentations share circular radios and rounded-square checkboxes aligned to the first text line. Fieldwork uses structured cards with a selection rail; Ledger uses indexed rows and ruled label bands; Paseo uses quiet controls with distinct section rules; Editorial uses open underlined inputs and typographic actions; Soft uses layered pastel washes with restrained 10–12px corners; Studio uses recessed controls with thin tinted selection borders. Aurora reserves color blooms for section headers, tone-matched metrics and selected choices. Tabs, chips, repeated rows and plot canvases stay quiet. Glass uses translucent layers, a soft top reflection and trailing choice indicators. XP uses a blue caption, ivory panels and rounded keylines; w99 uses a navy caption, gray panels and opposing bevels. Nested desktop panels share their outer caption. Each component uses either a single surface or individually styled items; neither theme paints the reply background. Native uses React Native gradients and shadows over solid fallback colors; backdrop blur is web-only. Attached questions and explicit grouped buttons resolve their own styles. Send actions and their destination pickers share a theme. Cross-block actions resolve the same Button theme and size as a standalone button. Settings previews use the same controls as live surfaces.

When panes are enabled, each rendered inline block has one **Copy to work pane** button. Its appearance follows the visible heading or action row, including component overrides. A row with an explicit `Button` uses that button's theme for copy, submission and the destination picker. If a combined submission hides that row, copy follows the heading instead. Switching tabs can move the button to a different row. The icon and hit area stay the same across themes: 32px square on web and desktop, 44dp on mobile. XP and w99 use smaller caption buttons inside those targets. During editing, disable copy without adding a row to the chat. Explain the disabled state at the copy button.

`InputForm(title, fields, $answers, submitLabel?)` groups up to 30 fields. Each field has a stable `id`, `label`, `type`, optional `required`, `hint`, and `options`. Types are `text`, `textarea`, `number`, `date` (YYYY-MM-DD), `select`, `multiselect`, and `checkbox`. `$answers` is an object keyed by field ID; `{}` is a valid initial draft. Choice options are strings. A required checkbox must be checked. Shape and choice validation also run on the daemon, and required checks run before delivery. For one choice use a required `select` field. The reader keeps the original scalar binding and draft version for saved single-choice forms.

In XP and w99, a standalone `Column` that starts with a nonempty `Text` and contains a non-text component uses that first line as its window caption. The copy action stays with the caption when assigned to that text. Nested groups keep their own headings without another title bar. Text-only columns stay unframed.

`Tabs(title, labels, children)` takes one child per unique label, with up to 12 tabs. Use `Card(title, children)` for grouped tab content. Tabs are supported as a root or directly inside `Column`; they are not workspace tabs. Inactive panels remain mounted but are hidden from layout and accessibility, preserving local inputs. Tab selection is local view state, not an agent update.

The device's General setting `formDestination` selects `send` (existing default) or `composer`. Composer preparation validates the current server revision and conflicts without sending or acknowledging a submission. The client appends answers to the owning agent's latest draft and focuses its end. A focus failure after insertion reports that the answers are already in the input, avoiding duplicate retries. No fallback silently sends an answer. Input-form drafts share existing persistent revision and conflict handling; inline drafts remain temporary.

Use Paseo's active theme, not plugin-specific hard-coded colors. Surface 0 is the page, surface 1 is the component card, and surface 2 is a nested control or track. Accent indicates the main action or selected state. Status colors communicate success, warning and danger alongside text and geometric indicators. Shared spacing uses 4, 8, 12, 16 and 24 pixels; control corners vary by theme from square rules to rounded glass capsules. Use tabular numbers for quantitative values. Distinguish primary actions, selected controls, and status pills. Explicit Card declarations establish a ruled section rather than a nested filled box. Keep slider bounds beside the track and place the label and stepper on the same row when the measured width permits. Keep short units on the number baseline. Wrap the result group before splitting an amount. Chart always uses horizontal bars with a common zero baseline for signed values. Stack labels above the bars only when the label, bar and value cannot share a row. Themes vary only the finish: Fieldwork uses 12px tracks with 3px corners, Ledger adds ticks and end caps, Paseo and Studio use thin tracks, Editorial adds end dots, Soft uses broad tracks with 4px corners, and Aurora and Glass use continuous rounded tracks. Tables use horizontal rules and right-aligned numeric cells rather than alternating filled stripes, keeping numeric columns compact on wide screens and reflowing multi-column tables on narrow Fieldwork panes. Row groups wrap in narrow panes, boards share available width and scroll horizontally only below their minimum widths, and calendars keep seven visible columns.

## Self-contained answers

For live numeric results, bind `Metric` or `Chart` to inputs in the normal renderer.
For a fixed sequence, pass an ordered list of changes to the player.
For [state playback](../docs/a2ui.md#state-playback), `Play` computes a bounded sequence from the initial data, surrounding inputs and changes. Its children are ordinary display components bound to the same frame. The default view animates editable numeric lists and shows other values by name.
Treat controls and their single result as a group. Preserve a single caption on desktop themes. Place the copy action in the caption, result heading or submit row, not beside the first slider.
For a [component sample](../docs/a2ui.md#component-samples), the fixed frame builds an inert element from validated display data. The user's sliders change the element's inline styles, not the plugin theme. Only the native action submits selected fields.
The gallery shows the same component declarations as chat, with delivery disabled. **Source** shows the complete answer fence.

For [direct editing](../docs/a2ui.md#direct-editing), use the same ruler and selection controls for ordered lengths and independent intervals.
A scaled board derives placement from order, column and size. A track preserves explicit endpoints, including gaps and overlaps. Drag the bar or either end, or use the step buttons.
Show the proposed change before saving it. Keep one local inverse in chat; the work pane owns its own history.
Never scale a board just because it has totals. A movable grid window uses a separate origin and does not move its marks. Dragging previews the cell bounds; release writes the origin once.
A switched diagram changes link styles and text, not layout. A color sample shows both the computed shade and the numeric result.

## Catalog

The same renderer is used in both agent timelines and work panes. The gallery uses the production parser and a temporary local interaction state. It does not create a session surface, persist data or send messages to an agent.

- Input: TextInput, TextArea, NumberInput, DatePicker, Checkbox, Select, MultiSelect, Slider, Grid, Button.
- Layout: Column, Row, Card, Tabs, Reveal.
- Visualization: Chart, Plot, Track, Drawing, Swatch, Diagram, Table, DataView.
- Interaction: Scene, Play, Sample.
- Information: Text, Metric.
- Decisions: GuidedChoice, InputForm.
- Tasks: Kanban.

`Button(["When?","Why?"])` submits a visible prompt alone, or offers optional follow-ups with sibling questions. `GuidedChoice` accepts `{criteria:[[id,label,weight]],basis}` instead of a recommended ID and a score array after each option's detail. Missing evidence or scores leave a plain choice. Ties and zero total weight do not force a selection.

Gallery examples combine these components into project workspace, dashboard, data and activity, planning overview, interactive controls and layout previews. Command Center: Interactive UI: Component gallery. Source is available on demand for each example. The gallery offers available-width and 360-pixel narrow-pane previews without changing the saved surface.

The agent requests compact component syntax by group. New UI appearance stays entirely inside the renderer and does not add style properties to OpenUI declarations. Full instructions remain opt-in. Kanban and editable Table bind stable item IDs and save item edits without an agent message. The month projection validates real dates; Kanban validates column membership. Diagram uses Pele on the daemon to render directed graphs with left-to-right or top-to-bottom layout, including cycles. The client displays themeable SVG in Paseo HtmlFrame, with local node selection; the same graph declarations work in wide and narrow panes. The historical reader projects saved presentations and lessons into the current components without rewriting their declarations.

Inline responses use ruled sections without an extra outer frame. Adjacent metrics share a responsive row, numeric values retain precision with digit grouping, optional tone and chart unit are semantic (not style instructions). Remove routine counts, redundant scales, and persistent local-state notices; show action feedback only at the affected control.
