import { useState } from "react";
import { ScrollView, Text, View } from "react-native";
import type { SurfaceView, Json } from "../shared/surface";
import { body,border,caption,displayNumber,divider,heading,inset,numeric,row,space,stack,toneColor,type Colors } from "./design";
import { record } from "./surface-controller";
import { CalendarGrid } from "./calendar-grid";
import { ProgressTrack,StatusPill } from "./presentation";
import { spreadWidths } from "./responsive";

type Component = SurfaceView["components"][number];
const list = (value:Json|undefined) => Array.isArray(value)?value:[];
const display = (value:Json|undefined) => value===null||value===undefined?"—":String(value);
const number = (value:Json|undefined) => typeof value==="number"?value:0;

export function Visual({component,colors}:{component:Component;colors:Colors}) {
  const p=component.props;
  const [available,setAvailable]=useState(0);
  const title=<Text style={heading(colors)}>{display(p.title)}</Text>;
  switch(component.type) {
    case "Metric":
      return <View style={{gap:6}}>
        <Text style={caption(colors)}>{display(p.title)}</Text>
        <Text style={displayNumber(colors)}>{display(p.value)}</Text>
        {p.note?<Text style={body(colors)}>{display(p.note)}</Text>:null}
      </View>;
    case "Badge":
      return <StatusPill colors={colors} tone={p.tone} label={display(p.text)}/>;
    case "Callout": {
      const color=toneColor(colors,p.tone);
      return <View style={{...inset(colors),borderLeftWidth:3,borderLeftColor:color,gap:6}}>
        <Text style={heading(colors)}>{display(p.title)}</Text>
        <Text style={body(colors)}>{display(p.text)}</Text>
      </View>;
    }
    case "Progress": {
      const pct=Math.min(100,Math.max(0,number(p.value)/number(p.max)*100));
      return <View style={stack}>
        {title}
        <View style={[row,{justifyContent:"space-between",alignItems:"baseline"}]}>
          <Text style={displayNumber(colors)}>{Math.round(pct)}%</Text>
          <Text style={caption(colors)}>{display(p.value)} / {display(p.max)}</Text>
        </View>
        <ProgressTrack colors={colors} value={number(p.value)} max={number(p.max)} tone={pct===100?"good":"info"}/>
      </View>;
    }
    case "Table": {
      const columns=list(p.columns), rows=list(p.rows).map(list);
      const minimums=columns.map((label,index)=>Math.min(240,Math.max(92,Math.max(display(label).length,...rows.map(r=>display(r[index]).length))*7+24)));
      const widths=spreadWidths(minimums,available-2);
      const numericColumn=columns.map((_,index)=>rows.length>0&&rows.every(r=>typeof r[index]==="number"));
      return <View style={stack}>
        <View style={[row,{justifyContent:"space-between"}]}>{title}<StatusPill colors={colors} label={rows.length+" rows"}/></View>
        <ScrollView horizontal onLayout={event=>setAvailable(event.nativeEvent.layout.width)} showsHorizontalScrollIndicator={widths.reduce((total,width)=>total+width,2)>available+1}>
          <View style={{...border(colors),overflow:"hidden"}}>
            <View style={{flexDirection:"row",backgroundColor:colors.surface2}}>
              {columns.map((label,index)=><Text key={index} style={[caption(colors),{width:widths[index],padding:12,fontWeight:"600",textAlign:numericColumn[index]?"right":"left"}]}>{display(label)}</Text>)}
            </View>
            {rows.map((cells,index)=><View key={index} style={{flexDirection:"row",...divider(colors),backgroundColor:index%2?colors.surface1:colors.surface0}}>
              {cells.map((cell,column)=><Text key={column} style={[body(colors),numeric,{width:widths[column],padding:12,textAlign:numericColumn[column]?"right":"left"}]}>{display(cell)}</Text>)}
            </View>)}
          </View>
        </ScrollView>
        {!rows.length?<Text style={caption(colors)}>No rows to display.</Text>:null}
      </View>;
    }
    case "Timeline": {
      const items=list(p.items).map(record);
      return <View style={stack}>{title}
        {items.map((item,index)=><View key={index} style={{flexDirection:"row",gap:12}}>
          <View style={{width:18,alignItems:"center"}}>
            <View style={{width:12,height:12,borderRadius:6,borderWidth:3,borderColor:colors.accent,backgroundColor:colors.surface1,marginTop:4}}/>
            {index<items.length-1?<View style={{width:1,flex:1,backgroundColor:colors.border}}/>:null}
          </View>
          <View style={{flex:1,gap:4,paddingBottom:8}}>
            <Text style={caption(colors)}>{display(item.time)}</Text>
            <Text style={heading(colors)}>{display(item.title)}</Text>
            <Text style={body(colors)}>{display(item.text)}</Text>
          </View>
        </View>)}
        {!items.length?<Text style={caption(colors)}>No activity yet.</Text>:null}
      </View>;
    }
    case "Board": {
      const columns=list(p.columns),widths=spreadWidths(columns.map(()=>176),available,space.md);
      return <View style={stack}>{title}
        <ScrollView horizontal onLayout={event=>setAvailable(event.nativeEvent.layout.width)} showsHorizontalScrollIndicator={widths.reduce((total,width)=>total+width,0)+space.md*Math.max(0,widths.length-1)>available+1}><View style={{flexDirection:"row",gap:space.md}}>
          {columns.map((value,index)=>{
            const col=record(value),items=list(col.items);
            return <View key={index} style={{...inset(colors),width:widths[index],gap:8}}>
              <View style={[row,{justifyContent:"space-between"}]}><Text style={[heading(colors),{flex:1}]}>{display(col.title)}</Text><StatusPill colors={colors} label={String(items.length)}/></View>
              {items.map((item,i)=><View key={i} style={{...border(colors),padding:12,backgroundColor:colors.surface0,minHeight:52,justifyContent:"center"}}><Text style={body(colors)}>{display(item)}</Text></View>)}
              {!items.length?<Text style={caption(colors)}>No cards</Text>:null}
            </View>;
          })}
        </View></ScrollView>
      </View>;
    }
    case "Calendar": {
      const events=list(p.events).map(record);
      return <View style={stack}>
        <View style={[row,{justifyContent:"space-between"}]}>{title}<StatusPill colors={colors} label={display(p.month)} tone="info"/></View>
        <CalendarGrid month={display(p.month)} dates={events.map(event=>display(event.date))} colors={colors}/>
        {events.map((event,index)=><View key={index} style={[row,{...(index?divider(colors):{}),paddingTop:8}]}>
          <View style={{...inset(colors),padding:8}}><Text style={[caption(colors),numeric]}>{display(event.date)}</Text></View>
          <Text style={[body(colors),{flex:1}]}>{display(event.title)}</Text>
        </View>)}
        {!events.length?<Text style={caption(colors)}>No events scheduled.</Text>:null}
      </View>;
    }
    default:return null;
  }
}
