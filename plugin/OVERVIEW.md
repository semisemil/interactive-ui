# Interactive UI

Interactive UI brings **generative UI** to Paseo. The agent chooses a format that fits your question. It might illustrate a trend with a chart or explain trade-offs on cards you can select directly in the reply.

## Get started

You need Paseo 0.20.0 or later and npm on the machine running the Paseo daemon.
The plugin needs no separate API key.

Start a new conversation and ask a question as usual.
**Proactive UI** is on by default. Turn it off in **Interactive UI → General** to use UI only when needed, starting with the next session.

- **Explore a reply:** Open **Explore** to search, sort or filter a table. You can also adjust the weights in a comparison. Neither action needs another agent call.
- **Format text in place:** Table cells, tab labels and other display strings support `**bold**`, `*italic*`, `~~strikethrough~~`, `` `code` `` and `<u>underline</u>`. Typed answers and imported file data stay literal.
- **Change assumptions:** Change a choice or move a slider to update the numbers in a table, the chart and a short explanation together. When comparing products, switch the baseline or hide shared rows.
- **Follow an explanation:** Choose a point on a chart to see the corresponding position on a route. Move back and forth to compare paths, overlapping events or a narrowing range. Fixed steps and quizzes with hints are available too.
- **Check the fit:** Select an item and a destination to see what would fit before applying a move or swap. Drag a time bar or either end to see gaps and overlaps as you edit.
- **Edit linked values:** Drag an edge to change both sides of a fixed center, or trim one end of a recording without moving the other. The same value can update positions, measurements and a conclusion together. Try **Two fixed centers** and **Move and trim** in the component gallery.
- **Edit in place:** Move one card, drag a frame over fixed marks, toggle paired cells on a grid or check which lines of a draft exceed a character limit.
- **Try your own component:** Give the agent the code for a button and ask for sliders to adjust its padding. A static button with inline styles can appear directly in the reply without running a script, launching your app or editing the original file.
- **Send your choices:** Send several answers together or add them to your message. Editing a control does not send a message.
- **Continue in a work pane:** Copy a plan or checklist to a pane to keep editing it beside the conversation. You can also ask the agent to create it there directly.

## Conversation settings

Set the default UI mode and runtime for new conversations in **Interactive UI → General**. Existing conversations keep their settings.

- **Default UI mode:** Select the speech bubble in the new conversation composer to switch modes for that conversation. A divider on the right means **Chat UI + panels** (default). No divider means **Chat UI only**.
- **Default UI runtime:** **OpenUI** is the default. **A2UI** supports the same prompts and components.

In **Interactive UI → Component usage**, search for **Quiz**, **Metric** or another component and switch it on or off.
Changes apply to new conversations. Existing chats and work panes keep their settings.

## Appearance

Preview ten styles and adjust accent colors in **Interactive UI → Theme**.
In **Components**, choose a different style or size for individual components such as tables.

To try the controls without sending messages or reading files, open **Interactive UI: Component gallery** in Paseo’s Command Center.
Change the padding in **Size a component**, the numbers in **Selection sort** or the attack strength in **Boss damage**.
Select **Source** to see the full example.

## Data handling

- **Workspace files:** The plugin reads CSV and JSON data only when you load or refresh them. Loading a file does not send its contents to the agent or store them in a work pane. A follow-up question can include a selected value. You can edit the question before sending it.
- **Work panes:** The Paseo daemon stores pane state and history locally. The agent can read ordinary inputs in a pane, but unsent form responses remain drafts.
- **Agent provider:** The plugin adds UI instructions to the session’s system prompt and enables work-pane tools in panel mode. Your configured agent provider may receive submitted messages, tool results, and pane updates.

**Per-file limits:** CSV and JSON default to 2 MiB and allow up to 100,000 cells. You can raise the size limit to 10 MiB in **General**.
