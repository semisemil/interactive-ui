# A2UI 지원 범위 · A2UI profile

**Interactive UI → 일반 → 기본 UI 실행 엔진**에서 새 대화에 사용할 **OpenUI** 또는 **A2UI**를 선택합니다.
두 엔진은 같은 프롬프트와 카탈로그를 사용합니다.
입력창에서 UI 표시 위치를 바꿔도 실행 엔진은 바뀌지 않습니다.
기존 대화는 저장된 엔진을 유지하며, 선택 기록이 없으면 OpenUI를 사용합니다.

## Compact authoring

Both runtimes accept `openui-lang` for chat and `openui-pane` for a work pane.
For linked displays that change over time, see [State playback](#state-playback).
For live changes to a supplied static element, see [Component samples](#component-samples).
Write one declaration per line.
One top-level component call without a name defines `root`; `root=Component(...)` still works.
Use `Column([...])` to group several components.
Keep names for parts you want to patch independently.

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

Use an array to avoid repeating field names on each row.
Objects with named fields are still valid.

| Component | One row, in order |
| --- | --- |
| `InputForm` | `[id,label,type="text",required=false,options=[],hint=""]` |
| `Table` with `{edit:["done"]}` | `[id,text,done=false]` |
| `Table` with `{edit:["date","status"]}` | `[id,text,date,status]` |
| `Kanban` | `[id,text,status]` with a matching column name |
| `Table` with `{edit:["date"],month:"2026-12"}` | `[id,text,date]` |

Editable tables start with a stable ID and a label. Append fields in `edit` order. Use `statuses:["Open","Closed"]` to restrict a status column. A month view requires valid dates and no other edit columns. Ordinary tables with column labels remain read-only.

Omit trailing defaults.
For a required text input, put `true` directly after the label.
For an optional `select` or `multiselect`, put the options directly after the type.

```openui-lang
$a={}
InputForm("Order",[["name","Name",true],["size","Size","select",["S","M"]]],$a)
```

When the root has no explicit assignment, pane reads return editable `Table` and `Kanban` values as short rows if the list started empty or used short rows.
Explicit `root=` panes keep the previous read format, including named item fields.
See [token counts and replay conditions](../benchmark/answer-routing/SYNTAX.md).

The A2UI compiler uses the parsed tree, not the evaluated values, to keep references live.
It flattens children into component IDs and turns direct state references into `@path` bindings.
Pane records and history keep compact source, live state, surface ID and the compiler revision.
The runtime rebuilds the A2UI 1.0 graph on demand.
Older compiled snapshots remain readable.
Item edits become data updates for the affected lists.
Use literal properties and direct state references. Only the expression slots described below accept formulas.

### Editable examples

Use number inputs for the factors and a linked metric for the result.

```openui-lang
$qty=3
$price=12
Column([NumberInput("Quantity",$qty),NumberInput("Unit price",$price),Metric("Total",["*",$qty,$price],"USD")])
```

For a fixed price, omit the second input and use a literal in the formula.
Use `Text` for up to 12,000 characters of formatted content.
The [gallery](../plugin/shared/gallery.ts) includes a cache cost example using sliders and a card styled through `Sample`.

For custom controls, a reference such as `$qty` in a formula or button selects the editor bound to that variable, not the variable's current contents.
In numeric formulas and button lists, quote a specific component ID to distinguish editors that share a variable. In text and table expressions, quoted strings are labels; use a single editor per referenced variable.
If a numeric value has no editor, formulas use its current value, including after an update.
In `Chart("Orders",["Count","Total"],[$qty,["*",$qty,5]])`, the first bar reads the number itself and the second evaluates a formula.
Both reflect input edits. Calculations and comparison deltas use the decimal spelling of the operands and convert the final result to a number.

Use `Button("Send",[$features])` to send a selection.
An editable array or computed expression cannot choose which fields a button or decision sends.
Removing an editor does not turn its former value into a list of field IDs. To change that list, declare the new IDs explicitly.

Format choices and table cells with inline Markdown. Options must stay distinct in the delivered text: `**A**` and `A` are not different choices.
Multiple selections use a comma separator. A label containing a comma, quote or line break is quoted so one option cannot read like two.
A linked table matches displayed cell text, including `1,000` for the number 1000 and `—` for a null cell. It looks for an exact column name first, then a match without formatting.
Typed answers and file data keep their original text.

```openui-lang
$qty=3
$price=12
Column([NumberInput("Quantity",$qty),NumberInput("Unit price",$price),Metric("Total",["*",$qty,$price],"USD"),Button("Send",[$qty,$price])])
```

`Diagram("Flow",[["a","Review","Check the proposal"],["b","Approve","Record the decision"]],[["a","b"]])` accepts positional node and edge rows as well as the existing object format.

### Live formulas and fixed steps

`Metric` values, `Chart` entries, `Text` and individual `Table` cells can use formulas. A table cell produces a scalar, never a component.
- Binary `["operator",left,right]`: `+`, `-`, `*`, `/`, `min`, `max`, `mod`, `round`, `<`, `<=`, `==`, `!=`, `>=`, `>`, `and`, `or`.
- Unary `["operator",value]`: `abs`, `floor`, `ceil`, `not`. Boolean operations use zero for false and nonzero for true.
- Compare a `Select` with its exact option label, e.g. `["==",$route,"Direct"]`. Use `Text` or a table cell for conditional wording. Charts need numbers.
- Each display shares a budget of 512 expression nodes, up to 16 levels deep. Direct scalar cells do not consume this budget. Table filtering and sorting use the resolved cells.

`mod` returns the nonnegative remainder for an integer and a positive integer period.
Initialize a `Checkbox` with `$flag=false` or `$flag=true`. Compact source also normalizes 0/1 initializers to booleans. Submitted and saved edits remain booleans. In a numeric slot the checkbox contributes 1 when selected and 0 otherwise. Comparisons yield 1 or 0. `["if",condition,yes,no]` selects the first result for a nonzero condition.
Both branches must be valid expressions. An undefined number in the unused branch does not hide the selected result.
`round` takes a number and an optional 0–100 decimal places (default 0). Ties round away from zero.
`min` and `max` also accept three numbers, equivalent to applying the binary operator twice.
Invalid numeric results such as division by zero do not become text like Infinity.
Formulas cannot execute scripts, make calls, choose submission fields or mutate state.

```openui-lang
$n=2
goods=["*",$n,4]
fee=["if",[">=",goods,20],0,3]
Column([Slider("Quantity",$n,1,10),Metric("Total",["+",goods,fee],"USD")])
```

Use a regular declaration such as `goods` for a derived formula, not a second editable field.
In expression slots the compiler also recognizes a named formula with a leading `$` that references its inputs.
It keeps the dependencies live rather than saving just the first result.
A choice, a count and a toggle can change the same result without a script. Start with three riders, include the guide, then add a passenger. Switching routes leaves both inputs unchanged.

```openui-lang
$heads=3
$route="Direct"
$guide=false
seats=["if",["==",$route,"Direct"],4,6]
riders=["+",$heads,$guide]
free=["-",seats,riders]
Column([Select("Route",["Direct","Local"],$route),Slider("Passengers",$heads,1,6),Checkbox("Include guide",$guide),Text(["if",["<",free,0],"Not enough seats",["if",["==",free,0],"Full","Seats available"]]),Table("Capacity",["Route","Riders","Free","Short"],[[$route,riders,["max",free,0],["max",0,["-",0,free]]]])])
```

For a predetermined sequence, give the player a list of changes. The renderer provides Previous and Next.

```openui-lang
Play("Doubling",{n:3,detail:"Begin at 3"},[{n:6,detail:"Add the number to itself"}],[Text("@detail"),Metric("Value","@n")])
```

## State playback

Use `Play(title,initial,changes,views?)` when new input should produce a new sequence.
The answer describes the data and the change, not a screen or a script.
The player supplies a timeline, previous and next controls, pause, resume, restart and speed.
For a single live calculation use the existing [formulas](#live-formulas-and-fixed-steps).

```openui-lang
$amount=3
move=["min","@left",$amount]
stock=Play("Transfer",{left:10,right:0},[[">","@left",0],{left:["-","@left",move],right:["+","@right",move]}],[Chart("Stock",["Left","Right"],["@left","@right"]),Metric("Total",["+","@left","@right"])])
Column([Slider("Units per move",$amount,1,10),stock])
```

Both updates read the same state before the move. The chart changes from 10 and 0 to 7 and 3, then 4 and 6, then 1 and 9, then 0 and 10.
The total stays at 10. Change the slider to 4 to get 6 and 4 after the first move.
The title does not select a behavior. Changing the displays leaves the rule intact.

- Declare up to 24 named fields. Use numbers, text, booleans, lists or nested objects. Initial word lists like `["floor","table","desk"]` are data; `["floor",2.75]` is an expression. Names use letters, digits and underscores and cannot start with a digit.
- `$amount` reads a control outside the player. `"@left"` and `"@job.done"` read the current state. `"@step"` is the number of completed updates, starting at 0. Comparisons between updates can produce more than one visual frame.
- Use normal formulas for arithmetic and conditions. A checkbox reads as 0/1 in numeric comparisons in both a change and a view. A selected label or a text field in the frame can drive the same equality test in a caption, a metric or an event lane, e.g. `["==","@site",$pick]`. All right-hand sides use the same prior state. Only the named top-level fields change.
- A single change object repeats until the state stops changing. A guarded row `[condition,changes,note?]` repeats while true. A list of such rows applies the first matching row on each step. A list of change objects applies each object once, in order.
- Optional views are a list of up to 16 displays: `Text`, `Metric`, `Chart`, `Plot`, read-only `Track` and `Drawing`, `Diagram`, `Swatch` or `Sample`. Bind text, numeric values, chart entries or style values directly to fields. Without views the player shows the state itself.
- Invalid input, an out-of-range index or exceeding a playback limit leaves the controls available to correct the input. A run has at most 512 frames after the initial state, a bounded expression budget and a bounded total snapshot size.

For example, show a status and a progress bar in sync without defining a separate layout for each step:

```openui-lang
Play("Review",{form:{done:0},stage:"Draft"},[{form:{done:2},stage:"Checking"},{form:{done:3},stage:"Approved"}],[Text("@stage"),Metric("Checks","@form.done","/ 3")])
```

A change can also run over data, without keeping an index or pass count in the displayed state:

```openui-lang
Play("Stock",{log:[{label:"Arrival",qty:4},{label:"Dispatch",qty:-2}],stock:10,event:"Start"},["each","@log",{event:"@x.label",stock:["+","@stock","@x.qty"]}],[Text("@event"),Metric("In stock","@stock")])
```

`["each","@log",changes]` visits a list from left to right. Within the changes, `"@i"` is the index and `"@x"` is the entry.
`["pairs","@log",changes]` visits adjacent pairs and adds `"@j"` and `"@y"` for the next entry.
Each visit reads the previous visit's result. Use distinct state names and keep the list length fixed.
An optional fourth argument `"repeat"` stops after a pass without changes or after as many passes as there are entries.

### Editable array playback

A numeric list of 2 to 12 values has an editor. Without explicit views it also gets animated bars.
The player tracks the same item in both directions, including when two values are equal.

```openui-lang
Play("Selection sort",{a:[100,71,10,50,34]},["each","@a",{a:["swap","@a","@i",["argmin","@a","@i"]]}])
```

At each position, scan from that position to the end and swap with the first minimum.
The first swap moves 100 to the third position. Editing the list starts a new run at the first frame.

| Expression | Result |
| --- | --- |
| `["len","@a"]` | List length |
| `["at","@a",i]` | Value at zero-based index `i` |
| `["set","@a",i,value]` | List with one value replaced |
| `["swap","@a",i,j]` | List with two positions exchanged |
| `["argmin","@a",from?,to?]` or `["argmax","@a",from?,to?]` | First index of the minimum or maximum in the inclusive range, defaulting to the whole list |

Copying the player to a pane preserves its edited numbers, playback position and speed. Subsequent edits are independent.
Replacing the declaration resets its private playback state. Editing a sibling does not replace the player.
See the [gallery examples](../plugin/shared/gallery.ts) for selection sort, bubble sort, running maximum and prefix sums.

### Linked views

Use history when *where or when* something happens matters. Every view in a player uses the same cursor.
Click a plotted position, drag within a short series or use the transport to move all the views.
The previous position always means the preceding frame in the run, including when moving backwards.
Changing a driving input starts a new run. Changing only a display binding does not.

```openui-lang
$period=6
checks=Play("Machine checks",{h:0},[["<","@h",24],{h:["+","@h",1]}],[Plot("Hour","events","@h",[["Oil",["==",["mod","@h",4],0]],["Filter",["==",["mod","@h",$period],0]]])])
Column([Slider("Filter interval",$period,3,8),checks])
```

- In `Play`, use `Plot(title,kind,"@field",[[name,expression]],unit?,options?)`. A single reference instead of a label array means one sample per frame. Spacing follows frame order; repeated labels do not merge frames. Up to 12 series, with a sliding window on long runs.
- `"events"` accepts a Boolean or 0/1 expression per lane. For known occurrences, write `["Oil",{at:[1,8,12]}]`. These values match the actual axis label, not its ordinal. Coincident events align vertically.
- `"line"` shows the path on a fixed scale, mutes future points and shows the gap between two paths. Pass `{rule:50}` to draw a reference line. This also works on ordinary line plots with a literal label array, without `Play`.
- `"units"` takes nonnegative integer counts. Marks, subtotals and the total change together. Larger totals show a scale instead of unbounded marks. Optional `{flows:[["origin","destination","@amount"]]}` uses **departure** values for the transition into the current frame. Use series names and supply every contribution: they must add to each destination count. No origin is assumed without a flow.
- `Diagram(title,nodes,edges,"@site")` highlights the node ID in the frame and its actual predecessor. Select a visited node to jump to its nearest visit (earlier in a tie). Alternatively use the same external `Select` reference in argument 4 and in a replay plot's `{focus:$choice}`. Its options should match both node IDs and series names. This highlights without seeking. In event plots the selected row is shaded and its label underlined even at a step where no event occurs.
- `Track(title,min,max,{at:"@position",dir:"@velocity",via:"@turn"})` draws a point on a number line. The optional direction is signed; the optional waypoint is the turn since the previous frame, or null. Use `{from:"@low",to:"@high"}` for an interval instead. Values may also be numbers, control references or numeric expressions. Keep both endpoints within the axis. A track can stand alone with ordinary inputs.

```openui-lang
Play("Coastal route",{port:"A",km:0,load:4},[{port:"B",km:8,load:7},{port:"C",km:12,load:3},{port:"D",km:20,load:0}],[Track("Distance (km)",0,20,{at:"@km"}),Plot("Crates","line","@port",[["On board","@load"]],"",{rule:6}),Diagram("Ports",[["A","Port A"],["B","Port B"],["C","Port C"],["D","Port D"]],[["A","B"],["B","C"],["C","D"]],"@port")])
```

## Direct editing

Changing an input does not send an agent message.

- `Kanban(title,columns,$items,{})` lets the user move one card without opening a title editor. Omit the fourth argument for full editing. Add `filter:true` for search, `order:true` to exchange visible neighbors in the same column without moving hidden items, or `notes:{id:"detail"}` to explain a selection. The data remains `[[id,text,status]]`.
- For quantities, add a `sizes` map with one nonnegative number per item ID. Optionally supply `unit` and a numeric `limit` per column. Moving an item recalculates the ranges and marks those above the limit. Filtering never removes a hidden item from the total.
- `TextArea(label,$text,limit)` shows character counts and excess per logical line. Counts include spaces and empty lines and use Unicode code points. Editing is not truncated. Omit the limit for an ordinary text area.
- `Grid(label,$cells,rows,cols,transforms?,counts?)` uses 1–16 rows and columns, with one-based `[row,column]` pairs. For each press, evaluate each additional pair once at the source `"@r"` and `"@c"`. All targets take the new source value together; overlapping targets are counted once. To show remaining or selected counts by row and column, use `"empty"` or `"selected"` as the last argument (pass `[]` for no transforms). The grid below mirrors across the middle column.

```openui-lang
$pins=[]
Grid("Pin board",$pins,5,9,[["@r",["-",10,"@c"]]],"selected")
```

```openui-lang
$queue=[["a","Warm-up","Main"],["b","Drills","Main"],["c","Cool down","Main"]]
Kanban("Practice",["Main","Extra"],$queue,{order:true,filter:true,sizes:{a:15,b:30,c:10},limit:45,unit:"min"})
```

### Pack items or edit independent intervals

Use lengths when the order determines the positions. Add `axis:true` only for that case.
Each item must have a positive size, and the shared limit must be positive.
A striped extension shows the part beyond the limit. It warns rather than blocking the move.
Search dims unmatched items without removing their space.

```openui-lang
$kits=[["d","Drill","Top"],["j","Jig","Top"],["w","Wire","Base"],["p","Pins","Base"]]
Kanban("Tool cabinet",["Top","Base"],$kits,{axis:true,sizes:{d:44,j:36,w:25,p:28},limit:72,unit:"cm"})
```

Select an item, then a row end, or another item and **Before**, **After** or **Swap**.
Only the order and column membership change. No coordinates are stored.

When positions are independent, use `Track(title,min,max,{step,unit},$spans)` outside `Play`.
Bind one to 32 rows of `[id,label,start,end]` with unique IDs.
Both endpoints must fall on the positive step from the minimum, with `min <= start < end <= max`.
The unit is optional.

```openui-lang
$slots=[["a","Workshop",9,13],["b","Setup",12,14],["c","Interview",15,17]]
Track("Bookings",8,18,{step:0.5,unit:"h"},$slots)
```

Drag the middle of a bar to move the interval without changing its length. Drag either end to resize it.
Positions snap to the step. For fine adjustments, select a bar or label and use **Move**, **Start** or **End** and the step buttons.
On the web, focus the bar or an end and use the left and right arrow keys.
With more than two intervals choose which other interval to compare.
A gap, contact or overlap is shown at its coordinates. Moving one interval never packs the others.

The board uses selection, not dragging. In both editors, **Cancel** discards the proposal and **Apply** commits it as one change.
Chat can undo the last change in that editor. A work pane uses its shared undo and redo history.
Apply or cancel before copying. A proposal cannot overwrite a different saved layout.

### Drawing shapes in a shared space

Use a drawing when the position or size of an object explains the answer. For a threshold alone, an input with the computed result is usually clearer.
Use `Drawing(width,height,parts)` on its own, in `Play` for playback, or in `Scene` for direct manipulation.
The origin is the upper left. X increases rightward, Y downward. The drawing scales uniformly, and clips the picture to its bounds.
Use 1–4096 per dimension with a width:height ratio from 1:2 through 6:1. Draw 1–96 parts in back-to-front order, with the handles always on top.

| Part | Arguments after the kind |
|---|---|
| `"box"` | left, top, width, height, color |
| `"circle"` or `"ring"` | center X, center Y, radius, color |
| `"line"` or `"arrow"` | start X, start Y, end X, end Y, color |
| `"text"` | center X, center Y, short literal label, optional color |
| `"handle"` | X, Y, writable axes (`"x"`, `"y"` or `"xy"`), accessible name. Scene only. |

Colors are `#rrggbb`, `ink`, `paper`, `muted`, `accent`, `red`, `blue`, `orange`, `green` or `purple`.
Coordinates can use numbers, live numeric controls or formulas. A writable axis must be a direct local `"@key"` whose range stays inside the drawing.
Two-axis handles use distinct keys and may use different step sizes. Both values commit together. Other parts can read the same values without becoming editable.
The example below moves the tip and updates the arrow and height without dispatching a message.

```openui-lang
$p={x:110,y:60}
Scene("Tip position",$p,{x:[20,280,5],y:[20,140,10]},[Drawing(300,160,[["line",20,140,"@x","@y","accent"],["circle","@x","@y",14,"orange"],["handle","@x","@y","xy","Tip"]]),Metric("Height",["-",140,"@y"])],"apply")
```

### Direct manipulation with shared values

Use `Scene(title,$values,ranges,views,mode?)` when the user should manipulate a point or boundary and see the result in several places.
The model chooses the views, their order, the coordinates that share a value and the actions to expose.
The renderer sizes the handles and resolves dragging, keyboard steps, cancellation and saving.
No event code or separate slider is needed.

For example, keep two centers fixed and let the user change either radius.
The viewport extends beyond the paper so the excess remains visible.

```openui-lang
$s={a:25,b:25}
Scene("Paint spread",$s,{a:[20,40,5],b:[20,40,5]},[Track("",-10,130,{unit:"cm",inside:[0,120],compare:[1,2],marks:[{label:"Red",color:"red",center:30,radius:"@a",drag:"resize"},{label:"Blue",color:"blue",center:90,radius:"@b",drag:"resize"}]})])
```

Here the voice stays fixed. The effect can move as a whole or change duration.
The duration metric reads the same values as the handles. Several adjustments can be applied or discarded together.

```openui-lang
$fx={a:5,b:9}
Scene("Recording",$fx,{a:[0,11],b:[1,12]},[Track("",0,12,{unit:"s",compare:[1,2],marks:[{label:"Voice",from:2,to:6},{label:"Effect",from:"@a",to:"@b",drag:"both"}]}),Metric("Duration",["-","@b","@a"],"s")],"apply")
```

The keys of `$values` are local to the scene. Give each one a numeric initial value, a matching `[min,max,step?]` range and a direct drag target.
The step defaults to 1 and starts at the minimum. Use 1–24 fields with simple identifiers.
Supply 1–16 views: `Drawing`, `Track`, `Text`, `Metric`, `Swatch` or `Chart`.
Use `"@key"` to read a value in display expressions. There are no nested editors or playback transitions.

A `Track` title can be a literal or a conditional label such as `["if",[">","@x",5],"Above","Within"]`.
`Track(title,min,max,{marks,unit?,compare?,inside?})` aligns 1–12 labeled marks.
The following actions write only to direct `"@key"` coordinates.
Omit `drag` for a read-only mark, which can still follow a value edited elsewhere.
An optional `color` is one of `red`, `blue`, `green`, `orange`, `purple`.

| Mark | Actions |
| --- | --- |
| `{label,at}` | `"move"` moves the point. |
| `{label,from,to}` | `"start"` or `"end"` edits just that end. `"resize"` exposes both ends separately. `"move"` translates both and preserves length. `"both"` permits translation and trimming. Moving two ends together requires equal steps. Do not offer another handle that breaks a move-only pair. |
| `{label,center,radius}` | `"resize"` changes the positive radius from either side. `"move"` changes the center alone. `"both"` permits both actions. |

Use literals, local values or bounded formulas for the other coordinates. A formula cannot be a drag target.
Keep endpoints strictly ordered and within the viewport. `inside:[lo,hi]` measures the portions outside a reference interval; it does not clip a span.
`compare:[i,j]` selects two distinct spans by **one-based** position and shows their gap, contact or overlap on the same scale.
Outside a scene, the same grouped marks can display literals or numeric input references, without drag.
For a worked example of two boundaries shared by three spans, see [the allocation case](../plugin/tests/browser/scene-cases/holdout.openui).

Choose ranges that also work for the linked views.
For example, if one value drives a second track and an RGB channel, both results must stay in range.
An invalid step is unavailable, and dragging past a valid result leaves the last valid preview in place.
The server checks all views together before accepting the initial values, changes or a restored copy.
Conditional text and metric labels reserve space for their alternatives so a longer decision does not move the controls.
The renderer also plans the width of changing results from the declared ranges.
For example, switching from two to three servings of 100 mL keeps the step buttons in place without rounding the result.

Drag or tap a handle and use the step buttons. On the web, arrow keys move a focused handle and **Escape** cancels the current gesture.
In `"live"` mode (default), release or a keyboard step commits one edit. In `"apply"` mode, use **Apply** or **Cancel** before copying to a pane.
An inline editor can undo its last change. A pane uses its shared undo and redo history.
In stored native A2UI graphs, the scene's `values` bind to a model path and `children` lists the view IDs. The track's `mark` object holds `marks` and its options.

### Move a window over a fixed grid

```openui-lang
$corner=[2,2]
Grid("Frame",$corner,6,8,{window:[3,4],marks:[[1,4],[3,2],[4,5],[5,7]]})
```

The editable value is one top-left `[row,column]` pair, not a list of selected cells.
`window` holds `[height,width]`. Supply distinct, fixed marks as one-based `[row,column]` pairs or an empty list.
Drag the frame to move it in both directions. The marks stay put. Releasing the frame saves its new position as one change.
Use the arrow buttons or, on the web, focus the frame and press an arrow key to move one cell.
The legend lists coordinates as **(column, row)**.
A button bound to `$corner` sends the origin in its original row-first order.
This mode cannot be combined with transforms or counts.

### Trace open paths

```openui-lang
$north=true
$south=false
map=Diagram("Routes",[["h","Hub"],["n","North"],["s","South"],["o","Office"]],[["h","n",$north],["h","s",$south],["s","o"],["n","o"]],{source:"h"})
Column([map,Checkbox("North line",$north),Checkbox("South line",$south)])
```

Use a source node ID as shown instead of a playback position or a selected node.
A third edge value (or object property `open`) is a Boolean or checkbox reference. Omit it for an open edge.
The diagram distinguishes closed edges, open edges reached from the source, and open edges whose start cannot be reached.
Switching a link does not rearrange the graph. Parallel edges are distinct in this mode, numbered by their one-based position in the full edge list.

### Show a computed color

```openui-lang
$r=70
$g=154
$b=185
Column([Swatch("Color",[$r,$g,$b]),Slider("Red",$r,0,255),Slider("Green",$g,0,255),Slider("Blue",$b,0,255)])
```

Each RGB channel may be a number, input, formula or frame field. The result must be in 0–255 before rounding.
The swatch displays the actual color, RGB values and hex code without changing the plugin theme.

## Component samples

Use `Sample(markup,styles)` for a supplied static element, not for the plugin's own controls.
The plugin builds a display-only tree once and applies changes to the same root element.
The slider and submit button are ordinary Interactive UI controls.

```openui-lang
$x=16
$y=8
sample=Sample("<button style='background:#2453ac;color:white;padding:8px 16px'>Add to bag</button>",{paddingInline:$x,paddingBlock:$y})
Column([sample,Slider("Horizontal (px)",$x,0,32),Slider("Vertical (px)",$y,0,24),Button("Use these values",[$x,$y])])
```

Use one static HTML root with nested display elements, text and inline styles.
Style keys use CSS or camel case. Numeric lengths are pixels. For example, `fontWeight` and `opacity` are unitless.
The [supported subset](../plugin/shared/sample.ts) excludes scripts, event handlers, external resources and stylesheets.
Class names do not load project CSS. The component is inert. Sending the selected fields requires the native action.
A sample inside `Play` may bind styles to the same state as a metric or progress bar.

## Custom previews

This experimental document format has been retired.
Old messages remain in the conversation. Reopening a saved document does not run it or share its contents.
Its inputs and history stay in local storage. Other panes in the same conversation remain editable.
See [the retirement decision](architecture/decisions/ADR-0008-remove-custom-preview.md).

## Native message compatibility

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
