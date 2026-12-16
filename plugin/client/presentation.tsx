import { useState, type ReactNode } from "react";
import { MotionFill, TabHighlight } from "./motion";
import { tabStyle } from "./form-styles";
import { Animated, Pressable, type LayoutRectangle, type StyleProp, type ViewStyle, Platform,Text,View,useWindowDimensions } from "react-native";
import { isDesktop,desktopPanel,desktopBar,desktopTitle,hasMaterial, materialPanel, materialFill, caption, controlRadius, numeric, progressStyle, row, sizeSpace, sizeStep, space, toneColor, type Colors } from "./design";

export function useMobileLayout() {
  return useWindowDimensions().width <= 480;
}

// Keep native controls touch-sized and let long labels grow beyond the minimum.
export const controlBox = { minHeight: Platform.OS === "web" ? 32 : 44, paddingVertical: 5 };
export const controlStack = { gap: space.md };

export function controlBoxFor(colors:Colors) {
  return {minHeight:Platform.OS==="web"?sizeStep(colors,28,32,38):44,paddingVertical:sizeStep(colors,3,5,7)};
}
export const controlStackFor = (colors:Colors) => ({gap:sizeStep(colors,8,12,16)});

// Only the content rail can wrap. The action always retains a full hit target
// at the top right, regardless of a title's or badge's intrinsic width.
export function HeaderRow({children, trailing, style}: {
  children: ReactNode; trailing?: ReactNode; style?: StyleProp<ViewStyle>;
}) {
  const content: ViewStyle = {...row, justifyContent:"space-between"};
  if (!trailing) return <View style={[content,style]}>{children}</View>;
  return <View style={[style,{flexDirection:"row",flexWrap:"nowrap",alignItems:"flex-start",gap:8}]}>
    <View style={{...content,flex:1,minWidth:0}}>{children}</View>
    <View style={{flexShrink:0}}>{trailing}</View>
  </View>;
}

// A caption is part of a real panel, not a decorative window behind the chat.
// Nested panels retain their ordinary heading instead of a second title bar.
export function WindowCaption({colors,title,trailing,children}:{
  colors:Colors; title:string; trailing?:ReactNode; children?:ReactNode;
}) {
  const xp=colors.styleId==="winxp";
  return <View style={[row,desktopBar(colors,sizeSpace(colors,12)),{flexWrap:"nowrap",gap:7}]}>
    <View accessible={false} style={{width:15,height:14,backgroundColor:"#fff",borderWidth:1,borderColor:"#102758",borderRadius:xp?2:0}}>
      <View style={{height:4,backgroundColor:xp?"#3277e7":"#000080"}}/>
      <View style={{margin:2,height:3,backgroundColor:xp?"#87bbec":"#bcbcbc"}}/>
    </View>
    <Text selectable style={[desktopTitle(colors),{flex:1,minWidth:0}]}>{title}</Text>
    {children}
    {trailing?<View style={{backgroundColor:colors.surface1,borderRadius:xp?4:0}}>{trailing}</View>:null}
  </View>;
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
    <Text style={{color:colors.surface0,fontSize:8,lineHeight:9,fontWeight:"700"}}>✓</Text>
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
    <Text selectable style={{...caption(colors),...numeric,flexShrink:1,color:colors.foreground,fontWeight:"600"}}>{label}</Text>
  </View>;
}

export function ProgressTrack({colors,value,max,tone="info"}:{colors:Colors;value:number;max:number;tone?:unknown}) {
  const pct=max>0?Math.min(100,Math.max(0,value/max*100)):0;
  const ledger=colors.styleId==="ledger", field=colors.styleId==="fieldwork";
  const {height:base, borderRadius, fill}=progressStyle(colors,tone);
  const height = base + sizeStep(colors,-1,0,2);
  return <View accessibilityRole="progressbar" accessibilityValue={{min:0,max:100,now:Math.round(pct)}}
    style={{height,borderRadius,backgroundColor:colors.border,overflow:"hidden",...(isDesktop(colors)?desktopPanel(colors,"well"):{})}}>
    <MotionFill percent={pct} style={{height,backgroundColor:fill,borderRadius,...materialFill(colors)}}/>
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
  const [boxes,setBoxes] = useState<Map<string,LayoutRectangle>>(()=>new Map());
  const box = boxes.get(active);
  // onLayout reports from the outer edge; absolute offsets start inside the border.
  const inset = styles.list.borderWidth ?? 0;
  const glide = !isDesktop(colors) && Animated?.View != null && box?.width && box.height
    ? {...box,x:box.x-inset,y:box.y-inset} : null;
  const control = controlBoxFor(colors);
  const item = [control,styles.item,{minWidth:mobile?44:60},
    mobile && {paddingHorizontal:4,minHeight:Math.max(sizeStep(colors,28,36,38),control.minHeight)}];
  const labelStyle = [styles.label,{fontSize:sizeStep(colors,12,mobile||title?13:14,15)}];
  const mask = glide && colors.styleId==="fieldwork";
  const display = (label:string) => doneLabels?.has(label) ? "✓ " + label : label;
  return <View accessibilityRole="tablist" accessibilityLabel={title} style={styles.list}>
    {glide && <TabHighlight rect={glide} style={{borderRadius:styles.item.borderRadius,
      borderWidth:styles.item.borderWidth,borderBottomWidth:styles.item.borderBottomWidth,...styles.selected}}>
      {mask ? labels.map(label=>{
        const bounds=boxes.get(label);
        return bounds && <View key={label} style={[item,{position:"absolute",left:bounds.x-inset,top:bounds.y-inset,
          width:bounds.width,height:bounds.height,maxWidth:bounds.width}]}>
          <Text style={[labelStyle,{color:styles.selectedText}]}>{display(label)}</Text>
        </View>;
      }) : null}
    </TabHighlight>}
    {labels.map(label=>{
      const current=active===label;
      const done=Boolean(doneLabels?.has(label));
      return <Pressable key={label} accessibilityRole="tab" accessibilityLabel={done ? label + (ko ? ", 답변 완료" : ", answered") : label}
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
        style={[item,
          current && (glide ? {backgroundColor:"transparent",borderColor:"transparent"} : styles.selected)]}>
        <Text style={[labelStyle,{color:current && !mask?styles.selectedText:styles.inactiveText}]}>{display(label)}</Text>
      </Pressable>;
    })}
  </View>;
}
