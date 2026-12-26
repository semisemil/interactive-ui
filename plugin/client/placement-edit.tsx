import {useLayoutEffect, useMemo, useRef, useState, type ReactNode} from "react";
import {Text, View} from "react-native";
import type { RenderNode } from "../shared/answer-tree";
import type { Json } from "../shared/surface";
import type {Values} from "../shared/scene";
import type {SceneEvent, SceneEventEdit} from "../shared/scene-wire";
import {readTarget} from "../shared/model-path";
import {editingBasis} from "./edit-state";
import {body, caption, row} from "./design";
import {Action} from "./presentation";
import type {Context, SceneDraft} from "./surface-context";

export type EditorProps = { component:RenderNode; context:Context };

type Move = Extract<SceneEvent, {proposal:Values}>;
type Gesture = {
  basis:string; id:string; keyboard:boolean; start:Values; event:Move;
  preview?:Values; rejection?:string;
};

// A gesture is temporary even in Apply mode. Only its final, accepted event
// enters the ordered work copy. The controller receives no preview values.
export function useEventPlacement({component,context}:EditorProps, controls:ReadonlyMap<string,RenderNode>) {
  const {id,props}=component, {inlineView,dirty,ko,sceneUndo}=context;
  const basis=useMemo(()=>editingBasis(component,[...controls.values()])!,[component,controls]);
  const [local,setLocal]=useState(()=>inlineView?.scenes?.get(id));
  const work=inlineView?inlineView.scenes?.get(id):local;
  const [gesture,setGesture]=useState<Gesture>();
  const [notice,setNotice]=useState<string>();
  const writing=useRef(false);
  const stale=!!((work && work.basis!==basis) || (gesture && gesture.basis!==basis));
  const disabled=stale || !component.editable?.includes("values") || !!context.hidden || context.pending;
  const state=!stale && work ? work.values : props.values as Values;
  const moving=!stale ? gesture : undefined;
  const busy=!!(work || gesture);
  const undo=!work && !stale && sceneUndo?.id===id && sceneUndo.basis===basis ? sceneUndo.restore : undefined;

  // The row outlives this editor. Acknowledgements must also settle its
  // work copy if the editor unmounted while awaiting the RPC.
  function setWork(next?:SceneDraft) {
    if (inlineView) {
      if (next) (inlineView.scenes??=new Map()).set(id,next);
      else inlineView.scenes?.delete(id);
    }
    setLocal(next);
  }
  useLayoutEffect(()=>{
    if (!busy) return;
    dirty(id,true);
    return ()=>dirty(id,false);
  },[id,busy,dirty]);

  async function save(batch:SceneDraft) {
    if (disabled || writing.current || batch.basis!==basis) return;
    writing.current=true;
    setNotice(undefined);
    try {
      const ok=await context.change(batch.edit,batch.basis);
      setWork(ok ? undefined : {...batch,failed:true});
    } finally { writing.current=false; }
  }
  function propose(event:SceneEvent,start:Values,action?:(prior:Values)=>Record<string,Json>) {
    try {
      const handler=component.props.onEvent;
      if(typeof handler!=="function" || !component.binding)throw Error("Missing scene event");
      const patch=action ? action(start) : handler(event,start);
      return {preview:readTarget(patch,component.binding) as Values};
    }
    catch (error) { return {rejection:error instanceof Error?error.message:String(error)}; }
  }
  function move(id:string,event:Move,source:"keyboard"|"grab"|"drag") {
    if (disabled || writing.current || work?.failed) return;
    const start=moving?.start??state;
    setNotice(undefined);
    // Taking hold replaces the keyboard gesture, not the edit basis. Keep the
    // currently painted point under the pointer until it actually moves.
    const result=source==="grab"?{preview:moving?.preview}:propose(event,start);
    setGesture({basis,id,keyboard:source==="keyboard",start,event,...result});
  }
  function complete(event:SceneEvent,action?:(prior:Values)=>Record<string,Json>) {
    if (disabled || writing.current || work?.failed) return;
    setGesture(undefined);
    const {preview,rejection}=propose(event,moving?.start??state,action);
    if (!preview) return setNotice(rejection);
    const events=props.mode==="live"?[event]:[...(work?.edit.events??[]),event];
    const edit:SceneEventEdit={componentId:id,prop:"values",events};
    if (events.length>64 || context.fitsSceneEdit?.(edit)===false) {
      setNotice(events.length===1
        ? ko?"저장 가능한 크기를 초과했습니다.":"This edit exceeds the size limit."
        : ko?"편집 한도에 도달했습니다. 먼저 적용하거나 취소하세요.":"Edit limit reached. Apply or cancel before continuing.");
      return;
    }
    const batch={basis,edit,values:preview};
    context.anchor({componentId:id});
    setNotice(undefined);
    setWork(batch);
    if (props.mode==="live") void save(batch);
  }
  function cancel() {
    setGesture(undefined);
    setNotice(undefined);
  }
  function blur() {
    // A pointer grant can precede the focus change on web.
    setGesture(current=>current?.keyboard?undefined:current);
  }
  function discard() {
    if (writing.current) return;
    cancel();
    setWork(undefined);
  }
  return {state,moving,work,move,complete,cancel,blur,discard,undo,disabled,stale,
    apply:()=>work && !gesture && save(work), notice:moving?.rejection??notice};
}

