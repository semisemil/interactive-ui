import type {compileAnswer} from "./answer.ts";
import {snapshot,type AnswerState} from "./answer-state.ts";
import {answerNodes,type RenderNode} from "./answer-tree.ts";

// Each position includes all changes up to that exact interaction, even within a tick.
export class AnswerHistory {
  private frames:{state:AnswerState;tick:number;bytes:number}[]=[];
  private rendered!:RenderNode;
  get view(){return this.rendered;}
  private index=0;
  private first=0;
  private nextId=1;
  private playing:boolean;
  private deadlines=new Map<string,number>();
  constructor(readonly program:ReturnType<typeof compileAnswer>,private readonly mode:"live"|"replay"="replay",paused=false){
    this.playing=!paused && program.autoplay;
    this.append(program.initial,0);
  }
  get current(){return this.frames[this.index-this.first];}
  get position(){return this.index;}
  get last(){return this.first+this.frames.length-1;}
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
    if(!Number.isInteger(index)||index<this.first||index>this.last)throw Error("Invalid position");
    const frame=this.frames[index-this.first];
    this.rendered=this.program.render(frame.state,this.serial,this.clock(index,this.last,frame.tick,running));
    this.deadlines.clear();
    this.playing=running;
    this.index=index;
  }
  private append(state:AnswerState,tick:number){
    const frame=snapshot(state);
    const bytes=frame.bytes+(this.current?.bytes??0);
    const full=this.index-this.first>=3600||bytes>4194304;
    if(this.program.timed && full)throw Error("History limit");
    // Evaluate before changing the cursor or discarding the existing future.
    const next=this.current?this.index+1:0;
    state=frame.state;
    this.rendered=this.program.render(state,this.nextId+1,this.clock(next,next,tick));
    // Ordinary live controls have no playback commands. Preserve their logical
    // position without letting a replay budget prevent the next valid edit.
    if(!this.program.timed && (this.mode==="live" || full))this.first=next;
    this.frames.length=next-this.first;
    this.frames.push({state,tick,bytes:this.first===next?frame.bytes:bytes});
    this.index=next;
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
    const next=this.program.step(state,this.serial,1/30,this.clock(),playerId,this.view);
    if(next===state)return false;
    this.append(next,tick+1);
    return true;
  }
}
