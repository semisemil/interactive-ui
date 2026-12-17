import { openUiFences } from "../shared/pane-fence.ts";

// A preview is visual only. The server still validates the entire candidate;
// this gate avoids RPCs for every token and never invents missing syntax.
export function streamingPreview(text: string, phase: "streaming" | "complete", protocol: "openui" | "a2ui") {
  if (phase !== "streaming" || protocol !== "openui") return;
  const lines = text.split(/\r?\n/);
  const block = openUiFences(lines).at(-1);
  if (!block || block.kind !== "inline" || block.end !== undefined || lines[block.start].trim() !== "```openui-lang") return;
  const body = lines.slice(block.start + 1);
  // Only newline-terminated input is eligible. An unfinished final line stays opaque.
  body.pop();
  const source = body.join("\n").trim();
  if (!source || source.length > 61440) return;
  const stack: string[] = [];
  let quote = "", escaped = false, comment = false, root = false, lineStart = true;
  for (let i = 0; i < source.length; i++) {
    const char = source[i];
    if (comment) { if (char === "\n") { comment = false; lineStart = true; } continue; }
    if (quote) {
      if (escaped) escaped = false;
      else if (char === "\\") escaped = true;
      else if (char === quote) quote = "";
      continue;
    }
    if (char === "/" && source[i+1] === "/") { comment = true; continue; }
    if (lineStart && !stack.length && char === "r" && /^root[ \t]*=/.test(source.slice(i))) root = true;
    if (char === '"' || char === "'") quote = char;
    else if ("([{".includes(char)) stack.push(char);
    else if (")]}".includes(char) && stack.pop() !== "([{".charAt(")]}".indexOf(char))) return;
    lineStart = char === "\n" || (lineStart && /[ \t]/.test(char));
  }
  return root && !quote && !stack.length ? source : undefined;
}
