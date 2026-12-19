import {autoClose,isElementNode,mergeStatements,parseExpression,split,tokenize,walkAST,type ElementNode} from "./vendor/lang-core/index.mjs";
import {editableProps,itemColumns,parser} from "./catalog.ts";
import {controlSource,mergeControlState} from "./control-presets.ts";
import type {PresetOwnership,Program,State,UiNode} from "./program.ts";
import {pathsOverlap,readTarget,targetFor} from "./model-path.ts";
import {explicitRoot} from "./root.ts";

export function readCompact(program:Program,names?:readonly string[]) {
  const normalized=explicitRoot(program.source);
  const shorthand=normalized!==program.source;
  const current=controlSource(normalized,{read:program.dataModel});
  const statements=split(tokenize(current));
  const ids=new Set(statements.map(statement=>statement.id));
  const requested=new Set((names??statements.map(statement=>statement.id)).map(name=>!ids.has(name)&&!name.startsWith("$")&&ids.has("$"+name)?"$"+name:name));
  const found=new Set(statements.filter(statement=>requested.has(statement.id)).map(statement=>statement.id));
  const missing=[...requested].filter(name=>!found.has(name));
  if(missing.length)throw Error("Unknown declarations: "+missing.join(", "));

  // Only compact positional or initially empty work lists. Other arrays (including tables),
  // detached state and lists written as objects keep their original contract.
  const lists=new Map<string,string[]>();
  if(shorthand)for(const {id,tokens} of statements){
    if(id.startsWith("$"))continue;
    walkAST(parseExpression(tokens),node=>{
      if(node.k!=="Comp")return;
      const columns=itemColumns.get(node.name);
      const target=stateRef(node.args.at(-1));
      if(columns&&target&&requested.has(target))lists.set(target,columns);
    });
  }
  const source=statements.filter(statement=>requested.has(statement.id)).map(statement=>{
    if(statement.id.startsWith("$")&&Object.hasOwn(program.dataModel,statement.id)){
      let value=program.dataModel[statement.id];
      const columns=lists.get(statement.id);
      const initial=columns&&parseExpression(statement.tokens);
      if(columns&&initial?.k==="Arr"&&initial.els.every(row=>row.k==="Arr")&&Array.isArray(value)){
        value=value.map(item=>{
          if(!item||typeof item!=="object"||Array.isArray(item)||Object.keys(item).length!==columns.length||
             !columns.every(key=>Object.hasOwn(item,key)))return item;
          const row=columns.map(key=>item[key]);
          if(columns.at(-1)==="done"&&row.at(-1)===false)row.pop();
          return row;
        });
      }
      return statement.id+(shorthand?"=":" = ")+JSON.stringify(value);
    }
    const declaration=current.slice(statement.start,statement.end).trim();
    return shorthand&&statement.id==="root"?declaration.slice("root=".length):declaration;
  }).join("\n");
  return {source};
}

function stateRef(value:unknown) {
  return value && typeof value==="object" && "k" in value && value.k==="StateRef" &&
    "n" in value && typeof value.n==="string" ? value.n : undefined;
}

// Only these slots name inputs. In particular, labels, comparison rows and
// the contents of a bound data array must never be interpreted as references.
export function mapControlRefs(node:ElementNode|UiNode,ref:(value:unknown,numeric?:boolean)=>unknown) {
  const {typeName,props}=node;
  function formula(value:unknown):unknown {
    if(!Array.isArray(value)||value.length!==3)return ref(value,true);
    return [value[0],formula(value[1]),formula(value[2])];
  }
  const bound=(key:string)=>"id" in node && node.bindings?.has(key);
  switch(typeName){
    case "Metric": if(!bound("value")&&Array.isArray(props.value))props.value=formula(props.value); break;
    case "Chart": if(!bound("values")&&Array.isArray(props.values))props.values=props.values.map(v=>Array.isArray(v)?formula(v):v); break;
    case "Table": if(!bound("filter")&&Array.isArray(props.filter))props.filter=[ref(props.filter[0]),...props.filter.slice(1)]; break;
    case "Reveal": if(!bound("inputId"))props.inputId=ref(props.inputId); break;
    case "Button": case "GuidedChoice": case "WeightedChoice":
      if(!bound("fields")&&Array.isArray(props.fields))props.fields=props.fields.map(v=>ref(v));
      break;
    case "CardPreview": if(!bound("inputs")&&Array.isArray(props.inputs))props.inputs=props.inputs.map(v=>ref(v)); break;
    case "CacheCost":
      if(!bound("requestsId"))props.requestsId=ref(props.requestsId);
      if(!bound("hitPctId"))props.hitPctId=ref(props.hitPctId);
      break;
  }
}

