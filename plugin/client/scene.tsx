import type {ControlBinding} from "./surface-context";
import {createContext, useContext, useState, type ComponentProps, type ReactNode} from "react";
import {decimalResult} from "../shared/decimal";
import {handles,axisMotion,type Drawing} from "../shared/drawing";
import {plainText} from "../shared/markdown";
import {grips, isMarkTrack, markMotion, type Grip, type Measurements, type Ranges, type Values} from "../shared/scene";
import { type RenderNode, viewsOf } from "../shared/answer-tree";
import {amount} from "./axis";
import type {DragArea} from "./drag-area";
import {useEventPlacement, usePlacement, type EditorProps} from "./placement-edit";

type Target = {
  id:string; track:string; index:number; axis?:"x"|"y"; grip:Grip; name:string;
  motion:ReturnType<typeof markMotion>|ReturnType<typeof axisMotion>; step:string; source?:string;
};
type HandleActions=Pick<ComponentProps<typeof DragArea>,"onKeyDown"|"onFocus"|"onBlur"|"onTap"|"accessibilityActions"|"onAccessibilityAction"|"accessibilityValue">;
export const SceneContext=createContext<{
  targets:Target[]; active?:Target; disabled:boolean;
  focus:(id:string)=>void; start:(id:string)=>void;
  update:(next:Values,commit:boolean,t:Target)=>boolean; cancel:()=>void; reset:()=>void;
  events?:{
    pick:(id?:string)=>(()=>void)|undefined;
    handle:(t:Target)=>HandleActions;
  };
} | undefined>(undefined);

type GestureScope = EditorProps & { components:ReadonlyMap<string,RenderNode>; children:ReactNode };
const PlacementContext=createContext<{views:RenderNode[];action:(node:RenderNode)=>ControlBinding|undefined}|undefined>(undefined);

export function usePlacementBindings() {
  const scope=useContext(PlacementContext);
  if(!scope)return;
  const action=(node:RenderNode):ControlBinding|undefined=>{
    const binding=scope.action(node);
    if(!binding || node.props.event)return binding;
    const {owner,command,onClick,onChange}=node.props;
    function intent(value?:unknown){
      const result=onClick?onClick():onChange(value);
      if(result.target!==owner || result.command!==command)throw Error("Invalid gesture command");
      return result;
    }
    const {press,change}=binding;
    return {
      props:binding.props,
      press:press ? ()=>{intent();press();} : undefined,
      change:change ? value=>change(intent(value).value) : undefined,
    };
  };
  return {views:scope.views,action};
}

function sceneTargets(views:RenderNode[],ranges:Ranges,values:Values,ko?:boolean) {
  const targets:Target[]=[];
  for (const view of views) {
    const {tag:type,id,props}=view;
    if(type==="drawing"){
      for(const {key,axis,index,span,name,target} of handles(props as Drawing,ranges)){
        targets.push({track:id,id:id+":"+index+":"+axis,index,axis,name:name+" "+axis.toUpperCase(),source:target,
          grip:{part:"move",keys:[key],sign:1},motion:axisMotion(key,span,values,ranges),step:String(ranges[key][2]??1)});
      }
      continue;
    }
    if (type!=="track" || !isMarkTrack(props)) continue;
    const scale=props;
    const {rows}=scale.measured as Measurements;
    const {marks,unit=""}=scale.mark;
    marks.forEach((mark,index)=>{
      for (const grip of grips(mark)) {
        const action=grip.part==="move" ? ("at" in mark ? ko?"위치":"Position" : ko?"이동":"Move") :
          "radius" in mark ? ko?"반경":"Radius" : grip.part==="start" ? ko?"시작":"Start" : ko?"끝":"End";
        const side=mark.id && "radius" in mark && grip.part!=="move"
          ? grip.part==="start"?ko?" 왼쪽":" Left":ko?" 오른쪽":" Right" : "";
        const name=plainText(mark.label)+" "+action+side;
        const motion=markMotion(scale,rows[index],grip,values,ranges);
        targets.push({track:id,id:id+":"+index+":"+grip.part,index,name,grip,motion,source:mark.id,step:amount(ranges[grip.keys[0]][2]??1,unit)});
      }
    });
  }
  return targets;
}

export function GestureBindings(props:GestureScope) {
  return props.component.props.actions ? <EventBindings {...props}/> : <DirectBindings {...props}/>;
}

