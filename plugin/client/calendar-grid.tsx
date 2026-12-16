import { useState } from "react";
import { Pressable,Text,View } from "react-native";
import { hasMaterial,isDesktop,controlRadius,caption,numeric,sizeStep,type Colors } from "./design";
import { HoverTip } from "./hover-tip";
import { controlBoxFor } from "./presentation";

type CalendarEvent = { id: string; date: string; title: string };

export function eventDateLabel(date:string,ko?:boolean) {
  const value=new Date(date+"T00:00:00Z");
  if (!Number.isFinite(value.getTime())) return date;
  return value.toLocaleDateString(ko?"ko-KR":"en-US",{year:"numeric",month:"long",day:"numeric",weekday:"long",timeZone:"UTC"});
}

export function useEventSelection() {
  const [day, setDay] = useState<string>();
  const [selected, setSelected] = useState<string>();
  function pickDay(date?: string) {
    setDay(date === day ? undefined : date);
    setSelected(undefined);
  }
  function pickEvent(id: string) {
    setSelected(id === selected ? undefined : id);
  }
  return {day, selected, pickDay, pickEvent, setDay};
}

export function CalendarGrid({month,events=[],colors,onPick,selected,ko}:{
  month:string;events?:readonly CalendarEvent[];colors:Colors;onPick?:(date:string)=>void;selected?:string;ko?:boolean;
}) {
  const [hover, setHover] = useState<string>();
  const first=new Date(month+"-01T00:00:00Z"),last=new Date(first);
  last.setUTCMonth(last.getUTCMonth()+1,0);
  const start=first.getUTCDay(),count=last.getUTCDate();
  const cells=Array.from({length:Math.ceil((start+count)/7)*7},(_,i)=>i-start+1);
  const now=new Date();
  const today=[String(now.getFullYear()).padStart(4,"0"),String(now.getMonth()+1).padStart(2,"0"),String(now.getDate()).padStart(2,"0")].join("-");
  const weekdays=ko?["일","월","화","수","목","금","토"]:["Sun","Mon","Tue","Wed","Thu","Fri","Sat"];
  const titles = new Map<string,string[]>();
  for (const {date,title} of events) {
    const items = titles.get(date);
    if (items) items.push(title);
    else titles.set(date,[title]);
  }
  const tip = hover && titles.get(hover);
  const slot = hover?.startsWith(month+"-") ? start+Number(hover.slice(-2))-1 : -1;
  const column = Math.max(0,slot%7);
  const offset = (Math.min(column,6-column)*100/7+"%") as `${number}%`;
  const cellHeight=controlBoxFor(colors).minHeight;
  return <View style={{gap:sizeStep(colors,4,5,6)}}>
    <View style={{flexDirection:"row",gap:3}}>{weekdays.map(day=><Text key={day} style={[caption(colors),{flex:1,textAlign:"center",fontSize:sizeStep(colors,10,11,13)}]}>{day}</Text>)}</View>
    {Array.from({length:cells.length/7},(_,week)=>{
      const showTip = tip && week===Math.floor(slot/7);
      return <View key={week} style={{flexDirection:"row",gap:3,zIndex:showTip?1:0}}>
        {cells.slice(week*7,week*7+7).map((day,index)=>{
          if(day<1 || day>count) return <View key={index} style={{flex:1,minWidth:0}}/>;
          const date=month+"-"+String(day).padStart(2,"0"),size=titles.get(date)?.length??0,chosen=selected===date,isToday=date===today;
          return <Pressable key={index} disabled={!onPick} accessibilityRole="button"
            accessibilityLabel={date+(size?", "+size+(ko?"개 일정":" events"):"")} accessibilityState={{selected:chosen,disabled:!onPick}}
            onHoverIn={()=>setHover(date)} onHoverOut={()=>setHover(undefined)} onFocus={()=>setHover(date)} onBlur={()=>setHover(undefined)}
            onPress={()=>{setHover(undefined);onPick?.(date);}}
            style={({pressed})=>({flex:1,minWidth:0,minHeight:cellHeight,borderRadius:colors.styleId==="glass"?cellHeight/2:isDesktop(colors)?controlRadius(colors):sizeStep(colors,6,7,8),borderWidth:1,
              borderColor:isToday||hover===date?colors.accent:hasMaterial(colors)?"transparent":colors.border,
              backgroundColor:chosen?colors.accent:pressed||hover===date?colors.surface2:hasMaterial(colors)?size?colors.accentSoft:"transparent":colors.surface0,justifyContent:"center",gap:4})}>
            <Text style={[caption(colors),numeric,{textAlign:"center",fontWeight:isToday||chosen?"700":"400",color:chosen?colors.accentForeground:colors.foreground}]}>{day}</Text>
            {size>0?<View style={{flexDirection:"row",justifyContent:"center",gap:2}}>{Array.from({length:Math.min(3,size)},(_,i)=><View key={i} style={{height:4,width:4,borderRadius:2,backgroundColor:chosen?colors.accentForeground:colors.accent}}/>)}</View>:null}
          </Pressable>;
        })}
        {showTip?<View pointerEvents="none" style={{position:"absolute",left:0,right:0,bottom:"100%",marginBottom:5,
          alignItems:column<3?"flex-start":column>3?"flex-end":"center",
          paddingLeft:column<3?offset:0,paddingRight:column>3?offset:0}}>
          <HoverTip colors={colors} text={tip.length>5?[...tip.slice(0,4),"+"+(tip.length-4)].join("\n"):tip.join("\n")}/>
        </View>:null}
      </View>;
    })}
  </View>;
}

export function shiftMonth(month:string,offset:number):string {
  const date=new Date(month+"-01T00:00:00Z");
  date.setUTCMonth(date.getUTCMonth()+offset);
  return date.getUTCFullYear()<0||date.getUTCFullYear()>9999?month:date.toISOString().slice(0,7);
}
