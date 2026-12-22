import { createContext, useContext, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Platform, View, type GestureResponderEvent, type ViewProps } from "react-native";
import { ScrollView } from "@getpaseo/plugin/client/ui";
import { dragRatio } from "./drag-math";

type Point = { x: number; y: number };
export const HoldProse = createContext<(() => () => void) | undefined>(undefined);
type KeyEvent = {key:string;repeat?:boolean;preventDefault:()=>void;stopPropagation?:()=>void};
type Props = Pick<ViewProps, "style" | "testID" | "accessibilityRole" | "accessibilityLabel" | "accessibilityValue" | "accessibilityActions" | "onAccessibilityAction"> & {
  disabled?: boolean;
  // A movable object follows displacement from the grab, not its new local bounds.
  relative?: boolean;
  cursor?: "grab" | "grabbing" | "ew-resize";
  onKeyDown?: (event:KeyEvent)=>void;
  onFocus?: () => void;
  onBlur?: () => void;
  onTap?: () => void;
  pickLabel?: string;
  onStart?: () => void;
  onPreview: (point: Point) => void;
  onCommit: (point: Point) => void;
  onCancel?: () => void;
  children: ReactNode;
};

// Paseo can consume Space on keydown. Like a native button, activate Space
// on release and Enter on press, independently of the pointer hit test.
export function pickKeys(pick:()=>void,disabled=false) {
  return {
    onKeyDown(e:KeyEvent) {
      if(e.key!=="Enter" && e.key!==" ")return;
      e.stopPropagation?.();
      e.preventDefault();
      if(e.key==="Enter" && !disabled && !e.repeat)pick();
    },
    onKeyUp(e:KeyEvent) {
      if(e.key!==" ")return;
      e.stopPropagation?.();
      e.preventDefault();
      if(!disabled)pick();
    },
  };
}

