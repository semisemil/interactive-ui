# UI Authoring Guide

Both runtimes use `openui-lang` for replies and `openui-pane` for work panes.
OpenUI runs declarations directly. The optional A2UI runtime compiles the same declarations into a component graph and data bindings.
Changing where a reply appears does not change its runtime.

## Compact authoring

See the [agent syntax](../plugin/shared/authoring.ts) for available calls, the [catalog](../plugin/shared/catalog.ts) for validation and the [gallery](../plugin/shared/gallery.ts) for runnable examples.
Keep stable IDs for items the agent may edit later. A pane update identifies the pane and its expected revision.

```openui-pane
["plan","Launch"]
$tasks=[["load","Load test"]]
$dates=[["beta","Beta","2026-12-17","pending"]]
Column([Table("Tasks",{edit:["done"]},$tasks),Table("Milestones",{edit:["date","status"]},$dates)])
```

```openui-pane
["plan",1,["tasks","load","done",true],["dates","beta","date","2026-12-18"]]
```

The second block edits two items by ID and field name, not by array position.
An update containing only named declarations leaves the root in place.
A new top-level call replaces it.
You can still request the declaration named `root` when reading a pane.

### Short rows

When a pane omits `root=`, lists created with short rows or empty lists retain the short format on read.
Edit a row by its ID and field name, not by its position.

## State playback

Use a formula for a result that depends only on current inputs.
Use [Play](../plugin/shared/play.ts) when the intermediate states matter.
Describe the initial data and changes; the renderer provides the playback controls.

### Editable array playback

Track items by identity rather than value so equal values remain distinguishable when stepping forward or backward.
Editing the starting list generates a new sequence.

### Linked views

All views in a player share one cursor. Selecting a point in a history plot moves the other views to the same step.

## Direct editing

Use a board when order and size determine placement. Use a track when gaps and overlaps have meaning.
A movable grid window changes its origin without moving the underlying marks.

### Direct manipulation with shared values

Bind each editable coordinate in a [Scene](../plugin/shared/scene.ts) to one local value.
Other views can derive labels, measurements and positions from it. A computed coordinate is not a drag target.
For example, [two shared boundaries](../plugin/tests/browser/scene-cases/holdout.openui) define three adjacent spans.

A proposed change must be valid in every linked view. An invalid drag keeps the last valid preview.

- `live`: release commits one edit. Each keyboard step commits one edit.
- `apply`: preview several changes, then apply them together or cancel without writing history. Resolve the preview before copying to a pane.

Inline undo reverts the last edit. Work panes use shared undo and redo history.

## Component samples

Use `Sample` for a supplied static element. Controls update the inert preview without running application code.
Only the surrounding UI can submit selected values.

## Custom previews

The [retired document format](architecture/decisions/ADR-0008-remove-custom-preview.md) does not execute when reopened.

## A2UI compatibility

This plugin uses a [Google A2UI v1.0 message subset](https://a2ui.org/specification/v1_0/agent_to_renderer.json) with a **custom catalog**, not the full Basic catalog. Both protocols share rendering, validation, editing and pane history. Protocol selection is pinned at conversation creation; changing the host default does not migrate existing documents.

New chat answers, pane commands and render-tool sources accept compact syntax only. Native JSON fences remain ordinary Markdown. Saved native panes accept compact edits to named components and state without translating the rest of the graph. Undo and redo restore the source format with its state.

In a mixed pane, a native read may show `{"@input":"/qty"}` in a formula or a list of input references.
This catalog reference selects the editor bound to that path in the current tree, even if an update replaced the original editor.
An ordinary `{"@path":"/qty"}` binding reads the value itself.
Native IDs need not be OpenUI variable names.
Generated controls keep existing sibling IDs intact, even when the sibling is temporarily absent from the visible layout.
When a compact edit replaces a preset in native JSON, the pane retires only the generated controls and data it no longer needs.
Other definitions, including disconnected ones, retain their references. Pane history stores this ownership locally, not in the model's read response.

Copying an answer to a pane keeps unsubmitted forms private even when the layout has hidden them.
Reopening a form restores its draft, including when another draft controls the layout.
A disconnected form cannot claim a text edit just because it shares the same path.
If free text can select any component as a child, use separate bindings for private answers and ordinary inputs. A snapshot cannot tell which editor last changed a shared value, so the pane protects a possible draft.

Saved v0.9, v0.9.1 and v1.0 native pane records remain readable. Only component bindings use `@path`; `updateDataModel.path` remains unprefixed.
Historical compact presets expand into standard controls, displays and samples without replacing the authored source. Previously annotated images display a read-only `Unsupported view` instead of loading an image.

- `updateComponents` replaces definitions by ID. `updateDataModel` replaces the specified value (explicit null deletes the key), or the complete object when the path is omitted or `/`. Use simple ASCII keys, nested objects and existing array indices. Editable properties require a path and an initialized value.
- The plugin catalog includes layout, text, inputs, decisions, charts, tables, planning and other plugin components. See [component schemas](../plugin/shared/catalog.ts) and [compact examples](../plugin/shared/gallery.ts). Use `Button` with a label and field IDs for local submission; no remote action execution.
- This is a completed-message transport, not a streaming A2UI client. It does not implement arbitrary catalogs, templates, function RPC, automatic data sharing, theme payloads, JSON Pointer escapes, or declarative deletion. Invalid updates and stale revisions do not overwrite the existing pane.
