export function spreadWidths(minimums:readonly number[],available:number,gap=0):number[] {
  if(!minimums.length)return [];
  const used=minimums.reduce((total,width)=>total+width,0)+gap*(minimums.length-1);
  const extra=Math.max(0,Math.floor(available)-used);
  const each=Math.floor(extra/minimums.length),remainder=extra-each*minimums.length;
  return minimums.map((width,index)=>width+each+(index<remainder?1:0));
}
