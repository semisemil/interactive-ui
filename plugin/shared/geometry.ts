export type Point<C=number> = readonly [C,C];
// Projected layers are JSON values; source points can also be readonly literals.
type ProjectedPoint = [number,number];
type Shape<C> =
  | readonly ["circle"|"ring",C,C,C,string]
  | readonly ["line"|"arrow"|"box",C,C,C,C,string]
  | readonly ["text",C,C,string,string?]
  | readonly ["polygon",readonly Point<C>[],string]
  | readonly ["curve",Point<C>,Point<C>,Point<C>,string];
type Leaf<C> = Shape<C> | readonly ["handle",C,C,"x"|"y"|"xy",string];
type Group<C,P> = readonly ["group",Point<C>,C,C,readonly P[]];
type Target<P> = readonly ["target",string,string,P];
export type DrawingPart<C=number> = Leaf<C> | Group<C,Shape<C>|Target<Shape<C>>> | Target<Leaf<C>|Group<C,Shape<C>>>;
type Viewport = {width:number;height:number};
export type HitTarget = {target:string;name:string};
export type GeometryLayer = Partial<HitTarget> & (
  | {kind:"handle";x:number;y:number;axes:"x"|"y"|"xy";label:string}
  | {kind:"text";x:number;y:number;text:string;color:string}
  | {kind:"circle"|"ring";x:number;y:number;radius:number;color:string}
  | {kind:"line"|"arrow"|"box";x:number;y:number;a:number;b:number;color:string}
  | {kind:"polygon";points:ProjectedPoint[];color:string;svg:{points:string;fillRule:"evenodd"}}
  | {kind:"curve";start:ProjectedPoint;control:ProjectedPoint;end:ProjectedPoint;color:string;svg:{d:string;fill:"none";strokeLinecap:"round"}}
  | ({kind:"group";parts:GeometryLayer[]} & GroupTransform)
);
export type ProjectedDrawing = Viewport & {layers:GeometryLayer[]};

const arity={circle:5,ring:5,line:6,arrow:6,box:6,text:5,handle:5,polygon:3,curve:5,group:5,target:4};

// Count the declaration, not the evaluated layer count. Formulas occupy coordinate slots.
export function countDrawingItems(parts:readonly DrawingPart<unknown>[]):number {
  function cost(part:DrawingPart<unknown>,group:boolean,target:boolean):number {
    if(part.length!==arity[part[0]]&&!(part[0]==="text"&&part.length===4))throw Error("Invalid drawing part");
    switch(part[0]){
      case "target":
        if(target)throw Error("Nested drawing target");
        return 1+cost(part[3],group,true);
      case "group":
        if(group)throw Error("Nested drawing group");
        return 1+part[4].reduce((n,child)=>n+cost(child,true,target),0);
      case "polygon":return 1+part[1].length;
      case "handle":if(group)throw Error("Handle inside drawing group");
    }
    return 1;
  }
  return parts.reduce((n,part)=>n+cost(part,false,false),0);
}

function finite(n:unknown):number {
  if(typeof n!=="number"||!Number.isFinite(n))throw Error("Invalid drawing number");
  return n;
}

function positive(n:number):number {
  if(finite(n)<=0)throw Error("Expected positive drawing scale");
  return n;
}

export type GroupTransform = {pivot:ProjectedPoint;cos:number;sin:number;scale:number;svg:{transform:string}};

export function groupTransform(pivot:Point,degrees:number,scale:number):GroupTransform {
  const [x,y]=pivot,remainder=finite(degrees)%360;
  const angle=remainder<0?remainder+360:remainder;
  finite(x);finite(y);positive(scale);
  const radians=angle*Math.PI/180;
  const [cos,sin]=angle===0||angle===360?[1,0]:angle===90?[0,1]:angle===180?[-1,0]:
    angle===270?[0,-1]:[Math.cos(radians),Math.sin(radians)];
  const a=cos*scale,b=sin*scale;
  positive(a*a+b*b);
  const matrix=[a,b,-b,a,x-(a*x-b*y),y-(b*x+a*y)].map(finite);
  return {pivot:[x,y],cos,sin,scale,svg:{transform:"matrix("+matrix.join(" ")+")"}};
}

export function transformPoint({pivot:[x,y],cos,sin,scale}:GroupTransform,[px,py]:Point):Point {
  const u=px-x,v=py-y;
  return [finite(x+scale*(cos*u-sin*v)),finite(y+scale*(sin*u+cos*v))];
}

