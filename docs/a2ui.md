# A2UI 지원 범위 · A2UI profile

**Interactive UI → 일반 → 기본 UI 실행 엔진**에서 새 대화에 사용할 **OpenUI** 또는 **A2UI**를 선택합니다.
두 엔진은 같은 프롬프트와 카탈로그를 사용합니다.
입력창에서 UI 표시 위치를 바꿔도 실행 엔진은 바뀌지 않습니다.
기존 대화는 저장된 엔진을 유지하며, 선택 기록이 없으면 OpenUI를 사용합니다.

## Compact authoring

Both runtimes accept `openui-lang` for chat and `openui-pane` for a work pane.
Write one declaration per line.
One top-level component call without a name defines `root`; `root=Component(...)` still works.
Use `Column([...])` to group several components.
Keep names for parts you want to patch independently.

```openui-pane
["plan","Launch"]
$tasks=[["load","Load test"]]
$dates=[["beta","Beta","2026-12-17","pending"]]
Column([Todo("Tasks",$tasks),Plan("Milestones",$dates)])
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
| `Comparison` | `[name,value]` |
| `Timeline` | `[time,title,text]` |
| `Board` | `[title,items]` where `items` is an array of strings |
| `Calendar` | `[date,title]` |
| `Todo` | `[id,text,done=false]` |
| `Plan` | `[id,text,date,status]` |
| `Kanban` | `[id,text,status]` with a matching column name |
| `Schedule` | `[id,text,date]` |

Omit trailing defaults.
For a required text input, put `true` directly after the label.
For an optional `select` or `multiselect`, put the options directly after the type.

```openui-lang
$a={}
InputForm("Order",[["name","Name",true],["size","Size","select",["S","M"]]],$a)
```

When the root has no explicit assignment, pane reads return current `Todo`, `Plan`, `Kanban` and `Schedule` values as short rows if the list started empty or used short rows.
Explicit `root=` panes keep the previous read format, including named item fields.
See [token counts and replay conditions](../benchmark/answer-routing/SYNTAX.md).

The A2UI compiler uses the parsed tree, not the evaluated values, to keep references live.
It flattens children into component IDs and turns direct state references into `@path` bindings.
Pane records and history keep compact source, live state, surface ID and the compiler revision.
The runtime rebuilds the A2UI 1.0 graph on demand.
Older compiled snapshots remain readable.
Item edits become data updates for the affected lists.
Use literal properties and direct state references, not computed expressions.

### Editable examples

Each call below works on its own in an `openui-lang` fence.

```openui-lang
Calculator("Total",3,12,"USD")
```

```openui-lang
CacheCost("Cost",1000,40,5,1,"KRW")
```

```openui-lang
CardPreview("Preview","Sample copy","Send styles")
```

- Literal quantities and prices create two number inputs. The existing `Calculator("Total",$qty,12)` keeps the price fixed.
- Cache prices are per request, regular first. The example starts at 3,400 KRW, saving 1,600 KRW against uncached requests.
- The card supplies five sliders and a shadow selector. To set the initial values, insert `[16,12,8,14,320,"Soft"]` before the button label: padding, corner radius, gap, font size and width in pixels, then shadow.
- Append a submit label to send the selected inputs, or omit it for a local preview. A pane read returns the short declaration with its latest committed values. Replace that declaration to reset its inputs; editing another declaration preserves them.

For custom controls, a reference such as `$qty` in a formula or button selects the editor bound to that variable, not the variable's current contents.
When two editors share the variable, quote a specific component ID instead.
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

## Native message compatibility

This plugin uses a [Google A2UI v1.0 message subset](https://a2ui.org/specification/v1_0/agent_to_renderer.json) with a **custom catalog**, not the full Basic catalog. Both protocols share rendering, validation, editing and pane history. Protocol selection is pinned at conversation creation; changing the host default does not migrate existing documents.

Native panes accept compact edits to named components and state without translating the rest of the graph. Native structural updates to compact panes switch the source to native JSON; data-only updates retain compact declarations. Undo and redo restore the source format with its state.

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

New messages and snapshots use `"version":"1.0"`. Earlier v0.9 and v0.9.1 snapshots and chat messages remain readable. Only component bindings use `@path`; `updateDataModel.path` remains unprefixed. The default catalog can be omitted or selected explicitly at the surface or component level.

### Existing JSON chat messages

One complete JSON array per `a2ui` fence. Use a single surface and a tree of unique component IDs rooted at `root`. The catalog identifier is not fetched. Here the editable field and its preview share the same data.

````markdown
```a2ui
[
  {"version":"1.0","createSurface":{"surfaceId":"profile","catalogId":"https://paseo.sh/interactive-ui/catalog.json","components":[
    {"id":"root","component":"Column","children":["name","preview"]},
    {"id":"name","component":"TextField","label":"Name","value":{"@path":"/user/name"}},
    {"id":"preview","component":"Text","text":{"@path":"/user/name"}}
  ],"dataModel":{"user":{"name":"Ada"}}}}
]
```
````

### Existing JSON work panes

For creation change the fence to `a2ui-pane` and put `["profile","Profile"]` on its own line before the array. This header is a Paseo extension. To update, use the exact pane ID and current revision. For a copied chat UI, read its newly assigned pane ID first.

````markdown
```a2ui-pane
["profile",1]
[{"version":"1.0","updateDataModel":{"surfaceId":"profile","path":"/user/name","value":"Grace"}}]
```
````

- `updateComponents` replaces definitions by ID. `updateDataModel` replaces the specified value (explicit null deletes the key), or the complete object when the path is omitted or `/`. Use simple ASCII keys, nested objects and existing array indices. Editable properties require a path and an initialized value.
- The plugin catalog includes layout, text, inputs, decisions, charts, tables, planning and other plugin components. See [component schemas](../plugin/shared/catalog.ts) and [compact examples](../plugin/shared/gallery.ts). Use `Button` with a label and field IDs for local submission; no remote action execution.
- This is a completed-message transport, not a streaming A2UI client. It does not implement arbitrary catalogs, templates, function RPC, automatic data sharing, theme payloads, JSON Pointer escapes, or declarative deletion. Invalid updates and stale revisions do not overwrite the existing pane.