export function usePlacement<T>({component,context}:EditorProps, views?:RenderNode[]) {
  const {id,props}=component, {inlineView,dirty,ko}=context;
  const basis=editingBasis(component,views)!;
  const prop=component.editable?.[0];
  const saved=inlineView?.placements?.get(id);
  const [choice,setChoice]=useState<{basis:string;selection:T} | undefined>(() =>
    saved?.selection && saved.basis===basis ? {basis,selection:saved.selection as T} : undefined);
  const [undo,setUndo]=useState(saved?.undo);
  const writing=useRef(false);
  const selection=choice?.basis===basis?choice.selection:undefined;
  const stale=!!choice && !selection && !writing.current;
  const disabled=!prop || context.pending;
  const value=props[prop!];
  const canUndo=undo && !choice && JSON.stringify(undo.after)===JSON.stringify(value) && (!undo.basis || undo.basis===basis);

  useLayoutEffect(()=>{
    if(!inlineView)return;
    inlineView.placements??=new Map();
    inlineView.placements.set(id,{basis,selection,undo});
  },[inlineView,id,basis,selection,undo]);

  useLayoutEffect(()=>{
    if(!selection)return;
    dirty(id,true);
    return ()=>dirty(id,false);
  },[id,!!selection,dirty]);

  function choose(next?:T) {
    if(writing.current)return;
    context.anchor({componentId:id});
    setChoice(next ? {basis,selection:next} : undefined);
  }

  async function apply(next:Json,reverse=false) {
    if(!prop || disabled || writing.current || stale || JSON.stringify(next)===JSON.stringify(value))return;
    writing.current=true;
    try {
      if(!await context.change({componentId:id,prop,value:next},basis)){
        if(component.preview && props.mode==="live")setChoice(undefined);
        return;
      }
      // Persistent panes have full server history. Chat keeps just the last
      // inverse for this field, not a snapshot of the other inputs.
      if(!context.navigate){
        const afterBasis=views && editingBasis({...component,props:{...props,[prop]:next}},
          component.preview?.(next as Values)??views);
        setUndo(reverse?undefined:{before:value,after:next,basis:afterBasis});
      }
      setChoice(undefined);
    } finally { writing.current=false; }
  }

  function actions(prompt:ReactNode, next?:Json, detail?:ReactNode) {
    const changed=next!==undefined && JSON.stringify(next)!==JSON.stringify(value);
    const {colors}=context;
    return <View style={{gap:6}}>
      {stale?<Text accessibilityRole="alert" style={body(colors)}>
        {ko?"내용이 바뀌었습니다. 다시 선택하세요.":"The content changed. Select again."}
      </Text>:detail}
      <View style={[row,{gap:6}]}>
        {!stale&&(typeof prompt==="string"?<Text style={[caption(colors),{flexGrow:1,flexShrink:1}]}>{prompt}</Text>:prompt)}
        {choice?<View style={[row,{gap:6,marginLeft:"auto"}]}>
          <Action colors={colors} label={ko?"취소":"Cancel"} disabled={context.pending} onPress={()=>choose()}/>
          {changed&&<Action colors={colors} label={ko?"적용":"Apply"} primary disabled={disabled} onPress={()=>void apply(next)}/>}
        </View>:canUndo?<Action colors={colors} label={ko?"되돌리기":"Undo"} disabled={disabled} onPress={()=>void apply(undo.before,true)}/>:null}
      </View>
    </View>;
  }

  return {selection,choose,apply,disabled,actions,stale,undo:canUndo ? ()=>void apply(undo.before,true) : undefined};
}
