import type {Component, Json} from "./surface.ts";
import {decimalResult,type Calculation} from "./decimal.ts";
import {displayValue,plainText,textLimit} from "./markdown.ts";
import {stateValue} from "./play.ts";
import {bindCoordinates,trackMark,type Series} from "./coordinates.ts";
import {isMarkTrack,sceneView,type Ranges,type Values} from "./scene.ts";
import {combineTerms,formulaMapper,isText,missingText,TextLimitError} from "./formula.ts";
import {handles,type Drawing} from "./drawing.ts";
import {projectDrawing,type DrawingPart} from "./geometry.ts";
import {sampleStyle} from "./sample.ts";

const numericControls=["Slider","NumberInput","Checkbox"];
function isSelector(controls:ReadonlyMap<string,Component>,expr?:Json) {
  return expr && typeof expr==="object" && !Array.isArray(expr) && typeof expr.$==="string" &&
    controls.get(expr.$)?.type==="Select";
}

// Index the declaration, never a particular projection. A missing result must
// not hide later operands, styles, cells or filters. Only expression slots can
// contain legacy bare IDs: titles, data, drawing labels etc. remain literals.
export function collectDisplayInputs({type,props}:Component,controls:ReadonlyMap<string,Component>,reads:Set<string>,inFrame=false) {
  function input(id?:Json) {
    if(typeof id==="string" && controls.has(id))reads.add(id);
  }
  function expression(value?:Json,labelsOnly=false) {
    if(Array.isArray(value)){
      const op=typeof value[0]==="string"?value[0].trim():"";
      const equality=op==="=="||op==="!=";
      for(let i=1;i<value.length;i++){
        // A Select peer always means a label. An @field peer can change
        // type from one Play frame to the next, so keep possible ID reads.
        if(equality && typeof value[i]==="string" && isSelector(controls,value[3-i]))continue;
        expression(value[i],labelsOnly);
      }
    }else if(value && typeof value==="object")input(value.$);
    else if(!labelsOnly && typeof value==="string" && !(inFrame && value.startsWith("@")) &&
      numericControls.includes(controls.get(value)?.type??""))reads.add(value);
  }
  function drawingPart(entry:DrawingPart<Json>) {
    const part=entry[0]==="target"?entry[3]:entry;
    function point([x,y]:readonly [Json,Json]){expression(x);expression(y);}
    switch(part[0]){
      case "group":point(part[1]);expression(part[2]);expression(part[3]);part[4].forEach(drawingPart);break;
      case "polygon":part[1].forEach(point);break;
      case "curve":point(part[1]);point(part[2]);point(part[3]);break;
      default:
        expression(part[1]);expression(part[2]);
        if(part[0]!=="text" && part[0]!=="handle")expression(part[3]);
        if(part[0]==="box" || part[0]==="line" || part[0]==="arrow")expression(part[4]);
    }
  }
  // Play's compiler already indexes every seed and transition, including
  // untaken branches. Table and Chart additionally map direct cell bindings.
  if(type==="Play" || type==="Table" || type==="Chart" || type==="Plot")Object.values(props.inputs??{}).forEach(input);
  switch(type){
    case "Reveal":input(props.inputId);break;
    case "Metric":
      if(props.max!==undefined || Array.isArray(props.value))expression(props.value);
      if(props.max!==undefined)expression(props.max);
      break;
    case "Text":expression(props.text,true);break;
    case "Sample":
      for(const value of Object.values(props.styles as Record<string,Json>))expression(value,!Array.isArray(value));
      break;
    case "Table":
      if(props.items)break;
      for(const row of props.rows as Json[][])for(const cell of row)if(Array.isArray(cell))expression(cell,true);
      if(Array.isArray(props.filter))input(props.filter[0]);
      break;
    case "Chart":case "Swatch":
      for(const value of (type==="Chart"?props.values:props.rgb) as Json[])expression(value);
      break;
    case "Drawing":(props as Drawing).parts.forEach(drawingPart);break;
    case "Track":
      if(Array.isArray(props.title))expression(props.title,true);
      if(props.spans)break;
      if(isMarkTrack(props)){
        for(const mark of props.mark.marks){
          if("at" in mark)expression(mark.at);
          else if("from" in mark){expression(mark.from);expression(mark.to);}
          else {expression(mark.center);expression(mark.radius);}
        }
      }else for(const value of Object.values(props.mark as Record<string,Json>))expression(value);
      break;
    case "Diagram":
      expression(props.focus,true);
      for(const edge of props.edges as {open?:Json}[])expression(edge.open,true);
      break;
    case "Plot":{
      const options=props.options as {focus?:Json;flows?:Json[][]}|undefined;
      expression(options?.focus,true);
      if(Array.isArray(props.labels))break;
      for(const series of props.series as Series[])expression(series.values);
      for(const flow of options?.flows??[])expression(flow[2]);
      break;
    }
  }
}

