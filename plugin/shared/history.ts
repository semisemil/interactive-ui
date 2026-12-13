import { z } from "zod";
import type { Json, SurfaceView } from "./surface";

export const historyLimit = 20;
export const changeSchema = z.object({
  by: z.enum(["agent", "user"]),
  time: z.string(),
  count: z.number().int(),
  diffs: z.array(z.object({ componentId: z.string(), label: z.string(), before: z.string(), after: z.string() })),
});
export const historySchema = z.object({
  canUndo: z.boolean(), canRedo: z.boolean(),
  entries: z.array(changeSchema.extend({ undone: z.boolean() })),
  highlight: z.array(z.string()),
});
export type ChangeSet = z.infer<typeof changeSchema>;
type Component = SurfaceView["components"][number];

function brief(value: Json | undefined) {
  if (value === undefined || value === "" || value === null) return "—";
  const text = Array.isArray(value) && value.every(v => typeof v !== "object") ? value.join(", ") :
    typeof value === "object" ? JSON.stringify(value) : String(value);
  return text.length > 96 ? text.slice(0, 95) + "…" : text;
}

export function describeChange(previous: Component[], next: Component[], by: ChangeSet["by"], oldTitle?: string, newTitle?: string): ChangeSet {
  const result: ChangeSet = { by, time: new Date().toISOString(), count: 0, diffs: [] };
  const add = (componentId: string, label: string, a?: Json, b?: Json) => {
    if (JSON.stringify(a) === JSON.stringify(b)) return;
    result.count++;
    if (result.diffs.length < 12) result.diffs.push({ componentId, label: brief(label), before: brief(a), after: brief(b) });
  };
  add("root", "Title", oldTitle, newTitle);
  const old = new Map(previous.map(c => [c.id, c]));
  for (const component of next) {
    const { id, type, props } = component;
    const before = old.get(id);
    old.delete(id);
    const label = String(props.label || props.title || props.topic || type);
    if (!before || before.type !== type) { add(id, label, before?.type, type); continue; }
    for (const key of new Set([...Object.keys(before.props), ...Object.keys(props)])) {
      const a = before.props[key], b = props[key];
      if (JSON.stringify(a) === JSON.stringify(b)) continue;
      if (key === "items" && Array.isArray(a) && Array.isArray(b) && ["Todo","Plan","Kanban","Schedule"].includes(type)) {
        type Item = Record<string,Json> & { id: string; text: string };
        const items = new Map((a as Item[]).map(item => [item.id, item]));
        const count = result.count;
        for (const item of b as Item[]) {
          const prior = items.get(item.id);
          items.delete(item.id);
          if (!prior) add(id, label, undefined, item.text);
          else for (const field of Object.keys(item)) {
            if (field !== "id") add(id, field === "text" ? label : item.text + " / " + field, prior[field], item[field]);
          }
        }
        for (const item of items.values()) add(id, label, item.text, undefined);
        if (count === result.count) add(id, label, (a as Item[]).map(item => item.text), (b as Item[]).map(item => item.text));
      } else if (key === "answers" && type === "InputForm") {
        for (const field of props.fields as {id:string;label:string}[])
          add(id, field.label, (a as Record<string,Json>)[field.id], (b as Record<string,Json>)[field.id]);
      } else add(id, label, a, b);
    }
    add(id, label, before.children, component.children);
  }
  for (const { id, type, props } of old.values()) add(id, String(props.label || props.title || type), type);
  return result;
}

export function historyView(past: {change: ChangeSet}[], future: {change: ChangeSet}[], undone: boolean) {
  const latest = (undone ? future : past).at(-1)?.change;
  return {
    canUndo: past.length > 0,
    canRedo: future.length > 0,
    highlight: [...new Set(latest?.diffs.map(diff => diff.componentId))],
    entries: [...future.map(({change}) => ({...change,undone:true})), ...past.map(({change}) => ({...change,undone:false})).reverse()],
  };
}
