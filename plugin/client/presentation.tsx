import { plainText } from "../shared/markdown";
import { DisplayText, reserveHeight } from "./display-text";
import { useState, type ReactElement, type ReactNode } from "react";
import { MotionFill, TabHighlight, MotionPressable } from "./motion";
import { estimateTextWidth } from "./responsive";
import { tabStyle, formStyle } from "./form-styles";
import {
  Animated, Pressable, type LayoutRectangle, type StyleProp, type ViewStyle, Platform, View,
  useWindowDimensions, type TextStyle,
} from "react-native";
import {
  isDesktop, trackGaps, desktopPanel, desktopBar, desktopTitle, xpPalette, hasMaterial, materialPanel, materialFill, caption,
  controlRadius, numeric, progressStyle, row, desktopPadding, sizeStep, space, toneColor, type Colors, heading,
} from "./design";
import type { Json } from "../shared/surface";
import { titleText } from "./component-values";
import { w99TitleLimit } from "./desktop";

export function useMobileLayout() {
  return useWindowDimensions().width <= 480;
}

// Keep native controls touch-sized and let long labels grow beyond the minimum.
export const controlBox = { minHeight: Platform.OS === "web" ? 32 : 44, paddingVertical: 5 };
export const captionFaceSize = Platform.OS === "web" ? 22 : 26;
export const controlStack = { gap: space.md };

export function controlBoxFor(colors:Colors) {
  return {minHeight:Platform.OS==="web"?sizeStep(colors,28,32,38):44,paddingVertical:sizeStep(colors,3,5,7)};
}
export const controlStackFor = (colors:Colors) => ({gap:sizeStep(colors,8,12,16)});

// Only the content rail can wrap. The action always retains a full hit target
// at the top right, regardless of a title's or badge's intrinsic width.
export function HeaderRow({children, trailing, style, stable}: {
  children: ReactNode; trailing?: ReactNode; style?: StyleProp<ViewStyle>; stable?: boolean;
}) {
  const content: ViewStyle = {...row, justifyContent:"space-between"};
  if (!trailing && stable) return <View><View>{children}</View></View>;
  if (!trailing) return <View style={[content,style]}>{children}</View>;
  return <View style={[style,{flexDirection:"row",flexWrap:"nowrap",alignItems:"flex-start",gap:8}]}>
    <View style={{...content,flex:1,minWidth:0,minHeight:controlBox.minHeight,alignContent:"center"}}>{children}</View>
    <View style={{flexShrink:0}}>{trailing}</View>
  </View>;
}

// Keep a titleless action beside real content, outside its press target.
export function WithTrailingAction({children, trailing}: {children: ReactNode; trailing?: ReactNode}) {
  if (!trailing) return <>{children}</>;
  return <View style={{flexDirection:"row",alignItems:"flex-start",gap:8}}>
    <View style={{flex:1,minWidth:0}}>{children}</View>
    {trailing}
  </View>;
}

// A caption is part of a real panel, not a decorative window behind the chat.
// Nested panels retain their ordinary heading instead of a second title bar.
export function WindowCaption({colors,title,trailing,children}:{
  colors:Colors; title:string | ReactElement; trailing?:ReactNode; children?:ReactNode;
}) {
  const xp = colors.styleId === "winxp" ? xpPalette(colors) : undefined;
  const [width,setWidth] = useState(0);
  const iconInset = 6 + 15 + 7;
  const longTitle = !xp && width>0 && typeof title==="string" && iconInset+estimateTextWidth(title)>width/2;
  // Only the title needs inset. Buttons already include their full touch height.
  const {paddingVertical,...bar}=desktopBar(colors,desktopPadding(colors),longTitle);
  return <View onLayout={xp ? undefined : e=>setWidth(e.nativeEvent.layout.width)}
    style={[row,bar,{flexWrap:"nowrap",gap:7,zIndex:1},!!trailing && {paddingRight:0}]}>
    <View accessible={false} style={{width:15,height:14,backgroundColor:"#fff",borderWidth:1,borderColor:"#102758",borderRadius:xp?2:0}}>
      <View style={{height:4,backgroundColor:bar.backgroundColor}}/>
      <View style={{margin:2,height:3,backgroundColor:xp?.rim ?? "#bcbcbc"}}/>
    </View>
    <View style={{flex:1,minWidth:0,flexDirection:"row",alignItems:"center",flexWrap:"wrap",gap:5}}>
      {typeof title==="string"
        ? <DisplayText selectable style={[desktopTitle(colors),{flexGrow:1,maxWidth:longTitle ? Math.max(1,width*w99TitleLimit-iconInset) : "100%",marginVertical:paddingVertical,
            ...(colors.narrow ? {fontSize:14} : {}),
            ...(Platform.OS === "web" ? {wordBreak:"keep-all",overflowWrap:"anywhere"} : {})}]}>{title}</DisplayText>
        : title}
      {children}
    </View>
    {trailing}
  </View>;
}

