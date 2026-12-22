import { controlNames } from "../shared/controls.ts";

export function spreadWidths(minimums:readonly number[],available:number,gap=0):number[] {
  if(!minimums.length)return [];
  const used=minimums.reduce((total,width)=>total+width,0)+gap*(minimums.length-1);
  const extra=Math.max(0,Math.floor(available)-used);
  const each=Math.floor(extra/minimums.length),remainder=extra-each*minimums.length;
  return minimums.map((width,index)=>width+each+(index<remainder?1:0));
}

const fullWidthPattern=/[\u1100-\u11ff\u2e80-\u9fff\uac00-\ud7af\uf900-\ufaff\ufe10-\ufe6f\uff00-\uffef]/;
export function estimateTextWidth(text:string):number {
  let width=0;
  for(const char of text)width+=fullWidthPattern.test(char)?12.5:7;
  return Math.ceil(width);
}

// A long cell may wrap. Keep sortable headings and numbers intact before
// resorting to stacked rows (or scrolling for fixed-grid themes).
export function tableColumnWidths(preferred:readonly number[],numericColumns:readonly boolean[],available:number, floors:readonly number[]=preferred):number[] {
  const room=Math.floor(available);
  const wanted=preferred.reduce((sum,w)=>sum+w,0);
  if (wanted>room) {
    const floor=floors.reduce((sum,w)=>sum+w,0);
    if (floor>=room) return [...floors];
    // Cumulative rounding keeps the last column inside the measured viewport.
    let used=0;
    return preferred.map((width,i)=>{
      const start=used;
      used+=(width-floors[i])*(room-floor)/(wanted-floor);
      return floors[i]+Math.round(used)-Math.round(start);
    });
  }
  const extra=room-wanted;
  if(!preferred.length)return [];
  if(extra===0)return [...preferred];
  const textIndexes=preferred.map((_,i)=>i).filter(i=>!numericColumns[i]);
  if(!textIndexes.length||textIndexes.length===preferred.length)return spreadWidths(preferred,available);
  const widths=[...preferred];
  let remaining=extra;
  // Cap numeric column growth so right-aligned numbers stay compact and scannable on wide screens.
  for(let i=0;i<widths.length;i++){
    if(!numericColumns[i])continue;
    const cap=Math.max(widths[i],136);
    const give=Math.min(cap-widths[i],Math.floor(remaining/(widths.length-i)));
    if(give>0){widths[i]+=give;remaining-=give;}
  }
  const each=Math.floor(remaining/textIndexes.length),remainder=remaining-each*textIndexes.length;
  textIndexes.forEach((col,idx)=>{widths[col]+=each+(idx<remainder?1:0);});
  return widths;
}

// Standalone fields and buttons already draw their own surfaces in a work pane.
export const bareControls: ReadonlySet<string> = new Set([...controlNames, "Button"]);

export function groupSiblings(ids:readonly string[],components:ReadonlyMap<string,{type:string;children?:readonly string[]}>):string[][] {
  const groups:string[][]=[];
  let previous: "metrics" | "controls" | undefined;
  for(const id of ids){
    const item=components.get(id),type=item?.type;
    const kind = type === "Metric" ? "metrics" : type && bareControls.has(type) ? "controls" : undefined;
    if (kind && kind === previous) groups[groups.length-1].push(id);
    else groups.push([id]);
    // An explicit row starts a new group. A trailing metric can still share its remaining space.
    previous = item?.type==="Row" && item.children?.length && item.children.every(key=>components.get(key)?.type==="Metric") ? "metrics" : kind;
  }
  return groups;
}
