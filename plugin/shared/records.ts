import type {RenderNode} from "./answer-tree.ts";
import {z} from "zod";
import {isIsoDate} from "./date.ts";
import type {Json} from "./surface.ts";

// IDs and labels are always present. Optional columns follow the declared
// order in compact rows. Explicit headers keep positional rows for calculations.
export const month=z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);
export const recordColumns=z.strictObject({
  edit:z.array(z.enum(["done","date","status"])).max(3),
  headers:z.array(z.string()).min(2).max(20).optional(),
  statuses:z.array(z.string().min(1).max(200)).min(1).max(20).optional(),
  month:month.optional(),
});
export type RecordColumns=z.infer<typeof recordColumns>;
export const recordId=z.string().min(1).max(128);
export const recordText=z.string().max(3000);
const fields={id:recordId,text:recordText,done:z.boolean().default(false),date:z.string(),status:z.string()};
const cell=z.union([recordText,z.number(),z.boolean(),z.null()]);
function rowSchema(keys:readonly (keyof typeof fields)[]){
  return z.strictObject(Object.fromEntries(keys.map(key=>[key,fields[key]])));
}
// At most 16 ordered subsets of done, date and status. Never retain row data.
const schemas=new Map<string,ReturnType<typeof rowSchema>>();

export function recordIndex(columns:RecordColumns,field:string){
  if(field==="text")return 1;
  const index=columns.edit.indexOf(field as RecordColumns["edit"][number]);
  return index<0 ? -1 : columns.headers!.length+1-columns.edit.length+index;
}

export function recordItems(columns:RecordColumns,rows:Json){
  const {edit,month,statuses}=columns;
  if(new Set(edit).size!==edit.length)throw Error("Duplicate editable column");
  if(month && (edit.length!==1 || edit[0]!=="date"))throw Error("A month requires a date column only");
  if(statuses && (!edit.includes("status") || new Set(statuses).size!==statuses.length))
    throw Error("Expected distinct options for a status column");
  if(!Array.isArray(rows) || rows.length>200)throw Error("Expected up to 200 records");
  const width=columns.headers?.length;
  if(width!==undefined && (width<=edit.length || month))throw Error("Expected a label column before editable columns");
  const keys=["id","text",...edit] as const;
  const key=edit.join(",");
  let schema=schemas.get(key);
  if(!schema)schemas.set(key,schema=rowSchema(keys));
  const ids=new Set<string>();
  return rows.map(row=>{
    let compact:Json=row;
    if(width!==undefined){
      if(!Array.isArray(row)||row.length!==width+1)
        throw Error("Expected a hidden row ID followed by "+width+" cells, ending in "+edit.join(", "));
      const start=width+1-edit.length;
      for(let i=2;i<start;i++)cell.parse(row[i]);
      compact={id:row[0],text:row[1]};
      for(let i=0;i<edit.length;i++)compact[edit[i]]=row[start+i];
    }
    if(Array.isArray(compact) && compact.length>keys.length)
      throw Error("Expected ["+keys.join(", ")+"]. Supply columns for additional display cells.");
    const item=schema.parse(Array.isArray(compact)?Object.fromEntries(compact.map((value,i)=>[keys[i],value])):compact);
    const {id,date,status}=item;
    if(ids.has(String(id)))throw Error("Duplicate item ID in Table");
    ids.add(String(id));
    if(typeof date==="string" && (month || date) && !isIsoDate(date))
      throw Error("Invalid schedule date");
    if(statuses && !statuses.includes(String(status)))throw Error("Unknown record status");
    return width===undefined ? item : row;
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
  if(node.props.columns?.headers)return false;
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
  const columns=component.props.columns as RecordColumns;
  if(columns?.headers){
    const index=items.findIndex(row=>Array.isArray(row)&&row[0]===itemId);
    const column=recordIndex(columns,field);
    const row=items[index];
    if(!Array.isArray(row)||component.props.items[index]?.[0]!==itemId||column<1)throw Error("Unknown table row or field");
    return {value:items.with(index,row.with(column,value)),target:component.binding+"/"+index+"/"+column};
  }
  const index=items.findIndex(item=>item && typeof item==="object" && !Array.isArray(item) && item.id===itemId);
  if(index<0)throw Error("Unknown item: "+itemId);
  const item=items[index] as Record<string,Json>;
  const shown=(component.props.items as Record<string,Json>[])[index];
  if(shown?.id!==itemId)throw Error("Item identity changed");
  if(!Object.hasOwn(item,field))throw Error("Unknown field: "+field);
  return {value:items.with(index,{...item,[field]:value}),target:component.binding+"/"+index+"/"+field};
}
