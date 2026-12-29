# Writing interactive answers

Use ordinary Markdown for a fixed answer.
For a changing result, put its explanation, controls and visual evidence together in a closed `answer` fence.
A complete fence works while the rest of the reply is still streaming.

## State, calculations and math

Start with optional `const` declarations and finish with one JSX root.
Use braces for expressions, including numbers.
`state` contains the initial JSON values. Other declarations recompute from the current state.
A handler returns a patch to existing keys. It cannot mutate state, import code, access the host or make network requests.

```answer
const state={v:20};
const energy=10*state.v*state.v/2;
<box title="Kinetic energy">
  <slider label="Speed (m/s)" min={0} max={50} step={1} value={state.v} onChange={v=>({v})}/>
  <text>At {state.v} m/s a 10 kg object has {energy} J of kinetic energy.</text>
  <math tex="E=\frac{mv^2}{2}"/>
  <math tex={"E=\\frac{10\\times "+state.v+"^2}{2}="+energy}/>
</box>
```

A literal JSX attribute takes a single backslash.
In a string inside an expression, escape each backslash.
Use `Math` functions such as `Math.sqrt`, `Math.log10` and `Math.sin` for calculations. Trigonometric arguments are in radians.
Use `map`, `filter`, `reduce` and conditionals to express relationships instead of writing one result per possible input.

## Controls, structure and choices

Use `input` for ordinary state. The types are `text`, `textarea`, `number`, `date`, `checkbox`, `select` and `multiselect`.
Supply a string array in `options` for a selection. Use `lineLimit` on a `textarea` to set the maximum characters per line.
A button with an `onClick` callback changes local state. An explicit submission button with `label` and `fields` refers to question and input IDs instead. Pass a string array to `label` (such as `<button label={["Rollback plan?","Metrics to watch?"]}/>`) to offer one-click follow-up prompt chips.
When asking the user two or more questions in one turn, use one `answer` block even if the topics are unrelated, unless the user requests another format or layout.
Split the request into answers that can change independently. Give each its own tab, even within a single topic.
For example, ask for a headcount with a number input, a location with a text input and a preferred time with selectable options.
Offer `guidedchoice` options for preferences and common alternatives. Use `input` with a state value and `onChange` for exact numbers or a single open answer.
Include optional questions in the block. Do not collect several answers in a notes field or ask for more details in prose.
Below the tabs, place shared inputs and a single submit button in its own `box`. This keeps the button visible on every tab even when only one question uses `guidedchoice`.
List all intended question and input IDs in the button's `fields`.
Give each question a distinct topic that makes sense in the submitted message, such as “Seoul venue” and “Busan venue”. Keep tab labels short.
The renderer does not create tabs from adjacent choices.
A button inside a nested box can reference questions from the same answer block. Omit private notes from its fields.
Auto-repair reports invalid blocks, not layout preferences, repeated topics or intentionally excluded inputs.

Keep the main answer, findings and short explanations visible.
Use `<details title="...">` (with optional `open`) only for lengthy supporting material readers can skip.
Use `<steps title="..." items={[[title,detail,status]]}/>` for ordered flows, walkthroughs or progress (`pending`, `active`, `done`, `warn`, `bad`). Pass `current` to highlight an active step, and add `onChange={i=>({i})}` only when clicking a step should update shared state.
`metric` supports optional `tone` (`neutral`, `info`, `good`, `warn`, `bad`) and `max` (progress meter).
Use a standalone `mermaid` fence for a static diagram outside IUI. Inside an answer or pane, pass Mermaid source to the same `diagram` element. Pele renders the source directly, so sequence messages, branches and self-calls need no conversion to nodes or image files.

```jsx
<diagram mermaid={`sequenceDiagram
    Customer->>Shop: Order
    Shop->>Bank: Authorize
    Bank-->>Shop: Approved
    Shop-->>Customer: Confirmed`} details={{nodes:{Bank:"Checks the available credit limit."},messages:["","The shop sends a payment token, not the card number."]}}/>
```

All 33 Pele types share the same interaction. Click an item, or focus it and press Enter or Space. Select again to clear. Only authored details appear below the diagram. Add controls only for changes to the scenario itself.

Use `details.nodes` for selectable items. Prefer the authored ID; a visible label also works when the ID has no entry. For example, use the task ID in Gantt, a category in XY charts, the event text in a timeline, or `Pele` for the version in an info diagram. A mark and its corresponding legend or category label select the same item.

