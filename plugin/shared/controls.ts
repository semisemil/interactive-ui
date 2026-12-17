import { isIsoDate } from "./date.ts";
import { decimalNumber } from "./decimal.ts";
import type { Json, SurfaceView } from "./surface.ts";

export const controlNames = ["TextInput", "TextArea", "NumberInput", "DatePicker", "Checkbox", "Select", "MultiSelect", "Slider"] as const;

export function numberDraft(text: string): string | number {
  // A trailing decimal point is still being edited, even if Number accepts it.
  if (/\.(?:[eE]|$)/.test(text.trim())) return text;
  const value = decimalNumber(text);
  return typeof value === "number" ? value : text;
}

// A button may name a different editor of the very same state, even on a hidden tab.
export function pendingControls(components: SurfaceView["components"], dirty?: ReadonlySet<string>) {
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
    case "NumberInput": return typeof value === "number" && Number.isFinite(value);
    case "DatePicker": return typeof value === "string" && (!value || isIsoDate(value));
    case "Checkbox": return typeof value === "boolean";
    case "Select": case "MultiSelect": {
      if (!Array.isArray(options) || !options.length || new Set(options).size !== options.length) return false;
      if (type === "Select") return typeof value === "string" && (!value || options.includes(value));
      return Array.isArray(value) && new Set(value).size === value.length && value.every(item => typeof item === "string" && options.includes(item));
    }
    case "Slider": {
      if (typeof value !== "number" || typeof min !== "number" || typeof max !== "number" || typeof step !== "number" ||
          min >= max || value < min || value > max || step <= 0) return false;
      const ticks = (value - min) / step;
      return Number.isFinite(ticks) && Math.abs(ticks - Math.round(ticks)) < 1e-7;
    }
    default: return false;
  }
}
