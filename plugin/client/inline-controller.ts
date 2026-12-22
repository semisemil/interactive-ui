import { useRpc } from "@getpaseo/plugin/client";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { z } from "zod";
import { submissionMessage } from "../shared/choices";
import { checkEnabled, type UsageComponent } from "../shared/component-usage";
import { inlineProjectRpc, promoteRpc, type PromoteInput } from "../shared/inline";
import { writeTarget } from "../shared/model-path";
import type { Backend } from "../shared/program";
import type { Json, SurfaceView } from "../shared/surface";
import type { Colors } from "./design";
import { editingBasis, rememberView, useDirtyFields, useEditQueue } from "./edit-state";
import type { Destination, useFormDelivery } from "./form-delivery";
import { errorText, operationId } from "./requests";
import type { Context } from "./surface-context";

export type InlineProgram = {
  source: string;
  disabled?:readonly UsageComponent[];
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
  undo?: { id: string; basis: string; before: Projection["dataModel"]; after: Projection };
  inputs: Map<string, { value: Json; valid: boolean }>;
  selections: NonNullable<PromoteInput["selections"]>;
  transfer?: { key: string; operationId: string; surfaceId?: string };
  view: NonNullable<Context["inlineView"]>;
};
type DraftSlot = { current?: Draft; saving?:Promise<boolean> };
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

