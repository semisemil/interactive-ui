import type {AnswerState,compileAnswer} from "./answer.ts";
import type {Json} from "./surface.ts";
import {answerNodes,type RenderNode} from "./answer-tree.ts";

// The evaluator uses null-prototype records internally; public history is
// ordinary JSON and must not share mutable data with callers or callbacks.
function snapshot(value: Json): Json {
  if (!value || typeof value!=="object") return value;
  if (Array.isArray(value)) return value.map(snapshot);
  return Object.fromEntries(Object.entries(value).map(([k,v])=>[k,snapshot(v)]));
}

function size(value:unknown,depth=0):number {
  if(depth>32)throw Error("State depth limit");
  if(typeof value==="number" && Number.isFinite(value)||typeof value==="boolean"||value===null)return 8;
  if(typeof value==="string")return value.length+2;
  if(typeof value!=="object")throw Error("Invalid state value");
  let total=2;
  for(const [key,child] of Object.entries(value)){
    if(["__proto__","constructor","prototype"].includes(key))throw Error("Invalid state key");
    total+=key.length+4+size(child,depth+1);
    if(total>65536)throw Error("State size limit");
  }
  return total;
}

// Each position includes all changes up to that exact interaction, even within a tick.
export class AnswerHistory {
  private frames:{state:AnswerState;tick:number;bytes:number}[]=[];
  private rendered!:RenderNode;
  get view(){return this.rendered;}
  private index=0;
  private nextId=1;
  private playing:boolean;
  private deadlines=new Map<string,number>();
  constructor(readonly program:ReturnType<typeof compileAnswer>){
    this.playing=program.autoplay;
    this.append(program.initial,0);
  }
  get current(){return this.frames[this.index];}
  get position(){return this.index;}
  get last(){return this.frames.length-1;}
  get serial(){return this.nextId;}
  get running(){return this.playing;}
  isPlaying(id:string){return this.deadlines.has(id);}
  get active(){return this.playing || this.deadlines.size>0;}
  play(id:string,start:boolean,now:number) {
    if(!start){this.deadlines.delete(id);return;}
    const control=answerNodes(this.view).get(id);
    if(!control?.frames?.length) return;
    const {speed=1}=control.props.playback as {speed?:number};
    this.deadlines.set(id,now+1000/speed);
  }
  // The host supplies elapsed time only. Every transition, including a
  // playback cursor update, runs through the same state and history checks.
  pulse(now:number) {
    const stopped:string[]=[];
    if(this.playing && !this.advance())this.pause();
    for(const [id,due] of this.deadlines) {
      if(now<due)continue;
      if(!this.advance(id)){this.deadlines.delete(id);stopped.push(id);continue;}
      const node=answerNodes(this.view).get(id);
      if(!node?.frames?.length){this.deadlines.delete(id);continue;}
      const {position=0,speed=1}=node.props.playback as {position?:number;speed?:number};
      if(position>=node.frames.length-1){this.deadlines.delete(id);stopped.push(id);}
      else this.deadlines.set(id,(now-due<1000/speed?due:now)+1000/speed);
    }
    return stopped;
  }
  private clock(position=this.index,last=this.last,tick=this.current.tick,running=this.playing){
    return {position,last,time:tick/30,running};
  }
  pause(){this.seek(this.index,false);}
  seek(index:number,running=false){
    if(!Number.isInteger(index)||index<0||index>this.last)throw Error("Invalid position");
    const frame=this.frames[index];
    this.rendered=this.program.render(frame.state,this.serial,this.clock(index,this.last,frame.tick,running));
    this.deadlines.clear();
    this.playing=running;
    this.index=index;
  }
  private append(state:AnswerState,tick:number){
    const bytes=size(state)+(this.current?.bytes??0);
    if(this.index>=3600||bytes>4194304)throw Error("History limit");
    // Evaluate before changing the cursor or discarding the existing future.
    const next=this.current?this.index+1:0;
    state=snapshot(state) as AnswerState;
    this.rendered=this.program.render(state,this.nextId+1,this.clock(next,next,tick));
    this.frames.length=this.current ? this.index+1 : 0;
    this.index=this.frames.push({state,tick,bytes})-1;
    this.nextId++;
  }
  update(patch:unknown,now=0){
    if(!patch||typeof patch!=="object"||Array.isArray(patch))throw Error("Expected state patch");
    const {state,tick}=this.current;
    const keys=Object.keys(patch);
    if(this.program.timed && keys.length===2 && "$play" in patch && "$owner" in patch &&
       !Object.hasOwn(state,"$play") && typeof patch.$play==="boolean" && typeof patch.$owner==="string"){
      const owner=answerNodes(this.view).get(patch.$owner);
      if(!owner?.frames)throw Error("Unknown playback owner");
      const cursor=owner.props.playback;
      if(patch.$play && cursor.position>=owner.frames.length-1)
        this.update(owner.props.onChange({...cursor,position:0}));
      return this.play(owner.id,patch.$play,now);
    }
    if(this.program.timed && keys.length===1 && !Object.hasOwn(state,keys[0])){
      if("$play" in patch && typeof patch.$play==="boolean")return this.seek(this.index,patch.$play);
      if("$seek" in patch && typeof patch.$seek==="number")return this.seek(patch.$seek);
      if("$step" in patch && (patch.$step===1||patch.$step===-1)){
        return this.seek(Math.max(0,Math.min(this.last,this.index+patch.$step)));
      }
    }
    if(keys.some(k=>!Object.hasOwn(state,k)))throw Error("Unknown state key");
    const previous=this.view;
    this.append({...state,...patch},tick);
    // An edit of a driving input invalidates the trajectory. An unrelated
    // change must not stop another running control.
    for (const id of this.deadlines.keys()) {
      const node=answerNodes(this.view).get(id);
      if (!node?.frames?.length || node.inputs?.some(input=>
        JSON.stringify(answerNodes(previous).get(input)?.props.value)!==JSON.stringify(answerNodes(this.view).get(input)?.props.value)))
        this.deadlines.delete(id);
    }
  }
  advance(playerId?:string){
    if(this.index<this.last){this.seek(this.index+1,this.playing);return true;}
    if(!this.program.timed)return false;
    const {state,tick}=this.current;
    const next=this.program.step(state,this.serial,1/30,this.clock(),playerId);
    if(next===state)return false;
    this.append(next,tick+1);
    return true;
  }
}
