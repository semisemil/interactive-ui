import { openUiFences } from "../shared/pane-fence.ts";
import { findRoot, joinCallLines } from "../shared/root.ts";

// A preview is visual only. The server still validates the entire candidate;
// this gate avoids RPCs for every token and never invents missing syntax.
export function streamingPreview(text: string, phase: "streaming" | "complete", protocol: "openui" | "a2ui") {
  if (phase !== "streaming" || protocol !== "openui" || !text.includes("```openui-lang")) return;
  const lines = text.split(/\r?\n/);
  const block = openUiFences(lines).at(-1);
  if (!block || block.kind !== "inline" || block.end !== undefined || lines[block.start].trim() !== "```openui-lang") return;
  const body = lines.slice(block.start + 1);
  // Only newline-terminated input is eligible. An unfinished final line stays opaque.
  body.pop();
  const source = body.join("\n").trim();
  if (!source || source.length > 61440 || source.startsWith("<")) return;
  if (findRoot(joinCallLines(source)) !== undefined) return source;
}
