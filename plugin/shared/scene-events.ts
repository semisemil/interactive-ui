import {decimalResult,type Calculation} from "./decimal.ts";
import {axisMotion} from "./drawing.ts";
import {formulaMapper} from "./formula.ts";
import {checkSceneViews,displayInput,type DrawingProjections} from "./links.ts";
import {checkSceneValues,checkTranslation,markMotion,measureMarks,sceneSources,sceneView,type Ranges,type Values} from "./scene.ts";
import {sceneEvent,type SceneEvent,type SceneRule} from "./scene-wire.ts";
import type {Component,Json} from "./surface.ts";

type SceneProps={values:Values;ranges:Ranges;rules?:SceneRule[]};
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

// Declaration checks and transitions use the same closed expression language.
// Only the keys written by this operation are visible under @next.
function expressions(state:Values,proposal:Values,budget?:{remaining:number}) {
  return formulaMapper(atom=>{
    if (typeof atom==="number" && Number.isFinite(atom)) return atom;
    if (typeof atom==="string" && atom.startsWith("@")) {
      const next=atom.startsWith("@next.");
      const key=atom.slice(next?6:1), fields=next?proposal:state;
      if (Object.hasOwn(fields,key)) return fields[key];
    }
    throw Error("Invalid Scene rule operand: "+JSON.stringify(atom));
  },budget);
}

export function checkScene(scene:Component,views:Component[]) {
  const {values,ranges,rules}=scene.props as SceneProps;
  checkSceneValues(values,ranges,!!rules);
  const {sources,writable}=sceneSources(views,ranges,!!rules);
  const seen=new Set<string>(),budget={remaining:512};
  for (const {on,target,when,reason,set} of rules??[]) {
    const pair=on+":"+target;
    if (seen.has(pair)) throw Error("Duplicate Scene rule: "+pair);
    seen.add(pair);
    if ((when===undefined)!==(reason===undefined)) throw Error("Scene when and reason must be paired");
    const keys:string[]=[];
    if (on==="action") {
      if (sources.has(target)) throw Error("Duplicate Scene action target: "+target);
    } else if (on==="pick") {
      if (!sources.has(target)) throw Error("Unknown Scene pick target: "+target);
    } else keys.push(...movement(sources,target,on).keys);
    const map=expressions(values,Object.fromEntries(keys.map(k=>[k,values[k]])),budget);
    if (when!==undefined) map(when);
    for (const [key,expr] of Object.entries(set??{})) {
      if (!Object.hasOwn(values,key)) throw Error("Unknown Scene assignment: "+key);
      writable.add(key);
      map(expr);
    }
  }
  if (Object.keys(ranges).some(k=>!writable.has(k)))
    throw Error(rules?"Each Scene value needs a direct target or assignment":"Each Scene value needs a drag target");
}

// Reject impossible gestures before any rule can turn one into a valid result.
function reachable(move:ReturnType<typeof movement>,state:Values,proposal:Values,ranges:Ranges,external:ReturnType<typeof displayInput>) {
  const {keys}=move;
  if (keys.length!==Object.keys(proposal).length || keys.some(k=>!Object.hasOwn(proposal,k)))
    throw Error("Scene proposal needs exactly: "+keys.join(", "));
  if ("track" in move) {
    const {track,index,grip}=move;
    const row=measureMarks(track,state,external).rows[index];
    if (!markMotion(track,row,grip,state,ranges).reaches(proposal)) throw Error("Unreachable Track proposal");
  } else {
    for (const {key,span} of move.axes) {
      if (!axisMotion(key,span,state,ranges).reaches(proposal)) throw Error("Unreachable Drawing proposal: "+key);
    }
  }
}

// Pure preview for one release. Neither the proposal nor another assignment
// changes a value seen by a right-hand side in this event.
export function previewSceneEvent(scene:Component,controls:ReadonlyMap<string,Component>,state:Values,
  event:SceneEvent,drafts?:ReadonlyMap<string,Json>,drawings?:DrawingProjections):Values {
  const {rules,ranges}=scene.props as SceneProps;
  if (scene.type!=="Scene" || !rules) throw Error("Events require a Scene with rules");
  const views=scene.children!.map(id=>controls.get(id)!);
  const external=displayInput(controls,drafts);
  const input=sceneEvent.parse(event);
  const {on,target}=input;
  const rule=rules.find(item=>item.on===on && item.target===target);
  const proposal="proposal" in input?input.proposal:{};
  if ("proposal" in input) {
    const {sources}=sceneSources(views.map(view=>sceneView(view,state)),ranges,true);
    reachable(movement(sources,target,on),state,proposal,ranges,external);
  } else if (!rule) throw Error("Unknown Scene "+on+": "+target);
  const next={...state,...proposal};
  if (rule) {
    const map=expressions(state,proposal);
    function evaluate(expr:Json,assignment=false) {
      const calculation=map(expr) as Calculation;
      const n=decimalResult(calculation);
      if (!Number.isFinite(n)) throw Error("Non-finite Scene rule result");
      // A rational just off a tick may round to that tick as a JS number.
      if (assignment && !decimalResult(["==",calculation,n])) throw Error("Inexact Scene assignment");
      return n;
    }
    if (rule.when!==undefined && !evaluate(rule.when)) throw Error(rule.reason);
    for (const [key,expr] of Object.entries(rule.set??{})) next[key]=evaluate(expr,true);
  }
  checkSceneValues(next,ranges,true);
  checkTranslation(views,state,next,external);
  checkSceneViews(views,next,ranges,controls,drafts,undefined,drawings);
  return next;
}
