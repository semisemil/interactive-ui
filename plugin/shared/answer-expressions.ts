import type {Ast} from "./answer.ts";
import type {Json} from "./surface.ts";
import type {UiNode} from "./program.ts";
import {arithmeticArity} from "./decimal.ts";
import {formulaDepth,formulaNodes,arithmeticArgs} from "./formula.ts";
import {sceneRules} from "./scene-wire.ts";
import {compilePlay} from "./play-input.ts";
import {editableProp} from "./answer-semantics.ts";

export const read=Symbol("state operand");
export const literal=(value:unknown):Ast=>({type:"Literal",value});
export const reference=(target:string):Ast=>({type:"StateRead",target});
const array=(elements:Ast[]):Ast=>({type:"ArrayExpression",elements});
const object=(properties:[string,Ast][]):Ast=>({type:"ObjectExpression",properties:properties.map(([name,value])=>({type:"Property",key:literal(name),value}))});

export function data(value:unknown):Ast{
  if(!value || typeof value!=="object")return literal(value);
  if(read in value)return reference(String(value[read]));
  if(Array.isArray(value))return array(value.map(data));
  return object(Object.entries(value).map(([k,v])=>[k,data(v)]));
}

// Translate only authored operand slots. In particular, a state value that
// happens to look like an expression is never parsed as one.
export function expressions(declarations:UiNode[]){
  const nodes=new Map(declarations.map(item=>[item.id,item]));
  const bindings:Ast[]=[];
  const shared=new Map<string,Ast>();
  function bind(expr:Ast){
    const key=JSON.stringify(expr);
    let id=shared.get(key);
    if(!id){
      id={type:"Identifier",name:"#"+bindings.length};
      bindings.push({type:"VariableDeclarator",id,init:expr,lazy:true});
      shared.set(key,id);
    }
    return id;
  }
  function slots(node:UiNode){
    const {typeName:type,props}=node;
    const inputs=new Set<string>();
    const dependencies=new Set<string>();
    let remaining=type==="Grid"?64:formulaNodes;
    function input(id:string){
      const control=nodes.get(id);
      const field=control&&editableProp(control.typeName,control.props);
      const target=field&&control?.bindings?.get(field)?.target;
      if(!target)throw Error("Expected an input: "+id);
      inputs.add(id);
      dependencies.add(target);
      return reference(target);
    }
    function calc(expr:any,depth=0):Ast{
      if(--remaining<0||depth>formulaDepth)throw Error("Formula exceeds size limit");
      if(typeof expr==="string"){
        if(expr.startsWith("@"))return {type:"FrameRead",path:expr.slice(1).split(".")};
        if(!["Text","Table","Play","Scene"].includes(type) && ["Slider","NumberInput","Checkbox"].includes(nodes.get(expr)?.typeName??""))
          return input(expr);
      }
      if(expr&&typeof expr==="object" && typeof expr.$==="string")return input(expr.$);
      if(expr&&typeof expr==="object" && read in expr)dependencies.add(expr[read]);
      if(!Array.isArray(expr))return data(expr);
      const operator=typeof expr[0]==="string"?expr[0].trim():"";
      const args=arithmeticArgs(operator,expr.slice(1)).map(v=>calc(v,depth+1));
      if(type==="Play" && ["at","len","set","swap","argmin","argmax"].includes(operator))
        return {type:"ArrayOperation",operator,arguments:args};
      if(operator==="if" && args.length===3)return bind({type:"ConditionalExpression",decimal:true,test:args[0],consequent:args[1],alternate:args[2]});
      if(!arithmeticArity(operator)||arithmeticArity(operator)!==args.length)throw Error("Invalid operands for "+operator);
      return bind(args.length===1?{type:"UnaryExpression",decimal:true,operator,argument:args[0]}:
        {type:"BinaryExpression",decimal:true,operator,left:args[0],right:args[1]});
    }
    const term=(v:unknown)=>calc(v);
    function axis(value:unknown){
      if(typeof value!=="string" || !/^@[A-Za-z_]\w*$/.test(value))throw Error("A drag axis requires a direct field");
      return {type:"Axis",name:value.slice(1)};
    }
    function independent(mark:Record<string,Json>,coordinate:string,value:Json){
      const peer=coordinate==="radius"?mark.center:coordinate==="center"?mark.radius:coordinate==="from"?mark.to:mark.from;
      const uses=(operand:Json):boolean=>operand===peer || Array.isArray(operand)&&operand.slice(1).some(uses);
      if(mark.drag && typeof peer==="string" && peer.startsWith("@") && uses(value))
        throw Error("Use independent coordinates on an editable mark");
    }
    function part(row:any[]):Ast{
      const [shape,x,y,a,b,c]=row;
      const point=(v:any[])=>array(v.map(term));
      const fields=():Ast[]=>{
        switch(shape){
          case "target":return [data(x),data(y),part(a)];
          case "handle":return [a.includes("x")?axis(x):term(x),a.includes("y")?axis(y):term(y),data(a),data(b)];
          case "group":return [point(x),term(y),term(a),array(b.map(part))];
          case "polygon":return [array(x.map(point)),data(y)];
          case "curve":return [point(x),point(y),point(a),data(b)];
          case "text":return [term(x),term(y),...row.slice(3).map(data)];
          case "circle":case "ring":return [term(x),term(y),term(a),data(b)];
          default:return [term(x),term(y),term(a),term(b),data(c)];
        }
      };
      return array([literal(shape),...fields()]);
    }
    function slot(key:string,v:any):Ast{
      if(type==="Text"&&key==="text" || type==="Metric"&&["value","max"].includes(key))
        return Array.isArray(v)||typeof v==="string"&&v.startsWith("@")||v?.$?term(v):data(v);
      if(type==="Table"&&key==="rows")return array(v.map((row:any)=>Array.isArray(row)?
        array(row.map(cell=>Array.isArray(cell)||cell?.$?term(cell):data(cell))):data(row)));
      if(type==="Sample"&&key==="styles")return object(Object.entries(v).map(([name,value])=>[name,term(value)]));
      if(type==="Chart"&&key==="values"||type==="Swatch"&&key==="rgb")return array(v.map(term));
      if(type==="Drawing"&&key==="parts")return array(v.map(part));
      if(type==="Grid"&&key==="transforms"&&Array.isArray(v))
        return {type:"GridMap",rows:props.rows,cols:props.cols,points:array(v.map((pair:Json[])=>array(pair.map(term))))};
      if(type==="Track"){
        if(key==="title"&&Array.isArray(v))return term(v);
        if(key==="mark")return object(Object.entries(v).map(([field,value])=>{
          if(field==="marks")return [field,array(v.marks.map((mark:any)=>object(Object.entries(mark).map(([k,x])=>{
            if(!["center","radius","at","from","to"].includes(k))return [k,data(x)];
            independent(mark,k,x as Json);
            const active=mark.drag && (["at","center"].includes(k)?mark.drag!=="resize":k==="radius"?mark.drag!=="move":
              k==="to"?mark.drag!=="start":mark.drag!=="end");
            return [k,active?axis(x):term(x)];
          }))))];
          return [field,["at","from","to","via","dir"].includes(field)?term(value):data(value)];
        }));
      }
      if(type==="Plot"){
        if(key==="labels"&&typeof v==="string")return term(v);
        if(key==="series" && typeof props.labels==="string")return array(v.map((row:any)=>{
          const [name,values]=Array.isArray(row)?row:[row.name,row.values];
          return object([["name",data(name)],["values",typeof values==="object"&&!Array.isArray(values)&&values?.at?data(values):term(values)]]);
        }));
        if(key==="options")return object(Object.entries(v).map(([name,value])=>[name,name==="flows"?
          array(v.flows.map(([from,to,x]:Json[])=>array([data(from),data(to),term(x)]))):data(value)]));
      }
      if(type==="Diagram"&&key==="focus"&&typeof v==="string")return term(v);
      return data(v);
    }
    const transitions=type==="Scene"&&props.rules!==undefined?sceneRules.parse(props.rules).map(({set,when,...action})=>{
      if((when===undefined)!==(action.reason===undefined))throw Error("Scene when and reason must be paired");
      const proposal=new Set<string>();
      function validate(value:Json,depth=0):void{
        if(depth>formulaDepth)throw Error("Formula exceeds size limit");
        if(Array.isArray(value)){
          for(const operand of value.slice(1))validate(operand,depth+1);
          return;
        }
        if(typeof value==="number")return;
        if(typeof value==="string"&&value.startsWith("@next.")){proposal.add(value.slice(6));return;}
        if(typeof value==="string"&&value.startsWith("@")&&Object.hasOwn(props.values as object,value.slice(1)))return;
        throw Error("Invalid Scene rule operand");
      }
      if(when!==undefined)validate(when);
      for(const value of Object.values(set??{}))validate(value);
      return {...action,proposal:[...proposal],guard:when===undefined?undefined:term(when),
        assignments:Object.entries(set??{}).map(([field,value])=>({field,value:term(value)}))};
    }):undefined;
    const playback=type==="Play"?compilePlay(props.initial as Record<string,Json>,props.next as Json,term):undefined;
    return {slot,transitions,playback:playback&&{...playback,dependencies:[...dependencies]},inputs};
  }
  return {bindings,slots};
}