// The responder owns the gesture until release, even when the pointer leaves the track.
export function DragArea({ children, ...props }: Props) {
  const track = useRef<View>(null);
  const size = useRef({ width: 0, height: 0 });
  const lastPoint = useRef<Point>({x:0,y:0});
  const origin = useRef<Point | null>(null);
  const grab = useRef<typeof props | null>(null);
  const dragged = useRef(false);
  const [grabbing,setGrabbing] = useState(false);
  const latest = useRef(props);
  latest.current = props;
  const hold = useContext(HoldProse);
  const release = useRef<(() => void) | undefined>(undefined);
  function releaseProse() {
    release.current?.();
    release.current = undefined;
  }
  useLayoutEffect(() => releaseProse, []);
  useLayoutEffect(() => {
    if (Platform.OS !== "web" || props.disabled) return;
    // Paseo listens for pointerdown on a DOM ancestor before React's delegated
    // callbacks run. Keep mousedown and touchstart intact for the RN Web responder.
    const node = track.current as unknown as EventTarget | null;
    const keepDrag = (event: Event) => event.stopPropagation();
    node?.addEventListener("pointerdown", keepDrag);
    return () => node?.removeEventListener("pointerdown", keepDrag);
  }, [props.disabled]);
  function cancel() {
    if (!origin.current) return;
    const callbacks = grab.current ?? latest.current;
    grab.current = origin.current = null;
    setGrabbing(false);
    callbacks.onCancel?.();
    releaseProse();
  }
  useLayoutEffect(() => { if (props.disabled && grab.current) cancel(); }, [props.disabled]);
  function point(event: GestureResponderEvent): Point {
    const { pageX, pageY } = event.nativeEvent;
    if (!Number.isFinite(pageX) || !Number.isFinite(pageY)) return lastPoint.current;
    const start = origin.current!;
    if (grab.current) return lastPoint.current = {x:pageX-start.x, y:pageY-start.y};
    return lastPoint.current = { x: dragRatio(pageX, start.x, size.current.width), y: dragRatio(pageY, start.y, size.current.height) };
  }
  function isDrag(delta:Point) {
    // Once a drag starts, returning to the grab point cannot turn it into a tap.
    if (!grab.current?.onTap || Math.hypot(delta.x,delta.y)>=3) dragged.current=true;
    return dragged.current;
  }
  const content=<View pointerEvents="none" style={{flex:1,justifyContent:"center"}}>{children}</View>;
  return <View ref={track} testID={props.testID}
    onFocus={props.onFocus} onBlur={props.onBlur}
    {...(Platform.OS==="web" && props.onKeyDown ? {
      tabIndex:props.disabled ? -1 as const : 0 as const,
      onKeyDown:(event:KeyEvent)=>{
        if(props.disabled)return;
        if(event.key===" " && props.onTap)event.preventDefault();
        else if(!grab.current)props.onKeyDown?.(event);
        else if(event.key==="Escape"){event.preventDefault();cancel();}
      },
      onKeyUp:(event:KeyEvent)=>{
        if(event.key===" " && props.onTap && !props.disabled && !grab.current)props.onKeyDown?.(event);
      },
    } : {})}
    style={[props.style, Platform.OS === "web" && !props.disabled ? {
      touchAction:"none", userSelect:"none", cursor:grabbing?"grabbing":props.cursor??"grab",
    } as Record<string,string> : undefined]}
    accessible={props.onTap ? true : undefined} accessibilityRole={props.accessibilityRole} accessibilityLabel={props.accessibilityLabel}
    accessibilityValue={props.accessibilityValue} accessibilityActions={props.accessibilityActions}
    aria-valuemin={props.accessibilityValue?.min} aria-valuemax={props.accessibilityValue?.max} aria-valuenow={props.accessibilityValue?.now} aria-valuetext={props.accessibilityValue?.text}
    aria-disabled={props.disabled} accessibilityState={{ disabled: props.disabled }} onAccessibilityAction={props.onAccessibilityAction}
    onLayout={event => { size.current = event.nativeEvent.layout; }}
    onStartShouldSetResponder={() => !latest.current.disabled}
    onResponderGrant={event => {
      if (Platform.OS === "web") setGrabbing(true);
      release.current = hold?.();
      const { pageX, pageY, locationX, locationY } = event.nativeEvent;
      if (latest.current.relative) {
        // Keep the original scale, selection and edit basis for the entire gesture.
        grab.current = latest.current;
        dragged.current = false;
        origin.current = {x:pageX,y:pageY};
        lastPoint.current = {x:0,y:0};
        grab.current.onStart?.();
        return true;
      }
      // The grant is immediately usable; measure the actual track to account for
      // scroll containers. Convert viewport coordinates to page coordinates on web.
      const start = { x: pageX - locationX, y: pageY - locationY };
      origin.current = start;
      latest.current.onStart?.();
      latest.current.onPreview(point(event));
      const webEvent = event.nativeEvent as typeof event.nativeEvent & { clientX?: number; clientY?: number };
      const offsetX = typeof webEvent.clientX === "number" ? pageX - webEvent.clientX : 0;
      const offsetY = typeof webEvent.clientY === "number" ? pageY - webEvent.clientY : 0;
      track.current?.measureInWindow((left, top, width, height) => {
        if (origin.current !== start || width <= 0 || height <= 0) return;
        const measured = { x: left + offsetX, y: top + offsetY };
        // Some RN hosts report window vs root coordinates differently; the
        // grant's local coordinate is the fallback in those hosts.
        if (!Number.isFinite(start.x) || Math.abs(measured.x - start.x) <= 4) start.x = measured.x;
        if (!Number.isFinite(start.y) || Math.abs(measured.y - start.y) <= 4) start.y = measured.y;
        size.current = { width, height };
      });
      // Like PanResponder, request native parent interception be blocked on Android.
      return true;
    }}
    onResponderMove={event => {
      if (!origin.current) return;
      const delta=point(event);
      if (isDrag(delta)) (grab.current ?? latest.current).onPreview(delta);
    }}
    onResponderTerminationRequest={() => false}
    onResponderRelease={event => {
      if (!origin.current) return;
      const final = point(event);
      const callbacks = grab.current ?? latest.current;
      const drag = isDrag(final);
      grab.current = origin.current = null;
      setGrabbing(false);
      if (drag) callbacks.onCommit(final);
      else callbacks.onTap?.();
      releaseProse();
    }}
    onResponderTerminate={cancel}
  >
    {/* The same object has a separate keyboard stop for picking. Mouse focus
        must not blur the slider and terminate its responder mid-takeover. */}
    {Platform.OS==="web" && props.pickLabel && props.onTap ?
      <div role="button" aria-label={props.pickLabel} aria-disabled={props.disabled} tabIndex={props.disabled?-1:0}
        style={{display:"flex",flexDirection:"column",justifyContent:"center",flex:1,position:"relative"}}
        onMouseDown={e=>e.preventDefault()}
        onClick={e=>{if(!e.detail && !props.disabled)props.onTap?.();}}
        {...pickKeys(props.onTap,props.disabled||grabbing)}>{content}</div> : content}
    {/* Paseo attaches its native panel-gesture exclusion to horizontal SDK
        scrollers. Match the responder bounds without scrolling or clipping the thumb. */}
    {Platform.OS !== "web" && !props.disabled &&
      <ScrollView horizontal scrollEnabled={false} disableScrollViewPanResponder
        accessible={false} style={{position:"absolute",inset:0}}/>}
  </View>;
}
