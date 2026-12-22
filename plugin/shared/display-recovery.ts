import { autoClose, split, tokenize } from "./vendor/lang-core/index.mjs";
import { leafCalls, type Leaf } from "./call-ranges.ts";
import { normalizeSyntax } from "./syntax-normalize.ts";

const [localRef] = tokenize("@alias");

export function isolateLeaves(source: string, known: (type: string) => boolean, validate: (program: string) => void,
  probe: "standalone" | "in-place" = "standalone") {
  // Input is an authoring overload, not a schema. The independent probe
  // lowers it to the same concrete control as a whole-program parse.
  const leaves = leafCalls(source).filter(call => call.name==="Input" || known(call.name));
  if (leaves.length < 2) return;
  // Hide calls temporarily so an unmatched ] in one leaf cannot eat state
  // declarations belonging to a sibling. Never rewrite those declarations.
  function replace(broken: Set<Leaf> | "all", keep?: Leaf) {
    let text = "", cursor = 0;
    for (const leaf of leaves) {
      if (leaf===keep || (broken !== "all" && !broken.has(leaf))) continue;
      text += source.slice(cursor, leaf.start) + 'RenderError("' + leaf.name + '")';
      cursor = leaf.end;
    }
    return text + source.slice(cursor);
  }
  const skeleton = replace("all");
  if (autoClose(skeleton).wasIncomplete) return;
  // Compact declarations can share a line; the SDK splitter expects newlines.
  const context = probe==="standalone" ? normalizeSyntax(skeleton) : "";
  const declarations = new Map(split(tokenize(context)).map(s => [s.id, s]));
  // Syntax inspection needs the full alias environment. For actual rendering
  // validate a leaf on its own so a bad layout cannot invalidate every child.
  function candidate(call: Leaf) {
    if (probe==="in-place") return replace("all",call);
    const expression = source.slice(call.start, call.end);
    // Follow only this leaf's dependencies, including forward and chained
    // aliases. Unrelated declarations would be orphaned in a standalone probe.
    const needed = new Set<string>();
    const tokens = tokenize(expression);
    for (const token of tokens) {
      if (typeof token.v !== "string" || (token.start === undefined && token.t !== localRef.t)) continue;
      const declaration = declarations.get(token.v);
      if (!declaration || declaration.id === "root" || needed.has(declaration.id)) continue;
      needed.add(declaration.id);
      tokens.push(...declaration.tokens);
    }
    const inputs = [...declarations.values()].filter(s => needed.has(s.id)).map(s => context.slice(s.start, s.end));
    return [...inputs, "root = " + expression].join("\n");
  }
  const broken = new Set<Leaf>();
  for (const call of leaves) {
    try { validate(candidate(call)); }
    catch (error) {
      // A standalone probe cannot resolve references to peer components.
      if (error instanceof Error && /Expected a named input|Unresolved references:/.test(error.message)) continue;
      broken.add(call);
    }
  }
  if (broken.size && broken.size < leaves.length) return replace(broken);
}