export function Action({
  label, colors, onPress, disabled, selected, primary, done, busy, chip, compact, literal, accessibilityLabel, accessibilityRole = "button", style, textStyle,
}: {
  label: string; colors: Colors; onPress: () => void; disabled?: boolean; selected?: boolean;
  literal?: boolean; primary?: boolean; done?: boolean; busy?: boolean; chip?: boolean; compact?: boolean;
  accessibilityLabel?: string; accessibilityRole?: "button" | "checkbox"; style?: ViewStyle; textStyle?: TextStyle;
}) {
  const styles = formStyle(colors);
  const controlBox = controlBoxFor(colors);
  const face = sizeStep(colors,26,30,36);
  // Native hitSlop stops at the parent's bounds. Reserve room around the face.
  const slop = compact && Platform.OS !== "web" ? (44-face)/2 : undefined;
  const inactive = disabled && !selected && !done;
  const action = primary ? styles.button : chip ? styles.chip(Boolean(selected)) : styles.secondaryButton;
  const labelStyle = primary ? styles.buttonText : chip ? styles.chipText(Boolean(selected)) : styles.secondaryButtonText;
  const stateText = done ? styles.doneText : inactive ? styles.disabledText : selected ? {fontWeight:"700" as const} : undefined;
  return (
    <MotionPressable hitSlop={slop} disabled={disabled} accessibilityRole={accessibilityRole}
      pressedStyle={styles.pressed(!!primary)}
      aria-checked={accessibilityRole === "checkbox" ? selected : undefined}
      accessibilityLabel={literal ? accessibilityLabel ?? label : plainText(accessibilityLabel ?? label)} accessibilityState={{ disabled, busy, selected, checked: accessibilityRole === "checkbox" ? selected : undefined }}
      onPress={onPress} style={[controlBox, {
        minWidth:controlBox.minHeight, maxWidth:"100%", alignItems:"center", justifyContent:"center",
        flexDirection:"row", gap:6,
      }, action, selected && !primary && !chip && styles.selectedButton,
        compact && {margin:slop,minWidth:face,minHeight:face,paddingHorizontal:sizeStep(colors,6,8,10),paddingVertical:2,gap:4},
        style, done ? styles.doneButton : inactive ? styles.disabledButton : null ]}>
      {done || (selected && !primary) ? <DisplayText accessible={false} style={[labelStyle,stateText,{fontSize:13,fontWeight:"700"}]}>✓</DisplayText> : null}
      <DisplayText literal={literal} style={[{fontSize:sizeStep(colors,12,13,15),fontWeight:"600",lineHeight:sizeStep(colors,16,18,21),textAlign:"center",flexShrink:1},labelStyle,textStyle,stateText]}>{label}</DisplayText>
      {primary && colors.styleId==="editorial" && !done && !busy ? <DisplayText accessible={false} style={[labelStyle,stateText]}>→</DisplayText> : null}
    </MotionPressable>
  );
}

export function Title({ value, colors, trailing, choices }: { value: Json | undefined; colors: Colors; trailing?:ReactNode; choices?:Json }) {
  if(Array.isArray(choices)){
    const samples=choices.filter(choice=>choice!==value).map(choice=><Title value={choice} colors={colors}/>);
    const label=reserveHeight(<Title value={value} colors={colors}/>,samples);
    return trailing?<HeaderRow trailing={trailing}>{label}</HeaderRow>:label;
  }
  const text = titleText(value);
  if (colors.windowCaption && text) return <WindowCaption colors={colors} title={text} trailing={trailing}/>;
  const label = text ? <DisplayText selectable style={[heading(colors),{flexShrink:1}]}>{text}</DisplayText> : null;
  return trailing ? <HeaderRow trailing={trailing}>{label}</HeaderRow> : label;
}
export function Caption({ children, colors }: { children: ReactNode; colors: Colors }) {
  return <DisplayText selectable style={caption(colors)}>{children}</DisplayText>;
}

export type PillShape = "dot" | "ring" | "active" | "check";

