import { useRpc } from "@getpaseo/plugin/client";
import { useEffect, useMemo, useRef, useState } from "react";
import type { z } from "zod";
import { submissionMessage } from "../shared/choices";
import { inlineProjectRpc, promoteRpc, type PromoteInput } from "../shared/inline";
import { writeTarget } from "../shared/model-path";
import type { Backend } from "../shared/program";
import type { Json, SurfaceView } from "../shared/surface";
import type { Colors } from "./design";
import { rememberView, useDirtyFields, useEditQueue } from "./edit-state";
import type { Destination, useFormDelivery } from "./form-delivery";
import { errorText, operationId } from "./requests";
import type { Context } from "./surface-context";

export type InlineProgram = {
  source: string;
  streaming?: boolean;
  draft?: DraftSlot;
  protocol?: Backend;
  colors: Colors;
  agentId?: string;
  workspaceId?: string;
  delivery?: ReturnType<typeof useFormDelivery>;
};

type Projection = z.infer<typeof inlineProjectRpc.output>;

// Only the initial projection is shareable across replies.
const previews = new Map<string, Projection>();

// Paseo 0.20 rebuilds the timeline when switching between phone and desktop
// layouts. It retains the row's Date object, not the component or item object.
// A weak key lets discarded rows go and never equates two dates by milliseconds.
type Draft = {
  value?: Projection;
  inputs: Map<string, { value: Json; valid: boolean }>;
  selections: NonNullable<PromoteInput["selections"]>;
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

export function useInlineSurface({ source, draft, protocol = "openui", agentId, workspaceId, delivery, colors, streaming }: InlineProgram, ko: boolean) {
  const preview = !delivery;
  const { dirtyFields, setDirty } = useDirtyFields();
  const enqueue = useEditQueue();
  const project = useRpc(inlineProjectRpc);
  const promote = useRpc(promoteRpc);
  const [initial] = useState(() => draft?.current);
  const selections = useRef<Draft["selections"]>(initial?.selections ?? Object.create(null));
  const transfer = useRef<Draft["transfer"]>(initial?.transfer);
  const [view] = useState<Draft["view"]>(() => initial?.view ?? {tables:new Map()});
  const cacheKey = protocol + ":" + source;
  const [value, setValue] = useState<Projection | undefined>(() => initial?.value ?? previews.get(cacheKey));
  const current = useRef(value);
  const [inputs, setInputs] = useState<Draft["inputs"]>(() => initial?.inputs ?? new Map());
  const [loadError, setLoadError] = useState<string>();
  const [failure, setFailure] = useState<string>();
  const [message, setMessage] = useState<string>();
  const [retry, setRetry] = useState(0);
  const [pending, setPending] = useState(false);
  const busy = useRef(false);

  useEffect(() => {
    if (!draft) return;
    draft.current = {
      value: value === previews.get(cacheKey) ? undefined : value,
      inputs, selections: selections.current, transfer: transfer.current, view,
    };
  }, [draft, cacheKey, value, inputs, pending, view]);

  useEffect(() => {
    if (current.current) return;
    let active = true;
    setLoadError(undefined);
    void project({ source, protocol }).then(result => {
      if (!active) return;
      rememberView(previews, cacheKey, result);
      current.current = result;
      setValue(result);
    }, error => { if (active) setLoadError(errorText(error)); });
    return () => { active = false; };
  }, [project, source, protocol, cacheKey, retry]);

  // Only derived content (for example a linked DataView) needs a round trip.
  // A late projection must not replace newer typing or an unrelated edit.
  useEffect(() => {
    if (!value || !inputs.size) return;
    const changes = [...inputs].filter(([, entry]) => entry.valid);
    if (!changes.length) return;
    const dataModel = { ...value.dataModel };
    for (const [binding, entry] of changes) writeTarget(dataModel, binding, entry.value);
    let active = true;
    const timer = setTimeout(() => {
      void enqueue(async () => {
        if (!active || current.current !== value) return false;
        try {
          const next = await project({ source, protocol, dataModel });
          if (!active || current.current !== value) return false;
          current.current = next;
          setValue(next);
          setInputs(previous => {
            const remaining = new Map(previous);
            for (const [key, entry] of changes) if (remaining.get(key) === entry) remaining.delete(key);
            return remaining;
          });
          return true;
        } catch (error) {
          if (active) setFailure(errorText(error));
          return false;
        }
      });
    }, 300);
    return () => { active = false; clearTimeout(timer); };
  }, [value, inputs, source, protocol]);

  async function run(work: () => Promise<void>) {
    if (streaming || busy.current) return false;
    busy.current = true; setPending(true); setFailure(undefined);
    try { await work(); return true; }
    catch (error) { setFailure(errorText(error)); return false; }
    finally { busy.current = false; setPending(false); }
  }
  const blocked = dirtyFields.size > 0 || [...inputs.values()].some(entry => !entry.valid);
  function copyToPane(open: (id: string) => void) {
    if (!agentId || !workspaceId || preview || blocked || busy.current) return;
    const selected = { ...selections.current };
    void enqueue(() => run(async () => {
      // Queue behind checklist edits, but include typing that has not reached the debounce timer.
      const dataModel = { ...current.current!.dataModel };
      for (const [binding, entry] of inputs) writeTarget(dataModel, binding, entry.value);
      const key = JSON.stringify([dataModel, selected]);
      if (transfer.current?.key !== key) transfer.current = { key, operationId: operationId() };
      const request = transfer.current;
      if (!request.surfaceId) {
        const result = await promote({ agentId, operationId: request.operationId, source, dataModel, ...(Object.keys(selected).length ? { selections: selected } : {}) });
        if (!result.ok || !result.surface || result.surface.deleted) throw Error(result.error ?? (ko ? "패널을 만들 수 없습니다." : "Could not create pane."));
        request.surfaceId = result.surface.surfaceId;
      }
      open(request.surfaceId);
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
  const change: Context["change"] = edit => enqueue(() => run(async () => {
    const target = current.current!;
    const next = await project({ source, protocol, dataModel: target.dataModel, edit });
    if (JSON.stringify(target.dataModel) === JSON.stringify(next.dataModel)) return;
    current.current = next; setValue(next); setMessage(undefined);
  }));

  const components = useMemo(() => !inputs.size ? value?.components : value?.components.map(component => {
    const input = component.binding && inputs.get(component.binding);
    const prop = component.editable?.[0];
    if (!input || (prop !== "value" && prop !== "answers")) return component;
    return { ...component, props: { ...component.props, [prop]: input.value } };
  }), [value, inputs]);
  const surface = useMemo<SurfaceView | undefined>(() => components ? {
    agentId: agentId ?? "gallery-preview", surfaceId: "inline-response", title: "Interactive response",
    revision: 1, presentation: "inline", deleted: false, conflicts: [], updatedAt: "", components,
    selections: initial?.selections,
  } : undefined, [components, agentId, initial]);

  const context: Context = {
    colors, pending, preview, inlineView: draft ? view : undefined,
    dirty: setDirty, dirtyIds: dirtyFields, anchor: () => { }, ask, change,
    select(id, choice) {
      if (streaming) return;
      selections.current[id] = { ...selections.current[id], ...choice };
    },
    input(binding, value, valid) {
      if (streaming) return;
      setInputs(previous => new Map(previous).set(binding, { value, valid }));
      setMessage(undefined);
      setFailure(undefined);
    },
    submit(id, selection, destination) {
      if (!surface) return Promise.resolve(false);
      return deliver(destination, () => submissionMessage(surface.components, id, selection));
    },
  };
  return { surface, context, blocked, copyToPane, loadError, retry: () => setRetry(n => n + 1), failure, message };
}
