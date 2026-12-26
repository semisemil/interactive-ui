import type {RenderNode} from "./answer-tree.ts";
import {z} from "zod";
import {isIsoDate} from "./date.ts";
import type {Json} from "./surface.ts";

// IDs and labels are always present. Optional columns follow the declared
// order in compact rows; storage and edits always use named fields.
export const month=z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);
export const recordColumns=z.strictObject({
  edit:z.array(z.enum(["done","date","status"])).max(3),
  statuses:z.array(z.string().min(1).max(200)).min(1).max(20).optional(),
  month:month.optional(),
});
export type RecordColumns=z.infer<typeof recordColumns>;
export const recordId=z.string().min(1).max(128);
export const recordText=z.string().max(3000);
const fields={id:recordId,text:recordText,done:z.boolean().default(false),date:z.string(),status:z.string()};

export function recordItems(columns:RecordColumns,rows:Json){
  const {edit,month,statuses}=columns;
  if(new Set(edit).size!==edit.length)throw Error("Duplicate editable column");
  if(month && (edit.length!==1 || edit[0]!=="date"))throw Error("A month requires a date column only");
  if(statuses && (!edit.includes("status") || new Set(statuses).size!==statuses.length))
    throw Error("Expected distinct options for a status column");
  if(!Array.isArray(rows) || rows.length>200)throw Error("Expected up to 200 records");
  const keys=["id","text",...edit] as const;
  const schema=z.strictObject(Object.fromEntries(keys.map(key=>[key,fields[key]])));
  const ids=new Set<string>();
  return rows.map(row=>{
    if(Array.isArray(row) && row.length>keys.length)throw Error("Too many record fields");
    const item=schema.parse(Array.isArray(row)?Object.fromEntries(row.map((value,i)=>[keys[i],value])):row);
    const {id,date,status}=item;
    if(ids.has(String(id)))throw Error("Duplicate item ID in Table");
    ids.add(String(id));
    if(typeof date==="string" && (month || date) && !isIsoDate(date))
      throw Error("Invalid schedule date");
    if(statuses && !statuses.includes(String(status)))throw Error("Unknown record status");
    return item;
  });
}

// Only a board placement, appending a card/event, and the historical Todo
// checkbox wire format send rows. None of them may replace existing IDs.
function listOperation(node:RenderNode,items:Json[],value:Json){
  if(!Array.isArray(value))return false;
  const append=(node.tag==="kanban"||node.tag==="table"&&node.props.columns.month) && value.length===items.length+1;
  const board=node.tag==="kanban" && value.length===items.length;
  const toggle=node.tag==="table"&&node.props.columns.edit?.includes("done") && value.length===items.length;
  if(!append&&!board&&!toggle)return false;
  const rows=items as Record<string,Json>[];
  const byId=new Map(rows.map(row=>[row.id,row]));
  return rows.every((_,index)=>{
    const row=value[index];
    if(!row || typeof row!=="object" || Array.isArray(row))return false;
    const prior=board?byId.get(row.id):rows[index];
    if(!prior || !byId.delete(row.id) || prior.id!==row.id)return false;
    return Object.keys(prior).every(key=>board&&key==="status" || toggle&&key==="done" || prior[key]===row[key]);
  });
}

// In a pane the displayed rows can contain private drafts. Resolve the same
// ID against committed rows and report the exact write path for isolation.
export function itemEdit(component:RenderNode, edit:{prop:string;itemId?:string;field?:string;value:Json},items=component.props.items){
  const {itemId,field,prop,value}=edit;
  if(itemId===undefined && field===undefined){
    if(prop==="items" && (!Array.isArray(items)||!listOperation(component,items,value)))
      throw Error("Expected itemId and field for an item edit");
    return {value,target:component.binding};
  }
  if(prop!=="items" || !component.editable?.includes(prop) || !itemId || !field || !Array.isArray(items))
    throw Error("Invalid item edit");
  if(field==="id")throw Error("Item field is not writable: "+field);
  const index=items.findIndex(item=>item && typeof item==="object" && !Array.isArray(item) && item.id===itemId);
  if(index<0)throw Error("Unknown item: "+itemId);
  const item=items[index] as Record<string,Json>;
  const shown=(component.props.items as Record<string,Json>[])[index];
  if(shown?.id!==itemId)throw Error("Item identity changed");
  if(!Object.hasOwn(item,field))throw Error("Unknown field: "+field);
  return {value:items.with(index,{...item,[field]:value}),target:component.binding+"/"+index+"/"+field};
}
