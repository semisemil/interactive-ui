import {parseExpression, split, tokenize, walkAST} from "./vendor/lang-core/index.mjs";
import {leafCalls} from "./call-ranges.ts";
import {legacyControls, legacyPreset} from "./legacy.ts";
import type {PresetOwnership, State} from "./program.ts";

const quote = JSON.stringify;

// Keep the short source in the pane. Both backends compile it to the same
// ordinary controls, and reads put the current values back in the short call.
function* controlCalls(source: string, reserved?: State) {
  const tokens = tokenize(source);
  const taken = new Set(Object.keys(reserved ?? {}));
  for (const token of tokens) {
    if (token.start !== undefined && typeof token.v === "string" && token.v.startsWith("$")) taken.add(token.v);
  }
  for (const statement of split(tokens)) {
    const {id: owner, start, end} = statement;
    if (owner.startsWith("$") || start === undefined) continue;
    let hasControls=false;
    walkAST(parseExpression(statement.tokens),node=>{
      if(node.k==="Comp" && (node.name==="Play" || legacyPreset.test(node.name)))hasControls=true;
    });
    if(!hasControls)continue;
    const line = source.slice(start, end);
    let index = 0;
    for (const leaf of leafCalls(line,"Play")) {
      const {name} = leaf;
      if (name !== "Play" && !legacyPreset.test(name)) continue;
      const call = parseExpression(tokenize(name+line.slice(leaf.open, leaf.end)));
      if (call.k !== "Comp" || call.name !== name) continue;
      const args = call.args;
      if (name === "Play") {
        // Cursor, speed and edited numbers are private to each instance.
        if (args.length !== 3 && args.length !== 4) throw Error("Play expects a title, initial data, a change and optional views");
        let key = "$iui" + index++ + "_" + owner + "_playback";
        while (taken.has(key)) key += "_";
        taken.add(key);
        // Insert the binding before the title without rewriting nested views.
        yield {owner, start:start+leaf.start, end:start+leaf.open+1, values:new Map([[key,{}]]),
          expanded:"Play("+key+",", edited:()=>undefined};
        continue;
      }
      // Even an old bound call with no generated controls reserved its slot.
      if(args[0]?.k!=="Str")continue;
      const preset = legacyControls(name, args, "$iui" + index++ + "_" + owner + "_", taken);
      if (!preset) continue;
      yield {owner, start:start+leaf.start, end:start+leaf.end, ...preset};
    }
  }
}

export function controlSource(source: string, options?: {read: State} | {generated: PresetOwnership; reserve?: State}) {
  const live = options && "read" in options ? options.read : undefined;
  const reserved = options && "reserve" in options ? options.reserve : undefined;
  let declarations = "", result = "", offset = 0;
  for (const call of controlCalls(source, reserved)) {
    if (options && "generated" in options) {
      const owned = options.generated[call.owner] ??= {keys: [], nodes: []};
      owned.keys.push(...call.values.keys());
    }
    const text = live ? call.edited(live) : call.expanded;
    if (!text) continue;
    if (!live) for (const [key, value] of call.values) declarations += key + "=" + quote(value) + "\n";
    result += source.slice(offset, call.start) + text;
    offset = call.end;
    if (declarations.length + result.length > 61440) throw Error("Expanded UI exceeds size limit");
  }
  if (!offset) return source;
  const compiled = declarations + result + source.slice(offset);
  if (compiled.length > 61440) throw Error("Expanded UI exceeds size limit");
  return compiled;
}

// Declarations in a patch replace their own initial values. A sibling update
// must preserve edits, including when a new explicit name takes a private ID.
export function mergeControlState(previous: string, source: string, changed: Set<string>, data: State) {
  const keep = new Map<string, State[string][]>();
  for (const {owner, values} of controlCalls(previous)) {
    const edits = keep.get(owner) ?? [];
    for (const key of values.keys()) {
      edits.push(data[key]);
      delete data[key];
    }
    if (!changed.has(owner)) keep.set(owner, edits);
  }
  if (keep.size) for (const {owner, values} of controlCalls(source)) {
    const edits = keep.get(owner);
    if (!edits) continue;
    for (const key of values.keys()) {
      const value = edits.shift();
      if (value !== undefined) data[key] = value;
    }
  }
}
