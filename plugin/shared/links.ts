import {componentName,type RenderNode} from "./answer-tree.ts";
import type {Json} from "./surface.ts";

export function displayInput(controls:ReadonlyMap<string,RenderNode>) {
  return (id:Json,allowed:string[])=>{
    const control=typeof id==="string" && controls.get(id);
    if (!control || !allowed.includes(componentName(control.tag))) throw Error("Expected "+allowed.join("/")+" ID: "+id);
    return control.props.value;
  };
}