export function StatusGlyph({colors,tone="neutral",shape}:{colors:Colors;tone?:unknown;shape?:PillShape}) {
  const color=(tone==="info" || tone==="neutral") && colors.accentSecondary
    ? colors.accentSecondary : toneColor(colors,tone);
  const kind=shape??(tone==="good"?"check":tone==="warn"?"active":tone==="bad"?"active":"dot");
  if(kind==="ring")return <View style={{width:10,height:10,borderRadius:5,borderWidth:1.5,borderColor:color}}/>;
  if(kind==="active")return <View style={{width:10,height:10,borderRadius:5,borderWidth:1.5,borderColor:color,alignItems:"center",justifyContent:"center"}}>
    <View style={{width:4,height:4,borderRadius:2,backgroundColor:color}}/>
  </View>;
  if(kind==="check")return <View style={{width:11,height:11,borderRadius:5.5,backgroundColor:color,alignItems:"center",justifyContent:"center"}}>
    <DisplayText style={{color:colors.surface0,fontSize:8,lineHeight:9,fontWeight:"700"}}>✓</DisplayText>
  </View>;
  return <View style={{width:6,height:6,borderRadius:3,backgroundColor:color}}/>;
}

export function StatusPill({colors,label,tone="neutral",shape}:{colors:Colors;label:string;tone?:unknown;shape?:PillShape}) {
  const editorial=colors.styleId==="editorial";
  const soft=colors.styleId==="soft";
  const studio=colors.styleId==="studio";
  const bordered=hasMaterial(colors)||studio||(!editorial&&(tone!=="neutral"||Boolean(shape)));
  const pillRadius=colors.styleId==="glass"?999:colors.styleId==="aurora"?8:studio?controlRadius(colors):colors.styleId==="ledger"?2:soft?6:4;
  const tinted=!studio&&(tone==="info"||tone==="good"||(tone==="neutral"&&soft));
  return <View style={{
    maxWidth:"100%",
    backgroundColor:bordered&&tinted?colors.accentSoft??colors.surface2:soft&&bordered?colors.surface2:bordered?colors.surface0:"transparent",
    borderWidth:bordered&&!soft?1:0,
    borderColor:tinted?colors.accentBorder??colors.border:colors.border,
    ...(isDesktop(colors)?desktopPanel(colors,"well"):hasMaterial(colors)?materialPanel(colors):{}),
    borderRadius:isDesktop(colors)?controlRadius(colors):pillRadius,
    paddingHorizontal:bordered?sizeStep(colors,5,soft?9:7,11):2,
    paddingVertical:sizeStep(colors,2,soft?4:3,5),
    flexDirection:"row",
    gap:5,
    alignItems:"center",
  }}>
    {studio&&!shape ? tone!=="neutral"&&<StatusGlyph colors={colors} tone={tone} shape="dot"/> :
      bordered||editorial?<StatusGlyph colors={colors} tone={tone} shape={shape}/>:null}
    <DisplayText selectable style={{...caption(colors),...numeric,flexShrink:1,color:colors.foreground,fontWeight:"600"}}>{label}</DisplayText>
  </View>;
}

function TrackGaps({background}:{background:string}) {
  const [width,setWidth]=useState(0);
  return <View pointerEvents="none" accessible={false} onLayout={e=>setWidth(e.nativeEvent.layout.width)}
    style={{position:"absolute",inset:0,...trackGaps(width,background)}}/>;
}

