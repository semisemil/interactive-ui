import { tokenize } from "./vendor/lang-core/index.mjs";

export type Leaf = { start: number; end: number; name: string };

// OpenUI's statement splitter can consume the next declaration after a missing
// square bracket. Only locate complete call boundaries here; all interpretation
// and validation still belongs to the same OpenUI parser and component schemas.
export function leafCalls(source: string) {
  const calls: Leaf[] = [];
  const stack: Array<{ name: string; start: number; parent: boolean }> = [];
  const tokens = tokenize(source);
  const identifiers = new Map(tokens.filter(t => typeof t.v === "string" && t.start !== undefined).map(t => [t.start, t.v]));
  for (const match of source.matchAll(/"(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'|\/\/[^\n]*|([A-Za-z_]\w*)\s*\(|[()]/g)) {
    if (!match[1] && match[0].length > 1) continue;
    if (match[0] === ")") {
      const call = stack.pop();
      if (!call) return [];
      if (!call.parent && call.name && identifiers.get(call.start) === call.name)
        calls.push({ name: call.name, start: call.start, end: match.index! + 1 });
    } else {
      if (stack.length) stack[stack.length - 1].parent = true;
      stack.push({ name: match[1], start: match.index!, parent: false });
    }
  }
  return stack.length ? [] : calls;
}
