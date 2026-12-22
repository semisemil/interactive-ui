import { useCallback, useRef, useState } from "react";
import { sceneDependencies } from "../shared/links.ts";
import type { Component, Json } from "../shared/surface";

// A queued placement is valid only for the same objects, binding and scale.
// A window may have lifted the title into its caption.
export function editingBasis(component: Component | undefined, components?: readonly Component[], drafts?: ReadonlyMap<string, Json>) {
  if (!component) return;
  const {title, ...props} = component.props;
  const views=component.type==="Scene" ? component.children?.map(id=>components?.find(c=>c.id===id)) : undefined;
  const basis:unknown[] = [component.type, component.binding, component.editable, props, views];
  if (component.type === "Scene" && props.rules && components && views?.every(Boolean)) {
    basis.push(sceneDependencies(component,components,drafts));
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

// Cache the latest acknowledged pane views and the initial (not edited) inline views separately.
export function rememberView<T>(cache: Map<string, T>, key: string, value: T) {
  cache.delete(key);
  cache.set(key, value);
  if (cache.size > 48) cache.delete(cache.keys().next().value!);
}
