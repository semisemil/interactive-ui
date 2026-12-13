import { useRef, type ReactNode } from "react";
import { Platform, View, type GestureResponderEvent, type ViewProps, type ViewStyle } from "react-native";
import { dragRatio } from "./drag-math";

type Point = { x: number; y: number };
type Props = Pick<ViewProps, "style" | "accessibilityRole" | "accessibilityLabel" | "accessibilityValue" | "accessibilityActions" | "onAccessibilityAction"> & {
  disabled?: boolean;
  onStart?: () => void;
  onPreview: (point: Point) => void;
  onCommit: (point: Point) => void;
  onCancel?: () => void;
  children: ReactNode;
};

// The responder owns the gesture until release, even when the pointer leaves the track.
// All descendants ignore pointer events, so the grant's local coordinate is track-relative.
export function DragArea({ children, ...props }: Props) {
  const track = useRef<View>(null);
  const size = useRef({ width: 0, height: 0 });
  const lastPoint = useRef<Point>({x:0,y:0});
  const origin = useRef<Point | null>(null);
  const latest = useRef(props);
  latest.current = props;
  function point(event: GestureResponderEvent): Point {
    const { pageX, pageY } = event.nativeEvent;
    if (!Number.isFinite(pageX) || !Number.isFinite(pageY)) return lastPoint.current;
    const start = origin.current!;
    return lastPoint.current = { x: dragRatio(pageX, start.x, size.current.width), y: dragRatio(pageY, start.y, size.current.height) };
  }
  return <View ref={track}
    style={[props.style, Platform.OS === "web" ? { touchAction: "none", userSelect: "none" } as ViewStyle : undefined]}
    accessibilityRole={props.accessibilityRole} accessibilityLabel={props.accessibilityLabel}
    accessibilityValue={props.accessibilityValue} accessibilityActions={props.accessibilityActions}
    aria-valuemin={props.accessibilityValue?.min} aria-valuemax={props.accessibilityValue?.max} aria-valuenow={props.accessibilityValue?.now}
    accessibilityState={{ disabled: props.disabled }} onAccessibilityAction={props.onAccessibilityAction}
    onLayout={event => { size.current = event.nativeEvent.layout; }}
    onStartShouldSetResponder={() => !latest.current.disabled}
    onResponderGrant={event => {
      const { pageX, pageY, locationX, locationY } = event.nativeEvent;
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
    }}
    onResponderMove={event => { if (origin.current) latest.current.onPreview(point(event)); }}
    onResponderTerminationRequest={() => false}
    onResponderRelease={event => {
      if (!origin.current) return;
      const final = point(event);
      origin.current = null;
      latest.current.onCommit(final);
    }}
    onResponderTerminate={() => {
      origin.current = null;
      latest.current.onCancel?.();
    }}
  ><View pointerEvents="none" style={{ flex: 1, justifyContent: "center" }}>{children}</View></View>;
}