export function displayInput(controls:ReadonlyMap<string,Component>,drafts?:ReadonlyMap<string,Json>,reads?:Set<string>,type="Track") {
  return (id:Json,allowed:string[])=>{
    const control=typeof id==="string" && controls.get(id);
    if (!control || !allowed.includes(control.type)) throw Error(type+" expects "+allowed.join("/")+" ID: "+id);
    const value=drafts?.get(control.id) ?? control.props.value;
    reads?.add(control.id);
    return value;
  };
}

// Capture read IDs once while validating the committed declaration. Editing
// may temporarily make a display impossible to project (e.g. a half-typed number).
export function sceneDependencies(scene:Component,components:readonly Component[],drafts?:ReadonlyMap<string,Json>) {
  const controls=new Map(components.map(c=>[c.id,c]));
  return (scene.sceneInputs??[]).map(id=>{
    const control=controls.get(id);
    const value=control?.props.value;
    return [id,control?.type,control?.binding,drafts?.get(id)??value];
  });
}

// Owned by one immutable client snapshot (controls + drafts). State objects
// expire with the gesture; no projection is shared with RPC validation.
export type DrawingProjections={
  declarations:readonly Component[];
  validated:WeakMap<Record<string,Json>,Map<string,Component>>;
};

// A standalone result may report an invalid input. A Scene changes all of
// its displays in one edit, so none of them may lose their result.
export function checkSceneViews(views:Component[], state:Values, ranges:Ranges, controls:ReadonlyMap<string,Component>,
  drafts?:ReadonlyMap<string,Json>,reads?:Set<string>,drawings?:DrawingProjections) {
  for (const view of views) {
    const display=linkedDisplay(view,controls,drafts,state,reads,drawings);
    if (!display) throw Error("Invalid Scene result: "+view.type+" "+view.id);
    // The original Track normally resolves its coordinates at paint time.
    if (view.type==="Track" && !isMarkTrack(display.props)) trackMark(display.props,state);
    // A resized drawing must still fit the full range, not just today's point.
    if (view.type==="Drawing" && (view.readBindings?.width || view.readBindings?.height))
      handles(display.props as Drawing,ranges);
  }
}

