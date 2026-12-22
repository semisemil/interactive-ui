import {autoClose,isElementNode,mergeStatements,parseExpression,split,tokenize,walkAST,type ASTNode,type ElementNode} from "./vendor/lang-core/index.mjs";
import {checkSceneRead,editableProp,itemColumns,readerParser} from "./catalog.ts";
import {isQuestionForm} from "./choices.ts";
import {controlSource,mergeControlState} from "./control-presets.ts";
import {arithmeticArity} from "./decimal.ts";
import type {PresetOwnership,Program,State,UiNode} from "./program.ts";
import {pathsOverlap,readTarget,targetFor} from "./model-path.ts";
import {explicitRoot,withoutComments} from "./root.ts";
import {normalizeSyntax} from "./syntax-normalize.ts";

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
  const aliases=new Map<string,ASTNode>();
  if(shorthand)for(const {id,tokens} of statements)if(!id.startsWith("$"))aliases.set(id,parseExpression(tokens));
  function resolve(expr:ASTNode|undefined){
    if(expr?.k!=="Ref")return expr;
    const seen=new Set<string>();
    while(expr?.k==="Ref"&&!seen.has(expr.n)){
      seen.add(expr.n);
      expr=aliases.get(expr.n);
    }
    return expr;
  }
  for(const expr of aliases.values()){
    walkAST(expr,node=>{
      if(node.k!=="Comp")return;
      let columns=itemColumns.get(node.name);
      const config=node.name==="Table"?resolve(node.args[1]):undefined;
      if(config?.k==="Obj"){
        const edit=resolve(config.entries.find(([key])=>key==="edit")?.[1]);
        if(edit?.k==="Arr" && edit.els.every(field=>field.k==="Str"))
          columns=["id","text",...edit.els.map(field=>field.v)];
      }
      const target=stateRef(resolve(node.name==="Kanban"||node.name==="Table"?node.args[2]:node.args.at(-1)));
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

// Check declarations before resolving a reference to a scalar. In particular
// an @input with no named editor can otherwise become an anonymous number.
export function* sceneReadPaths(value:unknown,key=""):Generator<[string,string]> {
  if(!value || typeof value!=="object")return;
  const path="@path" in value?value["@path"]:"@input" in value?value["@input"]:undefined;
  const target=typeof path==="string"?targetFor(path):stateRef(value);
  if(target)yield [key,target];
  else for(const [name,item] of Object.entries(value))yield* sceneReadPaths(item,key?key+"/"+name:name);
}

// Only these slots name inputs. In particular, labels, comparison rows and
// the contents of a bound data array must never be interpreted as references.
export function mapControlRefs(node:ElementNode|UiNode,ref:(value:unknown,numeric?:boolean)=>unknown) {
  const {typeName,props}=node;
  function formula(value:unknown):unknown {
    if(Array.isArray(value)&&typeof value[0]==="string"&&value[0].trim()==="if"&&value.length===4)
      return ["if",formula(value[1]),formula(value[2]),formula(value[3])];
    if(Array.isArray(value)&&value.length===4&&typeof value[0]==="string"&&["min","max"].includes(value[0].trim()))
      return [value[0],...value.slice(1).map(formula)];
    if(Array.isArray(value)&&value.length===2)return [value[0],formula(value[1])];
    if(!Array.isArray(value)||value.length!==3)return ref(value,true);
    // A category label is data, even when it spells a component ID.
    if(typeof value[0]==="string"&&["==","!="].includes(value[0].trim()))return data(value);
    return [value[0],formula(value[1]),formula(value[2])];
  }
  // Preserve literal labels and local @state names. A control is the only
  // value that can introduce a live, external dependency into a state change.
  function data(value:unknown):unknown {
    if(Array.isArray(value))return value.map(data);
    if(!value || typeof value!=="object")return value;
    if(stateRef(value)||"@input" in value){
      const resolved=ref(value,true);
      return typeof resolved==="string"?{$:resolved}:resolved;
    }
    return Object.fromEntries(Object.entries(value).map(([key,child])=>[key,data(child)]));
  }
  const bound=(key:string)=>"id" in node && node.bindings?.has(key);
  switch(typeName){
    // Historical counters and players both accept whole bindings or
    // embedded expressions. Resolve these before the reader changes types.
    case "Play": case "Progress":
      for(const key of typeName==="Play"?["initial","next"]:["value","max"])
        if(!bound(key))props[key]=data(props[key]);
      break;
    case "Plot":
      if(typeof props.labels==="string"&&!bound("series"))props.series=data(props.series);
      if(props.options&&!bound("options"))props.options=data(props.options);
      break;
    case "Diagram":
      if(Array.isArray(props.edges)&&!bound("edges"))props.edges=props.edges.map(edge=>{
        if(Array.isArray(edge)&&edge.length===3)return [edge[0],edge[1],data(edge[2])];
        if(edge&&typeof edge==="object"&&"open" in edge)return {...edge,open:data(edge.open)};
        return edge;
      });
      if(props.focus&&!bound("focus"))props.focus=data(props.focus);
      break;
    case "Drawing":
      if(!bound("parts"))props.parts=data(props.parts);
      break;
    case "Track":
      if(Array.isArray(props.title)&&!bound("title"))props.title=data(props.title);
      if(!bound("mark"))props.mark=data(props.mark);
      break;
    case "Swatch":
      if(!bound("rgb"))props.rgb=data(props.rgb);
      break;
    case "Sample":
      if(!bound("styles"))props.styles=data(props.styles);
      break;
    // As in Text and Table, preserve explicit bindings separately from quoted
    // labels and legacy numeric editor IDs, including string-valued controls.
    case "Metric": if(!bound("value")&&Array.isArray(props.value))props.value=data(props.value); break;
    case "Chart": if(!bound("values")&&Array.isArray(props.values))props.values=props.values.map(v=>Array.isArray(v)?formula(v):v); break;
    case "Text":
      if(!bound("text")&&Array.isArray(props.text))props.text=data(props.text);
      break;
    case "Table":
      if(!bound("filter")&&Array.isArray(props.filter))props.filter=[ref(props.filter[0]),...props.filter.slice(1)];
      if(!bound("rows")&&Array.isArray(props.rows))props.rows=props.rows.map(row=>Array.isArray(row)?
        row.map(v=>Array.isArray(v)?data(v):v):row);
      break;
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

// Direct scalar cells differ from expression references: a plain state read
// can have no editor or multiple editors. Use row-major offsets for both
// the compiled component and any transient per-editor preview.
function mapCells(node:ElementNode|UiNode,read:(value:unknown,index?:number)=>unknown) {
  const {typeName,props}=node;
  const bound=(key:string)=>"id" in node && node.bindings?.has(key);
  if(typeName==="Chart" && Array.isArray(props.values) && !bound("values")){
    props.values=props.values.map(read);
  } else if(typeName==="Plot" && typeof props.labels!=="string" && Array.isArray(props.series) && !bound("series")){
    // Static series contain direct reads, not Play expressions. A whole
    // value-list binding is one read: never interpret its contents as paths.
    // Labels may still be an unresolved state reference. Each static series
    // already has the plot width, including any literal cells between reads.
    props.series=props.series.map((row,i)=>{
      const values=(list:unknown)=>Array.isArray(list)?list.map((v,j)=>read(v,i*list.length+j)):read(list);
      if(Array.isArray(row) && row.length===2)return [row[0],values(row[1])];
      if(row && typeof row==="object" && "values" in row && !Array.isArray(row))
        return {...row,values:values(row.values)};
      return row;
    });
  } else if(typeName==="Table" && Array.isArray(props.rows) && !bound("rows")){
    props.rows=props.rows.map((row,i)=>!Array.isArray(row)?row:
      row.map((cell,j)=>read(cell,i*row.length+j)));
  }
}

// Preserve which slots were references across compilation. An ordinary @path
// reads a value; @input selects the editor, not its current contents.
export function encodeControlRefs(node:ElementNode) {
  mapControlRefs(node,value=>{
    const state=stateRef(value);
    return state ? {"@input":"/"+state.slice(1)} : value;
  });
  mapCells(node,value=>{
    const state=stateRef(value);
    return state ? {"@path":"/"+state.slice(1)} : value;
  });
}

// Resolve against the final reachable tree, after native replacements and before
// projection. IDs are opaque: "group.4" need not be a descendant of "group".
export function resolveControlRefs(root:ElementNode|UiNode,live:State,inputLists?:string[],defaults?:Record<string,unknown>) {
  const editors=new Map<string,string|null>();
  const formPaths:string[]=[];
  const writable=new Set(inputLists);
  const cellInputs=new Map<string,Record<number,string>>();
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
    const key=editableProp(node.typeName,node.props);
    if(!id||!key)continue;
    const state="id" in node ? node.bindings?.get(key)?.target : stateRef(node.props[key]);
    if(!state)continue;
    writable.add(state);
    if(!("id" in node) && isQuestionForm({type:node.typeName}))formPaths.push(state);
    if(key==="quantity"||key==="value")editors.set(state,editors.has(state)?null:id);
  }
  if(!("id" in root) && formPaths.length)for(const node of nodes){
    if(node.typeName==="Scene" && node.props.rules!==undefined)
      for(const [,target] of sceneReadPaths(node.props))checkSceneRead(target,formPaths);
  }
  function ref(value:unknown,numeric=false) {
    let state:string|undefined;
    if("id" in root){
      if(!value||typeof value!=="object"||!("@input" in value))return value;
      if(typeof value["@input"]!=="string"||Object.keys(value).length!==1)throw Error("Invalid input reference");
      state=targetFor(value["@input"]);
    }else state=stateRef(value);
    if(!state){
      if(numeric && value && typeof value==="object" && "$" in value && typeof value.$==="string" && Object.keys(value).length===1)
        return value;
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
    // Keep a direct scalar read in the projection. Its unique editor, if any,
    // also supplies the preview while a slider is dragged or a number is typed.
    if(node.typeName==="Chart"||node.typeName==="Table"||node.typeName==="Plot"){
      const id="id" in node?node.id:node.componentId??node.statementId;
      const inputs:Record<number,string>={};
      mapCells(node,(entry,index)=>{
        let state=stateRef(entry);
        if("id" in node){
          if(!entry||typeof entry!=="object"||!("@path" in entry))return entry;
          if(typeof entry["@path"]!=="string"||Object.keys(entry).length!==1)throw Error("Invalid cell value reference");
          state=targetFor(entry["@path"]);
          if(node.typeName==="Chart")(node.readTargets??={})["values/"+index]=state;
          entry=readTarget(live,state);
        }
        const editor=state&&editors.get(state);
        if(editor && index!==undefined)inputs[index]=editor;
        // Only the whole rows slot can be a writable record list. Resolve
        // scalar display cells before the SDK propagates a reactive marker.
        if(state && !("id" in node) && node.typeName==="Table")
          return Object.hasOwn(live,state)?live[state]:defaults?.[state];
        return entry;
      });
      if(id&&Object.keys(inputs).length)cellInputs.set(id,inputs);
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
  return cellInputs;
}

// The SDK snapshots a $state initializer once. When a model names a derived
// formula with a leading $, compile it as a regular expression alias instead.
// Follow dependencies from expression slots only. Never rewrite quoted labels,
// constant lists or the author's saved source.
function checkedFormulaSource(source:string) {
  const tokens=tokenize(source);
  const expressions=split(tokens).map(({id,tokens})=>({id,expr:parseExpression(tokens)}));
  checkSceneSyntax(expressions);
  const formulas=new Map<string,string[]>(), needed=new Set<string>(), names=new Set<string>();
  for(const statement of expressions){
    const {expr}=statement;
    names.add(statement.id);
    if(!statement.id.startsWith("$") && (expr.k==="Ref"||expr.k==="StateRef")){
      // Trace plain aliases too: a display can reach a $formula via b=a; a=$t.
      formulas.set(statement.id,[expr.n]);
    }else if(expr.k==="Arr"){
      // Only recognized expressions can replace an editable state initializer.
      const op=expr.els[0];
      if(statement.id.startsWith("$")&&(op?.k!=="Str"||(op.v!=="if"&&!arithmeticArity(op.v.trim()))))continue;
      const refs:string[]=[];
      walkAST(expr,node=>{if(node.k==="StateRef"||node.k==="Ref")refs.push(node.n);});
      if(refs.length)formulas.set(statement.id,refs);
    }else if(!statement.id.startsWith("$"))walkAST(expr,node=>{
      if(node.k!=="Comp")return;
      const slots=node.name==="Play"?[2,3]:node.name==="Progress"?[1,2]:
        node.name==="Text"?[0]:node.name==="Metric"||node.name==="Sample"||node.name==="Swatch"?[1]:node.name==="Chart"||node.name==="Table"||node.name==="Drawing"?[2]:
        node.name==="Track"?[0,3]:node.name==="Plot"?[3,5]:[];
      for(const i of slots)if(node.args[i])walkAST(node.args[i],term=>{
        if(term.k==="StateRef"||term.k==="Ref")needed.add(term.n);
      });
    });
  }
  const aliases=new Map<string,string>();
  for(const name of needed){
    const refs=formulas.get(name);
    if(!refs)continue;
    for(const ref of refs)needed.add(ref);
    if(!name.startsWith("$"))continue;
    let alias="iuiFormula"+aliases.size;
    while(names.has(alias))alias+="_";
    aliases.set(name,alias);
  }
  if(!aliases.size)return source;
  let start=0, result="";
  for(const {v,start:offset} of tokens){
    if(offset===undefined||typeof v!=="string"||!aliases.has(v)||!source.startsWith(v,offset))continue;
    result+=source.slice(start,offset)+aliases.get(v);
    start=offset+v.length;
  }
  return result+source.slice(start);
}

// Once evaluated, a $reference can look like an allowed number and duplicate
// object entries have already collapsed. Inspect the author's syntax first.
function checkSceneSyntax(expressions:{expr:ASTNode}[]) {
  let ruled=false;
  for (const {expr} of expressions) walkAST(expr,node=>{
    if (node.k!=="Comp" || node.name!=="Scene" || node.args.length<6) return;
    ruled=true;
    const mode=node.args[4];
    if (node.args.length!==6 || mode.k!=="Str" || !["live","apply"].includes(mode.v))
      throw Error("Scene rules require explicit live or apply mode");
    walkAST(node.args[5],term=>{
      if (!["Obj","Arr","Str","Num"].includes(term.k)) throw Error("Use literals and quoted @keys in Scene rules");
    });
  });
  if (ruled) for (const {expr} of expressions) walkAST(expr,node=>{
    if (node.k!=="Obj") return;
    const keys=node.entries.map(([key])=>key);
    if (new Set(keys).size!==keys.length || keys.includes("__proto__")) throw Error("Duplicate or invalid Scene object key");
  });
}

export function parseSource(source:string,generated?:PresetOwnership){
  source=controlSource(explicitRoot(source),generated&&{generated});
  const parsed=readerParser.parse(checkedFormulaSource(source));
  const {incomplete,unresolved,orphaned,errors}=parsed.meta;
  const problems=errors.map(error=>error.message);
  if(incomplete) problems.push("Incomplete OpenUI source");
  if(unresolved.length) problems.push("Unresolved references: "+unresolved.join(", "));
  if(orphaned.length) problems.push("Unreachable statements: "+orphaned.join(", "));
  if(parsed.queryStatements.length || parsed.mutationStatements.length) problems.push("Tool calls are not supported");
  if(problems.length) throw new Error(problems.join("; "));
  // Numeric formulas read checkboxes as 0/1. Accept those two initializers
  // in compact source only; persisted values and edits must stay boolean.
  if(parsed.root&&source.includes("Checkbox")){
    const nodes=new Set([parsed.root]);
    for(const node of nodes){
      if(node.typeName==="Checkbox"){
        const key=stateRef(node.props.value);
        if(key){
          const initial=parsed.stateDeclarations[key];
          if(initial===0||initial===1)parsed.stateDeclarations[key]=initial===1;
        }
      }
      const children=node.props.children;
      if(Array.isArray(children))for(const child of children)if(isElementNode(child))nodes.add(child);
    }
  }
  return parsed;
}

export function compactStatements(patch:string){
  if(!patch || autoClose(withoutComments(patch)).wasIncomplete) throw new Error("Empty or incomplete OpenUI source");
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
  const normalized=normalizeSyntax(raw);
  const patch=explicitRoot(normalized);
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
  if(patch!==normalized||(previous&&prior!==previous.source&&!changed.has("root"))){
    const start=next.find(s=>s.id==="root")?.start;
    if(start!==undefined)source=source.slice(0,start)+source.slice(start+"root=".length);
  }
  const inputLists=previous?.inputLists?.filter(path=>Object.hasOwn(dataModel,path.split("/",1)[0]));
  return {source,dataModel,inputLists};
}
