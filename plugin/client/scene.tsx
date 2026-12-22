import {Select} from "@getpaseo/plugin/client/ui";
import {createContext, useState, type ComponentProps, type ReactNode} from "react";
import {Text, View} from "react-native";
import {decimalResult} from "../shared/decimal";
import {handles,axisMotion,type Drawing} from "../shared/drawing";
import {checkSceneViews, linkedDisplay, type DrawingProjections} from "../shared/links";
import {plainText} from "../shared/markdown";
import {checkTranslation, grips, isMarkTrack, markMotion, sceneView, type Grip, type Measurements, type Ranges, type Values} from "../shared/scene";
import type {Component, Json} from "../shared/surface";
import type {SceneRule} from "../shared/scene-wire";
import {amount} from "./axis";
import {body, caption, numeric, row, sizeStep} from "./design";
import {reserveHeight} from "./display-text";
import type {DragArea} from "./drag-area";
import {useEventPlacement, usePlacement, type EditorProps} from "./placement-edit";
import {Action, Title} from "./presentation";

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

type SceneProps=EditorProps & {
  drawings?:DrawingProjections;
  components:ReadonlyMap<string,Component>; drafts:ReadonlyMap<string,Json>; renderViews:(values:Values)=>ReactNode;
};

function sceneTargets(views:Component[],ranges:Ranges,values:Values,components:SceneProps["components"],drafts:SceneProps["drafts"],ko?:boolean) {
  const targets:Target[]=[];
  for (const view of views) {
    const {type,id,props}=view;
    if(type==="Drawing"){
      for(const {key,axis,index,span,name,target} of handles(sceneView(view,values).props as Drawing,ranges)){
        targets.push({track:id,id:id+":"+index+":"+axis,index,axis,name:name+" "+axis.toUpperCase(),source:target,
          grip:{part:"move",keys:[key],sign:1},motion:axisMotion(key,span,values,ranges),step:String(ranges[key][2]??1)});
      }
      continue;
    }
    if (type!=="Track" || !isMarkTrack(props)) continue;
    // A temporary external input can leave a scale without a valid result.
    const track=linkedDisplay(view,components,drafts,values);
    if (!track || !isMarkTrack(track.props)) continue;
    const scale=track.props;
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

export function Scene(props:SceneProps) {
  return props.component.props.rules ? <EventScene {...props}/> : <DirectScene {...props}/>;
}

function EventScene({component,context,components,drafts,drawings,renderViews}:SceneProps) {
  const {colors,ko}=context;
  const {ranges,rules,mode}=component.props as {ranges:Ranges; rules:SceneRule[]; mode:string};
  const views=component.children!.map(id=>components.get(id)!);
  const editor=useEventPlacement({component,context},components,drafts,drawings);
  const {state,moving,work,notice,stale,cancel,complete}=editor;
  const [focus,setFocus]=useState("");
  const disabled=editor.disabled || !!work?.failed;
  const keyboard=!!moving?.keyboard;
  // Compute limits from the working state, not the snapped preview on screen.
  const targets=sceneTargets(views,ranges,state,components,drafts,ko);
  const active=targets.find(t=>t.id===(moving?.id??focus))??targets[0];
  const pick=(target?:string)=>target && rules.some(r=>r.on==="pick" && r.target===target)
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
  const actions=rules.filter(rule=>rule.on==="action");
  const undo=!context.navigate && editor.undo;
  const discardLabel=mode==="apply" ? ko?"취소":"Cancel" : ko?"변경 버리기":"Discard changes";
  const status=work?.failed ? ko?"저장되지 않았습니다.":"Changes not saved." : notice;
  const reasons=[...new Set(rules.map(rule=>rule.reason).filter(Boolean))];
  const message=(text?:string)=><Text style={[body(colors),{color:colors.statusDanger}]}>{text}</Text>;
  return <View testID="iui-scene" style={{gap:sizeStep(colors,6,9,12)}}>
    <Title value={component.props.title} colors={colors} trailing={context.trailingAction}/>
    <SceneContext.Provider value={{targets,active,disabled,focus:focusTarget,start,update,cancel,reset:cancel,events:{pick,handle}}}>
      {renderViews(moving?.preview??state)}
    </SceneContext.Provider>
    {stale ? <View style={[row,{gap:6}]}>
      <Text accessibilityRole="alert" style={[body(colors),{flex:1}]}>{ko?"내용이 바뀌었습니다. 저장본을 확인하세요.":"The content changed. Review the saved values."}</Text>
      <Action colors={colors} label={discardLabel} disabled={context.pending} onPress={editor.discard}/>
    </View> : <View testID="iui-scene-actions" style={{gap:6}}>
      {!!(actions.length || staged || work?.failed || undo) && <View style={[row,{gap:5}]}>
        {actions.map(rule=>
          <Action key={rule.target} colors={colors} literal label={rule.label} disabled={held}
            onPress={()=>complete({on:"action",target:rule.target})}/>)}
        {staged && <Text accessibilityLiveRegion="polite" style={{position:"absolute",width:1,height:1,overflow:"hidden",opacity:0}}>
          {ko?"미적용 "+work.edit.events.length+"건":work.edit.events.length+" staged"}
        </Text>}
        {staged || work?.failed ? <>
          <Action colors={colors} label={discardLabel} disabled={!!moving || context.pending} onPress={editor.discard}/>
          <Action colors={colors} label={work.failed?ko?"다시 시도":"Retry":ko?"적용":"Apply"} primary
            disabled={!!moving || editor.disabled} onPress={()=>void editor.apply()}/>
        </> : undo && <Action colors={colors} label={ko?"되돌리기":"Undo"} disabled={held} onPress={()=>void undo()}/>}
      </View>}
      {!!(reasons.length || status) && <View accessibilityRole="alert">
        {reserveHeight(message(status),reasons.map(message))}
      </View>}
      {context.sceneCopyHint && (staged || work?.failed) && <Text style={caption(colors)}>{context.sceneCopyHint}</Text>}
    </View>}
  </View>;
}

function DirectScene({component,context,components,drafts,drawings,renderViews}:SceneProps) {
  const {colors,ko}=context;
  const views=component.children!.map(id=>components.get(id)!);
  const editor=usePlacement<Values>({component,context},views);
  const {selection,stale,choose}=editor;
  const [focus,setFocus]=useState("");
  const {values:original,ranges,mode}=component.props as {values:Values;ranges:Ranges;mode:string};
  const values=selection??original;
  const disabled=editor.disabled || stale || !!context.hidden;
  const targets=sceneTargets(views,ranges,values,components,drafts,ko);
  const active=targets.find(t=>t.id===focus)??targets[0];
  const axes=targets.filter(t=>t.axis);
  const singlePoint=axes.every(t=>t.track===active.track&&t.index===active.index);

  // Use the same limits for drag previews, keyboard steps and persisted edits.
  function valid(next:Values) {
    try {
      checkTranslation(views,original,next);
      checkSceneViews(views,next,ranges,components,drafts,undefined,drawings);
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
  const stepper=(direction:number)=>{
    const next=active.motion.adjust(direction*active.grip.sign);
    const label=direction<0?"−":"+";
    return <Action colors={colors} label={label} accessibilityLabel={active.name+" "+label+active.step}
      disabled={disabled || next===values || !valid(next)} onPress={()=>update(next,true)}
      textStyle={{fontSize:sizeStep(colors,15,17,19)}}/>;
  };

  return <View testID="iui-scene" style={{gap:sizeStep(colors,6,9,12)}}>
    <Title value={component.props.title} colors={colors} trailing={context.trailingAction}/>
    <SceneContext.Provider value={{targets,active,disabled,focus:setFocus,start,update,cancel,reset}}>
      {renderViews(values)}
    </SceneContext.Provider>
    {stale ? <View style={[row,{gap:6}]}>
      <Text accessibilityRole="alert" style={[body(colors),{flex:1}]}>{ko?"내용이 바뀌었습니다. 다시 선택하세요.":"The content changed. Select again."}</Text>
      <Action colors={colors} label={ko?"취소":"Cancel"} disabled={context.pending} onPress={reset}/>
    </View> :
      <View testID="iui-scene-actions" style={[row,{gap:5,justifyContent:"space-between"}]}>
        <View style={[row,{flex:1,minWidth:148,maxWidth:210,flexWrap:"nowrap",gap:5}]}>
          {stepper(-1)}
          {active.axis&&axes.length>1?<View style={{flex:1,minWidth:0}}>
            <Select title={ko?"조절할 축":"Adjust axis"} icon="Move" value={active.id} disabled={disabled}
              options={axes.map(t=>({value:t.id,label:singlePoint?t.axis!.toUpperCase():t.name,description:singlePoint?t.name:undefined}))} onValueChange={({value})=>setFocus(value)}/>
          </View>:<View style={{flex:1,minWidth:0,alignItems:"center"}}>
            <Text style={[caption(colors),{maxWidth:"100%",color:colors.foreground,fontWeight:"600"}]} numberOfLines={1}>{active.name}</Text>
            <Text style={[caption(colors),numeric]} numberOfLines={1}>{active.axis?(active.axis==="x"?ko?"좌우 이동":"Horizontal":ko?"상하 이동":"Vertical"):ko?active.step+"씩":"Step "+active.step}</Text>
          </View>}
          {stepper(1)}
        </View>
        {mode==="apply" ? <View style={[row,{gap:5}]}>
          <Action colors={colors} label={!changed && editor.undo ? undoLabel : ko?"취소":"Cancel"}
            style={{minWidth:sizeStep(colors,60,68,76),paddingHorizontal:4}}
            disabled={disabled || (!changed && !editor.undo)} onPress={changed ? reset : ()=>editor.undo?.()}/>
          <Action colors={colors} label={ko?"적용":"Apply"} primary disabled={disabled || !changed} onPress={()=>void editor.apply(values)}/>
        </View> : !context.navigate &&
          <Action colors={colors} label={undoLabel} disabled={disabled || !editor.undo} onPress={()=>editor.undo?.()}/>}
      </View>}
  </View>;
}
