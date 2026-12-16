import { useRpc, useSubscription } from "@getpaseo/plugin/client";
import { useCallback, useEffect, useRef, useState } from "react";
import { editRpc, getRpc, historyRpc, submitRpc, watchRpc, type EditInput, type Json, type Submission, type SurfaceView } from "../shared/surface";
import { submissionTargets } from "../shared/choices";
import { useFormDelivery, type Destination } from "./form-delivery";

type Edit = Omit<EditInput, "agentId" | "surfaceId" | "operationId" | "expectedRevision">;

let sequence = 0;
export function operationId() {
  return "ui-" + Date.now() + "-" + (++sequence) + "-" + Math.random().toString(36).slice(2);
}
export function errorText(error: unknown) {
  const text = error instanceof Error ? error.message : String(error);
  if (/revision conflict|expectedRevision/i.test(text)) return "The content changed. Check the latest values before retrying.";
  return text.replace(/^Request failed:\s*/i, "").replace(/\s+requestType=plugin\.rpc\..*$/s, "");
}

export function record(value: Json | undefined): Record<string, Json> {
  return value && typeof value === "object" && !Array.isArray(value) ? value : {};
}

export function useDirtyFields() {
  const [dirtyFields, setDirtyFields] = useState<ReadonlySet<string>>(new Set());
  const setDirty = useCallback((id:string,value:boolean) => {
    setDirtyFields(previous => {
      if (previous.has(id) === value) return previous;
      const next = new Set(previous);
      if (value) next.add(id); else next.delete(id);
      return next;
    });
  },[]);
  return { dirtyFields, setDirty };
}

// Several debounced inputs can finish in the same frame. Start each edit
// against the last acknowledged projection rather than dropping the second.
export function useEditQueue() {
  const tail = useRef(Promise.resolve());
  return (write: () => Promise<boolean>) => {
    const result = tail.current.then(write);
    tail.current = result.then(() => {}, () => {});
    return result;
  };
}

function readField(surface: SurfaceView, edit: Edit): Json | undefined {
  const value = surface.components.find(item => item.id === edit.componentId)?.props[edit.prop];
  if (!edit.itemId) return value;
  if (!Array.isArray(value)) return undefined;
  const item = value.map(record).find(row => row.id === edit.itemId);
  return item && edit.field ? item[edit.field] : undefined;
}

