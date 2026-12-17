# Interactive UI

Interactive UI brings **generative UI** to Paseo. The agent chooses a format that fits your question. It might illustrate a trend with a chart or explain trade-offs on cards you can select directly in the reply.

## Get started

After installing the plugin in Paseo 0.20.0 or later, start a new conversation and ask a question as usual. **Proactive UI** is on by default. Turn it off in **Interactive UI → General** to use UI only when needed, starting with the next session.

- **Explore a reply:** Sort a table or adjust the weights in a comparison without another agent call.
- **Format text in place:** Table cells, tab labels and other display strings support `**bold**`, `*italic*`, `~~strikethrough~~`, `` `code` `` and `<u>underline</u>`. Typed answers and imported file data stay literal.
- **Change assumptions:** Edit quantity and unit price independently to update the total. The same inputs can drive a chart. When comparing products, switch the baseline or hide shared rows.
- **Follow an explanation:** Step through changing values, expand supporting examples or try a question with hints and feedback.
- **Inspect a screenshot:** Load a local image and select a numbered location to read its explanation.
- **Preview settings:** Tune a web card's padding, corner radius, gap, font size, width and shadow without changing project files. For cache estimates, vary request volume and hit rate to see cost and savings at the supplied per-request prices.
- **Send your choices:** Send the card settings or several answers together, or add them to the composer to edit first.
- **Continue in a work pane:** Copy a plan or checklist to a pane to keep editing it beside the conversation. You can also ask the agent to create it there directly.

## Conversation settings

Set the default UI mode and runtime for new conversations in **Interactive UI → General**. Existing conversations keep their settings.

- **Where UI appears:** Select the speech bubble in the new conversation composer to switch modes for that conversation. A divider on the right means **Chat + panels** (default). No divider means **Chat only**.
- **Runtime:** **OpenUI** is the default. **A2UI** supports the same prompts and components.

To try the controls without sending messages or reading files, open **Interactive UI: Component gallery** in Paseo’s Command Center.

## Data handling

- **Workspace files:** The plugin reads CSV, JSON and annotated PNG, JPEG or GIF images only when you load or refresh them. It doesn’t send file contents to the model or copy them into work panes.
- **Work panes:** The Paseo daemon stores pane state and history locally. The agent can read ordinary inputs in a pane, but unsent form responses remain drafts.
- **Agent provider:** The plugin adds UI instructions to the session’s system prompt and enables work-pane tools in panel mode. Your configured agent provider may receive submitted messages, tool results, and pane updates. The plugin itself makes no external network requests.

**Per-file limits:** CSV and JSON default to 2 MiB and allow up to 100,000 cells. You can raise the size limit to 10 MiB in **General**.
Images are limited to 8 MiB, 20 megapixels and 20,000 pixels per side.

## License

Interactive UI: [MIT License](LICENSE) · Copyright (c) 2026 semisemil

### Third-party libraries

[@openuidev/lang-core 1.3.0-no-telemetry.1](https://github.com/semisemil/openui/tree/6e7c1c3a8b2daa2d33419e466137cefadf05ab7b): [MIT License](shared/vendor/lang-core/LICENSE) · Copyright (c) 2011-2024 Thesys Inc.
