import {arithmeticArity,decimalResult,type Calculation} from "./decimal.ts";
import {displayValue,textLimit} from "./markdown.ts";
import type {Json} from "./surface.ts";

export const formulaNodes=512, formulaDepth=16;

// Equivalent spellings share the same decimal semantics and expression budget.
export function arithmeticArgs(op:string,args:Json[]):Json[]{
  if(op==="round"&&args.length===1)return [args[0],0];
  if((op==="min"||op==="max")&&args.length===3)return [[op,args[0],args[1]],args[2]];
  return args;
}

// One budget per display, shared by all expressions and branches. Only a
// declared expression slot enters this walker. Labels and input values are data.
export function formulaMapper(leaf:(atom:Json,comparedTo?:Json)=>Json,limit:number|{remaining:number}=formulaNodes,
  combine:(terms:Json[],output:boolean)=>Json=terms=>terms) {
  const budget=typeof limit==="number"?{remaining:limit}:limit;
  function map(expr:Json,depth:number,output:boolean,comparedTo?:Json):Json {
    // A label lookup can wrap a calculated value in several extra tests.
    // Expansion of shared expressions still spends the same per-display budget.
    if(--budget.remaining<0 || depth>formulaDepth)throw Error("Formula exceeds size limit");
    if(!Array.isArray(expr))return leaf(expr,comparedTo);
    const key=expr[0];
    const op=typeof key==="string"?key.trim():"";
    const args=arithmeticArgs(op,expr.slice(1));
    const [a,b,c]=args;
    if(op==="if" && expr.length===4) {
      return combine([op,map(a,depth+1,false),map(b,depth+1,output),map(c,depth+1,output)],output);
    }
    const arity=arithmeticArity(op);
    if(!arity)throw Error("Unsupported arithmetic operator");
    if(args.length!==arity)throw Error("Invalid operands for "+op);
    if(arity===1)return combine([op,map(a,depth+1,false)],output);
    const equality=op==="=="||op==="!=";
    // A conditional inside a displayed sum may itself yield a label or a number.
    const displayOperand=output && op==="+";
    return combine([op,map(a,depth+1,displayOperand,equality?b:undefined),map(b,depth+1,displayOperand,equality?a:undefined)],output);
  }
  return (expr:Json)=>map(expr,0,true);
}

export class TextLimitError extends Error {
  constructor(){super("Text exceeds "+textLimit+" characters");}
}

// Identity distinguishes unavailable text from both user data and numeric NaN
// until the entire expression (including any inactive branches) is checked.
export const missingText=Object.freeze({kind:"missing-text"});
export function isText(value:Json) {
  return typeof value==="string"||value===missingText;
}

// Convert only where a numeric subtree actually meets a label. An unavailable
// amount must stay unavailable through every subsequent prefix or suffix.
function displayTerm(value:Json) {
  if(value===missingText)return;
  if(typeof value==="string")return value;
  const n=decimalResult(value as Calculation);
  return Number.isFinite(n)?displayValue(n):undefined;
}

export function combineTerms(terms:Json[],output:boolean,type?:string):Json {
  const [op,a,b,c]=terms;
  if(!terms.some((v,i)=>i>0&&isText(v)))return terms;
  const display=type==="Text"||type==="Table"||type==="Metric";
  if(op==="+" && display){
    const left=displayTerm(a),right=displayTerm(b);
    if(left===undefined || right===undefined)return missingText;
    if(left.length+right.length>textLimit)throw new TextLimitError();
    return left+right;
  }
  if((op==="=="||op==="!=")&&isText(a)&&isText(b)){
    if(a===missingText||b===missingText)return NaN;
    return Number((op==="==")===(a===b));
  }
  const labels=isText(b)&&isText(c);
  if(op==="if"&&!isText(a)&&(display||type==="Track"||type==="Sample")&&(output||labels)) {
    // Both branches were checked. Keep the selected calculation exact until
    // the final cell, so conditional labels need no second expression engine.
    const zero=decimalResult(["==",a as Calculation,0]);
    if(!Number.isFinite(zero))return labels?missingText:NaN;
    return zero?c:b;
  }
  throw Error("Use numbers for arithmetic, or compare labels for equality");
}
