import { useLayoutEffect, useRef, useState } from "react";
import { HtmlFrame, type HtmlFrameHandle, type HtmlFrameProps } from "@getpaseo/plugin/client/ui";
import {frameChannel} from "./frame-channel";

type DataFrameProps = Pick<HtmlFrameProps, "html" | "height" | "autoHeight" | "scrollEnabled"> & {
  selection?: object;
  content: object;
  onSelect?: (message: unknown) => void;
  onFailure: (message: string) => void;
  onHeight?: (height: number) => void;
};

// Mount only while visible. A late WebView event must see its own detached
// ref, not the frame created when the user returns to the same tab.
export function DataFrame({ selection, content, onSelect, onFailure, onHeight, ...document }: DataFrameProps) {
  const frame = useRef<HtmlFrameHandle>(null);
  // On a cold WebKit mount, srcdoc can signal ready before Paseo starts
  // listening. A layout update flushes HtmlFrame's effects before first paint.
  const [attached, setAttached] = useState(false);
  useLayoutEffect(() => setAttached(true), []);
  const [channel]=useState(()=>frameChannel(message=>frame.current?.postMessage(message)));
  useLayoutEffect(()=>{
    if(attached)channel.update(document.html,content,selection);
  },[attached,channel,document.html,content,selection]);

  return <HtmlFrame {...document} ref={frame} csp={{ resourceDomains: [], connectDomains: [] }}
    onMessage={message => { if(frame.current)channel.receive(message,onSelect); }}
    onContentHeight={event => { if (frame.current) onHeight?.(event.height); }}
    onError={event => { if (frame.current) onFailure(event.message); }}/>;
}