```jsx
<diagram mermaid={`pie
    "Direct" : 45
    "Search" : 55`} details={{nodes:{Direct:"Includes visits with no referrer.",Search:"Excludes paid campaigns."}}}/>
```

Select a participant to highlight its messages, or select an arrow or label to highlight the message and its endpoints. Use `details.messages` in connection order, skipping notes and branch directives in sequences. Use an empty string to skip an arrow.

Use one nonblank source up to 10,000 characters. Do not combine `mermaid` with graph properties. For a guided node walkthrough or switchable reachability, use `nodes` and `edges` instead.

`diagram` supports `edges={[[from,to,open]]}` and `focus={{source}}`. The third edge element, `open`, is an optional boolean gate, not an edge label.
`track` supports `spans` and `mark={{step,unit}}`; `table` supports `filter` and calendar mode `columns={{edit:["date"],month:"YYYY-MM"}}`; `kanban` supports `quick`; `grid` supports `transforms`.

When the user wants to choose between alternatives, make the options selectable in the answer.
Connect the selection to an action: apply it to the result or let the user submit it.
A static table can explain the trade-offs but cannot capture the choice.
If the user only wants a comparison, do not ask for a selection.

For example, this delivery choice lets the user select and submit an option.
Give each option a stable ID, title and concrete trade-off.
A recommendation can identify an option without preselecting it.

```answer
<guidedchoice topic="Delivery" options={[["express","Express","Arrives tomorrow for $12."],["standard","Standard","Arrives in three days for $5."]]}/>
```

For a local decision, an ordinary selection can immediately update the result instead:

```answer
const state={delivery:""};
<box>
  <input type="select" label="Delivery" options={["Express","Standard"]} value={state.delivery} onChange={delivery=>({delivery})}/>
  <text>{state.delivery==="Express"?"Tomorrow for $12":state.delivery==="Standard"?"In three days for $5":"Choose a delivery method."}</text>
</box>
```

Use an `inputform` for answers that should remain private until submission.
Give it a stable ID and its own answers object. Bind that object directly and write it back unchanged.
Do not use that object to calculate public state or displays.

```answer
const state={notes:{}};
<inputform id="review" title="Review" fields={[["comment","Comment","textarea"]]} answers={state.notes} onChange={notes=>({notes})}/>
```

## Direct manipulation and time

For a standalone image, use Markdown such as `![Home screen](shots/home.webp)` outside IUI whenever the host can display it.

Use `image` inside a disclosure or tab, or when Markdown cannot display the file. Use `drawing src` for an overlay. IUI paths are workspace-relative PNG, JPEG, GIF or WebP files, not URLs. Each new path needs approval unless automatic loading is enabled for this host. Gallery previews and open streams never read files. Try these examples in a conversation with the corresponding files. Only the declaration and logical state travel with an answer, not image bytes, decoded dimensions or permission.

The oriented image fills the surface from (0,0) at the top left to (width,height) at the bottom right. X increases rightward and Y downward. Specify both axes or omit both for 100 by 100 with a background. Positions scale independently but circles stay round. A rectangle starts at its upper left. Stroke alone leaves the interior transparent. Use a circle as a drag handle, not a rectangle. Rectangles also work without a background.

```answer
<details title="첫 화면 보기"><image path="shots/home.webp" alt="상품과 주문 현황이 보이는 첫 화면"/></details>
```

```answer
const state={x:50,y:50};
<box>
  <drawing src="maps/hall.png" label="배치도" onClick={(x,y)=>({x,y})}>
    <circle cx={state.x} cy={state.y} r={3.5} fill="#d24b25"/>
  </drawing>
  <text>선택 위치: {Math.round(state.x)}, {Math.round(state.y)}</text>
</box>
```

```answer
const state={x:60,y:40,selected:false};
<drawing src="shots/list.jpg" width={200} height={120} label="목록 영역">
  <rect x={state.x-30} y={state.y-15} width={60} height={30} stroke="#0867df"
    fill={state.selected?"#0867df44":"transparent"} label="강조 전환" onClick={()=>({selected:!state.selected})}/>
  <circle cx={state.x} cy={state.y} r={4} label="영역 이동"
    onDrag={(x,y)=>({x:Math.max(30,Math.min(170,x)),y:Math.max(15,Math.min(105,y))})}/>
</drawing>
```