export function useInlineSurface({ source, draft, protocol = "openui", agentId, workspaceId, delivery, colors, streaming, disabled }: InlineProgram, ko: boolean) {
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
  const [undo, setUndo] = useState<Draft["undo"]>(initial?.undo);
  const current = useRef(value);
  const [inputs, setInputs] = useState<Draft["inputs"]>(() => initial?.inputs ?? new Map());
  const [loadError, setLoadError] = useState<string>();
  const [failure, setFailure] = useState<string>();
  const [message, setMessage] = useState<string>();
  const [retry, setRetry] = useState(0);
  const [pending, setPending] = useState(() => !!draft?.saving);
  const busy = useRef(pending);

  useLayoutEffect(() => {
    if (!draft) return;
    draft.current = {
      value: !pending && value === previews.get(cacheKey) ? undefined : value,
      inputs, selections: selections.current, transfer: transfer.current, view, undo,
    };
  }, [draft, cacheKey, value, inputs, pending, view, undo]);

  // A timeline remount gets a fresh queue, but must wait for this row's
  // prior owner to finish the outstanding Scene edit before accepting input.
  useLayoutEffect(() => {
    if (!draft?.saving) return;
    let active=true;
    void draft.saving.then(() => {
      if (!active) return;
      const saved=draft.current;
      if (saved?.value) {
        current.current=saved.value;
        setValue(saved.value);
        setUndo(saved.undo);
      }
      busy.current=false;
      setPending(false);
    });
    return () => {active=false;};
  }, [draft]);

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
    if (!value || !inputs.size || pending) return;
    // Playback bindings generated for compact players are private. Pane copies
    // still include them. A native document may share an explicit binding.
    const changes = [...inputs].filter(([key, entry])=>entry.valid &&
      (source.trimStart().startsWith("[") || !value.components.some(c=>c.type==="Play" && c.binding===key)));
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
          setInputs(previous => {
            const remaining = new Map(previous);
            for (const [key, entry] of changes) if (remaining.get(key) === entry) remaining.delete(key);
            return remaining;
          });
          if (disabled) checkEnabled(next.components,disabled);
          current.current = next;
          setUndo(undefined);
          setValue(next);
          return true;
        } catch (error) {
          if (active) setFailure(errorText(error));
          return false;
        }
      });
    }, 300);
    return () => { active = false; clearTimeout(timer); };
  }, [value, inputs, source, protocol, pending, disabled]);

  async function run(work: () => Promise<void>) {
    if (streaming || busy.current) return false;
    busy.current = true; setPending(true); setFailure(undefined);
    try { await work(); return true; }
    catch (error) { setFailure(errorText(error)); return false; }
    finally { busy.current = false; setPending(false); }
  }
  const sceneBlocked = !!view.scenes?.size || !!value?.components.some(c => c.type === "Scene" && c.props.rules && dirtyFields.has(c.id));
  const blocked = sceneBlocked || dirtyFields.size > 0 || [...inputs.values()].some(entry => !entry.valid);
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
  const change: Context["change"] = (edit,basis) => {
    const saving=enqueue(() => run(async () => {
      const target = current.current!;
      if (("events" in edit && !basis) || (basis && basis !== editingBasis(target.components.find(c => c.id === edit.componentId),target.components)))
        throw Error(ko ? "배치가 바뀌었습니다. 변경 내용을 다시 확인하세요." : "The placement changed. Review it before applying.");
      const next = await project({ source, protocol, dataModel: target.dataModel, edit });
      if (disabled) checkEnabled(next.components,disabled);
      if (current.current !== target) throw Error("The content changed. Review it before applying.");
      if (JSON.stringify(target.dataModel) === JSON.stringify(next.dataModel)) return;
      const id = edit.componentId;
      const undo="events" in edit ? {
        id, basis: editingBasis(next.components.find(c => c.id === id), next.components)!,
        before: target.dataModel, after: next,
      } : undefined;
      if (draft?.current && undo) Object.assign(draft.current,{value:next,undo});
      setUndo(undo);
      current.current = next; setValue(next); setMessage(undefined);
    }));
    if (draft && "events" in edit) {
      draft.saving=saving;
      void saving.then(()=>{if(draft.saving===saving)delete draft.saving;});
    }
    return saving;
  };

  // Reuse an overlay while both the declaration and the staged value are
  // unchanged. Multiple controls can share a binding, including hidden tabs.
  const overlays = useMemo(() => new WeakMap<object, { value: Json; component: Projection["components"][number] }>(), [value]);
  const components = useMemo(() => !inputs.size ? value?.components : value?.components.map(component => {
    const input = component.binding && inputs.get(component.binding);
    const prop = component.editable?.[0];
    if (!input || (prop !== "value" && prop !== "answers" && prop !== "playback")) return component;
    const prior = overlays.get(component);
    if (prior && Object.is(prior.value,input.value)) return prior.component;
    const next = { ...component, props: { ...component.props, [prop]: input.value } };
    overlays.set(component,{ value:input.value, component:next });
    return next;
  }), [value, inputs, overlays]);
  const surface = useMemo<SurfaceView | undefined>(() => components ? {
    agentId: agentId ?? "gallery-preview", surfaceId: "inline-response", title: "Interactive response",
    revision: 1, presentation: "inline", deleted: false, conflicts: [], updatedAt: "", components,
    selections: initial?.selections,
  } : undefined, [components, agentId, initial]);

  // Keep the editor callbacks independent of keystrokes and playback ticks.
  // Submission below intentionally captures the exact visible answers.
  const editor = useMemo<Omit<Context,"submit">>(() => ({
    colors, pending, preview, inlineView: draft ? view : undefined, declarations:value?.components,
    fitsSceneEdit(edit) {
      // Count the same UTF-8 envelope as inline.project, including all staged events.
      const body = JSON.stringify({ source, dataModel: current.current!.dataModel, edit });
      return encodeURIComponent(body).replace(/%../g, "_").length <= 61440;
    },
    sceneUndo: undo && undo.after === value ? {
      id: undo.id, basis: undo.basis,
      restore: () => enqueue(() => run(async () => {
        // Identity also catches an intervening edit that later returned to the same values.
        const acknowledged = current.current;
        if (acknowledged !== undo.after || undo.basis !== editingBasis(acknowledged.components.find(c => c.id === undo.id), acknowledged.components))
          throw Error(ko ? "내용이 바뀌어 되돌릴 수 없습니다." : "The content changed. Cannot undo this edit.");
        const next = await project({ source, protocol, dataModel: undo.before });
        if (disabled) checkEnabled(next.components,disabled);
        if (current.current !== acknowledged) throw Error("The content changed. Cannot undo this edit.");
        current.current = next; setValue(next); setUndo(undefined); setMessage(undefined);
      })),
    } : undefined,
    dirty: setDirty, anchor: () => { }, ask, change,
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
  }), [colors,pending,preview,draft,view,value,undo,setDirty,enqueue,streaming,source,protocol,project,delivery,ko,disabled]);
  const context: Context = {
    ...editor, dirtyIds:dirtyFields,
    submit(id, selection, destination) {
      if (!surface) return Promise.resolve(false);
      return deliver(destination, () => submissionMessage(surface.components, id, selection));
    },
  };
  return { surface, context, blocked, sceneBlocked, copyToPane, loadError, retry: () => setRetry(n => n + 1), failure, message };
}
