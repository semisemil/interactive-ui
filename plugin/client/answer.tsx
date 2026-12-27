import {findTarget} from "../shared/model-path";
import { useEffect, useMemo, useRef, useState } from "react";
import { hydrateAnswer, type AnswerNode, type AnswerState, type AnswerPlan } from "../shared/answer";
import { AnswerHistory } from "../shared/answer-history";
import { answerNodes,type RenderNode } from "../shared/answer-tree";
import type { Json } from "../shared/surface";
import { errorText } from "./requests";

// A drag responder can retain the handlers from pointer-down while time advances.
// Match keyed targets against the current snapshot, never against a replacement at that index.
function refresh(old: AnswerNode, current: AnswerNode, handler: unknown): unknown {
  if(old.tag!==current.tag)return;
  for(const name of Object.keys(old.props))if(old.props[name]===handler)return current.props[name];
  for(const [index,child] of old.children.entries()){
    if(typeof child==="string")continue;
    const key=child.props.key??child.props.id;
    const next=key===undefined ? current.children[index] :
      current.children.find(item=>typeof item!=="string" && (item.props.key??item.props.id)===key);
    if(next && typeof next!=="string"){
      const match=refresh(child,next,handler);
      if(match)return match;
    }
  }
}

// Inline drafts and persisted surfaces both execute a data-only plan. The
// enclosing owner controls storage, never rendering or event semantics.
type Save = (patch: AnswerState, restore: () => void) => Promise<boolean>;
export function useAnswerProjection(plan?: AnswerPlan, saved?: AnswerHistory, persist?: Save,
  saveCursor?: (id:string,value:Json,restore:()=>void)=>Promise<boolean>, streaming = false) {
  const sent = useRef<{ history:AnswerHistory; state:AnswerState } | undefined>(undefined);
  const [reset, setReset] = useState(0);
  const session = useMemo(() => {
    if (!plan) return;
    // An acknowledgment of our own action must not rewind the running
    // clock. Any different state or replacement declaration is authoritative.
    const previous = sent.current;
    if (previous && JSON.stringify(plan) === JSON.stringify({...previous.history.program.plan, initial:previous.state}))
      return previous.history;
    try { return saved ?? new AnswerHistory(hydrateAnswer(plan),"live",streaming); }
    catch (error) { return errorText(error); }
  }, [plan, saved, streaming, reset]);
  const history = session instanceof AnswerHistory ? session : undefined;
  const active = !streaming && history?.active;
  const storeCursor=useRef(saveCursor);
  storeCursor.current=saveCursor;
  function saveStopped(ids:string[]) {
    if (!history || !storeCursor.current) return;
    const nodes=answerNodes(history.view);
    for(const id of ids) {
      const node=nodes.get(id);
      if(!node?.binding) continue;
      const playback=node.props.playback as Json;
      const prior=history.program.plan.initial;
      if(JSON.stringify(playback)===JSON.stringify(findTarget(prior,node.binding)))continue;
      sent.current={history,state:history.current.state};
      void storeCursor.current(id,playback,restore);
    }
  }
  const [error, fail] = useState("");
  const [, notify] = useState(0);
  const [preview, setPreview] = useState<{ base: RenderNode; view: RenderNode }>();
  function change(fn: () => void) {
    let ok = true;
    try { fn(); fail(""); }
    catch (e) { ok = false; history?.pause(); fail(errorText(e)); }
    setPreview(undefined);
    notify(n => n + 1);
    return ok;
  }
  useEffect(() => {
    if (!history || !active) return;
    const timer = setInterval(() => {
      const view=history.view;
      try {
        const stopped=history.pulse(Date.now());
        if(view!==history.view || stopped.length)change(()=>{ if(stopped.length)saveStopped(stopped); });
      } catch(error) {
        history.pause();
        fail(errorText(error));
      }
    },1000/30);
    return () => clearInterval(timer);
  }, [history, active]);
  const root = history && (preview?.base === history.view ? preview.view : history.view);
  const nodes = useMemo(() => root && answerNodes(root), [root]);
  if (!history || !root || !nodes) return { error: typeof session === "string" ? session : undefined };

  function action(handler: unknown, args: unknown[]) {
    if (!history || !root || typeof handler !== "function") return;
    const fn = root === history.view ? handler : refresh(root, history.view, handler);
    if (typeof fn === "function") return fn(...args);
  }
  function apply(handler: unknown, args: unknown[], save = persist) {
    if (!history) return Promise.resolve(false);
    let request: Promise<boolean> | undefined;
    const ok = change(() => {
      const before = history.current.state;
      const patch = action(handler, args);
      if (patch === undefined) return;
      history.update(patch,Date.now());
      if(typeof patch==="object" && patch && "$owner" in patch && "$play" in patch && typeof patch.$owner==="string"){
        if(!patch.$play)saveStopped([patch.$owner]);
        return;
      }
      if (save && before !== history.current.state) {
        const after = history.current.state;
        const changes = Object.entries(after).filter(([key,value]) =>
          before[key] !== value && JSON.stringify(before[key]) !== JSON.stringify(value));
        if (changes.length) {
          sent.current = {history,state:after};
          request = save(Object.fromEntries(changes), restore);
        }
      }
    });
    return request ?? Promise.resolve(ok);
  }
  function dispatch(handler: unknown, ...args: unknown[]) {
    // Expose the same completion as input(), after any rejected optimistic
    // edit has requested restoration of the authoritative plan.
    return apply(handler,args);
  }
  // Preview a continuous gesture without adding each pointer sample to
  // history. While playing, samples are real interventions before the next tick.
  function previewAction(handler?: unknown, ...args: unknown[]) {
    if (!history || !handler) return setPreview(undefined);
    if (history.running) return dispatch(handler, ...args);
    try {
      const patch = action(handler, args);
      if (!patch || typeof patch !== "object") return;
      const { state, tick } = history.current;
      if (Object.keys(patch).some(key => !Object.hasOwn(state,key))) return;
      const clock = { position: history.position, last: history.last, running: false, time: tick / 30 };
      const view = history.program.render({...state,...patch}, history.serial, clock);
      setPreview({base: history.view, view});
    } catch (error) { fail(errorText(error)); }
  }
  function play(id:string, running:boolean) {
    if(!history || history.isPlaying(id)===running)return;
    change(()=>{
      history.play(id,running,Date.now());
      if(!running)saveStopped([id]);
    });
  }
  const events = { dispatch, previewAction, play, playing:(id:string)=>history.isPlaying(id) };
  function input(id: string, value: Json, save?: Save) {
    const node = nodes?.get(id);
    return apply(node?.props.onChange,[value],node?.binding?.startsWith("#") ? persist : save);
  }
  function commit(patch: AnswerState) {
    history!.update(patch);
    setPreview(undefined);
    notify(n => n + 1);
    fail("");
  }
  // A rejected edit may leave the authoritative plan and revision unchanged.
  // Forget its optimistic history, including the expected acknowledgement.
  function restore() {
    sent.current = undefined;
    setPreview(undefined);
    setReset(n => n + 1);
  }
  return { history, events, root, nodes, input, commit, error };
}
