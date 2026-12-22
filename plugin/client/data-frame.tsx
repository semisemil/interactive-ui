import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { HtmlFrame, type HtmlFrameHandle, type HtmlFrameProps } from "@getpaseo/plugin/client/ui";

type DataFrameProps = Pick<HtmlFrameProps, "html" | "height" | "autoHeight" | "scrollEnabled"> & {
  selection: object;
  onSelect: (message: unknown) => void;
  onFailure: (message: string) => void;
  onHeight?: (height: number) => void;
};

// Mount only while visible. A late WebView event must see its own detached
// ref, not the frame created when the user returns to the same tab.
export function DataFrame({ selection, onSelect, onFailure, onHeight, ...document }: DataFrameProps) {
  const frame = useRef<HtmlFrameHandle>(null);
  // On a cold WebKit mount, srcdoc can signal ready before Paseo starts
  // listening. A layout update flushes HtmlFrame's effects before first paint.
  const [attached, setAttached] = useState(false);
  useLayoutEffect(() => setAttached(true), []);
  function syncSelection() {
    frame.current?.postMessage(selection);
  }
  useEffect(() => { if (attached) syncSelection(); }, [attached, selection, document.html]);

  return <HtmlFrame {...document} ref={frame} csp={{ resourceDomains: [], connectDomains: [] }}
    onMessage={message => {
      if (!frame.current) return;
      if (message === "ready") syncSelection();
      else onSelect(message);
    }}
    onContentHeight={event => { if (frame.current) onHeight?.(event.height); }}
    onError={event => { if (frame.current) onFailure(event.message); }}/>;
}
