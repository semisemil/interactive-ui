import { answerNodes } from "../shared/answer-tree";
import { useAnswerProjection } from "./answer";
import { hydrateAnswer, type AnswerState } from "../shared/answer";
import { useRpc, useSubscription } from "@getpaseo/plugin/client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { editRpc, getRpc, submitRpc, watchRpc, type EditInput, type Json, type Submission, type SurfaceView } from "../shared/surface";
import { recordIndex } from "../shared/records";
import { record } from "./component-values";
import { errorText, operationId } from "./requests";
import type { Edit } from "./surface-context";
import { prepareSubmission } from "../shared/choices";
import { useFormDelivery, type Destination } from "./form-delivery";
import { editingBasis, rememberView, usePaneEditQueue, type PaneSnapshot } from "./edit-state";

function fields(surface:PaneSnapshot) {
  if (!surface.plan) return [];
  const program=hydrateAnswer(surface.plan);
  return [...answerNodes(program.render(program.initial,1)).values()];
}

function readField(surface: PaneSnapshot, edit: Edit): Json | undefined {
  const component=fields(surface).find(item => item.id === edit.componentId);
  const value=component?.props[edit.prop];
  // Equal empty answers do not identify a question. Include the complete
  // definition (also scalar choices) and the path the user actually saw.
  if (component?.tag === "inputform")
    return [component.tag,component.binding ?? null,component.editable ?? [],component.props];
  if ("events" in edit || !edit.itemId) return value;
  if (!Array.isArray(value)) return undefined;
  if(component?.props.columns?.headers && edit.field && component.binding && component.editable?.includes(edit.prop)){
    const row=value.find(row=>Array.isArray(row)&&row[0]===edit.itemId);
    const index=recordIndex(component.props.columns,edit.field);
    return Array.isArray(row)&&index>0 ? [component.tag,component.binding,index,row[index]] : undefined;
  }
  const item = value.map(record).find(row => row.id === edit.itemId);
  // Reordering or editing a sibling field is safe; a different binding,
  // missing row or revoked editor is not the same cell.
  return component?.binding && component.editable?.includes(edit.prop) && item && edit.field && Object.hasOwn(item,edit.field)
    ? [component.tag,component.binding,item[edit.field]] : undefined;
}

