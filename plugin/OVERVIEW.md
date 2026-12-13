# Interactive UI

Interactive UI turns Paseo replies into comparisons, charts and forms you can use directly in chat.
Change the seat count to recalculate the cost of each plan, or pick a bar in a sales chart to ask about that month.
Changing inputs or filtering a table doesn’t start another agent turn.

## Try it in chat

> We launch tomorrow.
> What are the pros and cons of a one-hour smoke test, a half-day check of sign-in and payments, and a two-day regression test?

Review what each test might miss and choose an option, even if it differs from the recommendation.
When the comparison includes scores for each criterion, change the importance of time and coverage to see how the ranking changes.

Send your choice, follow-up questions and a note in one message.
If you want to edit it first, choose the option to append it to your draft.
This keeps what you’ve already written and sends nothing until you’re ready.

## Explore the same data in a chart and a table

> How did sales change month to month on each platform?

Select December’s Steam sales in the chart and ask, “How much did sales grow compared with November?”
Switch to the table to sort the same figures by revenue.
If you load a CSV or JSON file from your workspace, you can use one filter for both views.

## Keep a plan beside the conversation

> What do we need to do before our December 22 launch?

Check off a few tasks in chat, then choose **Copy to work pane**.
The pane keeps your checkmarks and inputs without asking the agent to recreate the list.
Edits in the pane leave the original reply unchanged.

Later, ask the agent to mark sign-in and payment checks as done.
It can update just those items and leave the launch date in place.
Close the pane and reopen it to pick up where you left off.
In the pane, you can review the last 20 changes, undo edits and redo them.

## Previews and themes

Open **Interactive UI: Component gallery** in Paseo’s Command Center to try choice cards and forms without sending messages or reading files.
In Settings, preview five themes in light or dark mode and choose a different theme just for tables or timelines.

## Data and file limits

- **File access:** The plugin reads a workspace file only when you select **Load data** or **Refresh data**.
  Loading a file does not send its contents to the model.
- **Supported files:** Use a workspace-relative path to a UTF-8 file.
  CSV files need a header row.
  JSON files must contain an array of objects whose values are strings, numbers, booleans or null.
  Each file is limited to 2 MiB, 10,000 rows, 100 columns and 100,000 cells.
- **Storage and sharing:** The Paseo daemon that manages the conversation stores work pane state.
  Messages you send, tool results and pane updates can reach your configured agent provider.
  The plugin does not send data separately to external services.
