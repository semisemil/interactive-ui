import {type RenderNode} from "./answer-tree.ts";
import {axisMotion} from "./drawing.ts";
import {checkSceneValues,markMotion,measureMarks,sceneSources,type Ranges,type Values} from "./scene.ts";
import {sceneEvent,type SceneEvent} from "./scene-wire.ts";
import type {Json} from "./surface.ts";

type SceneProps={values:Values;ranges:Ranges;actions?:{on:SceneEvent["on"];target:string;keys:string[];proposal:string[]}[]};
type Sources=ReturnType<typeof sceneSources>["sources"];

function movement(sources:Sources,target:string,on:SceneEvent["on"]) {
  const source=sources.get(target);
  if (source && "track" in source) {
    const grip=source.grips.find(g=>g.part===on);
    if (grip) return {...source,grip,keys:grip.keys};
  } else if (source && on==="move" && source.axes.length) {
    return {axes:source.axes,keys:source.axes.map(a=>a.key)};
  }
  throw Error("Invalid Scene "+on+" target: "+target);
}

export function checkScene(scene:RenderNode,views:RenderNode[]) {
  const {values,ranges,actions}=scene.props as SceneProps;
  checkSceneValues(values,ranges,!!actions);
  const {sources,writable}=sceneSources(views,ranges,!!actions);
  const seen=new Set<string>();
  for (const {on,target,keys,proposal} of actions??[]) {
    const pair=on+":"+target;
    if (seen.has(pair)) throw Error("Duplicate Scene rule: "+pair);
    seen.add(pair);
    if (on==="action") {
      if (sources.has(target)) throw Error("Duplicate Scene action target: "+target);
    } else if (on==="pick") {
      if (!sources.has(target)) throw Error("Unknown Scene pick target: "+target);
    }
    const allowed=on==="action"||on==="pick"?[]:movement(sources,target,on).keys;
    if(proposal.some(key=>!allowed.includes(key)))throw Error("Unknown Scene proposal field");
    for (const key of keys) {
      if (!Object.hasOwn(values,key)) throw Error("Unknown Scene assignment: "+key);
      writable.add(key);
    }
  }
  if (Object.keys(ranges).some(k=>!writable.has(k)))
    throw Error(actions?"Each Scene value needs a direct target or assignment":"Each Scene value needs a drag target");
}

// Reject impossible gestures before any rule can turn one into a valid result.
function reachable(move:ReturnType<typeof movement>,state:Values,proposal:Values,ranges:Ranges) {
  const {keys}=move;
  if (keys.length!==Object.keys(proposal).length || keys.some(k=>!Object.hasOwn(proposal,k)))
    throw Error("Scene proposal needs exactly: "+keys.join(", "));
  if ("track" in move) {
    const {track,index,grip}=move;
    const row=measureMarks(track).rows[index];
    if (!markMotion(track,row,grip,state,ranges).reaches(proposal)) throw Error("Unreachable Track proposal");
  } else {
    for (const {key,span} of move.axes) {
      if (!axisMotion(key,span,state,ranges).reaches(proposal)) throw Error("Unreachable Drawing proposal: "+key);
    }
  }
}

// Geometry checks validate the proposal before an authored transition can
// consume it. Guard and patch expressions execute in the answer scope.
export function sceneTransition(scene:RenderNode,views:RenderNode[],state:Values,event:SceneEvent,
  dispatch:(index:number,fields:Record<string,Json>)=>Values){
  const {actions,ranges}=scene.props as SceneProps;
  if(!actions)throw Error("Expected Scene actions");
  const input=sceneEvent.parse(event);
  const {on,target}=input;
  const index=actions.findIndex(action=>action.on===on && action.target===target);
  const proposal="proposal" in input?input.proposal:{};
  if("proposal" in input){
    const {sources}=sceneSources(views,ranges,true);
    reachable(movement(sources,target,on),state,proposal,ranges);
  }else if(index<0)throw Error("Unknown Scene "+on+": "+target);
  const patch=index<0?{}:dispatch(index,{...state,next:proposal});
  const next={...state,...proposal,...patch};
  checkSceneValues(next,ranges,true);
  return next;
}
