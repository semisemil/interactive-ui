import { useRpc, useSubscription } from "@getpaseo/plugin/client";
import { useCallback, useEffect, useRef, useState } from "react";
import { editRpc, getRpc, historyRpc, submitRpc, watchRpc, type Json, type Submission, type SurfaceView } from "../shared/surface";
import { record } from "./component-values";
import { errorText, operationId } from "./requests";
import type { Edit } from "./surface-context";
import { prepareSubmission } from "../shared/choices";
import { useFormDelivery, type Destination } from "./form-delivery";
import { rememberView, useEditQueue } from "./edit-state";

function readField(surface: SurfaceView, edit: Edit): Json | undefined {
  const value = surface.components.find(item => item.id === edit.componentId)?.props[edit.prop];
  if (!edit.itemId) return value;
  if (!Array.isArray(value)) return undefined;
  const item = value.map(record).find(row => row.id === edit.itemId);
  return item && edit.field ? item[edit.field] : undefined;
}

const recentSurfaces = new Map<string, SurfaceView>();
export function useSurface(hostId: string, agentId: string, surfaceId: string, minimumRevision = 0) {
  const enqueue = useEditQueue();
  const delivery = useFormDelivery(agentId);
  const key = JSON.stringify([hostId, agentId, surfaceId]);
  const [initial] = useState(() => { const cached = recentSurfaces.get(key); return cached && cached.revision >= minimumRevision ? cached : undefined; });
  const get = useRpc(getRpc);
  const edit = useRpc(editRpc);
  const history = useRpc(historyRpc);
  const submit = useRpc(submitRpc);
  const [surface, setSurface] = useState<SurfaceView | undefined>(initial);
  const [ready, setReady] = useState(false);
  const [failure, setFailure] = useState<string>();
  const [pending, setPending] = useState(false);
  const current = useRef<SurfaceView | undefined>(initial);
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
      if (current.current?.revision === value.revision) return;
      current.current = value;
      rememberView(recentSurfaces, key, value);
      setSurface(value);
    }
  }, [agentId, surfaceId, key]);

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

  async function run(action: (latest: SurfaceView) => Promise<void>): Promise<boolean> {
    if (!mounted.current || !ready || !current.current || busy.current) return false;
    busy.current = true;
    setPending(true);
    try {
      await action(current.current);
      return true;
    } catch (error) {
      setFailure(errorText(error));
      return false;
    } finally {
      busy.current = false;
      if (mounted.current) setPending(false);
    }
  }

  function change(input: Edit) {
    // Clear on intent, not on dequeue: a later successful edit must not hide a prior failure.
    setFailure(undefined);
    return enqueue(() => run(async base => {
      const request = { ...input, agentId, surfaceId, operationId: operationId(), expectedRevision: base.revision };
      let result = await edit(request);
      accept(result.surface);
      if (!result.ok && !input.resolve) {
        const latest = await get({ agentId, surfaceId });
        accept(latest.surface);
        // A newer edit to another field is safe to rebase. A competing edit to this field is not.
        if (latest.ok && latest.surface && !latest.surface.deleted && latest.surface.revision > base.revision &&
          JSON.stringify(readField(base, input)) === JSON.stringify(readField(latest.surface, input))) {
          result = await edit({ ...request, expectedRevision: latest.surface.revision });
          accept(result.surface);
        }
      }
      if (!result.ok) throw Error(result.error ?? "Could not save. Check current values and retry.");
    }));
  }

  function send(componentId: string, selection: Submission | undefined, destination: Destination) {
    return run(async latest => {
      setFailure(undefined);
      const id = operationId();
      if (!delivery.ready) throw Error("Form delivery settings are not available yet.");
      // InputForm saves immediately before submit. Other actions must still target the view the user saw.
      const targets = surface && prepareSubmission(surface.components, componentId, selection).targets;
      if (surface !== latest && !targets?.some(item => item.type === "InputForm"))
        throw Error("The content changed. Review it before sending.");
      const result = await submit({ ...selection, agentId, surfaceId, componentId, operationId: id, expectedRevision: latest.revision, destination });
      accept(result.surface);
      if (!result.ok) throw Error(result.error ?? "Could not submit.");
      if (destination === "composer") {
        if (!result.message) throw Error("Form response was not prepared.");
        setFailure(await delivery.deliver(result.message, destination));
      }
    });
  }

  async function ask(question: string, destination: Destination) {
    if (!question.trim()) return false;
    return run(async () => { setFailure(await delivery.deliver(question, destination)); });
  }

  async function navigate(direction: "undo" | "redo") {
    if (!surface || surface !== current.current) return false;
    return run(async latest => {
      setFailure(undefined);
      const result = await history({ agentId, surfaceId, direction, operationId: operationId(), expectedRevision: latest.revision });
      accept(result.surface);
      if (!result.ok) throw Error(result.error ?? "Could not change history.");
    });
  }

  return { surface, failure, pending, ready, subscription, refresh, change, send, ask, navigate };
}
