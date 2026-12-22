import {itemEdit} from "../shared/records.ts";
import { changeEvents, changeValue, createProgram, project, restoreEdits, type Program } from "../shared/engine.ts";
import { inlineProjectRpc, type InlineProjectInput } from "../shared/inline.ts";

function checkSize({source,dataModel,edit}:InlineProjectInput) {
  if (Buffer.byteLength(JSON.stringify({source,dataModel,edit}), "utf8") > 61440) throw Error("Inline work exceeds size limit");
}

export function projectInline(input: InlineProjectInput) {
  checkSize(input);
  const {source,dataModel,edit,protocol}=inlineProjectRpc.input.parse(input);
  const original = createProgram(source, protocol);
  const {program,view} = dataModel ? restoreEdits(original,dataModel) : {program:original,view:project(original)};
  if (!edit) return view;

  function result(next:Program) {
    const projected=project(next);
    checkSize({source,dataModel:projected.dataModel});
    return projected;
  }
  if ("events" in edit) return result(changeEvents(program,edit.componentId,edit.events));
  const { componentId, prop } = edit;
  const component = view.components.find(c => c.id === componentId);
  if (!component?.editable?.includes(prop)) throw Error("Property is not writable");
  return result(changeValue(program, componentId, prop, itemEdit(component,edit).value));
}