function EventBindings({component,context,components,children}:GestureScope) {
  const {ko}=context;
  const {ranges,mode,actions:controls}=component.props as {
    ranges:Ranges; mode:string; actions:{on:string;target:string;label:string;reason?:string}[];
  };
  const preview=component.preview!;
  const editor=useEventPlacement({component,context},components);
  const {state,moving,work,notice,stale,cancel,complete}=editor;
  const [focus,setFocus]=useState("");
  const disabled=editor.disabled || !!work?.failed;
  const keyboard=!!moving?.keyboard;
  // Compute limits from the working state, not the snapped preview on screen.
  const views=work && !stale ? preview(state) : viewsOf(component);
  const targets=sceneTargets(views,ranges,state,ko);
  const active=targets.find(t=>t.id===(moving?.id??focus))??targets[0];
  const pick=(target?:string)=>target && controls.some(r=>r.on==="pick" && r.target===target)
    ? ()=>complete({on:"pick",target}) : undefined;
  const axes=(t:Target)=>t.axis ? targets.filter(a=>a.source===t.source) : [t];
  function movement(t:Target,point:Values) {
    const keys=axes(t).flatMap(a=>a.grip.keys);
    const proposal=Object.fromEntries(keys.map(k=>[k,point[k]]));
    return {target:t.source!,on:t.grip.part,proposal};
  }
  function begin(t:Target,keyboard:boolean) {
    setFocus(t.id);
    editor.move(t.id,movement(t,keyboard?state:moving?.preview??state),keyboard?"keyboard":"grab");
  }
  function update(point:Values,commit:boolean,t:Target) {
    const event=movement(t,point);
    if (commit) complete(event);
    else editor.move(t.id,event,"drag");
    // Rejection is final. Never retry with a point from another frame.
    return true;
  }
  function step(t:Target,ticks:number|"Home"|"End") {
    if (!keyboard || !moving || active.source!==t.source || active.grip.part!==t.grip.part) return;
    const {proposal}=moving.event;
    const key=t.grip.keys[0];
    const offset=t.axis || typeof ticks!=="number" ? ticks :
      decimalResult(["/",["-",proposal[key],state[key]],t.grip.sign*(ranges[key][2]??1)])+ticks;
    const adjusted=t.motion.adjust(offset,proposal[key]);
    const point={...proposal};
    for (const k of t.grip.keys) point[k]=adjusted[k];
    setFocus(t.id);
    editor.move(t.id,movement(t,point),"keyboard");
  }
  function key(t:Target,name:string) {
    if (disabled) return false;
    if (name==="Escape" && moving) cancel();
    else if (name==="Enter") {
      if (!moving) begin(t,true);
      else if (keyboard) complete(moving.event);
    } else if (name===" " && !moving) pick(t.source)?.();
    else if (keyboard && ["ArrowUp","ArrowDown","ArrowRight","ArrowLeft","Home","End"].includes(name)) {
      const vertical=name==="ArrowUp" || name==="ArrowDown";
      const axis=active.axis && name.startsWith("Arrow") ? axes(active).find(a=>a.axis===(vertical?"y":"x")) : active;
      if (axis) step(axis,name==="Home"||name==="End"?name:
        name==="ArrowRight" || name===(axis.axis?"ArrowDown":"ArrowUp") ? 1 : -1);
    } else return false;
    return true;
  }
  const held=!!moving || disabled;
  const focusTarget=(id:string)=>{if (!moving) setFocus(id);};
  const proposal=moving?.event.proposal;
  const positions=(values:Values)=>Object.keys(proposal!).map(k=>k+" "+values[k]).join(", ");
  const description=proposal && (ko?"제안: ":"Proposal: ")+positions(proposal)+
    (moving.preview?(ko?"   예상: ":"   Preview: ")+positions(moving.preview):"");
  function handle(t:Target):HandleActions {
    const select=pick(t.source);
    const current=moving && active.source===t.source && active.grip.part===t.grip.part;
    const adjusting=current && keyboard;
    const options=adjusting ? [
      {name:"increment"},{name:"decrement"},
      ...(axes(t).length>1 ? [{name:"axis",label:ko?"축 전환":"Switch axis"}] : []),
      {name:"drop",label:ko?"놓기":"Drop"},{name:"escape",label:ko?"이동 취소":"Cancel move"},
    ] : moving ? [] : [
      ...(select?[{name:"pick",label:ko?"선택":"Pick"}]:[]),
      {name:"start",label:ko?"이동 시작":"Start move"},
    ];
    const field=t.grip.keys[0];
    const value=t.motion.value;
    return {
      onTap:select??cancel,onFocus:()=>focusTarget(t.id),onBlur:adjusting?editor.blur:undefined,
      onKeyDown:e=>{if ((e.repeat && e.key==="Enter") || key(t,e.key)) e.preventDefault();},
      ...(current && proposal ? {accessibilityValue:{...value,text:description,
        now:decimalResult(["+",value.now,["*",t.grip.sign,["-",proposal[field],state[field]]]])}} : {}),
      accessibilityActions:options,
      onAccessibilityAction:({nativeEvent:{actionName}})=>{
        if (disabled || !options.some(option=>option.name===actionName)) return;
        if (actionName==="increment" || actionName==="decrement") step(t,actionName==="increment"?1:-1);
        else if (actionName==="axis" && moving) {
          const other=axes(t).find(a=>a.axis!==t.axis)!;
          editor.move(other.id,moving.event,"keyboard");
        } else if (actionName==="pick") select?.();
        else if (actionName==="escape") cancel();
        else key(t,"Enter");
      },
    };
  }
  const start=(id:string)=>begin(targets.find(t=>t.id===id)!,false);
  const staged=mode==="apply" && !!work;
  const undo=!context.navigate && editor.undo;
  const discardLabel=mode==="apply" ? ko?"취소":"Cancel" : ko?"변경 버리기":"Discard changes";
  const status=work?.failed ? ko?"저장되지 않았습니다.":"Changes not saved." : notice;
  function action({props:{command,label,event,onClick}}:RenderNode):ControlBinding|undefined {
    if(command==="message"){
      const text=stale ? (ko?"내용이 바뀌었습니다. 저장본을 확인하세요.":"The content changed. Review the saved values.") :
        [status,staged && (ko?"누적된 "+work.edit.events.length+"건":work.edit.events.length+" staged"),
          (staged || work?.failed) && context.sceneCopyHint].filter(Boolean).join(" ");
      return text ? {props:{text,literal:true}} : undefined;
    }
    if(command==="cancel" && (stale || staged || work?.failed))
      return {props:{label:discardLabel,disabled:!!moving || context.pending},press:editor.discard};
    if(stale)return;
    if(command==="command")return {props:{label,disabled:held},press:()=>complete(event,onClick)};
    if(command==="apply" && (staged || work?.failed))return {
      props:{label:work.failed?ko?"다시 시도":"Retry":ko?"적용":"Apply",primary:true,disabled:!!moving || editor.disabled},
      press:()=>void editor.apply()};
    if(command==="undo" && undo && !staged && !work?.failed)return {props:{label:ko?"되돌리기":"Undo",disabled:held},press:()=>void undo()};
  }
  return <SceneContext.Provider value={{targets,active,disabled,focus:focusTarget,start,update,cancel,reset:cancel,events:{pick,handle}}}>
    <PlacementContext.Provider value={{views:moving?.preview ? preview(moving.preview) : views,action}}>{children}</PlacementContext.Provider>
  </SceneContext.Provider>;
}

