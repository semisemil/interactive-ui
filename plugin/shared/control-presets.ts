import {parseExpression, split, tokenize, type ASTNode} from "./vendor/lang-core/index.mjs";
import {leafCalls} from "./call-ranges.ts";
import {shadowOptions} from "./live-preview.ts";
import {decimalStep} from "./decimal.ts";
import type {PresetOwnership, State} from "./program.ts";

const presets = /\b(?:Calculator|CardPreview|CacheCost)\s*\(/;
const quote = JSON.stringify;

function reference(arg: ASTNode) {
  if (arg.k === "Str") return quote(arg.v);
  if (arg.k === "StateRef") return arg.n;
  throw Error("Expected a control reference");
}

// Keep the short source in the pane. Both backends compile it to the same
// ordinary controls, and reads put the current values back in the short call.
function* controlCalls(source: string, reserved?: State) {
  if (!presets.test(source)) return;
  const tokens = tokenize(source);
  const taken = new Set(Object.keys(reserved ?? {}));
  for (const token of tokens) {
    if (token.start !== undefined && typeof token.v === "string" && token.v.startsWith("$")) taken.add(token.v);
  }
  for (const statement of split(tokens)) {
    const {id: owner, start, end} = statement;
    if (owner.startsWith("$") || start === undefined) continue;
    const line = source.slice(start, end);
    if (!presets.test(line)) continue;
    let index = 0;
    for (const leaf of leafCalls(line)) {
      const {name} = leaf;
      if (name !== "Calculator" && name !== "CardPreview" && name !== "CacheCost") continue;
      const call = parseExpression(tokenize(line.slice(leaf.start, leaf.end)));
      if (call.k !== "Comp" || call.name !== name) continue;
      const args = call.args;
      const title = args[0];
      if (title?.k !== "Str") continue;
      const ko = args.some(a => a.k === "Str" && /[가-힣]/.test(a.v));
      const prefix = "$iui" + index++ + "_" + owner + "_";
      const values = new Map<string, string | number>();
      const ids: string[] = [];
      const controls: string[] = [];
      function control(key: string, label: string, initial: string | number, range?: [number, number]) {
        let id = prefix + key;
        while (taken.has(id)) id += "_";
        taken.add(id);
        values.set(id, initial);
        ids.push(id);
        if (typeof initial === "string") controls.push("Select(" + quote(label) + "," + quote(shadowOptions) + "," + id + ")");
        else if (range) {
          const step = decimalStep(initial);
          controls.push("Slider(" + [quote(label), id, ...range, ...(step === 1 ? [] : [step])].join(",") + ")");
        } else controls.push("NumberInput(" + quote(label) + "," + id + ")");
      }

      let display: string, submit: ASTNode | undefined;
      const head = [quote(title.v)], tail: string[] = [];
      if (name === "Calculator") {
        const [, qty, price, unit] = args;
        if (qty?.k !== "Num" || price?.k !== "Num") continue;
        if (args.length > 5 || unit && unit.k !== "Str") throw Error("Calculator expects quantity, price, optional unit and submit label");
        control("qty", ko ? "수량" : "Quantity", qty.v);
        control("price", ko ? "단가" : "Unit price", price.v);
        if (unit) tail.push(quote(unit.v));
        display = 'Metric(' + head[0] + ',["*",' + ids.join(",") + '],' + quote(unit?.v ?? "") + ')';
        submit = args[4];
      } else if (name === "CacheCost") {
        const [, count, hit, regular, cached, unit] = args;
        if (regular?.k !== "Num" || cached?.k !== "Num" || unit?.k !== "Str") continue;
        if (count.k === "Num" && hit.k === "Num") {
          const max = Math.min(Number.MAX_SAFE_INTEGER, Math.max(100, 2 * count.v));
          control("requests", ko ? "요청 수" : "Requests", count.v, [0, max]);
          control("hit", ko ? "캐시 적중률 (%)" : "Hit rate (%)", hit.v, [0, 100]);
        } else if (args.length === 7) {
          ids.push(reference(count), reference(hit));
        } else continue;
        if (args.length > 7) throw Error("Too many CacheCost arguments");
        tail.push(String(regular.v), String(cached.v), quote(unit.v));
        display = name + "(" + [...head, ...ids, ...tail].join(",") + ")";
        submit = args[6];
      } else {
        const [, body, settings] = args;
        if (body?.k !== "Str") continue;
        head.push(quote(body.v));
        if (settings?.k === "Arr" && settings.els[0]?.k !== "Num") {
          if (args.length !== 4) continue;
          ids.push(...settings.els.map(reference));
        } else {
          if (settings && settings.k !== "Arr" && settings.k !== "Str") continue;
          const dimensions = settings?.k === "Arr" ? settings.els.map(item => item.k === "Num" || item.k === "Str" ? item.v : null)
            : [16, 12, 8, 14, 320, "Soft"];
          const [padding, radius, gap, font, width, shadow] = dimensions;
          if (dimensions.length !== 6 || typeof padding !== "number" || typeof radius !== "number" || typeof gap !== "number" ||
            typeof font !== "number" || typeof width !== "number" || typeof shadow !== "string") throw Error("Expected five dimensions and a shadow");
          control("padding", ko ? "안쪽 여백 (px)" : "Padding (px)", padding, [0, 64]);
          control("radius", ko ? "모서리 반경 (px)" : "Corner radius (px)", radius, [0, 64]);
          control("gap", ko ? "간격 (px)" : "Gap (px)", gap, [0, 64]);
          control("font", ko ? "글자 크기 (px)" : "Font size (px)", font, [8, 48]);
          control("width", ko ? "폭 (px)" : "Width (px)", width, [160, 1200]);
          control("shadow", ko ? "그림자" : "Shadow", shadow);
        }
        if (args.length > (settings?.k === "Str" ? 3 : 4)) throw Error("Too many CardPreview arguments");
        display = name + "(" + head.join(",") + ",[" + ids.join(",") + "])";
        submit = settings?.k === "Str" ? settings : args[3];
      }
      const children = [display];
      for (let i = 0; i < controls.length; i += 2) children.push("Row([" + controls.slice(i, i + 2).join(",") + "])");
      if (submit) {
        if (submit.k !== "Str" || !submit.v.trim()) throw Error("Expected a submit label");
        tail.push(quote(submit.v));
        children.push("Button(" + quote(submit.v) + ",[" + ids.join(",") + "])");
      }
      yield {owner, start: start + leaf.start, end: start + leaf.end, values,
        expanded: "Column([" + children.join(",") + "])",
        edited(live: State) {
          const entries = [...values];
          if (!entries.some(([key, value]) => Object.hasOwn(live, key) && live[key] !== value)) return;
          const current = entries.map(([key, value]) => quote(live[key] ?? value));
          const settings = name === "CardPreview" ? ["[" + current.join(",") + "]"] : current;
          return name + "(" + [...head, ...settings, ...tail].join(",") + ")";
        },
      };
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
  if (!presets.test(previous)) return;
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
