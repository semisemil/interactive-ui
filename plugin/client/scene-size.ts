import {displayValue} from "../shared/number-format";
import type {Ranges} from "../shared/scene";
import { type RenderNode, childrenOf } from "../shared/answer-tree";
import type { Json } from "../shared/surface";

type Sample=string|number;
export type SceneSize={samples:Sample[]; characters:number};

// Size labels from the projected view and the declared coordinate bounds.
// Measuring text must not run a second evaluation of the scene.
export function sceneSizes(components:ReadonlyMap<string,RenderNode>) {
  const sizes=new Map<string,SceneSize>();
  for (const scene of components.values()) {
    if (!scene.preview) continue;
    const bounds=Object.values(scene.props.ranges as Ranges).flat();
    for (const {id,tag:type,props} of childrenOf(scene)) {
      let values:Json[];
      if(type==="swatch"){
        sizes.set(id,{samples:["RGB 255, 255, 255"],characters:0});
        continue;
      }
      if(type==="track")values=[props.min,props.max,Number(props.max)-Number(props.min)];
      else if(type==="chart")values=props.values as Json[];
      else if(type==="text")values=[props.text];
      else if(type==="metric")values=[props.value,props.max];
      else continue;
      const samples=[...values,...bounds].filter((value):value is Sample=>typeof value==="number" || typeof value==="string");
      const width=Math.max(...samples.map(value=>displayValue(value).length));
      const digits="8".repeat(width);
      const reserve=type==="metric" && props.max!==undefined ? digits+" / "+digits : digits;
      sizes.set(id,{samples:[reserve],characters:reserve.length});
    }
  }
  return sizes;
}