// A closed expression tree, never source code. Reads come from controls
// or the current frame, never from other outputs.
export function linkedDisplay(component:Component, controls:ReadonlyMap<string,Component>, drafts?:ReadonlyMap<string,Json>,
  state?:Record<string,Json>, reads?:Set<string>, drawings?:DrawingProjections):Component|null|undefined {
  // Callers asking for the read set also need references past a failed
  // calculation. Scene validation still records every actual access below.
  if(reads)collectDisplayInputs(component,controls,reads,!!state);
  if(state)component=sceneView(component,state);
  const {type,props} = component;
  const input=displayInput(controls,drafts,reads,type);
  function number(value:Json) {
    return typeof value==="boolean"?Number(value):typeof value==="number"?value:NaN;
  }
  function numericInput(id:string) {
    return number(input(id,numericControls));
  }
  function external(id:string) {
    const value=input(id,["Slider","NumberInput","Checkbox","Select","TextInput","TextArea","DatePicker"]);
    const type=controls.get(id)!.type;
    return (type==="NumberInput" || type==="Slider") && typeof value!=="number"?null:value;
  }
  function bound(expr:Json) {
    if(typeof expr==="string"&&expr.startsWith("@")&&state)return stateValue(state,expr);
    if(expr && typeof expr==="object" && !Array.isArray(expr) && typeof expr.$==="string")return external(expr.$);
    return expr;
  }
  const words=type==="Text"||type==="Table";
  const frameRef=(expr?:Json)=>!!state && typeof expr==="string" && expr.startsWith("@");
  function quoted(expr:string,comparedTo?:Json) {
    // A quoted name next to a text field is a label. Next to a numeric
    // field it can choose one of several editors for the same variable.
    const label=typeof comparedTo==="string" && frameRef(comparedTo) && typeof bound(comparedTo)==="string";
    if(words || isSelector(controls,comparedTo) || label)return expr;
    if(!controls.has(expr) && (type==="Metric" || type==="Sample" || (type==="Plot"||type==="Track")&&comparedTo!==undefined))return expr;
    return numericInput(expr);
  }
  const conditionalTitle=type==="Track"&&Array.isArray(props.title);
  // A legacy Progress projects as a Metric but both operands remain numeric.
  const formulaType=type==="Metric" && props.max!==undefined?undefined:type;
  const budget={remaining:512};
  const map=formulaMapper((expr,comparedTo)=>{
    if (typeof expr==="number" || typeof expr==="boolean")return number(expr);
    if (typeof expr==="string" && !frameRef(expr))return conditionalTitle?expr:quoted(expr,comparedTo);
    if (expr && typeof expr==="object" && !Array.isArray(expr) &&
        (typeof expr.$!=="string"||Object.keys(expr).length!==1))throw Error("Invalid control reference");
    if (expr==null)throw Error("Expected [operator,left,right] or [if,condition,yes,no]");
    const value=bound(expr);
    return typeof value==="string"?value:number(value);
  },budget,(terms,output)=>combineTerms(terms,output,formulaType));
  const operands=(expr:Json)=>{
    const result=map(expr);
    if(isText(result))throw Error(type+" expects a numeric operand");
    return result as Calculation;
  };
  function scalar(expr:Json){
    try {
      const result=map(expr);
      if(result===missingText)return NaN;
      return typeof result==="string"?result:decimalResult(result as Calculation);
    } catch(error) {
      if(drafts && error instanceof TextLimitError)return NaN;
      throw error;
    }
  }
  if(type==="Track"||type==="Plot"||type==="Diagram"){
    if(type==="Plot" && Array.isArray(props.labels) && props.inputs){
      const inputs=props.inputs as Record<number,string>;
      const series=(props.series as Series[]).map(({name,values},i)=>({name,
        values:Array.isArray(values)?values.map((v,j)=>{
          const id=inputs[i*values.length+j];
          return id?numericInput(id):v;
        }):values,
      }));
      if(series.some(s=>Array.isArray(s.values)&&s.values.some(Number.isNaN)))return;
      component={...component,props:{...props,series}};
    }
    if(conditionalTitle){
      const title=scalar(props.title);
      const choices=new Set<string>();
      function collect(value:Json){
        if(Array.isArray(value)&&value[0]==="if"){
          collect(value[2]);
          collect(value[3]);
        }else if(typeof value==="string"&&value.length<=200&&!value.startsWith("@"))choices.add(value);
        else throw Error("Track titles need literal labels");
      }
      collect(props.title);
      if(typeof title!=="string"){
        if(drafts)return;
        throw Error("Invalid Track title");
      }
      component={...component,props:{...props,title,titleChoices:[...choices]}};
    }
    try { return bindCoordinates(component,input,quoted,state,budget.remaining); }
    catch (error) {
      // A draft may be between valid coordinates. Never relax the saved program.
      if (drafts && type==="Track" && isMarkTrack(props)) return;
      throw error;
    }
  }
  if(type==="Play"){
    const reads=Object.fromEntries((props.inputs as string[]).map(id=>[id,external(id)]));
    return {...component,props:{...props,reads}};
  }
  if(type==="Drawing"){
    try {
      const {layers}=projectDrawing<Json>(props as Drawing,expr=>decimalResult(operands(expr)),drawings?.declarations);
      const display={...component,props:{...props,layers}};
      if(drawings && state){
        let views=drawings.validated.get(state);
        if(!views)drawings.validated.set(state,views=new Map());
        views.set(component.id,display);
      }
      return display;
    } catch(error) {
      if(drafts)return;
      throw error;
    }
  }
  if(type==="Swatch"){
    const rgb=(props.rgb as Json[]).map(channel=>decimalResult(operands(channel)));
    if(rgb.some(n=>!Number.isFinite(n)||n<0||n>255))return;
    return {...component,props:{...props,rgb:rgb.map(n=>Math.round(n))}};
  }
  if(type==="Sample"){
    const styles:Record<string,Json>={};
    for(const [key,expr] of Object.entries(props.styles as Record<string,Json>)){
      const value=Array.isArray(expr)?scalar(expr):bound(expr);
      try {sampleStyle(key,value);}catch{return;}
      styles[key]=value;
    }
    return {...component,props:{...props,styles}};
  }
  if(type==="Metric" && props.max!==undefined){
    const value=decimalResult(operands(props.value)),max=decimalResult(operands(props.max));
    if(!Number.isFinite(value)||!Number.isFinite(max)||value<0||max<=0)return;
    return {...component,props:{...props,value,max,note:Math.min(100,Math.round(value/max*100))+"%"}};
  }
  if(type==="Text"&&(Array.isArray(props.text)||state)){
    const value=Array.isArray(props.text)?scalar(props.text):bound(props.text);
    if(typeof value==="number"&&!Number.isFinite(value))return;
    const text=displayValue(value);
    if(text.length>textLimit){
      if(drafts)return;
      throw new TextLimitError();
    }
    return {...component,props:{...props,text}};
  }
  if(state && type==="Metric" && typeof props.value==="string" && props.value.startsWith("@")){
    const value=bound(props.value);
    if(value && typeof value==="object")return;
    return {...component,props:{...props,value}};
  }
  if (type === "Reveal") {
    const value = input(props.inputId,["Checkbox","Select","Slider","NumberInput"]);
    return value === props.equals ? component : null;
  }
  if (type === "Table" && !props.items) {
    let rows=props.rows as Json[][];
    const inputs=props.inputs as Record<number,string>|undefined;
    if(inputs || rows.some(row=>row.some(Array.isArray))){
      rows=rows.map((row,i)=>row.map((cell,j)=>{
        const id=inputs?.[i*row.length+j];
        if(id)return external(id);
        return Array.isArray(cell)?scalar(cell):cell;
      }));
      if(rows.some(row=>row.some(v=>typeof v==="number"&&!Number.isFinite(v))))return;
    }
    if(!Array.isArray(props.filter))return rows===props.rows?component:{...component,props:{...props,rows}};
    const [id,column] = props.filter;
    const selected = input(id,["Select"]);
    const columns = props.columns as string[];
    let index = columns.indexOf(String(column));
    if (index < 0) {
      const header = plainText(String(column));
      index = columns.findIndex(name=>plainText(name)===header);
    }
    if (index < 0) throw Error("Missing filter column: "+column);
    const match = plainText(String(selected));
    if(selected && selected!==props.filterAll)rows=rows.filter(row=>{
      const cell = row[index];
      return plainText(displayValue(cell))===match || (typeof cell==="number" && String(cell)===match);
    });
    return {...component,props:{...props,rows}};
  }
  if (type === "Metric" && Array.isArray(props.value)) {
    const value = scalar(props.value);
    return typeof value==="string"||Number.isFinite(value) ? {...component,props:{...props,value}} : undefined;
  }
  if (type === "Chart" && Array.isArray(props.values) && (props.inputs || props.values.some(v=>typeof v!=="number"))) {
    const inputs = props.inputs as Record<number,string> | undefined;
    const values = props.values.map((item,i)=>inputs?.[i] ? numericInput(inputs[i]) :
      typeof item==="number"?item:decimalResult(operands(item)));
    return values.every(Number.isFinite) ? {...component,props:{...props,values}} : undefined;
  }
  return component;
}
