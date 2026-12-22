import { useMemo,useState } from "react";
import { Pressable,Text,View } from "react-native";
import { ScrollView } from "@getpaseo/plugin/client/ui";
import type { PluginScreenProps } from "@getpaseo/plugin/client";
import { gallery as samples } from "../shared/gallery";
import { TransientProgram } from "./inline";
import { useUiPreferences } from "./preferences";
import { body,border,caption,card,controlRadius,divider,heading,space,row } from "./design";
import { Action, StatusPill } from "./presentation";
import { componentThemeIds,defaultComponentThemes,themeColors,type ComponentThemeSetting } from "./theme";
import { settingsCopy } from "./i18n";

const gallery = samples.filter(sample => sample.id !== "card-preview" && sample.id !== "cache-cost");

export function GalleryScreen({theme,layout}:PluginScreenProps) {
  const {preferences,ko}=useUiPreferences();
  const copy=settingsCopy[ko?"ko":"en"];
  const [picked,setPicked]=useState<ComponentThemeSetting>("inherit");
  const themeOverride=picked==="inherit"?undefined:picked;
  const activeTheme=themeOverride??(preferences.status==="ready"?preferences.values.theme:"fieldwork");
  const activeAccent=preferences.status==="ready"?preferences.values.accent:"paseo";
  const activeSecondary=preferences.status==="ready"?preferences.values.secondaryAccent:"auto";
  const activeSizes=preferences.status==="ready"?preferences.values.componentSizes:undefined;
  const colors=useMemo(()=>themeColors(theme.colors,activeTheme,activeAccent,activeSecondary),[theme.colors,activeTheme,activeAccent,activeSecondary]);
  const [selected,setSelected]=useState<string>(gallery[0].id);
  const [generation,setGeneration]=useState(0);
  const [showSource,setShowSource]=useState(false);
  const [narrow,setNarrow]=useState(false);
  const sample=gallery.find(item=>item.id===selected)!;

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
            <View accessibilityRole="radiogroup" accessibilityLabel={copy.galleryTheme} style={[row,{gap:6}]}>
              <Text style={[caption(colors),{marginRight:4}]}>{copy.galleryTheme}</Text>
              {componentThemeIds.map(id=>{
                const checked=picked===id;
                const label=id==="inherit"?copy.followSettings:copy.themes[id].label;
                return <Pressable key={id} accessibilityRole="radio" accessibilityLabel={label}
                  aria-checked={checked} accessibilityState={{checked}} onPress={()=>setPicked(id)}
                  style={({pressed})=>({...border(colors),justifyContent:"center",minHeight:layout.compact?40:34,
                    paddingHorizontal:10,borderColor:checked?colors.accentInk:colors.border,
                    backgroundColor:checked?colors.accentSoft:pressed?colors.surface2:colors.surface0})}>
                  <Text style={[caption(colors),{fontWeight:checked?"700":"500",color:checked?colors.accentInk:colors.foreground}]}>{label}</Text>
                </Pressable>;
              })}
            </View>
            {showSource?<ScrollView horizontal><Text selectable style={{...body(colors),...border(colors),backgroundColor:colors.surface0,padding:space.md}}>{["```openui-lang",sample.source,"```"].join("\n")}</Text></ScrollView>:null}
          </View>
          <View style={{...border(colors),padding:12,backgroundColor:colors.surface0,width:"100%",maxWidth:narrow?360:undefined,alignSelf:"center",gap:12}}>
            <View style={[row,{justifyContent:"space-between"}]}><Text style={caption(colors)}>LIVE PREVIEW</Text><StatusPill colors={colors} label={narrow?"Narrow":"Responsive"}/></View>
            <TransientProgram key={selected+":"+generation} colors={theme.colors} source={sample.source} compact={selected==="report"}
              themeOverride={themeOverride} secondaryAccentOverride={activeSecondary} componentSizesOverride={activeSizes}
              componentThemesOverride={themeOverride?defaultComponentThemes:undefined}/>
          </View>
        </View>
      </View>
    </View>
  </ScrollView>;
}