export function ProgressTrack({colors,value,max,tone="info",label,ink}:{colors:Colors;value:number;max:number;tone?:unknown;label?:string;ink?:string}) {
  const pct=max>0?Math.min(100,Math.max(0,value/max*100)):0;
  const ledger=colors.styleId==="ledger", field=colors.styleId==="fieldwork";
  const {height:base, borderRadius, fill}=progressStyle(colors,tone);
  const height = base + sizeStep(colors,-1,0,2);
  return <View accessibilityRole="progressbar" accessibilityLabel={label}
    accessibilityValue={{min:0,max,now:value}} aria-valuemin={0} aria-valuemax={max} aria-valuenow={value}
    style={{height,borderRadius,backgroundColor:colors.border,overflow:"hidden",...(isDesktop(colors)?desktopPanel(colors,"well"):{})}}>
    <MotionFill percent={pct} style={{height,backgroundColor:ink??fill,borderRadius,...materialFill(colors,"track")}}/>
    {isDesktop(colors)&&!colors.webMaterial?<TrackGaps background={colors.surface0}/>:null}
    {field||ledger?<View style={{position:"absolute",inset:0,flexDirection:"row"}}>
      {Array.from({length:field?10:20},(_,i)=><View key={i} style={{flex:1,borderLeftWidth:i?(field?3:1):0,borderLeftColor:colors.surface1}}/>)}
    </View>:null}
  </View>;
}
export function MotionTabs({colors,labels,active,onSelect,title,doneLabels,ko}:{
  colors:Colors; labels:string[]; active:string; onSelect:(label:string)=>void; title?:string;
  doneLabels?:ReadonlySet<string>; ko?:boolean;
}) {
  const mobile = useMobileLayout();
  const styles = tabStyle(colors);
  const [width,setWidth]=useState(0);
  const [boxes,setBoxes] = useState<Map<string,LayoutRectangle>>(()=>new Map());
  const box = boxes.get(active);
  // onLayout reports from the outer edge; absolute offsets start inside the border.
  const inset = styles.list.borderWidth ?? 0;
  const glide = !isDesktop(colors) && Animated?.View != null && box?.width && box.height
    ? {...box,x:box.x-inset,y:box.y-inset} : null;
  const control = controlBoxFor(colors);
  const item = [control,styles.item,{minWidth:mobile?44:60},
    mobile && {paddingHorizontal:colors.narrow?8:4,...(isDesktop(colors)?{flexGrow:1}:{}),minHeight:Math.max(sizeStep(colors,28,36,38),control.minHeight)}];
  const labelStyle = [styles.label,{fontSize:sizeStep(colors,12,mobile||title?13:14,15)}];
  const mask = glide && colors.styleId==="fieldwork";
  const display = (label:string) => doneLabels?.has(label) ? "✓ " + label : label;
  // Use the actual strip width, not the host viewport: a desktop work pane
  // can fit fewer tabs than a phone. Avoid a lone full-width final tab.
  const gap=Number(styles.list.gap)||0;
  const inner=width-2*(Number(styles.list.paddingHorizontal??styles.list.padding??0)+Number(inset));
  const pad=mobile?(colors.narrow?8:4):Number(styles.item.paddingHorizontal??10);
  const minimum=Math.max(mobile?44:60,...labels.map(label=>estimateTextWidth(plainText(display(label)))+2*pad+4));
  const fit=Math.max(1,Math.floor((inner+gap)/(minimum+gap)));
  const rows=Math.ceil(labels.length/fit),small=Math.floor(labels.length/rows),extra=labels.length%rows;
  function balanced(index:number){
    if(labels.length<4 || rows<=1 || small<2)return;
    const count=small+(index<extra*(small+1)?1:0);
    return {flexGrow:1,flexBasis:Math.floor((inner+gap)/count)-gap};
  }
  // Android can retain stale border insets on the tab buttons and the clipped
  // label. Rebuild only the strip on theme changes, never the panels or drafts.
  return <View key={Platform.OS === "android" ? colors.styleId : undefined}
    accessibilityRole="tablist" accessibilityLabel={title && plainText(title)} style={styles.list}
    onLayout={e=>setWidth(e.nativeEvent.layout.width)}>
    {glide && <TabHighlight rect={glide} style={{borderRadius:styles.item.borderRadius,
      borderWidth:styles.item.borderWidth,borderBottomWidth:styles.item.borderBottomWidth,...styles.selected}}>
      {mask ? labels.map(label=>{
        const bounds=boxes.get(label);
        return bounds && <View key={label} style={[item,{position:"absolute",left:bounds.x-inset,top:bounds.y-inset,
          width:bounds.width,height:bounds.height,maxWidth:bounds.width}]}>
          <DisplayText style={[labelStyle,{color:styles.selectedText}]}>{display(label)}</DisplayText>
        </View>;
      }) : null}
    </TabHighlight>}
    {labels.map((label,index)=>{
      const current=active===label;
      const done=Boolean(doneLabels?.has(label));
      return <Pressable key={label} accessibilityRole="tab" accessibilityLabel={done ? plainText(label) + (ko ? ", 답변 완료" : ", answered") : plainText(label)}
        aria-selected={current} accessibilityState={{selected:current}} onPress={()=>onSelect(label)}
        onLayout={({nativeEvent:{layout}})=>{
          const {x,y,width,height}=layout;
          if (!width || !height) return;
          setBoxes(prev=>{
            const old=prev.get(label);
            if (old && old.x===x && old.y===y && old.width===width && old.height===height) return prev;
            return new Map(prev).set(label,{x,y,width,height});
          });
        }}
        style={[item,balanced(index),
          current && (glide ? {backgroundColor:"transparent",borderColor:"transparent"} : styles.selected)]}>
        <DisplayText style={[labelStyle,{color:current && !mask?styles.selectedText:styles.inactiveText}]}>{display(label)}</DisplayText>
      </Pressable>;
    })}
  </View>;
}
