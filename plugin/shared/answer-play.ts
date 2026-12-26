import type {Ast} from "./answer.ts";
import {editableArrays,numbers,type PlayFrame} from "./play.ts";
import type {Json} from "./surface.ts";

type Values=Record<string,Json>;
type Transition={when:Ast;patch:Record<string,Ast>;note?:string};
export type PlayPlan={
  initial:Record<string,Ast>;
  once:boolean;
  untilStable:boolean;
  walk?:{field:string;pairs:boolean;repeat:boolean};
  transitions:Transition[];
};
export type OnCompare=(event:{
  kind:"min"|"max"|"swap"|"set";indices:number[];detail:string;list:Json[];result?:Json[];
})=>void;
type Evaluate=(expr:Ast,locals:Values,onCompare?:OnCompare)=>Json;

const record=(v:Json):v is Values=>!!v && typeof v==="object" && !Array.isArray(v);

// A short expression can repeatedly reference the same previous subtree.
// Bound the expanded tree before serializing it or handing it to a view.
function snapshot(state:Values) {
  let remaining=65536;
  function visit(value:Json,depth:number) {
    if(typeof value==="string")remaining-=value.length;
    if(--remaining<0||depth>16)throw new RangeError("State size limit");
    if(Array.isArray(value))for(const child of value)visit(child,depth+1);
    else if(record(value))for(const [key,child] of Object.entries(value)){
      remaining-=key.length;
      visit(child,depth+1);
    }
  }
  visit(state,0);
  return JSON.stringify(state);
}


export function runArray(op:string,args:Json[],onCompare?:OnCompare):Json {
  const [list,start,end]=args;
  if(!Array.isArray(list))throw Error("Expected a list");
  const index=(value:Json)=>{
    if(typeof value!=="number"||!Number.isInteger(value)||value<0||value>=list.length)throw Error("Invalid list position");
    return value;
  };
  if(op==="len")return list.length;
  const p=start===undefined?0:index(start);
  if(op==="at")return list[p];
  if(op==="argmin"||op==="argmax"){
    const last=end===undefined?list.length-1:index(end);
    if(last<p)throw Error("Invalid range");
    if(!list.every((value):value is number=>typeof value==="number"&&Number.isFinite(value)))throw Error("Expected finite numbers");
    let best=p;
    for(let i=p+1;i<=last;i++){
      const previous=best;
      if(op==="argmin"?list[i]<list[best]:list[i]>list[best])best=i;
      onCompare?.({list,kind:op==="argmin"?"min":"max",indices:[best,best===i?previous:i],detail:String(list[best])});
    }
    return best;
  }
  if(op==="swap"){
    const q=index(end);
    const result=p===q?list:list.slice();
    if(result!==list)[result[p],result[q]]=[list[q],list[p]];
    onCompare?.({list,result,kind:"swap",indices:[q,p],detail:String(list[p])+" ↔ "+String(list[q])});
    return result;
  }
  if(op==="set"){
    const result=list.with(p,end);
    onCompare?.({list,result,kind:"set",indices:[p],detail:String(list[p])+" → "+String(end)});
    return result;
  }
  throw Error("Unknown array operation");
}

export function initialSample(plan:PlayPlan,evaluate:Evaluate) {
  const seed={};
  return Object.fromEntries(Object.entries(plan.initial).map(([key,expr])=>[key,evaluate(expr,seed)]));
}

// Materialize the finite sample sequence for graphs and the shared clock.
// Every predicate and field expression runs in the answer evaluator against
// the same immutable input snapshot. No clock or history is advanced here.
export function runPlay(plan:PlayPlan,evaluate:Evaluate,seed:Values,edits:Record<string,string>={}):PlayFrame[] {
  const {once,walk,transitions,untilStable}=plan;
  const frames:PlayFrame[]=[];
  const identities=new WeakMap<Json[],number[]>();
  let step=0,storage=0,orders:PlayFrame["orders"]={};
  let state={...seed};
  for(const [field] of editableArrays(state)){
    if(!Object.hasOwn(edits,field))continue;
    const list=numbers(edits[field]);
    if(!list)throw Error("Invalid numeric list");
    state[field]=list;
  }
  let signature=snapshot(state);
  function save(kind:PlayFrame["kind"],detail:string,focus?:PlayFrame["focus"]){
    storage+=signature.length;
    if(frames.length>512||storage>524288)throw new RangeError("Playback limit");
    frames.push({state,step,orders,kind,detail,...(focus?{focus}:{})});
  }
  save("start","");
  function compare(field:string,kind:"min"|"max",list:Json[],indices:number[],detail:string){
    const original=Object.keys(state).find(name=>state[name]===list);
    save(kind,detail,{field:original??field,indices});
  }
  function apply(transition:Transition,locals:Values,visit?:PlayFrame["focus"]){
    let kind:PlayFrame["kind"]=visit?"mark":"step",detail="",focus=visit,selfSwap=false;
    const count=frames.length;
    const candidate={...state};
    for(const [field,expr] of Object.entries(transition.patch)){
      candidate[field]=evaluate(expr,locals,action=>{
        const {list,indices,result}=action;
        if(action.kind==="min"||action.kind==="max")return compare(field,action.kind,list,indices,action.detail);
        if(!result)return;
        if(list===result){selfSwap=true;return;}
        const order=identities.get(list)?.slice()??list.map((_,i)=>i);
        if(action.kind==="swap"){
          const [a,b]=indices;
          [order[a],order[b]]=[order[b],order[a]];
        }
        identities.set(result,order);
        focus={field,indices};
        kind=action.kind;
        detail=action.detail;
      });
    }
    const key=snapshot(candidate);
    const changed=signature!==key;
    if(!changed&&untilStable)return false;
    state=candidate;
    signature=key;
    orders={};
    for(const [name,value] of Object.entries(state)){
      const order=Array.isArray(value)&&identities.get(value);
      if(order)orders[name]=order;
    }
    if(++step>512)throw new RangeError("Playback limit");
    if(!changed&&(frames.length>count||(walk&&selfSwap))&&!transition.note){
      if(frames.length>count)frames[frames.length-1].step=step;
    }else save(transition.note?"step":kind,transition.note??detail,focus);
    return changed;
  }
  if(walk){
    const {field,pairs,repeat}=walk;
    const list=state[field];
    if(!Array.isArray(list))throw Error("Expected a list to traverse");
    const count=pairs?list.length-1:list.length;
    let items=list;
    for(let pass=0;pass<(repeat?list.length:1);pass++){
      let changed=false;
      for(let i=0;i<count;i++){
        const locals={...state,step,i,x:items[i],...(pairs?{j:i+1,y:items[i+1]}:{})};
        if(apply(transitions[0],locals,{field,indices:pairs?[i,i+1]:[i]}))changed=true;
        const current=state[field];
        if(!Array.isArray(current)||current.length!==list.length)throw Error("Cannot resize the list during a sweep");
        items=current;
      }
      if(!changed)break;
    }
  }else while(true){
    const locals={...state,step};
    const transition=once?transitions[step]:transitions.find(({when})=>evaluate(when,locals,action=>{
      if(action.kind==="min"||action.kind==="max")compare("",action.kind,action.list,action.indices,action.detail);
    }));
    if(!transition||(!apply(transition,locals)&&untilStable))break;
  }
  return frames;
}
