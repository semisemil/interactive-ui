import { answerNodes } from "../shared/answer-tree";
import { useAnswerProjection } from "./answer";
import { hydrateAnswer, type AnswerState } from "../shared/answer";
import { useRpc, useSubscription } from "@getpaseo/plugin/client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { editRpc, getRpc, historyRpc, submitRpc, watchRpc, type EditInput, type Json, type Submission, type SurfaceView } from "../shared/surface";
import { record } from "./component-values";
import { errorText, operationId } from "./requests";
import type { Edit } from "./surface-context";
import { prepareSubmission } from "../shared/choices";
import { useFormDelivery, type Destination } from "./form-delivery";
import { editingBasis, rememberView, useEditQueue } from "./edit-state";

function fields(surface:SurfaceView) {
  if (!surface.plan) return [];
  const program=hydrateAnswer(surface.plan);
  return [...answerNodes(program.render(program.initial,1)).values()];
}

function readField(surface: SurfaceView, edit: Edit): Json | undefined {
  const component=fields(surface).find(item => item.id === edit.componentId);
  const value=component?.props[edit.prop];
  // Equal empty answers do not identify a question. Include the complete
  // definition (also scalar choices) and the path the user actually saw.
  if (component?.tag === "inputform")
    return [component.tag,component.binding ?? null,component.editable ?? [],component.props];
  if ("events" in edit || !edit.itemId) return value;
  if (!Array.isArray(value)) return undefined;
  const item = value.map(record).find(row => row.id === edit.itemId);
  // Reordering or editing a sibling field is safe; a different binding,
  // missing row or revoked editor is not the same cell.
  return component?.binding && component.editable?.includes(edit.prop) && item && edit.field && Object.hasOwn(item,edit.field)
    ? [component.tag,component.binding,item[edit.field]] : undefined;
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
  const [uncertain] = useState(() => new WeakMap<Edit | {patch:AnswerState}, { request: EditInput; rebased: boolean }>());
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

  function change(input: Edit | {patch: AnswerState}, basis?: string) {
    // Clear on intent, not on dequeue: a later successful edit must not hide a prior failure.
    setFailure(undefined);
    return enqueue(() => run(async base => {
      const matches = (view: SurfaceView) => {
        const items=fields(view);
        return "componentId" in input && basis === editingBasis(items.find(c => c.id === input.componentId),items);
      };
      if (base.deleted || ("events" in input && !basis) || (basis && !matches(base)))
        throw Error("The placement changed. Review it before applying.");
      const retry = uncertain.get(input);
      async function save(expectedRevision: number, rebased: boolean) {
        // Keep the envelope with the draft if both responses are lost. A manual
        // retry must not create another operation or permit a second rebase.
        const request = uncertain.get(input)?.request ?? { ...input, agentId, surfaceId, operationId: operationId(), expectedRevision };
        let result;
        try { result = await edit(request); }
        catch {
          if ("events" in input) uncertain.set(input, { request, rebased });
          result = await edit(request);
        }
        uncertain.delete(input);
        accept(result.surface);
        return result;
      }
      const revision = retry?.request.expectedRevision ?? base.revision;
      let result = await save(revision, !!retry?.rebased);
      if (!result.ok && !("patch" in input) && !retry?.rebased && !("resolve" in input && input.resolve) && /revision conflict/i.test(result.error ?? "")) {
        if (!result.surface) accept((await get({ agentId, surfaceId })).surface);
        // The subscription can be newer still. Only rebase once, after a definite conflict.
        const latest = current.current;
        if (latest && !latest.deleted && latest.revision > revision &&
          (basis ? matches(latest) : JSON.stringify(readField(base, input)) === JSON.stringify(readField(latest, input))))
          result = await save(latest.revision, true);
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
      const targets = surface && prepareSubmission(fields(surface), componentId, selection).targets;
      if (surface !== latest && !targets?.some(item => item.tag === "inputform" && item.props.answers!==undefined))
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

  const live = useAnswerProjection(surface?.plan, undefined, undefined, patch => change({patch}),
    (componentId,value)=>change({componentId,prop:"playback",value}));
  const view = useMemo(() => surface && {...surface,root:live.root}, [surface, live.root]);
  function saveField(input: Edit, basis?: string) {
    if (!("events" in input) && (input.prop==="value" || input.prop==="playback") && live.events && !input.resolve) {
      const node = live.nodes?.get(input.componentId);
      if (node?.props.onChange && live.input)
        return live.input(input.componentId,input.value,()=>change(input,basis));
    }
    return change(input,basis);
  }
  return { surface:view, events:live.events, failure:live.error || failure, pending, ready, subscription, refresh,
    change:saveField, send, ask, navigate };
}
