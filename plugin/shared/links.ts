import type {Component, Json} from "./surface.ts";
import {decimalResult,type Calculation} from "./decimal.ts";
import {displayValue,plainText} from "./markdown.ts";

export const linkSyntax = 'Metric(title,value,note?,tone?)/Chart: nested +-*/ ["*",$qty,5] numeric inputs. Reveal($v,equals,[display leaves])';

// A closed expression tree, never source code. Only controls can be operands,
// so linked outputs cannot form cycles or trigger writes.
export function linkedDisplay(component:Component, controls:ReadonlyMap<string,Component>, drafts?:ReadonlyMap<string,Json>) {
  const {type,props} = component;
  function input(id:Json, allowed:string[]) {
    const control = typeof id === "string" && controls.get(id);
    if (!control || !allowed.includes(control.type)) throw Error(type+" expects "+allowed.join("/")+" ID: "+id);
    return drafts?.get(control.id) ?? (control.type==="Calculator" ? control.props.quantity : control.props.value);
  }
  function numericInput(id:string) {
    const value = input(id,["Slider","NumberInput","Calculator"]);
    return typeof value === "number" ? value : NaN;
  }
  let remaining = 512;
  function operands(expr:Json, depth=0):Calculation {
    if (--remaining < 0 || depth > 12) throw Error("Formula exceeds size limit");
    if (typeof expr === "number") return expr;
    if (typeof expr === "string") return numericInput(expr);
    if (!Array.isArray(expr) || expr.length !== 3) throw Error("Expected [operator,left,right]");
    return [expr[0],operands(expr[1],depth+1),operands(expr[2],depth+1)];
  }
  if (type === "Reveal") {
    const value = input(props.inputId,["Checkbox","Select","Slider","NumberInput"]);
    return value === props.equals ? component : null;
  }
  if (type === "Table" && Array.isArray(props.filter)) {
    const [id,column] = props.filter;
    const selected = input(id,["Select"]);
    const columns = props.columns as string[];
    let index = columns.indexOf(String(column));
    if (index < 0) {
      const header = plainText(String(column));
      index = columns.findIndex(name=>plainText(name)===header);
    }
    if (index < 0) throw Error("Missing filter column: "+column);
    if (!selected) return component;
    const match = plainText(String(selected));
    const rows = (props.rows as Json[][]).filter(row=>{
      const cell = row[index];
      return plainText(displayValue(cell))===match || (typeof cell==="number" && String(cell)===match);
    });
    return {...component,props:{...props,rows}};
  }
  if (type === "Metric" && Array.isArray(props.value)) {
    const value = decimalResult(operands(props.value));
    return Number.isFinite(value) ? {...component,props:{...props,value}} : undefined;
  }
  if (type === "Chart" && Array.isArray(props.values) && (props.inputs || props.values.some(Array.isArray))) {
    const inputs = props.inputs as Record<number,string> | undefined;
    const values = props.values.map((item,i)=>Array.isArray(item) ? decimalResult(operands(item)) : inputs?.[i] ? numericInput(inputs[i]) : item);
    return values.every(Number.isFinite) ? {...component,props:{...props,values}} : undefined;
  }
  return component;
}
