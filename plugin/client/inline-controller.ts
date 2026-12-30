import { useRpc } from "@getpaseo/plugin/client";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { z } from "zod";
import { submissionMessage } from "../shared/choices";
import { inlineProjectRpc, promoteRpc } from "../shared/inline";
import { reconcileSelections, type Picks } from "./batch-state";
import { useAnswerProjection } from "./answer";
import { answerNodes, type RenderNode } from "../shared/answer-tree";
import { readTarget } from "../shared/model-path";
import { itemEdit } from "../shared/records";
import type { AnswerPlan, AnswerState } from "../shared/answer";
import type { AnswerHistory } from "../shared/answer-history";
import type { Backend } from "../shared/program";
import { getRpc, type Json } from "../shared/surface";
import type { Colors } from "./design";
import { editingBasis, rememberView, useDirtyFields, useEditQueue } from "./edit-state";
import type { Destination, useFormDelivery } from "./form-delivery";
import { errorText, operationId, shareRender } from "./requests";
import type { Context, AnswerSurface } from "./surface-context";

export type InlineProgram = {
  source: string;
  streaming?: boolean;
  provisional?: boolean;
  draft?: DraftSlot;
  protocol?: Backend;
  colors: Colors;
  hostId?: string;
  agentId?: string;
  workspaceId?: string;
  delivery?: ReturnType<typeof useFormDelivery>;
};

// Cards hydrate their own history from the plan. Do not retain the legacy
// component tree or a second copy of plan.initial after checking diagnostics.
const previews = new Map<string, AnswerPlan>();
const projecting = new Map<string, Promise<z.infer<typeof inlineProjectRpc.output>>>();
const STREAM_THROTTLE_MS = 200;

// Paseo 0.20 rebuilds the timeline when switching between phone and desktop
// layouts. It retains the row's Date object, not the component or item object.
// A weak key lets discarded rows go and never equates two dates by milliseconds.
type Draft = {
  history?: AnswerHistory;
  plan?: AnswerPlan;
  undo?: { id: string; basis: string; before: AnswerState; after: AnswerState };
  inputs: Map<string, Json>;
  picks?: Picks;
  transfer?: { key: string; operationId: string; surfaceId?: string };
  view: NonNullable<Context["inlineView"]>;
};
type DraftSlot = { current?: Draft };
const drafts = new WeakMap<Date, Map<string, DraftSlot>>();

// Keep the mounted program stable while trailing prose advances the row timestamp.
export function useInlineDraft(timestamp?: Date, key?: string) {
  const [draft] = useState<DraftSlot | undefined>(() =>
    timestamp && key ? drafts.get(timestamp)?.get(key) ?? {} : undefined);
  useEffect(() => {
    if (!timestamp || !key || !draft) return;
    let cards = drafts.get(timestamp);
    if (!cards) drafts.set(timestamp, cards = new Map());
    cards.set(key, draft);
  }, [timestamp, key, draft]);
  return draft;
}