type OptimisticEdit = { restore: () => void; lostAt?: number };
const recentSurfaces = new Map<string, PaneSnapshot>();
export function useSurface(hostId: string, agentId: string, surfaceId: string, minimumRevision = 0, reference = false) {
  const enqueue = usePaneEditQueue(run);
  const delivery = useFormDelivery(agentId);
  const key = JSON.stringify([hostId, agentId, surfaceId]);
  const [surface, setSurface] = useState(() => {
    const cached = recentSurfaces.get(key);
    return cached && cached.revision >= minimumRevision ? cached : undefined;
  });
  const get = useRpc(getRpc);
  const edit = useRpc(editRpc);
  const submit = useRpc(submitRpc);
  const [ready, setReady] = useState(false);
  const [failure, setFailure] = useState<string>();
  const [pending, setPending] = useState(false);
  const current = useRef(surface);
  const optimistic = useRef<OptimisticEdit | undefined>(undefined);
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
      const {components,...snapshot}=value;
      current.current = snapshot;
      rememberView(recentSurfaces, key, snapshot);
      setSurface(snapshot);
    }
  }, [agentId, surfaceId, key]);

  const refresh = useCallback(async () => {
    const edit = optimistic.current;
    try {
      const result = await get({ agentId, surfaceId });
      if (result.ok && result.surface) {
        if (!mounted.current || edit !== optimistic.current || result.surface.revision < (current.current?.revision ?? 0)) return;
        accept(result.surface);
        // A lost reply is not a rejection. Only an authoritative read at the
        // original revision proves that this edit has not been applied.
        if (edit?.lostAt !== undefined) {
          if (edit.lostAt === result.surface.revision) edit.restore();
          optimistic.current = undefined;
        }
        setFailure(undefined);
      }
      else if (!current.current) setFailure(result.error ?? "Work surface not found");
    } catch (error) { if (mounted.current) setFailure(errorText(error)); }
  }, [get, agentId, surfaceId, accept]);

  // The watch subscription supplies the authoritative initial snapshot; no duplicate get.
  const subscription = useSubscription(watchRpc, { agentId, surfaceId }, event => {
    accept(event.surface);
  });

  async function run(action: (latest: PaneSnapshot) => Promise<void>): Promise<boolean> {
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

  function change(input: Edit | {patch: AnswerState}, basis?: string, restore?: () => void) {
    // A watch may have advanced the ref before this rendered handler runs.
    const origin = surface;
    if (!origin) {
      restore?.();
      return Promise.resolve(false);
    }
    // Clear on intent, not on dequeue: a later successful edit must not hide a prior failure.
    setFailure(undefined);
    const intent: OptimisticEdit | undefined = restore ? { restore } : undefined;
    if (intent) optimistic.current = intent;
    return enqueue(origin.revision, async (base, continuous) => {
      const matches = (view: PaneSnapshot) => {
        const items=fields(view);
        return "componentId" in input && basis === editingBasis(items.find(c => c.id === input.componentId),items);
      };
      if (base.deleted || ("events" in input && !basis) || (basis && !matches(base)))
        throw Error("The placement changed. Review it before applying.");
      const canRebase = (view: PaneSnapshot) => {
        if ("patch" in input || ("resolve" in input && input.resolve)) return false;
        if (basis) return matches(view);
        const before = readField(origin, input);
        return before !== undefined && JSON.stringify(before) === JSON.stringify(readField(view, input));
      };
      if (!continuous && !canRebase(base)) throw Error("Revision conflict");
      const retry = uncertain.get(input);
      async function save(expectedRevision: number, rebased: boolean) {
        // Keep the envelope with the draft if both responses are lost. A manual
        // retry must not create another operation or permit a second rebase.
        const request = uncertain.get(input)?.request ?? { ...input, agentId, surfaceId, operationId: operationId(), expectedRevision };
        let result;
        try { result = await edit(request); }
        catch {
          if ("events" in input) uncertain.set(input, { request, rebased });
          try { result = await edit(request); }
          catch (error) {
            if (intent) intent.lostAt = expectedRevision;
            throw error;
          }
        }
        uncertain.delete(input);
        accept(result.surface);
        return result;
      }
      const revision = retry?.request.expectedRevision ?? base.revision;
      let result = await save(revision, !!retry?.rebased);
      const ack = result.ok && revision === base.revision ? result.surface?.revision : undefined;
      if (!result.ok && !retry?.rebased && /revision conflict/i.test(result.error ?? "")) {
        if (!result.surface) accept((await get({ agentId, surfaceId })).surface);
        // The subscription can be newer still. Only rebase once, after a definite conflict.
        const latest = current.current;
        if (latest && !latest.deleted && latest.revision > revision && canRebase(latest))
          result = await save(latest.revision, true);
      }
      if (!result.ok) throw Error(result.error ?? "Could not save. Check current values and retry.");
      return ack;
    }).then(ok => {
      // Never rewind an edit made while this request was queued or in flight.
      if (intent && optimistic.current === intent && intent.lostAt === undefined) {
        optimistic.current = undefined;
        if (!ok && mounted.current) intent.restore();
      }
      return ok;
    });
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

  // A timeline link watches the title and deletion state, but must not run
  // a second copy of the pane's script or start its own playback clock.
  const live = useAnswerProjection(reference || surface?.deleted ? undefined : surface?.plan, undefined,
    (patch,restore)=>change({patch}, undefined, restore),
    (componentId,value,restore)=>change({componentId,prop:"playback",value}, undefined, restore));
  const view = useMemo(() => surface && {...surface,root:live.root}, [surface, live.root]);
  function saveField(input: Edit, basis?: string) {
    if (!("events" in input) && (input.prop==="value" || input.prop==="playback" || input.prop==="current") && live.events && !input.resolve) {
      const node = live.nodes?.get(input.componentId);
      if (node?.props.onChange && live.input)
        return live.input(input.componentId,input.value,(_,restore)=>change(input,basis,restore));
    }
    return change(input,basis);
  }
  return { surface:view, events:live.events, failure:live.error || failure, pending, ready, subscription, refresh,
    change:saveField, send, ask };
}
