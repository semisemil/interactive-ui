import { changeValue, createProgram, project, restoreEdits } from "../shared/engine.ts";
import type { InlineProjectInput } from "../shared/inline.ts";

export function projectInline({ source, dataModel, edit, protocol }: InlineProjectInput) {
  if (Buffer.byteLength(JSON.stringify({ source, dataModel, edit }), "utf8") > 61440) throw Error("Inline work exceeds size limit");
  let program = createProgram(source, protocol);
  if (dataModel) program = restoreEdits(program, dataModel).program;
  if (!edit) return project(program);

  const { componentId, prop, itemId, field } = edit;
  const component = project(program).components.find(c => c.id === componentId);
  if (!component?.editable?.includes(prop)) throw Error("Property is not writable");
  let value = edit.value;
  if (itemId !== undefined || field !== undefined) {
    const list = component.props[prop];
    if (!Array.isArray(list) || !itemId || !field || !["text", "done", "date", "status"].includes(field)) throw Error("Invalid item edit");
    let found = false;
    value = list.map(row => {
      if (!row || typeof row !== "object" || Array.isArray(row) || row.id !== itemId) return row;
      if (!Object.hasOwn(row, field)) throw Error("Unknown field");
      found = true;
      return { ...row, [field]: edit.value };
    });
    if (!found) throw Error("Unknown item");
  }
  return project(changeValue(program, componentId, prop, value));
}