A drawing uses logical coordinates. A circle can handle a click, a drag with `(x,y)` or a drop with `(x,y,vx,vy)`.
Use stable keys for moving objects. `serial` supplies a fresh numeric identity for a new object.
Clamp each proposal to the domain of the problem.

```answer
const state={x:60,y:100};
const tick=dt=>state.y>20?{y:Math.max(20,state.y-10*dt)}:{};
<box>
  <drawing width={300} height={140}>
    <circle label="Marker" cx={state.x} cy={state.y} r={10} fill="#267ea2"
      onDrag={(x,y)=>({x:Math.max(10,Math.min(290,x)),y:Math.max(20,Math.min(130,y))})}/>
  </drawing>
  <text>Height: {Math.round(140-state.y)}</text>
</box>
```

### State playback

`tick` returns a patch every 1/30 second or an empty object to stop.
It starts automatically and adds no controls.
Use `const autoplay=false;` to begin paused.
Only add buttons or a position slider if they help the user.
An event can return one command instead of a state patch: `{$play:!clock.running}`, `{$seek:0}`, `{$step:1}` or `{$step:-1}`.
`clock.position` and `clock.last` count history entries. `clock.time` is elapsed time in seconds.
Seeking pauses playback. A valid edit at an earlier position replaces later history.

#### Editable array playback

Keep the array in `state`. Return a new array from an edit or a tick instead of mutating the current frame.
For example, `{values:state.values.map((v,i)=>i===0?v+1:v)}` increments only the first value.

## Work panes

For a persistent work pane, put one JSON header on the first line of an `openui-pane` fence.
Use a stable pane ID and a title for creation, followed by the same answer syntax as in chat.

```openui-pane
["launch","Release plan"]
const state={tasks:[{id:"build",text:"Build",done:false},{id:"check",text:"Verify release",done:false}]};
<table title="Tasks" fields="done" rows={state.tasks} onChange={tasks=>({tasks})}/>
```

Read-only tables use one cell per column. Do not prepend a hidden ID.
Editable tables with headers use `[hiddenId,label,...displayCells,...editableFields]`. Omit the ID from the headers.
Editable tables without headers use rows with a stable `id`, `text` and the fields listed in `fields`.
For example, `fields="date status"` adds an ISO date and a status.
A row can also start as an array in that order. Edits use named fields.

To update an existing pane, use its ID and current revision instead of a title.
For targeted changes, put the edits inside the header without a JSX body.
This example checks off one task and appends a new task to the end of the plan.

```openui-pane
["launch",1,["tasks","build","done",true],["tasks","+",["publish","Publish",false]]]
```

The `+` operation only appends. To insert or reorder, set the whole list in its intended order with `[stateName,value]`.
Start from the current revision and keep every existing row ID and all unchanged values, including completion, dates and status.
Place prerequisites before the tasks that depend on them.
For example, insert approval before publication while keeping the completed build and the verification task:

```openui-pane
["launch",2,["tasks",[["build","Build",true],["check","Verify release",false],["approve","Approve release",false],["publish","Publish",false]]]]
```

Remove a row with `["tasks","-","publish"]`. Set an ordinary state field with `["speed",30]`.
To delete a pane, use `[id,expectedRevision,"-"]` with no body (for example `["launch",2,"-"]`).
To change a layout, follow the ID and revision header with the full updated JSX program. Retain state keys and IDs for unchanged inputs.
An existing state key keeps its current value, not the initializer in the replacement layout.

Use `interactive_ui_list` to locate an unknown pane ID and `interactive_ui_read` for the revision and committed values.
If the read returns only a state declaration, use targeted edits to preserve the existing layout.
Unsubmitted form answers do not appear in agent reads.
Copying a reply to a pane carries its current entries and selections without linking subsequent changes to the original reply.

## More examples

In chat, run `/iui` to turn the previous reply into an interactive UI, or `/iui <prompt>` to request an interactive UI directly.

### Component samples

Open **Interactive UI: Component gallery** in the Command Center.
Select an example, change a value, and use **Source** to see the answer.
The [gallery](../plugin/shared/gallery.ts) includes editable calendars, charts, linked diagrams and simulations.
The [guided examples](../plugin/shared/experience-gallery.ts) include comparisons, short explanations and a knowledge check.

### Custom previews

Standalone HTML, CSS and JavaScript documents [no longer run](architecture/decisions/ADR-0008-remove-custom-preview.md).
Use an `answer` block for interaction or `sample` for a static markup and style example.
