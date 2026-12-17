import { autoClose, split, tokenize } from "./vendor/lang-core/index.mjs";
import { leafCalls, type Leaf } from "./call-ranges.ts";

export function isolateLeaves(source: string, known: (type: string) => boolean, validate: (program: string) => void) {
  const leaves = leafCalls(source).filter(call => known(call.name));
  if (leaves.length < 2) return;
  // Hide calls temporarily so an unmatched ] in one leaf cannot eat state
  // declarations belonging to a sibling. Never rewrite those declarations.
  function replace(broken: Set<Leaf> | "all") {
    let text = "", cursor = 0;
    for (const leaf of leaves) {
      if (broken !== "all" && !broken.has(leaf)) continue;
      text += source.slice(cursor, leaf.start) + 'RenderError("' + leaf.name + '")';
      cursor = leaf.end;
    }
    return text + source.slice(cursor);
  }
  const skeleton = replace("all");
  if (autoClose(skeleton).wasIncomplete) return;
  const states = new Map(split(tokenize(skeleton)).filter(s => s.id.startsWith("$")).map(s => [s.id, skeleton.slice(s.start, s.end)]));
  const broken = new Set<Leaf>();
  for (const call of leaves) {
    const expression = source.slice(call.start, call.end);
    const inputs = new Set(tokenize(expression).flatMap(token =>
      token.start !== undefined && typeof token.v === "string" && states.has(token.v) ? [states.get(token.v)!] : []));
    try { validate([...inputs, "root = " + expression].join("\n")); }
    catch (error) {
      // A standalone probe cannot resolve references to peer components.
      if (error instanceof Error && /Expected a named input|Unresolved references:/.test(error.message)) continue;
      broken.add(call);
    }
  }
  if (broken.size && broken.size < leaves.length) return replace(broken);
}
