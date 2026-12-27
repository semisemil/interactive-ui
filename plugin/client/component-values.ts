import type { Json } from "../shared/surface";
import { displayValue } from "../shared/number-format.ts";

export function equalCells(left:Json[],right:Json[]) {
  return left===right || left.length===right.length && left.every((cell,index)=>Object.is(cell,right[index]));
}

export function metricText(props: Record<string, Json>) {
  if(typeof props.max==="number" && typeof props.value==="number")return {amount:displayValue(props.value)+" / "+displayValue(props.max),detail:displayValue(props.note),suffix:false};
  const amount = displayValue(props.value), detail = props.note ? displayValue(props.note) : "";
  // Metric's third argument is free text. Treat a short token beside a number as a suffix.
  const suffix = (typeof props.value === "number" || /^[+-]?[\d,]+(?:\.\d+)?$/.test(amount)) && /^\S{1,6}$/u.test(detail);
  return {amount, detail, suffix};
}

export function record(value: Json | undefined): Record<string, Json> {
  return value && typeof value === "object" && !Array.isArray(value) ? value : {};
}

export const titleText = (value: Json | undefined) => typeof value === "string" || typeof value === "number" ? String(value) : "";
export const numberValue = (value: Json | undefined) => typeof value === "number" && Number.isFinite(value) ? value : 0;
export const values = (value: Json | undefined) => Array.isArray(value) ? value : [];
