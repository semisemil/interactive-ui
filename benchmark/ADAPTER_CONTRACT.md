# Benchmark adapter contract

Both SDK adapters use the same high-level semantic catalog, chosen to make the comparison representative and not a low-level syntax contest. Implement the official SDK, no handwritten replacement parser. Each adapter owns one module, no other shared files. Explicitly report unsupported SDK features. The harness runs stateful sessions and records provider usage, raw outputs, errors and semantic observations.

Catalog (exact shared semantic fields; constructor order as shown, no extra unrelated components):
- Column(children: component list), optional root for multiple components.
- Chart(title: string, labels: string[], values: number[])
- Comparison(title: string, rows: {name:string,value:number}[])
- ChoiceForm(title: string, options: string[], selected: string)
- Todo(title: string, items: {id:string,text:string,done:boolean}[])
- Plan(title: string, items: {id:string,text:string,date:string,status:string}[])
- Calculator(title: string, quantity: number, unitPrice: number) (registry/view deterministically computes total=quantity*unitPrice, no model call; binding to input quantity required)
- Array/object fields must support reactive state/data bindings; if SDK requires alternative schema representation, preserve same semantics and state update capability. Shared catalog has no hidden system instructions other than semantics and exact same examples/behavior.

Adapter module exports createSession() -> session, with:
- prompt: official SDK-generated system prompt (format-specific options necessary for incremental edits and bindings, without examples beyond identical brief/examples)
- apply(raw): parse raw model response through official SDK, atomically apply create/update statements or messages based on current state. Return {ok:boolean, errors:string[], snapshot?:{components:[{id,type,props}], state: JSON}}. Only reachable semantic components rendered from root; resolved props contain plain data. Return stable component IDs on patch. Save successful snapshot across calls. Failed parse must not change prior state. Allowed A2UI/ OpenUI output format uses official envelopes/sentinel as generated prompt.
- edit(componentId, prop, value): simulate user changing data-bound component prop (includes whole items array for Todo/Plan or quantity for Calculator, selected for ChoiceForm); return {ok,errors,snapshot}. Update actual official runtime/data model where available, without model call. A later user prompt exposes only concise actual current user edit evidence.
- snapshot(): same normalized snapshot or null.
- context(): concise representation of current surface for agent if needed (only if same common harness chooses to send; official output conversation retained). May return raw SDK state for debugging separately.
- fixed surface ID "main" when official protocol requires it.
- export optional diagnostics/build/version evidence. No model API calls in adapters.

Parser validation must distinguish actual rendered structure, reference and type errors, and no-op/invalid patches. For partial updates retain stable IDs and only target changed data/component. Use official parser/evaluator/SDK from installed dependencies. If official SDK does not support a specified behavior, do not paper over: first try SDK-supported correction, then return precise evidence. Adapter smoke checks should include initial syntax, update and user state.

Implementation files: benchmark/a2ui.mjs, benchmark/openui.mjs. Harness root owns run.mjs, tasks.mjs, provider.mjs, scoring.mjs; independent test author owns adapters.test.mjs. No package changes without coordination.
