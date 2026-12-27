export function imageSize(available:number, viewport:number, aspectRatio:number, web:boolean) {
  const wide = web && available >= 600;
  const maxHeight = wide ? Math.min(900,viewport*0.8) : Math.min(960,viewport*0.85);
  const width = Math.min(available,wide?960:760,maxHeight*aspectRatio);
  const height = width/aspectRatio;
  return Math.min(width,height) >= 1 ? {width,height,aspectRatio} : undefined;
}

export const MIN_HIT_TARGET = 44;

export function hitAxis(start:number, length:number, extent:number) {
  const a = Math.max(0,start), b = Math.min(extent,start+length);
  if (b < a || (b === a && length !== 0)) return;
  const size = Math.max(MIN_HIT_TARGET,b-a);
  const offset = extent < size ? (extent-size)/2 : Math.max(0,Math.min(extent-size,(a+b-size)/2));
  return {offset,size};
}

export function hitBox(x:number,y:number,w:number,h:number,surfW:number,surfH:number) {
  const horizontal = hitAxis(x,w,surfW), vertical = hitAxis(y,h,surfH);
  if (!horizontal || !vertical) return;
  return {x:horizontal.offset,y:vertical.offset,width:horizontal.size,height:vertical.size};
}

export function circleHitBox(cx:number,cy:number,r:number,surfW:number,surfH:number) {
  const nx = Math.max(0,Math.min(surfW,cx)), ny = Math.max(0,Math.min(surfH,cy));
  const d = Math.hypot(cx-nx,cy-ny);
  // Subtraction at the far edges loses precision at the coordinate scale,
  // not the radius scale. A zero-radius handle is a point, not a disc.
  const tolerance = 8 * Number.EPSILON * Math.max(1,r,surfW,surfH,Math.abs(cx),Math.abs(cy));
  if (r > 0 ? r - d <= tolerance : d > 0) return;
  return hitBox(cx-r,cy-r,2*r,2*r,surfW,surfH);
}

export type Grab = {x:number; y:number; scaleX:number; scaleY:number};
export function moveCircle(start:Grab, dx:number, dy:number, width:number, height:number) {
  return {
    x:Math.max(0,Math.min(width,start.x+dx/start.scaleX)),
    y:Math.max(0,Math.min(height,start.y+dy/start.scaleY)),
  };
}

type Sample = {x:number; y:number; t:number; vx:number; vy:number};
export function velocity(previous:Sample, next:{x:number;y:number}, now:number):Sample {
  const dt = (now-previous.t)/1000;
  return {...next,t:now,vx:dt>0?(next.x-previous.x)/dt:previous.vx,vy:dt>0?(next.y-previous.y)/dt:previous.vy};
}
