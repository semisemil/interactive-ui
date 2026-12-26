import { useEffect, useRef, useState } from "react";
import type { RenderNode } from "../shared/answer-tree";
import type { Json } from "../shared/surface";
import type { Context } from "./surface-context";

export function useInputDraft<T extends Json>({ component, context, prop, remote, invalid, paused = false }: { component: RenderNode; context: Context; prop: string; remote: T; invalid: (value: T) => boolean; paused?: boolean }) {
  const {binding} = component;
  const inline = context.input;
  const remoteText = JSON.stringify(remote);
  const [value, setValue] = useState(remote), [savedText, setSavedText] = useState(remoteText);
  const [conflict, setConflict] = useState(false), [error, setError] = useState(""), [editing, setEditingState] = useState(false);
  const latest = useRef(value), saved = useRef(savedText), observed = useRef(remoteText), requested = useRef(""), failed = useRef("");
  const current = useRef({context, invalid, remote, conflict}); current.current = {context, invalid, remote, conflict};
  const transient = useRef(false), flight = useRef<Promise<boolean> | undefined>(undefined);
  const dirty = JSON.stringify(value)!==savedText;
  function notify() { current.current.context.dirty(component.id, current.current.conflict||transient.current||Boolean(flight.current)||JSON.stringify(latest.current)!==saved.current); }
  function change(next: T) { latest.current = next; setValue(next); setError(""); notify(); }
  function setEditing(next: boolean) { transient.current = next; setEditingState(next); notify(); }
  function acceptRemote(keep: boolean) {
    saved.current = JSON.stringify(current.current.remote); setSavedText(saved.current); setConflict(false); failed.current = ""; setError("");
    if (!keep) { latest.current = current.current.remote; setValue(latest.current); }
    notify();
  }
  useEffect(() => {
    if (inline || observed.current===remoteText) return;
    observed.current = remoteText;
    // Returning to A while B is saving is a new edit, not a clean draft.
    const clean = !flight.current && !transient.current && JSON.stringify(latest.current)===saved.current;
    if (remoteText===requested.current || clean || remoteText===JSON.stringify(latest.current)) {
      requested.current = "";
      saved.current = remoteText; setSavedText(remoteText); setConflict(false); setError("");
      if (clean) { latest.current = remote; setValue(remote); }
      notify();
    } else setConflict(true);
  }, [remoteText]);
  useEffect(() => { if (!inline) notify(); }, [dirty, conflict, editing, component.id]);
  useEffect(() => () => current.current.context.dirty(component.id, false), [component.id]);
  async function save(): Promise<boolean> {
    if (flight.current) { await flight.current; return save(); }
    const next = latest.current, text = JSON.stringify(next);
    if (transient.current || current.current.invalid(next) || current.current.conflict || current.current.context.pending) return false;
    if (text===saved.current) return true;
    requested.current = text;
    const request = current.current.context.change({componentId:component.id,prop,value:next});
    flight.current = request; notify();
    const saveError = current.current.context.ko?"입력을 저장하지 못했습니다. 입력은 유지됩니다. 준비되면 다시 시도하세요.":"Input could not be saved. Your input is kept here; retry when ready.";
    try {
      const ok = await request;
      if (ok) { saved.current = text; setSavedText(text); failed.current = ""; setError(""); }
      else { requested.current = ""; failed.current = text; setError(saveError); }
      return ok;
    } catch {
      requested.current = ""; failed.current = text; setError(saveError); return false;
    } finally { flight.current = undefined; notify(); }
  }
  useEffect(() => {
    if (inline || !dirty || conflict || editing || context.pending || paused || invalid(value) || failed.current===JSON.stringify(value)) return;
    // Persist a completed control edit before a pane can be closed or the workspace switched.
    if (prop==="value" || context.preview && !context.dirtyIds) { void save(); return; }
    const timer = setTimeout(() => { void save(); }, 600);
    return () => clearTimeout(timer);
  }, [value, dirty, conflict, editing, context.pending, context.preview, paused]);
  if (inline && binding) return {
    value: remote, dirty: false, conflict: false, error: "", acceptRemote,
    change: (next: T) => inline(component, next, !invalid(next)),
    setEditing: (active: boolean) => context.dirty(component.id, active),
    save: undefined,
  };
  return {value, change, dirty, conflict, error, save, acceptRemote, setEditing};
}
