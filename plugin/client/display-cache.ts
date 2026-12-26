import {useEffect,useRef,type ReactNode} from "react";
import type {RenderNode} from "../shared/answer-tree";
import type {Colors} from "./design";
import type {SceneSize} from "./scene-size";
import {equalCells} from "./component-values";

// Display leaves receive fresh JSON on every frame. Never compare handlers
// or nested objects by their serialized form.
function sameDisplay(left:RenderNode,right:RenderNode) {
  if(left.tag!==right.tag || left.id!==right.id || left.styleRole!==right.styleRole)return false;
  const keys=Object.keys(left.props);
  return keys.length===Object.keys(right.props).length && keys.every(key=>{
    const a=left.props[key],b=right.props[key];
    return Object.is(a,b) || Array.isArray(a) && Array.isArray(b) && equalCells(a,b);
  });
}

type Display={component:RenderNode;colors:Colors;size?:SceneSize;digits?:number;marks?:string[]};

export function samePresentation(a:Display,b:Display){
  return a.colors===b.colors && a.size===b.size && a.digits===b.digits &&
    sameDisplay(a.component,b.component) && (a.marks===b.marks ||
      !!a.marks && !!b.marks && equalCells(a.marks,b.marks));
}

type Group={items:RenderNode[];colors:Colors;titled:boolean;grid:ReactNode};

export function useMetricGroups(sizes:ReadonlyMap<string,SceneSize>,actionTarget:string|undefined,measuring:boolean){
  const previous=useRef(new Map<string,Group>());
  const next=new Map<string,Group>();
  useEffect(()=>{previous.current=next;});
  return (parent:RenderNode,items:RenderNode[],colors:Colors,hidden:boolean|undefined,render:()=>ReactNode)=>{
    // Reuse only passive groups. Resolve action slots, measurements and scene
    // bindings against the current render even when the displayed data matches.
    if(measuring || hidden || parent.preview || parent.frames || parent.playError ||
      items.some(item=>item.tag!=="metric" || item.styleRole || sizes.has(item.id) ||
        item.props.command || item.props.hidden || item.id===actionTarget))return render();
    const id=items[0].id,titled=!!parent.props.title;
    const last=previous.current.get(id);
    const unchanged=last && last.colors===colors && last.titled===titled &&
      last.items.length===items.length && items.every((item,i)=>sameDisplay(item,last.items[i]));
    const group=unchanged ? last : {items,colors,titled,grid:render()};
    next.set(id,group);
    return group.grid;
  };
}
