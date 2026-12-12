import { useState } from "react";
import { ScrollView, Text, View } from "react-native";
import type { SurfaceView, Json } from "../shared/surface";
import { body,border,caption,cardRadius,displayNumber,displayValue,divider,heading,inset,numeric,row,space,stack,toneColor,seriesColor,type Colors } from "./design";
import { contrastForeground } from "./theme";
import { record } from "./surface-controller";
import { CalendarGrid } from "./calendar-grid";
import { ProgressTrack,StatusPill } from "./presentation";
import { dataStyle } from "./data-styles";
import { estimateTextWidth,spreadWidths,tableColumnWidths } from "./responsive";

type Component = SurfaceView["components"][number];
const list = (value:Json|undefined) => Array.isArray(value)?value:[];
const display = displayValue;
const number = (value:Json|undefined) => typeof value==="number"?value:0;

export function Visual({component,colors}:{component:Component;colors:Colors}) {
  const p=component.props;
  const [available,setAvailable]=useState(0);
  const title=<Text style={heading(colors)}>{display(p.title)}</Text>;
  switch(component.type) {
    case "Metric": {
      const ledger=colors.styleId==="ledger", soft=colors.styleId==="soft", editorial=colors.styleId==="editorial";
      const field=colors.styleId==="fieldwork";
      const tone=p.tone && p.tone!=="neutral" ? toneColor(colors,p.tone) : undefined;
      const highlighted=field && p.tone==="info";
      const panel=highlighted?colors.highlight??colors.accent:colors.surface0;
      const ink=highlighted?contrastForeground(panel):colors.foreground;
      const label=<Text style={[caption(colors),{fontWeight:"600"},field||soft||ledger?{color:ink}:undefined]}>{display(p.title)}</Text>;
      const value=<Text style={[displayNumber(colors),highlighted||soft&&p.tone==="info"?{color:ink}:tone?{color:tone}:undefined]}>{display(p.value)}</Text>;
      const note=p.note?<Text style={[caption(colors),highlighted?{color:ink}:undefined]}>{display(p.note)}</Text>:null;
      if(ledger)return <View style={[row,{paddingVertical:9,justifyContent:"space-between",flexWrap:"nowrap"}]}>
        <View style={[row,{flex:1,columnGap:10,rowGap:2}]}>
          <View style={{flexGrow:1,flexBasis:104}}>{label}</View>
          {note?<View style={{flexGrow:1,flexBasis:126}}>{note}</View>:null}
        </View>
        <View style={{minWidth:72,alignItems:"flex-end",maxWidth:"55%"}}>{value}</View>
      </View>;
      if(editorial)return <View style={{gap:4,borderTopWidth:1,borderTopColor:colors.border,paddingTop:8}}>
        {value}<Text style={[body(colors),{fontWeight:"700"}]}>{display(p.title)}</Text>{note}
      </View>;
      return <View style={[{gap:4},field?{padding:14,borderRadius:10,backgroundColor:panel,borderWidth:1,borderColor:highlighted?panel:colors.border}:
        soft?{padding:16,borderRadius:20,backgroundColor:tone?colors.primarySoft:colors.secondarySoft,alignItems:"center"}:undefined]}>
        {label}{value}{note}
      </View>;
    }
    case "Badge":
      return <View style={row}><StatusPill colors={colors} tone={p.tone} label={display(p.text)}/></View>;
    case "Callout": {
      const color=toneColor(colors,p.tone);
      const accentNotice=p.tone!=="bad"&&p.tone!=="warn";
      const ledger=colors.styleId==="ledger";
      const editorial=colors.styleId==="editorial";
      const soft=colors.styleId==="soft";
      const glyph=p.tone==="good"?"✓":p.tone==="warn"?"!":p.tone==="bad"?"×":p.tone==="info"?"i":"—";
      const square=p.tone==="warn"||p.tone==="bad";
      const frameStyle = colors.styleId==="paseo"
        ? {flexDirection:"row" as const,gap:10,paddingVertical:4}
        : ledger
        ? {borderTopWidth:1,borderBottomWidth:1,borderColor:accentNotice?colors.accentBorder??colors.border:colors.border,paddingVertical:10,paddingHorizontal:2,flexDirection:"row" as const,alignItems:"flex-start" as const,gap:10}
        : editorial
          ? {borderLeftWidth:3,borderLeftColor:color,paddingLeft:12,paddingVertical:6,backgroundColor:"transparent",flexDirection:"row" as const,alignItems:"flex-start" as const,gap:10}
          : soft
            ? {borderRadius:14,backgroundColor:colors.surface0,paddingHorizontal:14,paddingVertical:12,flexDirection:"row" as const,alignItems:"flex-start" as const,gap:10}
            : {borderWidth:1,borderColor:accentNotice?colors.accentBorder??colors.border:colors.border,borderRadius:cardRadius(colors),backgroundColor:accentNotice?colors.accentSoft??colors.surface1:colors.surface1,paddingHorizontal:14,paddingVertical:11,flexDirection:"row" as const,alignItems:"flex-start" as const,gap:10};
      return <View style={frameStyle}>
        {!editorial ? (
          <View style={{width:20,height:20,borderRadius:soft?10:square?4:10,borderWidth:1.5,borderColor:color,backgroundColor:soft?colors.surface0:"transparent",alignItems:"center",justifyContent:"center",marginTop:1}}>
            <Text style={{color,fontSize:11,lineHeight:12,fontWeight:"700"}}>{glyph}</Text>
          </View>
        ) : null}
        <View style={{flex:1,gap:2}}>
          <Text style={[heading(colors),{fontSize:14,lineHeight:20}]}>{display(p.title)}</Text>
          <Text style={[body(colors),{color:colors.foregroundMuted}]}>{display(p.text)}</Text>
        </View>
      </View>;
    }
    case "Progress": {
      const max=number(p.max), value=number(p.value);
      const pct=max>0?Math.min(100,Math.max(0,value/max*100)):0;
      const editorial=colors.styleId==="editorial", field=colors.styleId==="fieldwork";
      const count=<Text style={[caption(colors),numeric]}>{display(p.value)} / {display(p.max)}</Text>;
      const percent=<Text style={[editorial||field?displayNumber(colors):heading(colors),numeric]}>{Math.round(pct)}%</Text>;
      const track=<ProgressTrack colors={colors} value={value} max={max} tone={pct===100?"good":"info"}/>;
      if(field)return <View style={[row,{gap:16}]}>
        {percent}
        <View style={{flex:1,minWidth:120,gap:7}}>
          <View style={[row,{justifyContent:"space-between"}]}>{title}{count}</View>{track}
        </View>
      </View>;
      if(editorial)return <View style={{gap:6}}>
        <View style={[row,{justifyContent:"space-between",alignItems:"baseline"}]}>
          {title}<View style={[row,{alignItems:"baseline"}]}>{count}{percent}</View>
        </View>{track}
      </View>;
      return <View style={{gap:8}}>
        <View style={[row,{justifyContent:"space-between"}]}>
          {title}<View style={[row,{gap:12}]}>{count}{percent}</View>
        </View>{track}
      </View>;
    }
    case "Table": {
      const columns=list(p.columns), rows=list(p.rows).map(list);
      const style=dataStyle(colors.styleId);
      const ledger=style.table==="grid", editorial=style.table==="document", soft=style.table==="cards", fieldwork=style.table==="rounded-header";
      const minimums=columns.map((label,index)=>Math.min(220,Math.max(64,Math.max(estimateTextWidth(display(label)),...rows.map(r=>estimateTextWidth(display(r[index]))))+20)));
      const numericColumn=columns.map((_,index)=>rows.length>0&&rows.every(r=>typeof r[index]==="number"));
      const widths=tableColumnWidths(minimums,numericColumn,available-(ledger?2:0));
      const reflow=style.reflow&&available>0&&minimums.reduce((a,b)=>a+b,0)>available;
      const headerStyle={flexDirection:"row" as const,
        backgroundColor:fieldwork?colors.surface2:soft?colors.accentSoft??colors.surface2:"transparent",
        borderTopLeftRadius:fieldwork?6:soft?10:0,borderTopRightRadius:fieldwork?6:soft?10:0,
        borderBottomLeftRadius:soft?10:0,borderBottomRightRadius:soft?10:0,
        borderBottomWidth:soft?0:editorial?2:1,borderBottomColor:editorial?seriesColor(colors,0):colors.border};
      const cellStyle=(index:number)=>({width:widths[index],paddingHorizontal:ledger?6:8,paddingVertical:style.rowPadding,
        textAlign:numericColumn[index]?"right" as const:"left" as const,
        ...(ledger&&index>0?{borderLeftWidth:1,borderLeftColor:colors.border}:{})});
      return <View style={stack} onLayout={event=>setAvailable(event.nativeEvent.layout.width)}>
        {title}
        {reflow?<View style={{gap:soft?6:0}}>{rows.map((cells,index)=><View key={index}
          style={soft?{backgroundColor:colors.surface0,borderRadius:10,padding:10,gap:5}:{...divider(colors),paddingVertical:10,gap:5}}>
          <Text style={[heading(colors),fieldwork?{backgroundColor:colors.surface2,borderRadius:6,padding:6}:undefined]}>{display(cells[0])}</Text>
          {columns.slice(1).map((label,i)=><View key={i} style={{flexDirection:"row",gap:12,alignItems:"baseline",justifyContent:"space-between"}}><Text style={[caption(colors),{flexShrink:1}]}>{display(label)}</Text><Text style={[body(colors),numeric,{textAlign:"right",flexShrink:1,minWidth:0}]}>{display(cells[i+1])}</Text></View>)}
        </View>)}</View>:<ScrollView horizontal showsHorizontalScrollIndicator={widths.reduce((total,width)=>total+width,ledger?2:0)>available+1}>
          <View style={ledger?{borderWidth:1,borderColor:colors.border,borderRadius:2,overflow:"hidden"}:{gap:soft?6:0}}>
            <View style={headerStyle}>
              {columns.map((label,index)=><Text key={index} style={[caption(colors),cellStyle(index),{fontWeight:"600"}]}>{display(label)}</Text>)}
            </View>
            {rows.map((cells,index)=><View key={index} style={{flexDirection:"row",
              ...(soft?{backgroundColor:colors.surface1,borderRadius:10}:index?divider(colors):{})}}>
              {cells.map((cell,column)=><Text key={column} style={[body(colors),numeric,cellStyle(column),editorial&&column===0?{fontWeight:"700"}:undefined]}>{display(cell)}</Text>)}
            </View>)}
          </View>
        </ScrollView>}
        {!rows.length?<Text style={caption(colors)}>No rows to display.</Text>:null}
      </View>;
    }
    case "Timeline": {
      const items=list(p.items).map(record);
      const style=dataStyle(colors.styleId);
      const accent=colors.accentSecondary??seriesColor(colors,0);
      const ledger=style.timeline==="log", editorial=style.timeline==="rail", soft=style.timeline==="bubble", fieldwork=style.timeline==="ring";
      return <View style={stack}>{title}
        <View style={{gap:editorial?10:0}}>{items.map((item,index)=> {
          const time=<Text style={[caption(colors),numeric,editorial?{color:seriesColor(colors,0),fontWeight:"600"}:undefined]}>{display(item.time)}</Text>;
          const content=<View style={{flex:1,minWidth:0,gap:3}}>
            {!ledger?time:null}<Text style={heading(colors)}>{display(item.title)}</Text><Text style={body(colors)}>{display(item.text)}</Text>
          </View>;
          if(editorial)return <View key={index} style={{borderLeftWidth:2,borderLeftColor:accent,paddingLeft:12,paddingVertical:6}}>{content}</View>;
          if(ledger)return <View key={index} style={{flexDirection:"row",alignItems:"flex-start",gap:8,paddingVertical:8,borderBottomWidth:1,borderBottomColor:colors.border}}>
            <View style={{width:80,flexDirection:"row",alignItems:"center",gap:5}}>
              <View style={{width:style.marker,height:style.marker,borderRadius:2,backgroundColor:accent}}/><View style={{flex:1,minWidth:0}}>{time}</View>
            </View>
            {content}
          </View>;
          return <View key={index} style={{flexDirection:"row",gap:10}}>
            <View style={{width:18,alignItems:"center"}}>
              <View style={{width:style.marker,height:style.marker,borderRadius:style.marker/2,borderWidth:fieldwork?3:0,borderColor:accent,backgroundColor:fieldwork?colors.surface0:accent,marginTop:soft?13:4}}/>
              {index<items.length-1?<View style={{width:style.line,flex:1,marginBottom:soft?-13:-4,backgroundColor:colors.accentBorder??colors.border}}/>:null}
            </View>
            <View style={soft?{flex:1,minWidth:0,backgroundColor:colors.surface0,borderRadius:12,padding:12,marginBottom:4}:{flex:1,minWidth:0,paddingBottom:8}}>{content}</View>
          </View>;
        })}</View>
        {!items.length?<Text style={caption(colors)}>No activity yet.</Text>:null}
      </View>;
    }
    case "Board": {
      const columns=list(p.columns),widths=spreadWidths(columns.map(()=>176),available,space.md);
      const style=dataStyle(colors.styleId);
      const ledger=style.table==="grid", soft=style.table==="cards", editorial=style.table==="document", fieldwork=style.table==="rounded-header";
      return <View style={stack}>{title}
        <ScrollView horizontal onLayout={event=>setAvailable(event.nativeEvent.layout.width)} showsHorizontalScrollIndicator={widths.reduce((total,width)=>total+width,0)+space.md*Math.max(0,widths.length-1)>available+1}><View style={{flexDirection:"row",gap:space.md}}>
          {columns.map((value,index)=>{
            const col=record(value),items=list(col.items);
            return <View key={index} style={{width:widths[index],gap:soft?8:5,padding:ledger?6:10,...(ledger?{borderWidth:1,borderColor:colors.border,borderRadius:2}:editorial?{borderTopWidth:2,borderTopColor:seriesColor(colors,0)}:fieldwork?{backgroundColor:colors.surface2,borderRadius:6}:soft?{backgroundColor:colors.accentSoft??colors.surface1,borderRadius:12}:{})}}>
              <View style={[row,{justifyContent:"space-between"}]}><Text style={[heading(colors),{flex:1}]}>{display(col.title)}</Text><StatusPill colors={colors} label={String(items.length)}/></View>
              {items.map((item,i)=><View key={i} style={{...(ledger?{borderWidth:1,borderColor:colors.border,borderRadius:2}:editorial?divider(colors):soft?{borderRadius:10}:fieldwork?{...border(colors),borderRadius:6}:divider(colors)),padding:ledger?6:12,backgroundColor:soft?colors.surface1:colors.surface0,minHeight:52,justifyContent:"center"}}><Text style={body(colors)}>{display(item)}</Text></View>)}
              {!items.length?<Text style={caption(colors)}>No cards</Text>:null}
            </View>;
          })}
        </View></ScrollView>
      </View>;
    }
    case "Calendar": {
      const events=list(p.events).map(record);
      const style=dataStyle(colors.styleId);
      const ledger=style.table==="grid", soft=style.table==="cards", editorial=style.table==="document", fieldwork=style.table==="rounded-header";
      return <View style={stack}>
        <View style={[row,{justifyContent:"space-between"}]}>{title}<StatusPill colors={colors} label={display(p.month)} tone="info"/></View>
        <View style={ledger?{borderWidth:1,borderColor:colors.border,borderRadius:2,padding:4}:soft?{backgroundColor:colors.accentSoft??colors.surface1,borderRadius:12,padding:8}:fieldwork?{backgroundColor:colors.surface2,borderRadius:6,padding:5}:editorial?{borderTopWidth:2,borderTopColor:seriesColor(colors,0),paddingTop:8}:undefined}><CalendarGrid month={display(p.month)} dates={events.map(event=>display(event.date))} colors={colors}/></View>
        {events.map((event,index)=><View key={index} style={[row,soft?{backgroundColor:colors.surface1,borderRadius:10,padding:8}:ledger?{borderBottomWidth:1,borderBottomColor:colors.border,paddingVertical:6}:editorial?{borderLeftWidth:2,borderLeftColor:seriesColor(colors,0),paddingLeft:10,paddingVertical:8}:{...(index?divider(colors):{}),paddingTop:8}]}>
          <View style={{...inset(colors),padding:8}}><Text style={[caption(colors),numeric]}>{display(event.date)}</Text></View>
          <Text style={[body(colors),{flex:1}]}>{display(event.title)}</Text>
        </View>)}
        {!events.length?<Text style={caption(colors)}>No events scheduled.</Text>:null}
      </View>;
    }
    default:return null;
  }
}
