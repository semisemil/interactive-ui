import { tokenize } from "./vendor/lang-core/index.mjs";

export type Leaf = { start: number; open: number; end: number; name: string };

// OpenUI's statement splitter can consume the next declaration after a missing
// square bracket. Only locate complete call boundaries here; all interpretation
// and validation still belongs to the same OpenUI parser and component schemas.
export function leafCalls(source: string, includeParent?:string) {
  const calls: Leaf[] = [];
  const stack: Array<{ name: string; start: number; open: number; parent: boolean }> = [];
  const tokens = tokenize(source);
  const identifiers = new Map(tokens.filter(t => typeof t.v === "string" && t.start !== undefined).map(t => [t.start, t.v]));
  // The lexer supplies identifier offsets but not punctuation offsets. Keep
  // the last identifier across trivia, even when a comment contains "(".
  const parts=/"(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'|(?:\/\/|#)[^\n]*|[A-Za-z_]\w*|\S/g;
  let start:number|undefined;
  for (const match of source.matchAll(parts)) {
    if (match[0].startsWith("//") || match[0].startsWith("#")) continue;
    if (match[0] === ")") {
      const call = stack.pop();
      if (!call) return [];
      if ((!call.parent || call.name===includeParent) && call.name)
        calls.push({ name: call.name, start: call.start, open:call.open, end: match.index! + 1 });
    } else if (match[0] === "(") {
      if (stack.length) stack[stack.length - 1].parent = true;
      stack.push({ name: start===undefined?"":String(identifiers.get(start)), start:start??match.index!, open:match.index!, parent: false });
    }
    start=identifiers.get(match.index)===match[0]?match.index:undefined;
  }
  return stack.length ? [] : includeParent ? calls.sort((a,b)=>a.start-b.start) : calls;
}
