import {childrenOf,componentName,type RenderNode} from "./answer-tree.ts";
import { z } from "zod";
import type { Span } from "./placement.ts";
import type { Json } from "./surface.ts";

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

function brief(value: Json | undefined) {
  if (value === undefined || value === "" || value === null) return "—";
  const text = Array.isArray(value) && value.every(v => typeof v !== "object") ? value.join(", ") :
    typeof value === "object" ? JSON.stringify(value) : String(value);
  return text.length > 96 ? text.slice(0, 95) + "…" : text;
}

// A historical scalar choice and a structured answer form share a renderer,
// not a field schema. A migration replaces the editor.
function historyType(item:RenderNode) {
  return item.tag==="inputform" && item.props.selected!==undefined ? "ChoiceForm" : componentName(item.tag);
}

export function describeChange(previous: RenderNode[], next: RenderNode[], by: ChangeSet["by"], oldTitle?: string, newTitle?: string): ChangeSet {
  const result: ChangeSet = { by, time: new Date().toISOString(), count: 0, diffs: [] };
  const add = (componentId: string, label: string, a?: Json, b?: Json) => {
    if (JSON.stringify(a) === JSON.stringify(b)) return;
    result.count++;
    if (result.diffs.length < 12) result.diffs.push({ componentId, label: brief(label), before: brief(a), after: brief(b) });
  };
  type Row={id:string;text:string};
  function order(componentId:string,label:string,before:Row[],after:Row[]) {
    const left=before.map(row=>row.text),right=after.map(row=>row.text);
    if(brief(left)!==brief(right))return add(componentId,label,left,right);
    // Repeated titles or a long common prefix can hide a real change.
    const index=before.findIndex((item,i)=>item.id!==after[i]?.id);
    if(index<0)return;
    const {id,text}=before[index];
    const destination=after.findIndex(row=>row.id===id);
    if(destination>=0)add(componentId,"["+id+"] "+text,"#"+(index+1),"#"+(destination+1));
  }
  add("root", "Title", oldTitle, newTitle);
  const old = new Map(previous.map(c => [c.id, c]));
  for (const component of next) {
    const {id,props}=component;
    const type=historyType(component);
    const before = old.get(id);
    old.delete(id);
    const label = String(props.label || props.title || props.topic || type);
    if (!before || historyType(before) !== historyType(component)) { add(id, label, before && historyType(before), historyType(component)); continue; }
    for (const key of new Set([...Object.keys(before.props), ...Object.keys(props)])) {
      const a = before.props[key], b = props[key];
      if (JSON.stringify(a) === JSON.stringify(b)) continue;
      if (type==="Kanban" && (key==="totals" || key==="ranges")) continue; // computed from the actual edit
      if (component.preview && key==="values" && a && b && typeof a==="object" && typeof b==="object" && !Array.isArray(a) && !Array.isArray(b)) {
        for (const field of new Set([...Object.keys(a),...Object.keys(b)])) add(id,label+" / "+field,a[field],b[field]);
      } else if (type==="Track" && key==="spans" && Array.isArray(a) && Array.isArray(b)) {
        const spans=new Map((a as Span[]).map(span=>[span[0],span]));
        const count=result.count;
        const range=([,,from,to]:Span)=>from+"–"+to;
        for(const span of b as Span[]){
          const prior=spans.get(span[0]);
          spans.delete(span[0]);
          add(id,span[1],prior&&range(prior),range(span));
          if(prior)add(id,label,prior[1],span[1]);
        }
        for(const span of spans.values())add(id,span[1],range(span));
        const named=([id,text]:Span)=>({id,text});
        if(result.count===count)order(id,label,(a as Span[]).map(named),(b as Span[]).map(named));
      } else if (key === "items" && Array.isArray(a) && Array.isArray(b) && component.editable?.includes("items")) {
        type Item = Record<string,Json> & Row;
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
        if(count===result.count){
          if(type==="Kanban"){
            // Storage can interleave columns. Visible positions are local to a column.
            for(const column of props.columns as string[]){
              const inColumn=(item:Item)=>item.status===column;
              order(id,label+" / "+column,(a as Item[]).filter(inColumn),(b as Item[]).filter(inColumn));
            }
          }else order(id,label,a as Item[],b as Item[]);
        }
      } else if (key === "answers" && type === "InputForm") {
        for (const field of props.fields as {id:string;label:string}[])
          add(id, field.label, (a as Record<string,Json>)[field.id], (b as Record<string,Json>)[field.id]);
      } else add(id, label, a, b);
    }
    add(id,label,childrenOf(before).map(c=>c.id),childrenOf(component).map(c=>c.id));
  }
  for(const node of old.values())add(node.id,String(node.props.label||node.props.title||historyType(node)),historyType(node));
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
