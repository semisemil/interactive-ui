import { decimalResult, sliderGrid } from "./decimal.ts";

export type Part = { id:string; text:string; status:string };
export type Span = [id:string, label:string, start:number, end:number];

// Compute positions from the whole ordered list, never from filtered cards.
export function packing(columns:string[], items:Part[], sizes:Record<string,number>) {
  const sums = new Map(columns.map(group => [group,0]));
  const ranges = Object.fromEntries(items.map(({id,status}) => {
    const from = sums.get(status)!;
    const to = decimalResult(["+",from,sizes[id]]);
    if (!Number.isFinite(to)) throw Error("Kanban column total is too large");
    sums.set(status,to);
    return [id,[from,to] as [number,number]];
  }));
  return { ranges, totals:[...sums.values()] };
}

export type Destination = { kind:"end"; column:string } | { kind:"before"|"after"|"swap"; id:string };

export function place(items:Part[], id:string, destination:Destination) {
  const source = items.find(item => item.id === id);
  const target = destination.kind === "end" ? undefined : items.find(item => item.id === destination.id);
  if (!source || target === source || (destination.kind !== "end" && !target)) return items;
  if (destination.kind === "swap" && target) {
    return items.map(item => item === source ? {...target,status:source.status} :
      item === target ? {...source,status:target.status} : item);
  }
  const status = destination.kind === "end" ? destination.column : target!.status;
  const next = items.filter(item => item !== source);
  // Insertion indices belong to the list after removal. Cards from other
  // columns may be interleaved, so a raw array change is not always a move.
  const at = target ? next.indexOf(target) + Number(destination.kind === "after") : next.length;
  if (status === source.status) {
    const neighbors = items.filter(item => item.status === status);
    const index = next.slice(0,at).filter(item => item.status === status).length;
    if (neighbors[index] === source) return items;
  }
  next.splice(at,0,{...source,status});
  return next;
}

export function checkSpans(spans:Span[], min:number, max:number, step:number) {
  if (min >= max || !Number.isFinite(max-min)) throw Error("Track needs a finite increasing range");
  const grid = sliderGrid(min,max,step);
  if (new Set(spans.map(([id]) => id)).size !== spans.length) throw Error("Duplicate Track ID");
  for (const [,,start,end] of spans) {
    if (start < min || start >= end || end > max || !grid.aligned(start) || !grid.aligned(end))
      throw Error("Track endpoints must be ordered, in range and aligned to step");
  }
}

export type SpanPart = "move"|"start"|"end";

export function adjustSpan(span:Span, part:SpanPart, delta:number, min:number, max:number): Span | undefined {
  const [id,label,from,to] = span;
  const start = part === "end" ? from : decimalResult(["+",from,delta]);
  const end = part === "start" ? to : decimalResult(["+",to,delta]);
  if (start >= min && start < end && end <= max && (start !== from || end !== to))
    return [id,label,start,end];
}

// The last legal tick can be before max. Keep the grab offset and snap only
// the moving endpoint; a whole-interval move must never shrink at the edge.
export function spanMotion(span:Span, part:SpanPart, min:number, max:number, step:number) {
  const [,,from,to]=span, grid=sliderGrid(min,max,step);
  const now=part==="end"?to:from;
  const lower=part==="end"?grid.adjust(from,1):min;
  const upper=part==="start"?grid.adjust(to,-1):part==="end"?grid.max:decimalResult(["-",grid.max,["-",to,from]]);
  return {
    value:{min:lower,max:upper,now},
    at(fraction:number) {
      if(!fraction)return span;
      const ratio=grid.ratio(now)+fraction*((max-min)/(grid.max-min));
      const target=Math.max(lower,Math.min(upper,grid.snap(Math.max(0,Math.min(1,ratio)))));
      return adjustSpan(span,part,decimalResult(["-",target,now]),min,max)??span;
    },
  };
}

export function separation(a:Span,b:Span) {
  const start = Math.max(a[2],b[2]), end = Math.min(a[3],b[3]);
  return { from:Math.min(start,end), to:Math.max(start,end), gap:decimalResult(["-",start,end]) };
}