const recentSurfaces=new Map<string,SurfaceView>();
function remember(key:string,value:SurfaceView){
  recentSurfaces.delete(key);recentSurfaces.set(key,value);
  if(recentSurfaces.size>48){const oldest=recentSurfaces.keys().next().value;if(oldest)recentSurfaces.delete(oldest);}
}
export function useSurface(hostId:string,agentId:string,surfaceId:string,minimumRevision=0) {
  const enqueue=useEditQueue();
  const delivery = useFormDelivery(agentId);
  const key=JSON.stringify([hostId,agentId,surfaceId]);
  const [initial]=useState(()=>{const cached=recentSurfaces.get(key);return cached&&cached.revision>=minimumRevision?cached:undefined;});
  const get = useRpc(getRpc);
  const edit = useRpc(editRpc);
  const history = useRpc(historyRpc);
  const submit = useRpc(submitRpc);
  const [surface, setSurface] = useState<SurfaceView|undefined>(initial);
  const [ready,setReady]=useState(false);
  const [failure, setFailure] = useState<string>();
  const [pending, setPending] = useState(false);
  const current = useRef<SurfaceView|undefined>(initial);
  const busy = useRef(false);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  const accept = useCallback((value?: SurfaceView) => {
    if (!mounted.current || !value || value.agentId !== agentId || value.surfaceId !== surfaceId) return;
    if (!current.current || value.revision >= current.current.revision) {
      setReady(true);
      if(current.current?.revision===value.revision)return;
      current.current = value;
      remember(key,value);
      setSurface(value);
    }
  }, [agentId,surfaceId,key]);

  const refresh = useCallback(async () => {
    try {
      const result = await get({ agentId, surfaceId });
      if (result.ok && result.surface) { accept(result.surface); setFailure(undefined); }
      else if (!current.current) setFailure(result.error ?? "Work surface not found");
    } catch (error) { if (mounted.current) setFailure(errorText(error)); }
  }, [get, agentId, surfaceId, accept]);

  // The watch subscription supplies the authoritative initial snapshot; no duplicate get.

  const subscription = useSubscription(watchRpc, { agentId, surfaceId }, event => {
    accept(event.surface);
  });

  async function change(input: Edit): Promise<boolean> {
    if (!mounted.current || !ready || !current.current || busy.current) return false;
    const base = current.current;
    const id = operationId();
    busy.current = true; setPending(true);
    try {
      const request = { ...input, agentId, surfaceId, operationId: id, expectedRevision: base.revision };
      let result = await edit(request);
      accept(result.surface);
      if (!result.ok && !input.resolve) {
        const latest = await get({ agentId, surfaceId });
        accept(latest.surface);
        if (latest.ok && latest.surface && !latest.surface.deleted && latest.surface.revision > base.revision &&
            JSON.stringify(readField(base, input)) === JSON.stringify(readField(latest.surface, input))) {
          result = await edit({ ...request, expectedRevision: latest.surface.revision });
          accept(result.surface);
        }
      }
      if (!result.ok) { setFailure(errorText(result.error ?? "Could not save. Check current values and retry.")); return false; }
      return true;
    } catch (error) { setFailure(errorText(error)); return false; }
    finally { busy.current = false; if (mounted.current) setPending(false); }
  }

  function queueChange(input: Edit) {
    // Clear an old error on new user intent, not when a queued request
    // starts: a later successful write must not hide an earlier failure.
    setFailure(undefined);
    return enqueue(()=>change(input));
  }

  async function send(componentId: string, selection: Submission | undefined, destination: Destination): Promise<boolean> {
    if (!ready || !current.current || busy.current) return false;
    const id = operationId();
    busy.current = true; setPending(true); setFailure(undefined);
    try {
      if(!delivery.ready) throw Error("Form delivery settings are not available yet.");
      // InputForm saves its own answers immediately before submit. Every other
      // action must still target the projection the user saw when clicking.
      const hasInputForm = surface ? submissionTargets(surface.components, componentId, selection).some(item => item.type === "InputForm") : false;
      if (surface !== current.current && !hasInputForm)
        throw Error("The content changed. Review it before sending.");
      const result = await submit({ ...selection, agentId, surfaceId, componentId, operationId: id, expectedRevision: current.current.revision, destination });
      accept(result.surface);
      if (!result.ok) { setFailure(errorText(result.error ?? "Could not submit.")); return false; }
      if(destination==="composer") {
        if(!result.message) throw Error("Form response was not prepared.");
        setFailure(await delivery.deliver(result.message, destination));
      }
      return true;
    } catch (error) { setFailure(errorText(error)); return false; }
    finally { busy.current = false; if (mounted.current) setPending(false); }
  }

  async function ask(question: string, destination: Destination) {
    if (!ready || busy.current || !question.trim()) return false;
    busy.current = true; setPending(true);
    try { setFailure(await delivery.deliver(question, destination)); return true; }
    catch (error) { setFailure(errorText(error)); return false; }
    finally { busy.current = false; if (mounted.current) setPending(false); }
  }

  async function navigate(direction: "undo" | "redo") {
    if (!ready || !surface || surface !== current.current || busy.current) return false;
    busy.current = true; setPending(true); setFailure(undefined);
    try {
      const result = await history({ agentId, surfaceId, direction, operationId:operationId(), expectedRevision:surface.revision });
      accept(result.surface);
      if (!result.ok) setFailure(errorText(result.error ?? "Could not change history."));
      return result.ok;
    } catch(error) { setFailure(errorText(error)); return false; }
    finally { busy.current = false; if (mounted.current) setPending(false); }
  }

  return { surface, failure, pending, ready, subscription, refresh, change:queueChange, send, ask, navigate };
}