// Preserve which slots were references across compilation. An ordinary @path
// reads a value; @input selects the editor, not its current contents.
export function encodeControlRefs(node:ElementNode) {
  mapControlRefs(node,value=>{
    const state=stateRef(value);
    return state ? {"@input":"/"+state.slice(1)} : value;
  });
  // A bare chart value reads the number itself, even if it has several editors.
  if(node.typeName==="Chart"&&Array.isArray(node.props.values)){
    node.props.values=node.props.values.map(value=>{
      const state=stateRef(value);
      return state ? {"@path":"/"+state.slice(1)} : value;
    });
  }
}

// Resolve against the final reachable tree, after native replacements and before
// projection. IDs are opaque: "group.4" need not be a descendant of "group".
export function resolveControlRefs(root:ElementNode|UiNode,live:State,inputLists?:string[],defaults?:Record<string,unknown>) {
  const editors=new Map<string,string|null>();
  const writable=new Set(inputLists);
  const chartInputs=new Map<string,Record<number,string>>();
  const nodes=[root];
  const seen=new Set<string>();
  for(const node of nodes){
    const id="id" in node ? node.id : node.componentId??node.statementId;
    if(id&&seen.has(id))throw Error("Missing or duplicate component ID");
    if(id)seen.add(id);
    const {children}=node.props;
    if(Array.isArray(children))for(const child of children){
      if("id" in node||isElementNode(child))nodes.push(child);
    }
    const key=editableProps[node.typeName as keyof typeof editableProps];
    if(!id||!key)continue;
    const state="id" in node ? node.bindings?.get(key)?.target : stateRef(node.props[key]);
    if(!state)continue;
    writable.add(state);
    if(key==="quantity"||key==="value")editors.set(state,editors.has(state)?null:id);
  }
  function ref(value:unknown,numeric=false) {
    let state:string|undefined;
    if("id" in root){
      if(!value||typeof value!=="object"||!("@input" in value))return value;
      if(typeof value["@input"]!=="string"||Object.keys(value).length!==1)throw Error("Invalid input reference");
      state=targetFor(value["@input"]);
    }else state=stateRef(value);
    if(!state){
      if(value&&typeof value==="object")throw Error("Invalid control reference");
      return value;
    }
    const id=editors.get(state);
    if(id===null)throw Error("Ambiguous control for "+state+"; use a quoted component ID");
    if(id)return id;
    if(numeric){
      const current="id" in root ? readTarget(live,state) : Object.hasOwn(live,state)?live[state]:defaults?.[state];
      if(typeof current==="number")return current;
    }
    throw Error("Expected a named input for "+state);
  }
  for(const node of nodes){
    // Keep a direct numeric read in the projection. Its unique editor, if any,
    // also supplies the preview while a slider is dragged or a number is typed.
    if(node.typeName==="Chart"&&Array.isArray(node.props.values)&&!("id" in node&&node.bindings?.has("values"))){
      const id="id" in node?node.id:node.componentId??node.statementId;
      const inputs:Record<number,string>={};
      node.props.values=node.props.values.map((entry,index)=>{
        let state=stateRef(entry);
        if("id" in node){
          if(!entry||typeof entry!=="object"||!("@path" in entry))return entry;
          if(typeof entry["@path"]!=="string"||Object.keys(entry).length!==1)throw Error("Invalid chart value reference");
          state=targetFor(entry["@path"]);
          entry=readTarget(live,state);
        }
        const editor=state&&editors.get(state);
        if(editor)inputs[index]=editor;
        return entry;
      });
      if(id&&Object.keys(inputs).length)chartInputs.set(id,inputs);
    }
    if(node.typeName==="Button"||node.typeName==="GuidedChoice"||node.typeName==="WeightedChoice"){
      const list="id" in node ? node.bindings?.get("fields")?.target : stateRef(node.props.fields);
      if(list){
        // A native form can own the whole object; a text input can edit one ID in an array.
        for(const target of writable)if(pathsOverlap(list,target))
          throw Error("Editable data cannot select fields; use explicit control references");
      }else if(node.props.fields!==undefined&&!Array.isArray(node.props.fields)){
        throw Error("Expected a list of fields");
      }
    }
    mapControlRefs(node,ref);
  }
  return chartInputs;
}

