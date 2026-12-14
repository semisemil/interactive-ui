# A2UI 지원 범위 · A2UI profile

새 대화 입력창의 **OpenUI / A2UI** 버튼은 모델 문법이 아니라 실행 엔진을 선택합니다. 두 엔진은 같은 프롬프트와 카탈로그를 사용합니다. 채팅·패널 모드와 독립적이며 선택 기록이 없는 기존 대화는 OpenUI를 사용합니다.

## Compact authoring

Both runtimes accept `openui-lang` and `openui-pane`. The A2UI compiler uses the parsed tree, not the evaluated values, to keep references live. For example:

```openui-pane
["plan","Launch"]
$tasks=[["load","Load test",false]]
$dates=[["beta","Beta","2026-12-17","pending"]]
root=Column([Todo("Tasks",$tasks),Plan("Milestones",$dates)])
```

```openui-pane
["plan",1,["tasks","load","done",true],["dates","beta","date","2026-12-18"]]
```

The model uses IDs and field names, not JSON array offsets. The compiler flattens children into component IDs and turns direct state references into `@path` bindings. Pane records and history keep compact source, live state, surface ID and the compiler revision. The runtime rebuilds the A2UI 1.0 graph on demand. Older compiled snapshots remain readable. Item edits become data updates for the affected lists. Model reads return compact declarations with current values. Use literal properties and direct state references, not computed expressions.

## Native message compatibility

This plugin uses a [Google A2UI v1.0 message subset](https://a2ui.org/specification/v1_0/agent_to_renderer.json) with a **custom catalog**, not the full Basic catalog. Both protocols share rendering, validation, editing and pane history. Protocol selection is pinned at conversation creation; changing the host default does not migrate existing documents.

Native panes accept compact edits to named components and state without translating the rest of the graph. Native structural updates to compact panes switch the source to native JSON; data-only updates retain compact declarations. Undo and redo restore the source format with its state.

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
