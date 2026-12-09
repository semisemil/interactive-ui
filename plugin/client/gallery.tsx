import { useEffect,useMemo,useState } from "react";
import { Pressable,ScrollView,Text,View } from "react-native";
import { useRpc,useSettings,type PluginScreenProps } from "@getpaseo/plugin/client";
import { galleryRpc,type SurfaceView,type Json } from "../shared/surface";
import { gallery } from "../shared/gallery";
import { Action,SurfaceContent } from "./surface-content";
import { body,border,caption,card,controlRadius,divider,heading,space,row } from "./design";
import { StatusPill } from "./presentation";
import { errorText,record } from "./surface-controller";
import { appearance,themeColors } from "./theme";

export function GalleryScreen({theme,layout}:PluginScreenProps) {
  const preferences=useSettings(appearance);
  const activeTheme=preferences.status==="ready"?preferences.values.theme:"fieldwork";
  const activeAccent=preferences.status==="ready"?preferences.values.accent:"paseo";
  const colors=useMemo(()=>themeColors(theme.colors,activeTheme,activeAccent),[theme.colors,activeTheme,activeAccent]);
  const load=useRpc(galleryRpc);
  const [selected,setSelected]=useState<string>(gallery[0].id);
  const [surface,setSurface]=useState<SurfaceView>();
  const [error,setError]=useState<string>();
  const [generation,setGeneration]=useState(0);
  const [submitted,setSubmitted]=useState(false);
  const [showSource,setShowSource]=useState(false);
  const [narrow,setNarrow]=useState(false);
  const sample=gallery.find(item=>item.id===selected)!;
  const current=surface?.surfaceId===selected?surface:undefined;
  useEffect(()=>{
    let active=true;
    setSurface(undefined);setError(undefined);setSubmitted(false);
    void load({id:selected}).then(result=>{if(active)setSurface(result);},e=>{if(active)setError(errorText(e));});
    return ()=>{active=false;};
  },[load,selected,generation]);

  return <ScrollView style={{flex:1,backgroundColor:colors.surface0}} contentContainerStyle={{padding:layout.compact?12:24}}>
    <View style={{maxWidth:1240,width:"100%",alignSelf:"center",gap:24}}>
      <View style={{gap:8}}>
        <View style={[row,{justifyContent:"space-between"}]}><StatusPill colors={colors} label="INTERACTIVE UI" tone="info"/><StatusPill colors={colors} label={gallery.length+" examples"}/></View>
        <Text style={{color:colors.foreground,fontSize:layout.compact?26:34,fontWeight:"700",lineHeight:layout.compact?34:42}}>Component gallery</Text>
        <Text style={body(colors)}>Explore the same components used in chat and work panes. Preview interactions never create work or send an agent message.</Text>
      </View>
      <View style={{flexDirection:layout.compact?"column":"row",alignItems:"flex-start",gap:16}}>
        <View style={{...card(colors),width:layout.compact?"100%":244,gap:8}}>
          <Text style={heading(colors)}>Examples</Text>
          <View style={layout.compact?row:{gap:5}}>
            {gallery.map((item,index)=><Pressable key={item.id} accessibilityRole="button" accessibilityState={{selected:item.id===selected}} onPress={()=>setSelected(item.id)}
              style={({pressed})=>({minHeight:40,paddingHorizontal:10,paddingVertical:8,borderRadius:controlRadius(colors),borderWidth:1,borderColor:item.id===selected?colors.accent:layout.compact?colors.border:colors.surface1,backgroundColor:item.id===selected||pressed?colors.surface2:layout.compact?colors.surface0:colors.surface1,justifyContent:"center",gap:4})}>
              <Text style={[body(colors),{fontWeight:item.id===selected?"600":"400"}]}>{String(index+1).padStart(2,"0")}  {item.title}</Text>
              {!layout.compact?<Text style={caption(colors)}>{item.description}</Text>:null}
            </Pressable>)}
          </View>
        </View>
        <View style={{flex:1,minWidth:0,width:layout.compact?"100%":undefined,gap:12}}>
          <View style={{...card(colors),gap:12}}>
            <View style={{gap:4}}>
              <Text style={{...heading(colors),fontSize:20,lineHeight:27}}>{sample.title}</Text>
              <Text style={caption(colors)}>{sample.description}</Text>
            </View>
            <View style={[row,{...divider(colors),paddingTop:12,justifyContent:"space-between"}]}>
              <View style={row}>
                <Action colors={colors} label="Available width" selected={!narrow} onPress={()=>setNarrow(false)}/>
                <Action colors={colors} label="Narrow pane" selected={narrow} onPress={()=>setNarrow(true)}/>
              </View>
              <View style={row}>
                <Action colors={colors} label="Reset" onPress={()=>setGeneration(n=>n+1)}/>
                <Action colors={colors} label={showSource?"Hide source":"Source"} onPress={()=>setShowSource(v=>!v)}/>
              </View>
            </View>
            {showSource?<ScrollView horizontal><Text selectable style={{...body(colors),...border(colors),backgroundColor:colors.surface0,padding:space.md,fontFamily:"monospace"}}>{sample.source}</Text></ScrollView>:null}
          </View>
          <View style={{...border(colors),padding:12,backgroundColor:colors.surface0,width:"100%",maxWidth:narrow?360:undefined,alignSelf:"center",gap:12}}>
            <View style={[row,{justifyContent:"space-between"}]}><Text style={caption(colors)}>LIVE PREVIEW</Text><StatusPill colors={colors} label={narrow?"Narrow":"Responsive"}/></View>
            {error?<Text accessibilityRole="alert" style={{color:colors.statusDanger}}>Could not load preview: {error}</Text>:null}
            {!current&&!error?<Text style={caption(colors)}>Loading preview…</Text>:null}
            {current?<SurfaceContent key={selected+":"+generation} surface={current} compact={selected==="report"} context={{
              colors:theme.colors,pending:false,dirty:()=>{},anchor:()=>{},
              async change(edit){
                setSubmitted(false);
                setSurface(previous=>previous?{...previous,revision:previous.revision+1,components:previous.components.map(component=>{
                  if(component.id!==edit.componentId)return component;
                  let value:Json=edit.value;
                  const old=component.props[edit.prop];
                  if(edit.itemId&&edit.field&&Array.isArray(old))value=old.map(item=>record(item).id===edit.itemId?{...record(item),[edit.field!]:edit.value}:item);
                  return {...component,props:{...component.props,[edit.prop]:value}};
                })}:previous);
                return true;
              },
              async submit(){setSubmitted(true);return true;},
            }}/>:null}
            {submitted?<StatusPill colors={colors} tone="good" label="Preview submission received locally"/>:null}
          </View>
        </View>
      </View>
    </View>
  </ScrollView>;
}
