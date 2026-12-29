import { sha256 } from "./identity.ts";
import { renderInput, type RenderInput } from "../shared/surface.ts";
import { checkAuthoring } from "../shared/authoring-source.ts";
import { paneFence } from "../shared/pane-fence.ts";

export const declarativeId = (turnId: string) => "decl-" + sha256(turnId);
export function paneCommand(text: string, turnId: string, protocol?: "openui" | "a2ui"): RenderInput | undefined {
  const { block } = paneFence(text, protocol);
  if (block) return parsePaneBlock(block, turnId);
}

function parsePaneEdit(row: unknown) {
  if (Array.isArray(row) && row.length === 2) {
    const [state, value] = row;
    return { state, op: "set", value };
  }
  if (Array.isArray(row) && row.length === 4) {
    const [state, itemId, field, value] = row;
    return { state, itemId, field, value };
  }
  if (Array.isArray(row) && row.length === 3) {
    const [state, operator, payload] = row;
    const op = typeof operator === "string" ? operator.trim() : operator;
    if (op === "+") {
      if (payload === null || typeof payload !== "object")
        throw Error("Pane add requires an item object or row tuple");
      return { state, op: "add", item: payload };
    }
    if (op === "-") {
      if (typeof payload !== "string" || !payload.length)
        throw Error("Pane remove requires a non-empty string itemId");
      return { state, op: "remove", itemId: payload };
    }
  }
  throw Error('Expected [state,value], [state,itemId,field,value], [state,"+",item] or [state,"-",itemId]');
}

function splitPaneHeader(body: string) {
  let depth = 0, quoted = false;
  for (let i = 0; i < body.length; i++) {
    const char = body[i];
    if (quoted && char === "\\") { i++; continue; }
    if (char === '"') quoted = !quoted;
    if (quoted) continue;
    if (char === "[") depth++;
    if (char === "]" && --depth === 0) {
      const rest = body.slice(i + 1);
      const source = rest.trim();
      if (source && !/^[ \t]*\r?\n/.test(rest)) throw Error("Expected a newline after the pane header");
      return { header: body.slice(0, i + 1), source };
    }
  }
  throw Error("Unclosed pane header");
}

function normalizePaneHeader(header: string) {
  // Consume strings (including escapes) whole. Only the first token of a
  // top-level edit row can be a bare state; JSON and renderInput validate the rest.
  const tokens = /"(?:\\[\s\S]|[^"\\])*(?:"|\\?$)|(\$[A-Za-z_]\w*)(?=\s*,)|,(\s*)(?=[}\]])|\S/g;
  let depth = 0, slot = 0, previous = "";
  return header.replace(tokens, (token, state, trailingSpace) => {
    const prior = previous;
    previous = token;
    if (state && depth === 2 && slot >= 2 && prior === "[") return JSON.stringify(state);
    if (trailingSpace !== undefined && !"[{,".includes(prior)) return trailingSpace;
    if (token === "[" || token === "{") depth++;
    else if (token === "]" || token === "}") depth--;
    else if (depth === 1 && token === ",") slot++;
    return token;
  });
}

export function parsePaneBlock(block: NonNullable<ReturnType<typeof paneFence>["block"]>, turnId: string): RenderInput {
  const body = block.source.trim();
  let raw;
  if (body.startsWith("[")) {
    const { header, source } = splitPaneHeader(body);
    const [surfaceId, version, ...rows]: unknown[] = JSON.parse(normalizePaneHeader(header));
    if (rows.length && source) throw Error("Use either a source patch or item edits");
    if (typeof version === "string") {
      if (!source || rows.length) throw Error("Pane creation requires a title and source");
      raw = { operation: "create", surfaceId, title: version, source };
    } else if (rows.length === 1 && rows[0] === "-") {
      if (!Number.isInteger(version) || source) throw Error("Pane delete requires a revision and no source");
      raw = { operation: "delete", surfaceId, expectedRevision: version };
    } else {
      if (!Number.isInteger(version) || (!rows.length && !source)) throw Error("Pane update requires a revision and changes");
      raw = { operation: "update", surfaceId, expectedRevision: version, ...(source ? { source } : { stateEdits: rows.map(parsePaneEdit) }) };
    }
  } else raw = JSON.parse(body);
  const input = renderInput.parse({ ...raw, operationId: declarativeId(turnId), presentation: "pane" });
  if(input.source)checkAuthoring(input.source);
  return input;
}
