import { useMemo, useState, type ReactNode } from "react";
import { Platform, Pressable, ScrollView, Text, View, type LayoutChangeEvent } from "react-native";
import type { SurfaceView, Json } from "../shared/surface";
import { isDesktop,desktopPanel,hasMaterial,metricFinish,materialInset,materialPanel,body,border,caption,cardRadius,controlRadius,displayNumber,displayValue,divider,headerBand,headerText,heading,inset,numeric,row,space,stack,toneColor,seriesColor,sizeSpace,sizeStep,sizedStyle,type Colors } from "./design";
import { record } from "./surface-controller";
import type { useExplore } from "./explore-table";
import { CalendarGrid, eventDateLabel, useEventSelection } from "./calendar-grid";
import { controlBox,controlStack,useMobileLayout,ProgressTrack,StatusPill } from "./presentation";
import { dataStyle } from "./data-styles";
import { estimateTextWidth,spreadWidths,tableColumnWidths } from "./responsive";

type Component = SurfaceView["components"][number];
const list = (value:Json|undefined) => Array.isArray(value)?value:[];
const display = displayValue;
const number = (value:Json|undefined) => typeof value==="number"?value:0;

function EventCalendar({component,colors,ko}:{component:Component;colors:Colors;ko?:boolean}) {
  const {day,selected,pickDay,pickEvent}=useEventSelection();
  const mobile=useMobileLayout();
  const month=display(component.props.month);
  const events=list(component.props.events).map(record).map((event,index)=>({
    id:String(index),date:display(event.date),title:display(event.title),
  }));
  const visible=day?events.filter(event=>event.date===day):events;
  const style=dataStyle(colors.styleId,colors.size);
  const ledger=style.table==="grid", soft=style.table==="cards", editorial=style.table==="document", fieldwork=style.table==="rounded-header";
  return <View style={controlStack}>
    <View style={[row,{justifyContent:"space-between"}]}>
      <Text selectable style={heading(colors)}>{display(component.props.title)}</Text>
      <StatusPill colors={colors} label={day??month} tone="info"/>
    </View>
    <View style={hasMaterial(colors)?undefined:style.table==="framed"?{...inset(colors),padding:6}:ledger?{borderWidth:1,borderColor:colors.border,borderRadius:2,padding:4}:soft?{backgroundColor:colors.accentSoft??colors.surface1,borderRadius:10,padding:8}:fieldwork?{backgroundColor:colors.surface2,borderRadius:6,padding:5}:editorial?{borderTopWidth:2,borderTopColor:seriesColor(colors,0),paddingTop:8}:undefined}>
      <CalendarGrid month={month} events={events} colors={colors} selected={day} onPick={pickDay} ko={ko}/>
    </View>
    {visible.map((event,index)=>{
      const open=selected===event.id;
      return <View key={event.id} style={{gap:6}}>
        <Pressable accessibilityRole="button" accessibilityLabel={event.date+" "+event.title} accessibilityState={{expanded:open,selected:open}}
          onPress={()=>pickEvent(event.id)} style={({pressed})=>[row,controlBox,
            hasMaterial(colors)?{...materialInset(colors),borderRadius:10,paddingHorizontal:8}:soft?{backgroundColor:colors.surface1,borderRadius:10,paddingHorizontal:8}:ledger?{borderBottomWidth:1,borderBottomColor:colors.border}:
              editorial?{borderLeftWidth:2,borderLeftColor:seriesColor(colors,0),paddingLeft:10}:index?divider(colors):undefined,
            open||pressed?{backgroundColor:colors.accentSoft??colors.surface2}:undefined]}>
          {!day?<View style={{...inset(colors),paddingHorizontal:8,paddingVertical:2}}><Text style={[caption(colors),numeric]}>{mobile&&event.date.slice(0,4)===month.slice(0,4)?event.date.slice(5):event.date}</Text></View>:null}
          <Text selectable={open} numberOfLines={open?undefined:mobile?2:1} style={[body(colors),{flex:1}]}>{event.title}</Text>
          <Text style={caption(colors)}>{open?"▴":"▾"}</Text>
        </Pressable>
        {open?<View style={{...inset(colors),gap:4}}>
          <Text selectable style={caption(colors)}>{eventDateLabel(event.date,ko)}</Text>
        </View>:null}
      </View>;
    })}
    {!visible.length?<Text selectable style={caption(colors)}>{ko?"일정이 없습니다.":"No events scheduled."}</Text>:null}
  </View>;
}