export function inversePoint({pivot:[x,y],cos,sin,scale}:GroupTransform,[px,py]:Point):Point {
  const u=px-x,v=py-y;
  return [finite(x+(cos*u+sin*v)/scale),finite(y+(-sin*u+cos*v)/scale)];
}

export const drawingInk=/^(?:#[0-9a-fA-F]{6}|red|blue|orange|green|purple|ink|muted|accent|paper)$/;

function paint(color:string):string {
  if(typeof color!=="string"||!drawingInk.test(color))throw Error("Invalid drawing paint");
  return color;
}

function samePoint(a:Point,b:Point) {return a[0]===b[0] && a[1]===b[1];}
const renderLayers=new WeakMap<object,WeakMap<object,GeometryLayer>>();

// Optional render-local reuse is keyed by immutable declaration parts. Still
// resolve and validate every coordinate (including transformed bounds) before
// sharing geometry. SVG attributes are generated here, never copied from input.
export function projectDrawing<C>({width,height,parts}:Viewport & {parts:readonly DrawingPart<C>[]},resolve?:(value:C)=>number,
  renderScope?:object):ProjectedDrawing {
  if(finite(width)<1||width>4096||finite(height)<1||height>4096||height>width*2||width>height*6)throw Error("Invalid drawing dimensions");
  if(!parts.length||countDrawingItems(parts)>96)throw Error("Drawing requires 1 to 96 items");
  let layers=renderScope && renderLayers.get(renderScope);
  if(renderScope && !layers)renderLayers.set(renderScope,layers=new WeakMap());
  const limit=4*Math.max(width,height);
  function bounded(n:number) {
    if(Math.abs(finite(n))>limit)throw Error("Invalid drawing coordinate");
    return n;
  }
  const value=(v:C)=>finite(resolve?resolve(v):v);
  const coord=(v:C)=>bounded(value(v));
  function draw(entry:DrawingPart<C>,group?:GroupTransform):GeometryLayer {
    const layer=project(entry,group,layers?.get(entry));
    layers?.set(entry,layer);
    return layer;
  }
  function project(entry:DrawingPart<C>,group?:GroupTransform,prior?:GeometryLayer):GeometryLayer {
    const part=entry[0]==="target"?entry[3]:entry;
    const tag=entry[0]==="target"?{target:entry[1],name:entry[2]}:{};
    const kind=part[0];
    function check(p:ProjectedPoint):ProjectedPoint {
      if(group)transformPoint(group,p).forEach(bounded);
      return p;
    }
    function point(p:Point<C>):ProjectedPoint {
      if(!Array.isArray(p)||p.length!==2)throw Error("Invalid drawing point");
      return check([coord(p[0]),coord(p[1])]);
    }
    switch(kind){
      case "group":{
        const transform=groupTransform(point(part[1]),value(part[2]),value(part[3]));
        const parts=part[4].map(child=>draw(child,transform));
        if(prior?.kind===kind && samePoint(prior.pivot,transform.pivot) && prior.scale===transform.scale &&
          prior.cos===transform.cos && prior.sin===transform.sin && parts.every((child,i)=>child===prior.parts[i]))return prior;
        return {...tag,kind,...transform,parts};
      }
      case "polygon":{
        if(part[1].length<3)throw Error("Polygon requires at least three points");
        const points=part[1].map(point);
        if(prior?.kind===kind && points.every((p,i)=>samePoint(p,prior.points[i])))return prior;
        return {...tag,kind,points,color:paint(part[2]),svg:{points:points.map(p=>p.join(",")).join(" "),fillRule:"evenodd"}};
      }
      case "curve":{
        const start=point(part[1]),control=point(part[2]),end=point(part[3]);
        if(prior?.kind===kind && samePoint(prior.start,start) && samePoint(prior.control,control) && samePoint(prior.end,end))return prior;
        const d="M "+start.join(" ")+" Q "+control.join(" ")+" "+end.join(" ");
        return {...tag,kind,start,control,end,color:paint(part[4]),svg:{d,fill:"none",strokeLinecap:"round"}};
      }
    }
    const [x,y]=check([coord(part[1]),coord(part[2])]);
    switch(kind){
      case "handle":
        if(x<0||x>width||y<0||y>height)throw Error("Handle outside drawing");
        return {...tag,kind,x,y,axes:part[3],label:part[4]};
      case "text":
        if(prior?.kind===kind && prior.x===x && prior.y===y)return prior;
        return {...tag,kind,x,y,text:part[3],color:paint(part[4]??"ink")};
      case "circle":case "ring":{
        const radius=coord(part[3]);
        if(radius<0)throw Error("Negative radius");
        if(group)bounded(radius*group.scale);
        if(prior?.kind===kind && prior.x===x && prior.y===y && prior.radius===radius)return prior;
        return {...tag,kind,x,y,radius,color:paint(part[4])};
      }
      case "box":case "line":case "arrow":{
        const a=coord(part[3]),b=coord(part[4]);
        if(kind==="box"){
          if(a<0||b<0)throw Error("Negative box size");
          check([x+a,y]);check([x,y+b]);check([x+a,y+b]);
        }else check([a,b]);
        if(prior?.kind===kind && prior.x===x && prior.y===y && prior.a===a && prior.b===b)return prior;
        return {...tag,kind,x,y,a,b,color:paint(part[5])};
      }
      default:throw Error("Unknown drawing part");
    }
  }
  return {width,height,layers:parts.map(part=>draw(part))};
}

export function pointInPolygon(points:readonly Point[],[px,py]:Point,cssScale=1):boolean {
  if(points.length<3)throw Error("Polygon requires at least three points");
  const epsilon=1e-7/positive(cssScale);
  // A collapsed or collinear fill paints nothing. Signed area would also discard bow-ties.
  const [x,y]=points[0],other=points.find(([u,v])=>u!==x||v!==y);
  if(!other||points.every(([u,v])=>(u-x)*(other[1]-y)===(v-y)*(other[0]-x)))return false;
  let inside=false;
  for(let i=0,j=points.length-1;i<points.length;j=i++){
    const [xi,yi]=points[i],[xj,yj]=points[j],dx=xj-xi,dy=yj-yi;
    const length2=dx*dx+dy*dy;
    const t=length2===0?0:Math.max(0,Math.min(1,((px-xi)*dx+(py-yi)*dy)/length2));
    if(Math.hypot(px-xi-t*dx,py-yi-t*dy)<=epsilon)return true;
    if((yi>py)!==(yj>py)&&px<xi+(py-yi)*dx/dy)inside=!inside;
  }
  return inside;
}

function quadraticRoots(a:number,b:number,c:number):number[] {
  if(a===0)return b===0?[]:[-c/b];
  const d=b*b-4*a*c;
  if(d<0)return [];
  if(d===0)return [-b/(2*a)];
  const q=-0.5*(b+(b<0?-1:1)*Math.sqrt(d));
  return [q/a,c/q];
}

function interior(t:number) {return t>0&&t<1}

// Split the cubic into monotone intervals. Keeping the critical points as candidates
// includes double/triple roots without relying on a near-zero sign change.
function stationaryCandidates(a:number,b:number,c:number,d:number):number[] {
  if(a===0)return quadraticRoots(b,c,d).filter(interior);
  const norm=Math.max(Math.abs(a),Math.abs(b),Math.abs(c),Math.abs(d));
  a/=norm;b/=norm;c/=norm;d/=norm;
  const f=(t:number)=>((a*t+b)*t+c)*t+d;
  const critical=quadraticRoots(3*a,2*b,c).filter(interior).sort((x,y)=>x-y);
  const cuts=[0,...critical,1];
  for(let i=1;i<cuts.length;i++){
    let lo=cuts[i-1],hi=cuts[i];
    const left=f(lo),right=f(hi);
    if(left===0||right===0||(left<0)===(right<0))continue;
    for(let step=0;step<64;step++){
      const mid=(lo+hi)/2;
      if(mid===lo||mid===hi)break;
      const value=f(mid);
      if(value===0){lo=hi=mid;break}
      if((value<0)===(left<0))lo=mid;
      else hi=mid;
    }
    critical.push((lo+hi)/2);
  }
  return critical;
}

function inViewport({width,height}:Viewport,[x,y]:Point) {
  return x>=0&&x<=width&&y>=0&&y<=height;
}

// A constrained minimum lies at a stationary point, a curve end, or a clip edge.
// An entirely clipped centerline has no round cap to hit.
export function quadraticDistance(start:Point,control:Point,end:Point,q:Point,clip?:Viewport):number {
  const ax=start[0]-2*control[0]+end[0],ay=start[1]-2*control[1]+end[1];
  const bx=2*(control[0]-start[0]),by=2*(control[1]-start[1]);
  const cx=start[0]-q[0],cy=start[1]-q[1];
  const candidates=stationaryCandidates(2*(ax*ax+ay*ay),3*(ax*bx+ay*by),bx*bx+by*by+2*(ax*cx+ay*cy),bx*cx+by*cy);
  let distance=Infinity;
  function consider(x:number,y:number) {
    if(!clip||inViewport(clip,[x,y]))distance=Math.min(distance,Math.hypot(x-q[0],y-q[1]));
  }
  consider(...start);consider(...end);
  const x=(t:number)=>(ax*t+bx)*t+start[0],y=(t:number)=>(ay*t+by)*t+start[1];
  for(const t of candidates)consider(x(t),y(t));
  if(clip){
    for(const edge of [0,clip.width]){
      for(const t of quadraticRoots(ax,bx,start[0]-edge))if(interior(t))consider(edge,y(t));
    }
    for(const edge of [0,clip.height]){
      for(const t of quadraticRoots(ay,by,start[1]-edge))if(interior(t))consider(x(t),edge);
    }
  }
  return distance;
}

export type HitOptions = {
  cssScale?:number;
  strokeWidth?:number;
  // Glyphs, handles and arrow heads use the renderer's measured shape, not an invented box.
  hitDecoration?:(layer:GeometryLayer,local:Point)=>boolean;
};

// Both the native border and its hit area extend inward from the given radius.
export function ringBorder(radius:number,strokeWidth:number) {
  return Math.min(radius,strokeWidth);
}

export function hitTargetsAtPoint(scene:ProjectedDrawing,q:Point,{cssScale=1,strokeWidth=2,hitDecoration}:HitOptions={}):HitTarget[] {
  if(!inViewport(scene,q))return [];
  positive(cssScale);
  if(finite(strokeWidth)<0)throw Error("Negative stroke width");
  const hits:HitTarget[]=[];
  function hit(layer:GeometryLayer,p:Point,group?:GroupTransform):boolean {
    const scale=group?.scale??1,localScale=cssScale*scale;
    const radius=strokeWidth/2+0.5/localScale;
    const world=(v:Point)=>group?transformPoint(group,v):v;
    switch(layer.kind){
      case "polygon":return pointInPolygon(layer.points,p,localScale);
      case "curve":return strokeWidth>0&&quadraticDistance(world(layer.start),world(layer.control),world(layer.end),q,scene)<=radius*scale;
      case "box":return layer.a>0&&layer.b>0&&p[0]>=layer.x&&p[0]<=layer.x+layer.a&&p[1]>=layer.y&&p[1]<=layer.y+layer.b;
      case "circle":case "ring":{
        if(layer.radius===0)return false;
        const distance=Math.hypot(p[0]-layer.x,p[1]-layer.y);
        return distance<=layer.radius && (layer.kind==="circle" ||
          strokeWidth>0 && distance>=layer.radius-ringBorder(layer.radius,strokeWidth));
      }
      case "line":case "arrow":{
        if(layer.x===layer.a&&layer.y===layer.b)return false;
        if(layer.kind==="arrow"&&hitDecoration?.(layer,p))return true;
        const [x,y]=world([layer.x,layer.y]),[a,b]=world([layer.a,layer.b]);
        return strokeWidth>0&&quadraticDistance([x,y],[(x+a)/2,(y+b)/2],[a,b],q,scene)<=radius*scale;
      }
      case "text":case "handle":return hitDecoration?.(layer,p)??false;
      case "group":return false;
    }
  }
  function visit(layer:GeometryLayer,p:Point,group?:GroupTransform) {
    if(layer.kind==="group"){
      const local=inversePoint(layer,q);
      if(layer.target===undefined){
        for(let i=layer.parts.length-1;i>=0;i--)visit(layer.parts[i],local,layer);
        return;
      }
      if(!layer.parts.some(child=>hit(child,local,layer)))return;
    }else if(layer.target===undefined||!hit(layer,p,group))return;
    hits.push({target:layer.target,name:layer.name??layer.target});
  }
  for(let i=scene.layers.length-1;i>=0;i--)visit(scene.layers[i],q);
  return hits;
}

export function hitTargetAtPoint(scene:ProjectedDrawing,q:Point,options?:HitOptions):HitTarget|undefined {
  return hitTargetsAtPoint(scene,q,options)[0];
}
