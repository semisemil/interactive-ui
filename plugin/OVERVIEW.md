Ask a question in a new or existing chat.
The agent can include a table, chart or interactive controls when they fit your question.
Moving a slider or sorting a table doesn’t call the agent again.

Ask for an equation that updates with your input: “Let me vary the speed of a 10 kg object and see the values substituted into its kinetic energy formula.”
In a timed answer you can interact during playback.
If the answer offers rewind, a different edit replaces the old future.

## Try it in chat

- **Compare options:** “We ship tomorrow. How much testing should we do?”
- **Explore data:** “Show monthly sales by platform.”
- **Adjust a schedule:** “Let me move meetings around and see where they overlap.”

To try examples without sending a message, open **Interactive UI: Component gallery** in the Command Center.
Select **Source** to see how the example connects the controls to its results.

## Work panes

Ask the agent to “Create a release plan in a work pane” to keep it beside the conversation as the chat grows.
Check off tasks yourself or ask the agent to change a deadline.

Use **Copy to work pane** on an existing reply to keep your current inputs and selections.
Edits in the pane leave the original reply unchanged.

## Settings

- **Conversations:** Work panes, UI proactiveness (maximal, proactive, conservative) and automatic error repair
- **Appearance:** 10 themes, accent colors and per-component themes and sizes

## Data handling

- **CSV and JSON:** The plugin reads files only when you load or refresh them. Loading a file doesn’t send its contents to the agent or save them in a pane. You can edit selected values in a follow-up question before sending it.
- **Work panes:** The Paseo daemon stores the current pane state. The agent can read ordinary inputs, but unsent form responses remain drafts.
- **Agent provider:** The plugin adds UI instructions to the conversation and enables editing tools in pane mode. Your configured provider may receive messages you send, tool results and pane updates.

**Per-file limits:** 100,000 cells and 2 MiB by default. Raise the size limit to 10 MiB in General settings.