type VisualProps = {
  component:Component;colors:Colors;ko?:boolean;sorting?:Pick<ReturnType<typeof useExplore>,"sort"|"toggleSort">;
  inspect?:{selected:number;toggle:(index:number)=>void;question:(index:number)=>ReactNode};
};

export function Visual({component,colors,ko,sorting,inspect}:VisualProps) {
  const mobile=useMobileLayout();
  const p=component.props;
  const studio=colors.styleId==="studio";
  const pad=(n:number)=>sizeSpace(colors,n);
  const [available,setAvailable]=useState(0);
  const title=<Text selectable style={heading(colors)}>{display(p.title)}</Text>;
  switch(component.type) {
    case "Metric": {
      const measure = (event: LayoutChangeEvent) => setAvailable(event.nativeEvent.layout.width);
      const ledger=colors.styleId==="ledger", soft=colors.styleId==="soft", editorial=colors.styleId==="editorial";
      const field=colors.styleId==="fieldwork";
      const tone=p.tone && p.tone!=="neutral" ? toneColor(colors,p.tone) : undefined;
      const label=<Text selectable style={[caption(colors),{fontWeight:"600"},field||soft||ledger?{color:colors.foreground}:undefined]}>{display(p.title)}</Text>;
      const value=<Text selectable style={[displayNumber(colors),mobile&&!ledger?sizedStyle(colors,{fontSize:available>230?25:20,lineHeight:available>230?32:26}):null,tone&&!studio?{color:tone}:undefined]}>{display(p.value)}</Text>;
      const note=p.note?<Text selectable style={caption(colors)}>{display(p.note)}</Text>:null;
      if(isDesktop(colors))return <View onLayout={measure} style={{...desktopPanel(colors,"well"),flexGrow:1,padding:pad(10),gap:pad(4)}}>
        {label}{value}{note}
      </View>;
      if(hasMaterial(colors)) {
        const glass=colors.styleId==="glass";
        return <View onLayout={measure} style={{...metricFinish(colors,tone),padding:pad(mobile?10:14),
          gap:glass?4:7,borderRadius:cardRadius(colors),flexGrow:1,alignItems:glass?"center":"stretch"}}>
          {label}{value}{note}
        </View>;
      }
      if(studio)return <View onLayout={measure} style={{...inset(colors),gap:6}}>
        <View style={[row,{flexWrap:"nowrap"}]}>
          {tone?<View style={{width:6,height:6,borderRadius:3,backgroundColor:tone}}/>:null}
          <View style={{flex:1}}>{label}</View>
        </View>
        <View style={[row,{alignItems:"baseline",justifyContent:"space-between"}]}>{value}{note}</View>
      </View>;
      if(ledger)return <View onLayout={measure} style={[row,{paddingVertical:pad(9),justifyContent:"space-between",flexWrap:"nowrap"}]}>
        <View style={[row,{flex:1,columnGap:10,rowGap:2}]}>
          <View style={{flexGrow:1,flexBasis:104}}>{label}</View>
          {note?<View style={{flexGrow:1,flexBasis:126}}>{note}</View>:null}
        </View>
        <View style={{minWidth:72,alignItems:"flex-end",maxWidth:"55%"}}>{value}</View>
      </View>;
      if(editorial)return <View onLayout={measure} style={{gap:4,borderTopWidth:1,borderTopColor:colors.border,paddingTop:pad(8)}}>
        {value}<Text selectable style={[body(colors),{fontWeight:"700"}]}>{display(p.title)}</Text>{note}
      </View>;
      return <View onLayout={measure} style={[{gap:4},field?{padding:pad(14),borderRadius:10,backgroundColor:colors.surface0,borderWidth:1,borderColor:colors.border}:
        soft?{padding:pad(16),borderRadius:12,backgroundColor:tone?colors.primarySoft:colors.secondarySoft,alignItems:"center"}:undefined,mobile&&{padding:pad(10),flexGrow:1}]}>
        {mobile&&available>230?<View style={[row,{justifyContent:"space-between"}]}>
          <View style={{gap:3,flexShrink:1}}>{label}{note}</View>{value}
        </View>:<>{label}{value}{note}</>}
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
      const glyphSize=sizeStep(colors,18,20,23);
      const frameStyle = studio || hasMaterial(colors) || isDesktop(colors)
        ? inset(colors)
        : colors.styleId==="paseo"
        ? {paddingVertical:pad(4)}
        : ledger
        ? {borderTopWidth:1,borderBottomWidth:1,borderColor:accentNotice?colors.accentBorder??colors.border:colors.border,paddingVertical:pad(10),paddingHorizontal:2,alignItems:"flex-start" as const}
        : editorial
          ? {borderLeftWidth:3,borderLeftColor:color,paddingLeft:pad(12),paddingVertical:pad(6),backgroundColor:"transparent"}
          : soft
            ? {borderRadius:pad(10),backgroundColor:colors.surface0,paddingHorizontal:pad(14),paddingVertical:pad(12)}
            : {borderWidth:1,borderColor:accentNotice?colors.accentBorder??colors.border:colors.border,borderRadius:cardRadius(colors),backgroundColor:accentNotice?colors.accentSoft??colors.surface1:colors.surface1,paddingHorizontal:pad(14),paddingVertical:pad(11)};
      return <View style={[{flexDirection:"row",gap:pad(10)},frameStyle,mobile&&!editorial&&{gap:pad(6),paddingHorizontal:pad(8)}]}>
        {!editorial ? (
          <View style={{width:glyphSize,height:glyphSize,borderRadius:studio?5:square&&!soft?4:glyphSize/2,borderWidth:studio?1:1.5,borderColor:color,backgroundColor:soft?colors.surface0:"transparent",alignItems:"center",justifyContent:"center",marginTop:1}}>
            <Text style={{color,fontSize:sizeStep(colors,10,11,13),lineHeight:sizeStep(colors,11,12,15),fontWeight:"700"}}>{glyph}</Text>
          </View>
        ) : null}
        <View style={{flex:1,gap:2}}>
          <Text selectable style={[heading(colors),sizedStyle(colors,{fontSize:14,lineHeight:20})]}>{display(p.title)}</Text>
          <Text selectable style={[body(colors),{color:colors.foregroundMuted}]}>{display(p.text)}</Text>
        </View>
      </View>;
    }
    case "Progress": {
      const max=number(p.max), value=number(p.value);
      const pct=max>0?Math.min(100,Math.max(0,value/max*100)):0;
      const editorial=colors.styleId==="editorial", field=colors.styleId==="fieldwork";
      const count=<Text selectable style={[caption(colors),numeric]}>{display(p.value)} / {display(p.max)}</Text>;
      const percent=<Text selectable style={[editorial||field?displayNumber(colors):heading(colors),numeric]}>{Math.round(pct)}%</Text>;
      const track=<ProgressTrack colors={colors} value={value} max={max} tone={pct===100?"good":"info"}/>;
      if(field)return <View style={[row,{gap:pad(16)}]}>
        {percent}
        <View style={{flex:1,minWidth:pad(120),gap:pad(7)}}>
          <View style={[row,{justifyContent:"space-between"}]}>{title}{count}</View>{track}
        </View>
      </View>;
      if(editorial)return <View style={{gap:pad(6)}}>
        <View style={[row,{justifyContent:"space-between",alignItems:"baseline"}]}>
          {title}<View style={[row,{alignItems:"baseline"}]}>{count}{percent}</View>
        </View>{track}
      </View>;
      return <View style={{gap:pad(8)}}>
        <View style={[row,{justifyContent:"space-between"}]}>
          {title}<View style={[row,{gap:pad(12)}]}>{count}{percent}</View>
        </View>{track}
      </View>;
    }
    case "Table": return <Table component={component} colors={colors} ko={ko} sorting={sorting} inspect={inspect}/>;
    case "Timeline": {
      const items=list(p.items).map(record);
      const style=dataStyle(colors.styleId,colors.size);
      const accent=colors.accentSecondary??seriesColor(colors,0);
      const ledger=style.timeline==="log", editorial=style.timeline==="rail", soft=style.timeline==="bubble", fieldwork=style.timeline==="ring";
      return <View style={sizedStyle(colors,stack)}>{title}
        <View style={studio?inset(colors):{gap:editorial?pad(10):0}}>{items.map((item,index)=> {
          const time=<Text selectable style={[caption(colors),numeric,editorial?{color:seriesColor(colors,0),fontWeight:"600"}:undefined]}>{display(item.time)}</Text>;
          const content=<View style={{flex:1,minWidth:0,gap:3}}>
            {!ledger?time:null}<Text selectable style={heading(colors)}>{display(item.title)}</Text><Text selectable style={body(colors)}>{display(item.text)}</Text>
          </View>;
          if(editorial)return <View key={index} style={{borderLeftWidth:2,borderLeftColor:accent,paddingLeft:pad(12),paddingVertical:pad(6)}}>{content}</View>;
          if(ledger)return <View key={index} style={{flexDirection:"row",alignItems:"flex-start",gap:pad(8),paddingVertical:pad(8),borderBottomWidth:1,borderBottomColor:colors.border}}>
            <View style={{width:pad(80),flexDirection:"row",alignItems:"center",gap:5}}>
              <View style={{width:style.marker,height:style.marker,borderRadius:2,backgroundColor:accent}}/><View style={{flex:1,minWidth:0}}>{time}</View>
            </View>
            {content}
          </View>;
          return <View key={index} style={{flexDirection:"row",gap:pad(10)}}>
            <View style={{width:18,alignItems:"center"}}>
              <View style={{width:style.marker,height:style.marker,borderRadius:style.timeline==="square"?2:style.marker/2,borderWidth:fieldwork?3:0,borderColor:accent,backgroundColor:studio && !index?colors.accentInk:fieldwork?colors.surface0:accent,marginTop:soft?13:4}}/>
              {index<items.length-1?<View style={{width:style.line,flex:1,marginBottom:soft?-13:-4,backgroundColor:studio?colors.border:colors.accentBorder??colors.border}}/>:null}
            </View>
            <View style={soft?{flex:1,minWidth:0,...(hasMaterial(colors)?materialInset(colors):{backgroundColor:colors.surface0}),borderRadius:10,padding:pad(12),marginBottom:4}:{flex:1,minWidth:0,paddingBottom:pad(8)}}>{content}</View>
          </View>;
        })}</View>
        {!items.length?<Text selectable style={caption(colors)}>No activity yet.</Text>:null}
      </View>;
    }
    case "Board": {
      const columns=list(p.columns),columnGap=pad(space.md),widths=spreadWidths(columns.map(()=>pad(176)),available,columnGap);
      const style=dataStyle(colors.styleId,colors.size);
      const ledger=style.table==="grid", soft=style.table==="cards", editorial=style.table==="document", fieldwork=style.table==="rounded-header";
      return <View style={sizedStyle(colors,stack)}>{title}
        <ScrollView horizontal onLayout={event=>setAvailable(event.nativeEvent.layout.width)} showsHorizontalScrollIndicator={widths.reduce((total,width)=>total+width,0)+columnGap*Math.max(0,widths.length-1)>available+1}><View style={{flexDirection:"row",gap:columnGap}}>
          {columns.map((value,index)=>{
            const col=record(value),items=list(col.items);
            return <View key={index} style={{width:widths[index],gap:pad(soft||studio?8:5),padding:pad(ledger?6:10),...(isDesktop(colors)?desktopPanel(colors,"well"):hasMaterial(colors)?{...materialPanel(colors),borderRadius:cardRadius(colors)}:studio?{...border(colors),backgroundColor:colors.surface1,borderRadius:cardRadius(colors)}:ledger?{borderWidth:1,borderColor:colors.border,borderRadius:2}:editorial?{borderTopWidth:2,borderTopColor:seriesColor(colors,0)}:fieldwork?{backgroundColor:colors.surface2,borderRadius:6}:soft?{backgroundColor:colors.accentSoft??colors.surface1,borderRadius:10}:{})}}>
              <View style={[row,{justifyContent:"space-between"},headerBand(colors),
                ledger?{margin:-pad(6),marginBottom:2,padding:pad(8)}:colors.styleId==="paseo"?{paddingBottom:6}:null]}>
                <Text selectable style={[heading(colors),{flex:1},ledger && headerText(colors)]}>{display(col.title)}</Text>
                <StatusPill colors={colors} label={String(items.length)}/>
              </View>
              {items.map((item,i)=><View key={i} style={{...(ledger?{borderWidth:1,borderColor:colors.border,borderRadius:2}:editorial?divider(colors):soft?{borderRadius:10}:fieldwork||studio?{...border(colors),borderRadius:6}:i?divider(colors):{}),padding:pad(ledger?6:12),...(hasMaterial(colors)?{...materialInset(colors),borderRadius:10,borderWidth:1}:{backgroundColor:soft?colors.surface1:colors.surface0}),minHeight:pad(52),justifyContent:"center"}}><Text selectable style={body(colors)}>{display(item)}</Text></View>)}
              {!items.length?<Text selectable style={caption(colors)}>No cards</Text>:null}
            </View>;
          })}
        </View></ScrollView>
      </View>;
    }
    case "Calendar": return <EventCalendar key={display(component.props.month)} component={component} colors={colors} ko={ko}/>;
    default:return null;
  }
}

