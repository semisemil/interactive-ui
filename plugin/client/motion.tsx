import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import {
  AccessibilityInfo, Animated, Easing, Pressable, View,
  type ViewProps, type LayoutRectangle, type PressableProps, type StyleProp, type ViewStyle,
} from "react-native";

// One subscription per mounted plugin, not per row. Snap until the initial
// preference resolves; a newer change event always wins over that query.
const listeners = new Set<() => void>();
let reduced = true;
let dispose: (() => void) | undefined;
function subscribe(listener: () => void) {
  listeners.add(listener);
  if (listeners.size === 1) {
    let active = true, changed = false;
    const update = (value: boolean) => {
      if (!active || reduced === value) return;
      reduced = value;
      listeners.forEach(notify => notify());
    };
    const subscription = AccessibilityInfo?.addEventListener?.("reduceMotionChanged", value => {
      changed = true;
      update(value);
    });
    void AccessibilityInfo?.isReduceMotionEnabled?.()?.then?.(value => {
      if (!changed) update(value);
    }).catch(() => {});
    dispose = () => {
      active = false;
      subscription?.remove?.();
      reduced = true;
    };
  }
  return () => {
    listeners.delete(listener);
    if (!listeners.size) dispose?.();
  };
}
const snapshot = () => reduced;
export function useReducedMotion() {
  return useSyncExternalStore(subscribe, snapshot, () => true);
}

type Transition = "press" | "mark" | "tab" | "reveal" | "fill";
function useTarget(toValue: number, transition: Transition, initial = toValue) {
  const snap = useReducedMotion();
  const start = snap ? toValue : initial;
  const [value] = useState(() => new Animated.Value(start));
  useTransition(value,toValue,transition,start,snap);
  return value;
}

function useTransition(value:Animated.Value | null,toValue:number,transition:Transition,start:number,snap:boolean) {
  // Don't schedule an idle spring for each control when rendering a long list.
  const settled = useRef<number | undefined>(start);
  useEffect(() => {
    if (!value || settled.current === toValue) return;
    if (snap) {
      settled.current = toValue;
      value.setValue(toValue);
      return;
    }
    const config = { toValue, useNativeDriver: false };
    const tab = transition === "tab";
    const animation = transition === "fill" || transition === "reveal"
      ? Animated.timing(value, {
          ...config, duration: transition === "fill" ? 220 : 190, easing: Easing.bezier(0.22, 1, 0.36, 1),
        })
      : Animated.spring(value, {
          ...config, tension: tab ? 260 : 320, friction: tab ? 26 : 24, overshootClamping: tab,
        });
    settled.current = undefined;
    animation.start(({finished}) => { if (finished) settled.current = toValue; });
    return () => animation.stop();
  },[value,toValue,snap,transition]);
}

// Lazy: some preview hosts expose only the static React Native primitives.
type MotionPressProps = Omit<PressableProps, "style"> & { style?: StyleProp<ViewStyle>; pressedStyle?: ViewStyle };
let Press: Animated.AnimatedComponent<typeof Pressable> | undefined;
const idleSubscription = () => () => {};
const snapWhileIdle = () => true;
function SpringPressable({style,pressedStyle,onPressIn,onPressOut,...props}: MotionPressProps) {
  const [down,setDown] = useState(false);
  // Keep the same native press target throughout the gesture; allocate its
  // animated driver only when a real press first needs it.
  const [scale,setScale] = useState<Animated.Value | null>(null);
  const snap = useSyncExternalStore(scale?subscribe:idleSubscription,scale?snapshot:snapWhileIdle,snapWhileIdle);
  useTransition(scale,down && !props.disabled ? 0.985 : 1,"press",1,snap);
  useEffect(()=>{ if (props.disabled) setDown(false); },[props.disabled]);
  const Button = Press ??= Animated.createAnimatedComponent(Pressable);
  return <Button {...props} style={down && pressedStyle ? [style,pressedStyle] : scale?[style,{transform:[{scale}]}]:style}
    onPressIn={e=>{setScale(current=>current??new Animated.Value(1));setDown(true);onPressIn?.(e);}} onPressOut={e=>{setDown(false);onPressOut?.(e);}}/>;
}

