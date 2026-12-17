import type { Json } from "../shared/surface";

export function record(value: Json | undefined): Record<string, Json> {
  return value && typeof value === "object" && !Array.isArray(value) ? value : {};
}

export const titleText = (value: Json | undefined) => typeof value === "string" || typeof value === "number" ? String(value) : "";
export const numberValue = (value: Json | undefined) => typeof value === "number" && Number.isFinite(value) ? value : 0;
export const values = (value: Json | undefined) => Array.isArray(value) ? value : [];
