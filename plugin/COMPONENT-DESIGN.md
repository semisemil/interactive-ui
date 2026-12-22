# Interactive UI design guidelines

Chat, work panes and the gallery share the same controls.
A theme can change their layout and visual hierarchy, but not what an action does.

## Group related content

- Keep inputs beside the result they change. Give the group one heading and one copy action, not a copy button beside the first slider.
- Separate sections with headings and rules. Avoid a second frame around content inside a card or window.
- Put the main action where the user finishes the task. Keep the destination picker beside the send button and use the same style for both.
- Place feedback at the affected control. Explain a disabled action in place without inserting a new row.
- Show selection, recommendation and status with text or shape as well as color. Align radio buttons and checkboxes with the first line of their labels.

## Fit the available width

- Measure the space left inside the component. Wrap secondary tools before moving a control the user may press repeatedly.
- Keep numbers and short units together. Use tabular digits and right-align numeric table cells.
- Align signed bars on one zero baseline. Move labels above the bars only when the label, bar and value no longer fit together.
- Keep slider bounds beside the track. Reserve room for changing results so a longer value does not displace the step controls.
- Let board columns share the available width and scroll only below their minimum widths. Keep all seven calendar columns visible.

## Preserve context during interaction

Changing tabs keeps input drafts. Hide inactive content from both layout and accessibility navigation.
When a user changes a route, update the affected links without rearranging the diagram.
For edits that require confirmation, distinguish the preview from the saved result and keep Apply and Cancel together.

## Theme differences

Resolve the [component theme and size](client/theme.ts) before choosing a layout.
Use the same controls in settings previews and live replies.

| Theme | Layout and emphasis |
| --- | --- |
| Fieldwork | Lead with the key value. Separate table headings from rows and mark selected cards with a rail. |
| Ledger | Align labels and numbers across compact, ruled rows. |
| Paseo | Keep rows in the flow of the conversation and give secondary controls less emphasis. |
| Editorial | Use typography, whitespace and underlines instead of nested boxes. |
| Soft | Group related values on rounded pastel surfaces with generous spacing. |
| Studio | Use thin frames, aligned values and restrained status accents. |
| Aurora | Reserve light effects for headings, key values and selections. Put choice indicators on the left. |
| Glass | Put reflections behind the content and choice indicators on the right. |
| XP | Group the title and window actions in one rounded caption bar. |
| w99 | Use a square frame, navy caption, raised buttons and recessed inputs. |

[Desktop themes](client/desktop.ts) share one caption across nested content.
Keep the copy target at 32 px on web and 44 dp on mobile even when the visible caption button is smaller.
For [Aurora and Glass](client/materials.ts), apply the background to the group or its items, never both.