export function useInlineSurface({ source, draft, protocol = "openui", hostId, agentId, workspaceId, delivery, colors, streaming, provisional }: InlineProgram, ko: boolean) {
  const preview = !delivery;
  const { dirtyFields, setDirty } = useDirtyFields();
  const enqueue = useEditQueue();
  const project = useRpc(inlineProjectRpc);
  const promote = useRpc(promoteRpc);
  const getSurface = useRpc(getRpc);
  const [initial] = useState(() => draft?.current);
  const picks = useRef(initial?.picks);
  const transfer = useRef<Draft["transfer"]>(initial?.transfer);
  const [view] = useState<Draft["view"]>(() => initial?.view ?? { tables: new Map() });
  const cacheKey = protocol + ":" + source;
  const [plan, setPlan] = useState(() => streaming ? undefined : (initial?.plan ?? previews.get(cacheKey)));
  const [undo, setUndo] = useState<Draft["undo"]>(initial?.undo);
  const live = useAnswerProjection(plan, !streaming && initial?.plan === plan ? initial?.history : undefined, undefined, undefined, Boolean(streaming));
  const activeHistory = useRef(live.history);
  useLayoutEffect(() => { activeHistory.current = live.history; }, [live.history]);
  const [inputs, setInputs] = useState<Draft["inputs"]>(() => initial?.inputs ?? new Map());
  const [loadError, setLoadError] = useState<{message: string; transport: boolean}>();
  const [failure, setFailure] = useState<string>();
  const [message, setMessage] = useState<string>();
  const [retry, setRetry] = useState(0);
  const [pending, setPending] = useState(false);
  const busy = useRef(pending);
  const streamingRef = useRef(false);
  const projectedKey = useRef<string | undefined>(undefined);
  const lastStreamAt = useRef(0);
  const inFlight = useRef(false);
  const pendingPreview = useRef<(() => void) | undefined>(undefined);

  useLayoutEffect(() => {
    streamingRef.current = Boolean(streaming);
    return () => { streamingRef.current = false; };
  }, [streaming]);

  useLayoutEffect(() => {
    if (!draft || streaming) return;
    draft.current = {
      history: live.history, plan,
      inputs, picks: picks.current, transfer: transfer.current, view, undo,
    };
  }, [draft, streaming, plan, inputs, pending, view, undo, live.history]);

  useEffect(() => {
    if (streaming || plan) return;
    let active = true;
    setLoadError(undefined);
    const key = JSON.stringify([hostId,agentId,!!provisional])+cacheKey;
    const request = () => shareRender(projecting,key,()=>project({source,protocol}));
    async function load() {
      let result;
      try {
        result = await request();
      } catch {
        if (!active || provisional) return;
        try { result = await request(); }
        catch (error) {
          if (active) setLoadError({message: errorText(error), transport: true});
          return;
        }
      }
      if (!active) return;
      if ("sourceError" in result) {
        if (!provisional) setLoadError({message: result.sourceError, transport: false});
        return;
      }
      if (result.components.some(node => node.type === "RenderError")) {
        if (provisional) return;
      } else rememberView(previews, cacheKey, result.plan);
      setPlan(result.plan);
    }
    void load();
    return () => { active = false; };
  }, [project, source, protocol, cacheKey, retry, plan, streaming, provisional, hostId, agentId]);

  useEffect(() => {
    if (!streaming || !source || projectedKey.current === cacheKey) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    function runPreview() {
      if (!streamingRef.current || projectedKey.current === cacheKey) return;
      projectedKey.current = cacheKey;
      lastStreamAt.current = Date.now();
      inFlight.current = true;
      void project({ source, protocol }).then(result => {
        if (streamingRef.current && !("sourceError" in result) && !result.components.some(node => node.type === "RenderError")) setPlan(result.plan);
      }, () => {
        // Streaming partial compile failures keep the last valid preview silently.
      }).finally(() => {
        inFlight.current = false;
        const next = pendingPreview.current;
        pendingPreview.current = undefined;
        next?.();
      });
    }
    function schedule() {
      const delay = STREAM_THROTTLE_MS - (Date.now() - lastStreamAt.current);
      if (delay > 0 && lastStreamAt.current) timer = setTimeout(runPreview, delay);
      else runPreview();
    }
    if (inFlight.current) pendingPreview.current = schedule;
    else schedule();
    return () => {
      pendingPreview.current = undefined;
      clearTimeout(timer);
    };
  }, [project, source, protocol, cacheKey, streaming]);

  async function run(work: () => Promise<void> | void) {
    if (streaming || busy.current) return false;
    busy.current = true;
    setFailure(undefined);
    try {
      // Local history edits finish synchronously. Only disable the whole card
      // when delivery or a pane copy actually has an outstanding request.
      const request = work();
      if (request) {
        setPending(true);
        await request;
      }
      return true;
    }
    catch (error) { setFailure(errorText(error)); return false; }
    finally { busy.current = false; setPending(false); }
  }
  const sceneBlocked = !!view.scenes?.size || [...live.nodes?.values() ?? []].some(c => c.preview && c.props.actions && dirtyFields.has(c.id));
  const blocked = sceneBlocked || dirtyFields.size > 0 || inputs.size > 0;
  function copyToPane(open: (id: string, created: boolean) => void) {
    if (!agentId || !workspaceId || preview || blocked || busy.current) return;
    return enqueue(() => run(async () => {
      // An earlier queued edit may already have replaced the questions before
      // React publishes the corresponding selection state.
      const history = activeHistory.current!;
      const dataModel = history.current.state;
      const selected = picks.current ? reconcileSelections(answerNodes(history.view), picks.current).selections : {};
      const key = JSON.stringify([dataModel, selected]);
      if (transfer.current?.key !== key) transfer.current = { key, operationId: operationId() };
      const copy=(operationId:string)=>promote({agentId,operationId,source,dataModel,
        ...(Object.keys(selected).length ? {selections:selected} : {})});
      let request=transfer.current;
      // With no reply, replay the same operation. Both replay and lookup can
      // confirm deletion; a transport failure never authorizes another copy.
      let result=request.surfaceId
        ? await getSurface({agentId,surfaceId:request.surfaceId})
        : await copy(request.operationId);
      if(result.ok && result.surface?.deleted){
        request=transfer.current={key,operationId:operationId()};
        result=await copy(request.operationId);
      }
      if (!result.ok || !result.surface || result.surface.deleted) throw Error(result.error ?? (ko ? "패널을 만들 수 없습니다." : "Could not create pane."));
      const created=!request.surfaceId;
      request.surfaceId = result.surface.surfaceId;
      open(request.surfaceId,created);
    }));
  }
  function deliver(destination: Destination, prepare: () => string) {
    return run(async () => {
      const text = prepare();
      if (delivery) setFailure(await delivery.deliver(text, destination));
      else setMessage(text);
    });
  }
  const ask: Context["ask"] = (question, destination) => deliver(destination, () => question);
  const change: Context["change"] = (edit, basis) => enqueue(() => run(() => {
    const history = activeHistory.current!;
    const nodes = answerNodes(history.view);
    const id = edit.componentId, target = nodes.get(id);
    if (!target?.binding || !target.editable?.includes(edit.prop) || target.props.disabled)
      throw Error("Property is not writable");
    if (("events" in edit && !basis) || (basis && basis !== editingBasis(target, [...nodes.values()])))
      throw Error(ko ? "배치가 바뀌었습니다. 변경 내용을 다시 확인하세요." : "The placement changed. Review it before applying.");
    const before = history.current.state;
    const actions = target.props;
    let patch: AnswerState;
    if ("events" in edit) {
      if (typeof actions.onEvent !== "function" || !edit.events.length || edit.events.length > 64)
        throw Error("Invalid scene action");
      // A staged gesture batch is a single, atomic history intervention.
      patch = {};
      let state = target.props.values;
      for (const event of edit.events) {
        patch = actions.onEvent(event, state);
        state = readTarget(patch, target.binding);
      }
    } else {
      if (typeof actions.onChange !== "function") throw Error("Property is not writable");
      patch = actions.onChange(itemEdit(target, edit).value);
    }
    live.commit!(patch);
    const after = history.current.state;
    const next = answerNodes(history.view);
    setUndo("events" in edit ? { id, before, after, basis: editingBasis(next.get(id), [...next.values()])! } : undefined);
    setMessage(undefined);
  }));

  // Only invalid, unfinished inputs live outside the last accepted state.
  const surface = useMemo<AnswerSurface | undefined>(() => {
    if (!live.root) return;
    function draftNode(node: RenderNode): RenderNode {
      const prop = node.editable?.[0];
      const props = prop && node.binding && inputs.has(node.binding)
        ? { ...node.props, [prop]: inputs.get(node.binding)! } : node.props;
      if (node.tag === "drawing" || node.tag === "text") return node;
      return { ...node, props, children: node.children.map(child => typeof child === "string" ? child : draftNode(child)) };
    }
    return {
      agentId: agentId ?? "gallery-preview", surfaceId: "inline-response", title: "Interactive response",
      revision: 1, presentation: "inline", deleted: false, conflicts: [], updatedAt: "",
      root: inputs.size ? draftNode(live.root) : live.root, selections: initial?.picks?.selections,
    };
  }, [inputs, live.root, agentId, initial]);

  const editor = useMemo<Omit<Context, "submit">>(() => ({
    colors, pending, preview, inlineView: draft ? view : undefined,
    fitsSceneEdit(edit) {
      // Keep staged work within the same wire budget as a pane copy.
      const body = JSON.stringify({ source, dataModel: activeHistory.current!.current.state, edit });
      return encodeURIComponent(body).replace(/%../g, "_").length <= 61440;
    },
    sceneUndo: undo && undo.after === live.history?.current.state ? {
      id: undo.id, basis: undo.basis,
      restore: () => enqueue(() => run(() => {
        // Identity also catches an intervening edit that later returned to the same values.
        if (activeHistory.current?.current.state !== undo.after)
          throw Error(ko ? "내용이 바뀌어 되돌릴 수 없습니다." : "The content changed. Cannot undo this edit.");
        live.commit!(undo.before);
        setUndo(undefined);
        setMessage(undefined);
      })),
    } : undefined,
    dirty: setDirty, anchor: () => { }, ask, change,
    syncSelections(next) {
      if (streaming) return;
      picks.current = next;
      if (draft?.current) draft.current.picks = next;
    },
    input(component, value, valid) {
      const { id, binding } = component;
      if (streaming || !binding) return;
      setInputs(previous => {
        if (!valid) return new Map(previous).set(binding, value);
        if (!previous.has(binding)) return previous;
        const next = new Map(previous);
        next.delete(binding);
        return next;
      });
      if (valid) {
        live.input?.(id, value);
        setUndo(undefined);
      }
      setMessage(undefined);
      setFailure(undefined);
    },
  }), [colors, pending, preview, draft, view, undo, setDirty, enqueue, streaming, source, delivery, ko, live.root]);
  const context: Context = {
    ...editor, hostId, streaming: !!streaming, dirtyIds: dirtyFields, events: live.events,
    submit(id, selection, destination) {
      if (!surface) return Promise.resolve(false);
      return deliver(destination, () => submissionMessage([...answerNodes(surface.root).values()], id, selection));
    },
  };
  return { surface, context, blocked, sceneBlocked, copyToPane, loadError, retry: () => setRetry(n => n + 1), failure: live.error || failure, message };
}
