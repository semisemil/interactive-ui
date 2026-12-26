import {wireComponents} from "../shared/answer-projection.ts";
import {itemEdit} from "../shared/records.ts";
import { evaluate, prepareDisplay, projectEvents, projectValue, restoreEdits, reusableView } from "../shared/engine.ts";
import { inlineProjectRpc, type InlineProjectInput } from "../shared/inline.ts";

function checkSize({source,dataModel,edit}:InlineProjectInput) {
  if (Buffer.byteLength(JSON.stringify({source,dataModel,edit}), "utf8") > 61440) throw Error("Inline work exceeds size limit");
}

function storedView({program,view}:ReturnType<typeof prepareDisplay> | ReturnType<typeof projectValue>) {
  return reusableView(view) ?? evaluate(program);
}

export function projectInline(input: InlineProjectInput) {
  checkSize(input);
  const {source,dataModel,edit,protocol}=inlineProjectRpc.input.parse(input);
  const original=prepareDisplay(source,protocol==="a2ui"?"inline":undefined,dataModel);
  // Key order is observable in JavaScript. Compatibility scenes still need
  // restoreEdits to check their translation constraints.
  const unchanged=dataModel && original.view.plan.root.type==="Script" &&
    JSON.stringify(dataModel)===JSON.stringify(original.program.dataModel);
  const {program,view}=dataModel && !unchanged ? restoreEdits(original.program,dataModel)
    : {program:original.program,view:storedView(original)};
  let result=view;
  if (edit) {
    const {componentId}=edit;
    if ("events" in edit) result=storedView(projectEvents(program,componentId,edit.events,view));
    else {
      const component=view.nodes.get(componentId);
      if (!component?.editable?.includes(edit.prop)) throw Error("Property is not writable");
      result=storedView(projectValue(program,componentId,edit.prop,itemEdit(component,edit).value,view));
    }
    checkSize({source,dataModel:result.dataModel});
  }
  return {components:wireComponents(result.nodes.values()),plan:result.plan,dataModel:result.dataModel};
}
