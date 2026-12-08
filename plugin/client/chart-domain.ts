export function barDomain(values:readonly number[]) {
  const min=Math.min(0,...values),max=Math.max(0,...values);
  const scale=Math.max(Math.abs(min),Math.abs(max),1);
  const floor=min/scale,span=max/scale-floor||1;
  return {
    min,max,zero:(-floor/span)*100,
    bar(value:number){
      return {left:(Math.min(0,value)/scale-floor)/span*100,width:Math.abs(value/scale)/span*100};
    },
  };
}