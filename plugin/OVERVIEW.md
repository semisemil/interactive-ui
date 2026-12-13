# Interactive UI

Interactive UI lets you compare options, change inputs and explore data in a Paseo reply.
Ask for a separate work pane if you want to keep a view next to the chat.

## How it works

Ask for the conclusion first, then switch between independent topics in tabs.
While a reply streams, a short loading message replaces the UI code. Each view appears as soon as its block is complete.
You can select text to copy it and switch tabs without losing your input.
Changing a weight, filter or tab does not ask the model another question.

- **Choose**: Compare trade-offs with `GuidedChoice`. A recommendation does not select an option for you.
  With `WeightedChoice`, inspect the basis and scores, then adjust importance from 0 to 5.
  Ties stay visible. Zero total importance means no ranking.
  Confirm your choice separately, even if it differs from the recommendation.
- **Continue**: Standalone `QuickQuestions` delivers just the question you click.
  Beside a single decision, form or button in a `Column`, `Card` or `Row`, check any number of questions, including none, and submit once.
  For a custom action, name the sibling decision, questions and note in `Button("Send together",["scope","questions","note"])`.
  There is no fixed question-count limit.
- **Compose**: Place `TextInput`, `TextArea`, `NumberInput`, `DatePicker`, `Select`, `MultiSelect`, `Checkbox` or `Slider` where needed.
  Chat actions use the current input values without a separate save. In a work pane, expand **Included inputs** to review attached values.
  Use the selector to the right of the action to send directly or append to your draft.
  This choice affects only that action, not the default or other buttons.
  Use `InputForm` for grouped answers and required-field checks.
- **Explore**: Click a column heading to cycle through ascending, descending and original order.
  Use **Explore data** above the table to search or filter.
  Select a row and open **Ask about this** to choose a column.
  Hover over a chart to see a value without changing the selection.
  Click a mark or use the arrows to select a plot value, or walk through diagram nodes.
  Review and edit a question about the selected item before sending.
- **Browse events**: Hover over a date to preview its events.
  Select a date to filter the list and select it again to show all events.
  Select an event to open or close its details.
  In `Schedule`, choose **Edit event** to change and save the title or date.
- **Correct**: Change selections and inputs directly in chat, without a history toolbar.
  Only separate work panes offer undo, redo and the latest 20 recorded changes. The daemon retains these edits.
  Undo never recalls a message or reads a file again.
  When a broken component can be isolated, other tabs remain usable. Only you can ask the agent to fix the response.

### Examples for OpenUI authors

Use the same state variable to link controls.
The button names the input declaration, not the state variable.

```text
$note = ""
note = TextArea("Constraint",$note)
root = Column([note,Button("Use this constraint",["note"])])
```

Load a UTF-8 file from the current agent's workspace and use one filter for the table and chart:

```text
$filter = ""
root = Column([TextInput("Team",$filter),DataView("Weekly sales","data/sales.csv","Week",["Sales"],"line",$filter)])
```

The file needs columns named `Week` and `Sales`, with numeric sales values.
The filter matches text across the row, including a team column if present.
Use `Plot` with inline data for a line chart, stacked bars, scatter plot or heatmap.

## Setup

- Requires Paseo 0.20.0 or later.
- Requires `npm` on the daemon host to install locked runtime dependencies during setup.
- Requires agent tools to be enabled for your chosen provider when using persistent work panes.
- No separate API key or external account is required.

## Settings and modes

- **Form responses**: Choose direct delivery (default) or append to the message input for review.
  Override this device default on individual forms, decisions, buttons, follow-up questions and correction requests.
  Appending preserves the existing draft and does not send it.
- **Themes and accent color**: Choose Fieldwork, Ledger, Paseo, Editorial, or Soft as the device theme. Follow Paseo's accent or pick a custom color for the automatically derived palette. Both light and dark modes are supported.
- **Components**: Use the seven groups to find a component and preview its theme. For example, setting Table to Ledger leaves Timeline unchanged. Earlier group settings still apply until you override them. Choose **Default** to restore the device theme for one type or **Reset all** for the 20 listed types only.
- **Work-pane location and language**: Open persistent work panes in Paseo's collapsible right Explorer sidebar (default) or as a split pane beside chat, and follow Paseo's language or pick English / Korean in Settings.
- **Component gallery**: Open **Interactive UI: Component gallery** from the Command Center to preview components and test narrow-pane layouts.
- **Default UI mode**: In General settings choose **Chat UI only** or **Chat UI + panels** (initial default) for new conversations on this host. Before starting a conversation, the composer can override the default with **UI: Chat only** or **UI: Chat + panels**. Chat-only mode omits persistent-panel tools. The chosen mode is saved on creation, so changing the default does not change existing conversations.
- **Per-agent opt-out**: Set the agent label `interactive-ui.enabled=false` to exclude Interactive UI instructions and tools from that agent.

## Data and privacy

- Work-pane state is stored locally on the owning Paseo daemon and remains available after you close the pane.
- Numeric fields block saving and sending if conversion would change the value. Use `TextInput` for identifiers such as long order numbers.
- `DataView` reads files only after you click **Load data** or **Refresh data**. Previews cannot read files.
  Use a relative path to a regular UTF-8 CSV with a header or a JSON array of objects with scalar values.
  If plotting a value would lose precision, the table keeps the original text and the chart warns you about the omitted point.
  Maximum: 2 MiB, 10,000 rows, 100 columns and 100,000 cells. Absolute paths, hidden paths and links outside the workspace are rejected.
  A failed refresh keeps the previous data visible with a warning.
- The agent receives UI instructions and, in panel mode, work-pane tools.
  Tool results, pane updates and messages you send can reach your configured provider.
  Loading a file does not send its contents to the model. A contextual question sends only the text you review.
- The plugin does not make separate external network requests or send data to third-party services.