export function parseSource(source:string,generated?:PresetOwnership){
  source=controlSource(explicitRoot(source),generated&&{generated});
  const parsed=parser.parse(source);
  const {incomplete,unresolved,orphaned,errors}=parsed.meta;
  const problems=errors.map(error=>error.message);
  if(incomplete) problems.push("Incomplete OpenUI source");
  if(unresolved.length) problems.push("Unresolved references: "+unresolved.join(", "));
  if(orphaned.length) problems.push("Unreachable statements: "+orphaned.join(", "));
  if(parsed.queryStatements.length || parsed.mutationStatements.length) problems.push("Tool calls are not supported");
  if(problems.length) throw new Error(problems.join("; "));
  return parsed;
}

export function compactStatements(patch:string){
  if(!patch || autoClose(patch).wasIncomplete) throw new Error("Empty or incomplete OpenUI source");
  const statements=split(tokenize(patch));
  let end=0;
  for(const statement of statements){
    if(statement.start===undefined||statement.end===undefined) throw new Error("Missing statement source offsets");
    if(patch.slice(end,statement.start).trim()) throw new Error("Unparsed text outside OpenUI statements");
    end=statement.end;
  }
  if(patch.slice(end).trim() || !statements.length) throw new Error("No valid OpenUI statements in source");
  return statements;
}

export function mergeCompact(previous:Program|undefined,raw:string):Program{
  const patch=explicitRoot(raw);
  const prior=explicitRoot(previous?.source??"");
  const statements=compactStatements(patch);
  let source=mergeStatements(prior,patch);
  if(!source) throw new Error("Empty OpenUI program");
  const next=split(tokenize(source));
  const nextIds=new Set(next.map(s=>s.id));
  const oldIds=new Set(split(tokenize(prior)).map(s=>s.id));
  const changed=new Set(statements.map(s=>s.id));
  const dataModel=structuredClone(previous?.dataModel??{});
  if(previous)mergeControlState(prior,source,changed,dataModel);
  for(const {id} of statements){
    if(!nextIds.has(id) && !oldIds.has(id)) throw new Error("Unreachable new statement: "+id);
    if(id.startsWith("$")) delete dataModel[id];
  }
  // Keep the author's spelling across sibling edits. Old panes still read back
  // exactly as before, without adding a format flag to saved state or history.
  if(patch!==raw||(previous&&prior!==previous.source&&!changed.has("root"))){
    const start=next.find(s=>s.id==="root")?.start;
    if(start!==undefined)source=source.slice(0,start)+source.slice(start+"root=".length);
  }
  const inputLists=previous?.inputLists?.filter(path=>Object.hasOwn(dataModel,path.split("/",1)[0]));
  return {source,dataModel,inputLists};
}
