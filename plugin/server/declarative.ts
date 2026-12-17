import { sha256 } from "./identity.ts";
import { renderInput, type RenderInput } from "../shared/surface.ts";
import { paneFence } from "../shared/pane-fence.ts";

export const declarativeId = (turnId: string) => "decl-" + sha256(turnId);
export function paneCommand(text: string, turnId: string, protocol?: "openui" | "a2ui"): RenderInput | undefined {
  const { block } = paneFence(text, protocol);
  if (block) return parsePaneBlock(block, turnId);
}

export function parsePaneBlock(block: NonNullable<ReturnType<typeof paneFence>["block"]>, turnId: string): RenderInput {
  const body = block.source.trim();
  let raw;
  if (body.startsWith("[")) {
    const newline = body.indexOf("\n");
    const first = newline < 0 ? body : body.slice(0, newline).trim();
    const source = newline >= 0 && first.endsWith("]") ? body.slice(newline + 1).trim() : "";
    const header: unknown[] = JSON.parse(source ? first : body);
    const [surfaceId, version, ...rows] = header;
    if (rows.length && source) throw Error("Use either a source patch or item edits");
    if (typeof version === "string") {
      if (!source || rows.length) throw Error("Pane creation requires a title and source");
      raw = { operation: "create", surfaceId, title: version, source };
    } else {
      if (!Number.isInteger(version) || (!rows.length && !source)) throw Error("Pane update requires a revision and changes");
      const stateEdits = rows.map(row => {
        if (!Array.isArray(row) || row.length !== 4) throw Error("Expected [state,itemId,field,value]");
        const [state, itemId, field, value] = row;
        return { state, itemId, field, value };
      });
      raw = { operation: "update", surfaceId, expectedRevision: version, ...(source ? { source } : { stateEdits }) };
    }
  } else raw = JSON.parse(body);
  const input = renderInput.parse({ ...raw, operationId: declarativeId(turnId), presentation: "pane" });
  if (input.operation === "delete") throw Error("Declarative delete is not supported");
  if (block.a2ui) {
    if (!input.source?.startsWith("[")) throw Error("Expected an A2UI message array");
  } else if (input.source?.trimStart().startsWith("[")) throw Error("Use an A2UI pane fence for message arrays");
  return input;
}
