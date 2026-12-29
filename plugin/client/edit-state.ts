import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { type RenderNode, childrenOf } from "../shared/answer-tree";
import type { SurfaceView } from "../shared/surface";

// A memoized control can outlive the projection that supplied its callbacks.
// Never dispatch into a speculative render that React has not committed.
export function useCommitted<T>(value:T) {
  const latest=useRef(value);
  useLayoutEffect(()=>{latest.current=value;},[value]);
  return latest;
}

// A queued placement is valid only for the same objects, binding and scale.
// A window may have lifted the title into its caption.
export function editingBasis(component: RenderNode | undefined, components?: readonly RenderNode[]) {
  if (!component) return;
  const {title, ...props} = component.props;
  const views=component.preview ? childrenOf(component).map(child=>components?.find(c=>c.id===child.id)??child) : undefined;
  const basis:unknown[] = [component.tag, component.binding, component.editable, props, views];
  if (component.sceneInputs && components) {
    for (const id of component.sceneInputs) {
      const input=components.find(c=>c.id===id);
      basis.push([id,input?.tag,input?.binding,input?.props.value]);
    }
  }
  return JSON.stringify(basis);
}

export function useDirtyFields() {
  const [dirtyFields, setDirtyFields] = useState<ReadonlySet<string>>(new Set());
  const setDirty = useCallback((id: string, value: boolean) => {
    setDirtyFields(previous => {
      if (previous.has(id) === value) return previous;
      const next = new Set(previous);
      if (value) next.add(id); else next.delete(id);
      return next;
    });
  }, []);
  return { dirtyFields, setDirty };
}

// Several debounced inputs can finish in the same frame. Start each edit
// against the last acknowledged projection rather than dropping the second.
export function useEditQueue() {
  const tail = useRef(Promise.resolve());
  return useCallback((write: () => Promise<boolean>) => {
    const result = tail.current.then(write);
    tail.current = result.then(() => { }, () => { });
    return result;
  }, []);
}

// Only consecutive acknowledgements of our writes can carry an optimistic
// edit forward. A successful independent field retry cannot repair the chain.
type EditChain = { origin: number; expected?: number; pending: number };
export type PaneSnapshot = Omit<SurfaceView,"components">;
export function usePaneEditQueue(run: (action: (base: PaneSnapshot) => Promise<void>) => Promise<boolean>) {
  const enqueue = useEditQueue();
  const active = useRef<EditChain | undefined>(undefined);
  return (origin: number, write: (base: PaneSnapshot, continuous: boolean) => Promise<number | undefined>) => {
    let chain = active.current;
    if (!chain || (origin !== chain.origin && origin !== chain.expected)) {
      chain = active.current = { origin, expected: origin, pending: 0 };
    }
    chain.pending++;
    return enqueue(async () => {
      let ack: number | undefined;
      const ok = await run(async base => {
        const continuous = base.revision === chain.expected;
        const revision = await write(base, continuous);
        if (continuous && (revision === base.revision || revision === base.revision + 1)) ack = revision;
      });
      chain.expected = ok ? ack : undefined;
      chain.pending--;
      if (!chain.pending && active.current === chain) active.current = undefined;
      return ok;
    });
  };
}

// Cache the latest acknowledged pane views and the initial (not edited) inline views separately.
export function rememberView<T>(cache: Map<string, T>, key: string, value: T) {
  cache.delete(key);
  cache.set(key, value);
  if (cache.size > 48) cache.delete(cache.keys().next().value!);
}
