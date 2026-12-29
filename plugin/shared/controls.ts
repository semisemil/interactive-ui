import {type RenderNode} from "./answer-tree.ts";
import { isIsoDate } from "./date.ts";
import { decimalNumber, sliderGrid } from "./decimal.ts";
import { uniqueLabels } from "./markdown.ts";
import type { Json } from "./surface.ts";

export const controlNames = ["TextInput", "TextArea", "NumberInput", "DatePicker", "Checkbox", "Select", "MultiSelect", "Slider", "Grid"] as const;

export type InputOption = string | [value:string, label:string];
export function optionPair(option:InputOption): [string,string] {
  return typeof option==="string" ? [option,option] : option;
}

export function numberDraft(text: string): string | number {
  // A trailing decimal point is still being edited, even if Number accepts it.
  if (/\.(?:[eE]|$)/.test(text.trim())) return text;
  const value = decimalNumber(text);
  return typeof value === "number" ? value : text;
}

// A button may name a different editor of the very same state, even on a hidden tab.
export function pendingControls(components: readonly RenderNode[], dirty?: ReadonlySet<string>) {
  if (!dirty?.size) return dirty;
  const bindings = new Set<string>();
  for (const { id, binding } of components) if (binding && dirty.has(id)) bindings.add(binding);
  if (!bindings.size) return dirty;
  const pending = new Set(dirty);
  for (const { id, binding } of components) if (binding && bindings.has(binding)) pending.add(id);
  return pending;
}

export function validControl(type: string, props: Record<string, Json>): boolean {
  const { value, options, min, max, step = 1 } = props;
  switch (type) {
    case "TextInput": case "TextArea": return typeof value === "string";
    case "Grid": {
      const {rows,cols,transforms}=props;
      if(typeof rows!=="number"||typeof cols!=="number"||!Array.isArray(value))return false;
      function cell(v:Json):v is [number,number] {
        return Array.isArray(v)&&v.length===2&&v.every((n,i)=>
          typeof n==="number"&&Number.isInteger(n)&&n>=1&&n<=Number(i?cols:rows));
      }
      if(transforms&&typeof transforms==="object"&&!Array.isArray(transforms)){
        const {window,marks}=transforms;
        return props.counts===undefined && cell(value) && cell(window) && Array.isArray(marks) &&
          value[0]+window[0]-1<=rows && value[1]+window[1]-1<=cols &&
          marks.every(cell)&&new Set(marks.map(String)).size===marks.length;
      }
      return value.every(cell)&&new Set(value.map(String)).size===value.length;
    }
    case "NumberInput": return value === "" || typeof value === "number" && Number.isFinite(value);
    case "DatePicker": return typeof value === "string" && (!value || isIsoDate(value));
    case "Checkbox": return typeof value === "boolean";
    case "Select": case "MultiSelect": {
      if (!Array.isArray(options) || !options.length || !options.every((item):item is InputOption =>
        typeof item==="string" || Array.isArray(item) && item.length===2 && item.every(part=>typeof part==="string"))) return false;
      const pairs=options.map(optionPair);
      const values=new Set(pairs.map(([key])=>key));
      if (values.size!==pairs.length || !uniqueLabels(pairs.map(([,label])=>label))) return false;
      if (type === "Select") return typeof value === "string" && (!value || values.has(value));
      return Array.isArray(value) && new Set(value).size === value.length && value.every(item => typeof item === "string" && values.has(item));
    }
    case "Slider": {
      if (typeof value !== "number" || typeof min !== "number" || typeof max !== "number" || typeof step !== "number" ||
          ![min,max,step,value].every(Number.isFinite) || min >= max || value < min || value > max || step <= 0) return false;
      return sliderGrid(min, max, step).aligned(value);
    }
    default: return false;
  }
}