function DirectBindings({component,context,components,children}:GestureScope) {
  const {ko}=context;
  const views=viewsOf(component);
  const editor=usePlacement<Values>({component,context},views);
  const {selection,stale,choose}=editor;
  const [focus,setFocus]=useState("");
  const {values:original,ranges,mode}=component.props as {values:Values;ranges:Ranges;mode:string};
  const values=selection??original;
  const disabled=editor.disabled || stale || !!context.hidden;
  const preview=component.preview!;
  const visible=selection ? preview(selection) : views;
  const targets=sceneTargets(visible,ranges,values,ko);
  const active=targets.find(t=>t.id===focus)??targets[0];
  const axes=targets.filter(t=>t.axis);
  const singlePoint=axes.every(t=>t.track===active.track&&t.index===active.index);

  // Use the same limits for drag previews, keyboard steps and persisted edits.
  function valid(next:Values) {
    try {
      preview(next);
      return true;
    } catch { return false; }
  }
  function update(next:Values,commit:boolean) {
    if (disabled || !valid(next)) return false;
    const changed=Object.keys(next).some(key=>next[key]!==original[key]);
    choose(changed||!commit ? next : undefined);
    if (changed && commit && mode==="live") void editor.apply(next);
    return true;
  }
  const start=(id:string)=>{setFocus(id);choose(values);};
  const cancel=()=>{setFocus(focus);choose(selection);};
  const reset=()=>choose();
  const changed=!!selection && Object.keys(values).some(key=>values[key]!==original[key]);
  const undoLabel=ko?"되돌리기":"Undo";
  function action({props:{command}}:RenderNode):ControlBinding|undefined {
    if(stale){
      if(command==="message")return {props:{text:ko?"내용이 바뀌었습니다. 다시 선택하세요.":"The content changed. Select again."}};
      if(command==="cancel")return {props:{label:ko?"취소":"Cancel",disabled:context.pending},press:reset};
      return;
    }
    switch(command){
      case "stepDown": case "stepUp": {
        const direction=command==="stepDown"?-1:1;
        const next=active.motion.adjust(direction*active.grip.sign);
        const label=direction<0?"−":"+";
        return {props:{label,accessibilityLabel:active.name+" "+label+active.step, disabled:disabled || next===values || !valid(next)},
          press:()=>update(next,true)};
      }
      case "axis": {
        const choices=active.axis ? axes : [active];
        const title=(t:Target)=>singlePoint&&t.axis?t.axis.toUpperCase():t.name;
        return {props:{label:ko?"조절할 축":"Adjust axis",value:title(active),options:choices.map(title),disabled:disabled||choices.length===1},
          change:value=>setFocus(choices.find(t=>title(t)===value)?.id??active.id)};
      }
      case "cancel": if(mode==="apply" && changed)return {props:{label:ko?"취소":"Cancel",disabled},press:reset};return;
      case "apply": return {props:{label:ko?"적용":"Apply",primary:true,disabled:disabled||!changed},press:()=>void editor.apply(values)};
      case "undo": if(!context.navigate && !changed && editor.undo)return {props:{label:undoLabel,disabled},press:()=>editor.undo?.()};
    }
  }
  return <SceneContext.Provider value={{targets,active,disabled,focus:setFocus,start,update,cancel,reset}}>
    <PlacementContext.Provider value={{views:visible,action}}>{children}</PlacementContext.Provider>
  </SceneContext.Provider>;
}
