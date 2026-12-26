import type {Component,Json} from "./surface.ts";
import {viewsOf,componentName,type RenderNode} from "./answer-tree.ts";

// Compatibility output for readers of the old RPC contract only.
export function wireComponents(nodes:Iterable<RenderNode>):Component[] {
  const output:Component[]=[];
  for(const node of nodes){
    if(node.props.owner!==undefined)continue;
    const {id,binding,editable,readBindings,sceneInputs}=node;
    const type=node.preview?"Scene":node.frames||node.playError?"Play":componentName(node.tag);
    const props:Record<string,Json>={};
    for(const [name,value] of Object.entries(node.props)){
      if(name!=="id" && value!==undefined && typeof value!=="function")props[name]=value as Json;
    }
    const entry:Component={id,type,props};
    if(binding)entry.binding=binding;
    if(editable)entry.editable=editable;
    if(readBindings)entry.readBindings=readBindings;
    if(sceneInputs)entry.sceneInputs=sceneInputs;
    if(["Column","Row","Card","Tabs","Reveal","Details","Play","Scene"].includes(type))
      entry.children=viewsOf(node).map(child=>child.id);
    output.push(entry);
  }
  return output;
}
