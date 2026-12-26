import {z} from "zod";
import {checkDeclarations,declaredEditors,type Definition} from "./a2ui.ts";
import {mapCells,mapControlRefs} from "./compact.ts";
import {editableProp} from "./answer-semantics.ts";
import {answerTag} from "./answer-tree.ts";
import {historical,historicalReader} from "./legacy.ts";
import {findTarget,pathsOverlap,targetFor} from "./model-path.ts";
import type {AnswerPlan,Ast} from "./answer.ts";
import type {Binding,State,UiNode} from "./program.ts";

import {expressions,read,data,reference,literal} from "./answer-expressions.ts";

function path(value:unknown) {
  if(!value||typeof value!=="object"||!("@path" in value))return;
  if(Object.keys(value).length!==1||typeof value["@path"]!=="string")throw Error("Invalid path");
  return targetFor(value["@path"]);
}

export function definitionPlan(items:Definition[],initial:State,inputLists:string[]=[],recovery=false,inlineState?:State):AnswerPlan {
  const {formPaths,sceneReads}=checkDeclarations(items,initial);
  const editors=declaredEditors(items,initial);
  const eventBindings:string[]=[];
  const inputs=new Map<string,string|null>();
  const writable=new Set(inputLists);
  for(const {id,prop,binding} of editors){
    writable.add(binding);
    if(prop==="value"||prop==="quantity")inputs.set(binding,inputs.has(binding)?null:id);
  }
  function control(value:unknown,numeric=false){
    if(!value || typeof value!=="object" || !("@input" in value))return value;
    if(typeof value["@input"]!=="string"||Object.keys(value).length!==1)throw Error("Invalid input reference");
    const target=targetFor(value["@input"]);
    const id=inputs.get(target);
    if(id===null)throw Error("Ambiguous control for "+target+"; use a quoted component ID");
    if(id)return id;
    if(numeric && typeof findTarget(initial,target)==="number")return {[read]:target};
    throw Error("Expected a named input for "+target);
  }
  const cells=new Map<string,Record<number,string>>();
  const declarations=items.map(({component,id,"@catalogId":_,...fields}):UiNode=>{
    let typeName=component;
    const props:Record<string,unknown>={...fields};
    if(component==="TextField"){
      const variant=z.enum(["shortText","longText","number"]).default("shortText").parse(props.variant);
      typeName=variant==="longText"?"TextArea":variant==="number"?"NumberInput":"TextInput";
      delete props.variant;
    }
    if(component==="CheckBox")typeName="Checkbox";
    if(component==="RenderError"&&!recovery)throw Error("Reserved component");
    if(component==="Card" && props.child!==undefined){
      if(props.children!==undefined)throw Error("Use child or children");
      props.children=[props.child];
      props.title??="";
      delete props.child;
    }
    if(["Column","Row","Card","Tabs","Reveal"].includes(component)){
      const allowed=component==="Tabs"?["children","title","labels"]:component==="Card"?["children","title"]:
        component==="Reveal"?["children","inputId","equals"]:["children"];
      if(Object.keys(props).some(k=>!allowed.includes(k)))throw Error("Unsupported "+component+" property");
    }
    const bindings=new Map<string,Binding>();
    const node:UiNode={id,typeName,props,bindings,readTargets:sceneReads.get(id)};
    for(const [key,item] of Object.entries(props)){
      const target=path(item);
      if(!target)continue;
      const value=findTarget(initial,target);
      bindings.set(key,{target});
      props[key]=value;
    }
    const list=bindings.get("fields")?.target;
    if(list && ["Button","GuidedChoice","WeightedChoice"].includes(typeName))
      for(const target of writable)if(pathsOverlap(list,target))throw Error("Editable data cannot select fields; use explicit control references");
    mapControlRefs(node,control);
    mapCells(node,(item,index)=>{
      const target=path(item);
      if(!target)return item;
      const editor=inputs.get(target);
      if(editor && index!==undefined){
        if(!cells.has(id))cells.set(id,{});
        cells.get(id)![index]=editor;
      }
      if(typeName==="Chart")(node.readTargets??={})["values/"+index]=target;
      return {[read]:target};
    });
    return node;
  });
  // Historical conveniences expand into ordinary semantic primitives only
  // while reading a document. Their private state survives under its old keys.
  const expand=historicalReader({id:"",typeName:"Column",props:{children:declarations.map(node=>{
    const {children,...props}=node.props;
    return {...node,props};
  })}},initial,(key,value)=>{initial[key]=value;});
  const expanded=declarations.map(item=>Object.hasOwn(historical,item.typeName)?expand(item):item);
  const all=[...expanded];
  for(const node of all)if(Array.isArray(node.props.children))
    for(const child of node.props.children)if(child?.typeName)all.push(child);
  const compiler=expressions(all);
  const views=new Map<string,Ast>();
  const replacements=new Map<string,string>();
  function lower(node:UiNode):Ast{
    const {id,typeName,props,bindings}=node;
    const {slot,transitions,playback,inputs}=compiler.slots(node);
    const attributes:Ast[]=[],children:Ast[]=[];
    const targets:Record<string,string>={...node.readTargets};
    function attribute(name:string,expr:Ast){
      attributes.push({type:"JSXAttribute",name:{name},value:{type:"JSXExpressionContainer",expression:expr}});
    }
    for(const [key,binding] of bindings??[])targets[key]=binding.target;
    for(const [key,value] of Object.entries(props)){
      if(typeName==="Scene"&&key==="rules" || typeName==="Play"&&["initial","next"].includes(key))continue;
      const target=bindings?.get(key)?.target;
      if(key==="children"){
        if(target)children.push({type:"ViewList",keys:reference(target)});
        else{
          if(!Array.isArray(value))throw Error("Expected children");
          const ids=value.map(child=>{
            if(typeof child==="string")return child;
            const target=path(child);
            if(target)return {[read]:target};
            if(!child||!child.typeName||!child.id)throw Error("Invalid child");
            return lower(child).viewId;
          });
          children.push({type:"ViewList",keys:data(ids)});
        }
      }else if(target || value!==undefined)attribute(key,target?reference(target):slot(key,value));
    }
    if(node.filterAll)attribute("filterAll",literal(node.filterAll));
    const prop=editableProp(typeName,props);
    if(prop){
      const target=targets[prop];
      if(!target)throw Error(typeName+"."+prop+" must bind a mutable variable");
      attribute("onChange",{type:"StatePatch",target});
    }
    const view:Ast={type:"JSXElement",viewId:id,openingElement:{name:{name:answerTag(typeName)},attributes},children};
    if(typeName==="Scene"||typeName==="Play"){
      view.openingElement.name.name="box";
      view.styleRole="Chart";
      if(typeName==="Scene")view.scope="values";
      // Translate the controls actually implied by these old declarations.
      // The player and gesture capabilities do not create views at runtime.
      const element=(tag:string,fields:Record<string,string>,children:Ast[]=[]):Ast=>({
        type:"JSXElement",styleRole:"Chart",viewId:id+":"+(fields.command??tag)+(fields.target?":"+fields.target:fields.field?":"+fields.field:""),children,
        openingElement:{name:{name:tag},attributes:Object.entries({...fields,owner:id}).map(([name,value])=>({
          type:"JSXAttribute",name:{name},value:literal(value)
        }))}
      });
      const button=(command:string)=>element("button",{command});
      if(typeName==="Play"){
        if(!targets.children && (!Array.isArray(props.children)||!props.children.length))
          children.push(element("snapshot",{}));
        for(const [field,seed] of Object.entries(playback!.initial)){
          if(seed.type==="ArrayExpression"||seed.type==="ArrayOperation"||seed.type==="ConditionalExpression")
            children.push(element("input",{command:"arrays",field,label:field}));
        }
        children.push(
          element("metric",{command:"detail"}),
          element("slider",{command:"position"}),
          element("row",{},[button("first"),button("previous"),button("play"),button("next"),element("select",{command:"speed"})])
        );
      }else{
        const controls=transitions
          ? transitions.flatMap(rule=>rule.on==="action"?[element("button",{command:"command",target:rule.target,label:rule.label})]:[])
          : [button("stepDown"),element("select",{command:"axis"}),button("stepUp")];
        controls.push(button("cancel"));
        if(transitions || props.mode==="apply")controls.push(button("apply"));
        controls.push(button("undo"));
        children.push(element("row",{},controls),element("text",{command:"message"}));
      }
    }
    if(transitions){
      view.transitions=transitions;
      eventBindings.push(targets.values);
    }
    if(playback)view.playback=playback;
    if(inputs.size)view.inputs=[...inputs];
    if(Object.keys(targets).length)view.targets=targets;
    if(cells.has(id))view.cells=cells.get(id);
    if(views.has(id))throw Error("Duplicate component ID: "+id);
    views.set(id,view);
    return view;
  }
  let root:Ast|undefined;
  for(const [index,item] of declarations.entries()){
    const result=lower(expanded[index]);
    if(item.id==="root")root=result;
    else if(result.viewId!==item.id)replacements.set(item.id,result.viewId);
  }
  if(!root)throw Error("Missing root");
  // A shorthand can keep its original ID on an inner editor instead of
  // the expanded container. Only references from the outer layout remap.
  if(replacements.size)for(const {id} of declarations){
    const view=views.get(id);
    if(!view || replacements.has(id))continue;
    for(const child of view.children){
      if(child.type!=="ViewList")continue;
      if(child.keys.type==="StateRead")child.aliases=[...replacements];
      else for(const entry of child.keys.elements)if(replacements.has(entry.value))entry.value=replacements.get(entry.value);
    }
  }
  views.delete(root.viewId);
  return {version:1,initial,bindings:compiler.bindings,root,views:[...views],formPaths,editors:inlineState?declaredEditors(items,initial,inlineState):editors,eventBindings};
}
