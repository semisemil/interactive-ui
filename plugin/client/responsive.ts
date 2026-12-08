export function spreadWidths(minimums:readonly number[],available:number,gap=0):number[] {
  if(!minimums.length)return [];
  const used=minimums.reduce((total,width)=>total+width,0)+gap*(minimums.length-1);
  const extra=Math.max(0,Math.floor(available)-used);
  const each=Math.floor(extra/minimums.length),remainder=extra-each*minimums.length;
  return minimums.map((width,index)=>width+each+(index<remainder?1:0));
}

export function groupMetrics(ids:readonly string[],components:ReadonlyMap<string,{type:string}>):string[][] {
  const groups:string[][]=[];
  for(const id of ids){
    const previous=groups.at(-1);
    if(components.get(id)?.type==="Metric"&&previous&&components.get(previous[0])?.type==="Metric")previous.push(id);
    else groups.push([id]);
  }
  return groups;
}