export function MotionPressable(props: MotionPressProps) {
  if (typeof Animated?.createAnimatedComponent === "function") return <SpringPressable {...props}/>;
  const {pressedStyle,style,...rest}=props;
  return <Pressable {...rest} style={pressedStyle ? ({pressed})=>[style,pressed&&pressedStyle] : style}/>;
}

type RevealProps = Pick<ViewProps,"pointerEvents"|"role"> & { children: ReactNode; style?: StyleProp<ViewStyle> };
function Reveal({children,style,mark,...props}: RevealProps & {mark?:boolean}) {
  const progress = useTarget(1,mark?"mark":"reveal",0);
  const transform = mark ? [{scale:progress.interpolate({inputRange:[0,1],outputRange:[0.65,1]})}]
    : [{translateY:progress.interpolate({inputRange:[0,1],outputRange:[4,0]})}];
  return <Animated.View {...props} style={[style,{opacity:progress,transform}]}>{children}</Animated.View>;
}
export function MotionDisclosure(props: RevealProps) {
  return Animated?.View != null ? <Reveal {...props}/> : <View {...props}/>;
}
export function MotionMark({children}: {children:ReactNode}) {
  return Animated?.View != null ? <Reveal mark>{children}</Reveal> : <>{children}</>;
}

type FillProps = { style: ViewStyle; percent?: number; left?: number };
function AnimatedFill({style,percent,left}: FillProps) {
  const width = useTarget(percent??0,"fill"), offset = useTarget(left??0,"fill");
  const range = {inputRange:[0,100],outputRange:["0%","100%"]};
  return <Animated.View style={[style,percent!==undefined && {width:width.interpolate(range)},
    left!==undefined && {left:offset.interpolate(range)}]}/>;
}
export function MotionFill(props: FillProps) {
  const {style,percent,left} = props;
  return Animated?.View != null ? <AnimatedFill {...props}/> :
    <View style={[style,percent!==undefined && {width:`${percent}%`},left!==undefined && {left:`${left}%`}]}/>;
}

type BarProps = {left:number; height:number; bottom:number; style:ViewStyle; children:ReactNode};
function MovingBar({left,height,bottom,style,children}:BarProps) {
  const x=useTarget(left,"fill"), size=useTarget(height,"fill"), y=useTarget(bottom,"fill");
  return <Animated.View style={[style,{height:size,bottom:y,transform:[{translateX:x}]}]}>{children}</Animated.View>;
}
export function MotionBar(props:BarProps) {
  const {style,left,height,bottom,children}=props;
  return Animated?.View != null ? <MovingBar {...props}/> :
    <View style={[style,{left,height,bottom}]}>{children}</View>;
}

export function TabHighlight({rect,style,children}:{
  rect:LayoutRectangle; style:ViewStyle; children?:ReactNode;
}) {
  const left=useTarget(rect.x,"tab"), top=useTarget(rect.y,"tab");
  const width=useTarget(rect.width,"tab"), height=useTarget(rect.height,"tab");
  // Keep the selected ink fixed in tab-list coordinates. The moving fill
  // clips it exactly, even halfway through a glyph or between wrapped rows.
  return <Animated.View pointerEvents="none" aria-hidden accessible={false}
    accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
    style={[style,{position:"absolute",left,top,width,height},!!children && {overflow:"hidden",zIndex:1}]}>
    {children && <Animated.View style={{position:"absolute",right:0,bottom:0,left:Animated.multiply(left,-1),top:Animated.multiply(top,-1)}}>
      {children}
    </Animated.View>}
  </Animated.View>;
}