function Table({component,colors,ko,sorting,inspect}:VisualProps) {
  const p=component.props;
  const mobile=useMobileLayout(), studio=colors.styleId==="studio";
  const pad=(n:number)=>sizeSpace(colors,n);
  const [available,setAvailable]=useState(0);
  const style=dataStyle(colors.styleId,colors.size);
  const ledger=style.table==="grid", editorial=style.table==="document", soft=style.table==="cards", fieldwork=style.table==="rounded-header";
  const sortWidth=sorting?(mobile?17:22):0;
  const {size}=colors;
  const {columns,rows,preferred,floors,numericColumn}=useMemo(()=>{
    const columns=list(p.columns), rows=list(p.rows).map(list);
    const preferred=columns.map((label,index)=>{
      const header=estimateTextWidth(display(label))+sortWidth;
      const content=Math.max(header,...rows.map(r=>estimateTextWidth(display(r[index]))));
      return sizeSpace({size},Math.min(220,Math.max(mobile?44:64,content+(mobile?12:20))));
    });
    const numericColumn=columns.map((_,index)=>rows.length>0&&rows.every(r=>typeof r[index]==="number"));
    const floors=preferred.map((width,i)=>numericColumn[i] ? width : Math.min(width,
      sizeSpace({size},Math.max(120,estimateTextWidth(display(columns[i]))+sortWidth+20))));
    return {columns,rows,preferred,floors,numericColumn};
  },[p.columns,p.rows,sortWidth,mobile,size]);
  const frameWidth=ledger||studio?2:0;
  const widths=tableColumnWidths(preferred,numericColumn,available-frameWidth,floors);
  const reflow=style.reflow&&available>0&&floors.reduce((a,b)=>a+b,0)>available-frameWidth;
  const headerStyle={flexDirection:"row" as const,
    backgroundColor:studio?colors.surface1:fieldwork?colors.surface2:soft?colors.accentSoft??colors.surface2:"transparent",
    borderTopLeftRadius:fieldwork?6:soft?10:0,borderTopRightRadius:fieldwork?6:soft?10:0,
    borderBottomLeftRadius:soft?10:0,borderBottomRightRadius:soft?10:0,
    borderBottomWidth:soft?0:editorial?2:1,borderBottomColor:editorial?seriesColor(colors,0):colors.border,
    ...headerBand(colors)};
  const cellStyle=(index:number)=>({width:widths[index],
    ...(Platform.OS==="web" ? {wordBreak:"keep-all",overflowWrap:"anywhere"} : {}),paddingHorizontal:pad(mobile?4:ledger?6:8),paddingVertical:style.rowPadding,
    textAlign:numericColumn[index]?"right" as const:"left" as const,
    ...(ledger&&index>0?{borderLeftWidth:1,borderLeftColor:colors.border}:{})});
  function tableRow(index:number,content:ReactNode) {
    if(!inspect)return <View key={index}>{content}</View>;
    const active=inspect.selected===index;
    return <View key={index}>
      <Pressable accessibilityRole="button" accessibilityState={{expanded:active,selected:active}}
        accessibilityLabel={(ko?"행 선택: ":"Select row: ")+display(rows[index][0])}
        onPress={()=>inspect.toggle(index)}
        style={({pressed})=>[Platform.OS==="web"?undefined:{minHeight:44,justifyContent:"center"},
          {backgroundColor:active||pressed?colors.accentSoft??colors.surface2:undefined}]}>
        {content}
      </Pressable>
      {active?<View style={{padding:8,width:available?available-frameWidth:undefined}}>{inspect.question(index)}</View>:null}
    </View>;
  }
  const headers=columns.map((label,index)=>{
    const active=sorting?.sort?.column===index;
    const direction=active ? sorting.sort?.descending?" ↓":" ↑" : " ↕";
    const text=<Text style={[caption(colors),{fontWeight:"600",textAlign:numericColumn[index]?"right":"left",color:active?colors.foreground:colors.foregroundMuted},ledger||colors.styleId==="paseo"?headerText(colors):null]}>
      {display(label)}{sorting?direction:""}
    </Text>;
    if(!sorting)return <View key={index} style={cellStyle(index)}>{text}</View>;
    return <Pressable key={index} accessibilityRole="button"
      accessibilityLabel={(ko?"정렬: ":"Sort by ")+display(label)+(active?sorting.sort?.descending?ko?", 내림차순":", descending":ko?", 오름차순":", ascending":"")}
      accessibilityState={{selected:active}} onPress={()=>sorting.toggleSort(index)}
      style={({pressed})=>[reflow?{paddingHorizontal:8,borderRadius:controlRadius(colors),backgroundColor:colors.surface2}:cellStyle(index),controlBox,{justifyContent:"center"},
        pressed||active?{backgroundColor:colors.accentSoft??colors.surface1}:undefined]}>
      {text}
    </Pressable>;
  });
  return <View style={sizedStyle(colors,stack)} onLayout={event=>setAvailable(event.nativeEvent.layout.width)}>
    {reflow&&sorting?<View style={[row,{gap:5}]}><Text style={caption(colors)}>{ko?"정렬":"Sort"}</Text>{headers}</View>:null}
    {reflow?<View style={studio?{...border(colors),backgroundColor:colors.surface0}:{gap:soft?6:0}}>{rows.map((cells,index)=>tableRow(index,<View
      style={studio?{...(index?divider(colors):{}),padding:pad(10),gap:pad(5)}:soft?{...(hasMaterial(colors)?materialInset(colors):{backgroundColor:colors.surface0}),borderRadius:10,padding:pad(10),gap:pad(5)}:{...divider(colors),paddingVertical:pad(10),gap:pad(5)}}>
      <Text selectable style={[heading(colors),fieldwork?{backgroundColor:colors.surface2,borderRadius:6,padding:6}:undefined]}>{display(cells[0])}</Text>
      {columns.slice(1).map((label,i)=><View key={i} style={{flexDirection:"row",gap:12,alignItems:"baseline",justifyContent:"space-between"}}><Text selectable style={[caption(colors),{width:"28%"}]}>{display(label)}</Text><Text selectable style={[body(colors),numeric,{textAlign:numericColumn[i+1]?"right":"left",flex:1,minWidth:0}]}>{display(cells[i+1])}</Text></View>)}
    </View>))}</View>:<ScrollView horizontal showsHorizontalScrollIndicator={widths.reduce((total,width)=>total+width,frameWidth)>available+1}>
      <View style={studio?{...border(colors),backgroundColor:colors.surface0,overflow:"hidden"}:ledger?{borderWidth:1,borderColor:colors.border,borderRadius:2,overflow:"hidden"}:{gap:soft?6:0}}>
        <View style={headerStyle}>
          {headers}
        </View>
        {rows.map((cells,index)=>tableRow(index,<View style={{flexDirection:"row",
          ...(soft?{backgroundColor:colors.surface1,borderRadius:10,...(hasMaterial(colors)?materialInset(colors):{})}:index?divider(colors):{})}}>
          {cells.map((cell,column)=><Text selectable key={column} style={[body(colors),numeric,cellStyle(column),editorial&&column===0?{fontWeight:"700"}:undefined]}>{display(cell)}</Text>)}
        </View>))}
      </View>
    </ScrollView>}
    {!rows.length?<Text selectable style={caption(colors)}>No rows to display.</Text>:null}
  </View>;
}
