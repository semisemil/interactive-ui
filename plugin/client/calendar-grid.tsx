import { Pressable,Text,View } from "react-native";
import { caption,numeric,type Colors } from "./design";

export function CalendarGrid({month,dates,colors,onPick,selected}:{month:string;dates:readonly string[];colors:Colors;onPick?:(date:string)=>void;selected?:string}) {
  const first=new Date(month+"-01T00:00:00Z"),last=new Date(first);
  last.setUTCMonth(last.getUTCMonth()+1,0);
  const start=first.getUTCDay(),count=last.getUTCDate();
  const cells=Array.from({length:Math.ceil((start+count)/7)*7},(_,i)=>i-start+1);
  const now=new Date();
  const today=[String(now.getFullYear()).padStart(4,"0"),String(now.getMonth()+1).padStart(2,"0"),String(now.getDate()).padStart(2,"0")].join("-");
  return <View style={{gap:5}}>
    <View style={{flexDirection:"row",gap:3}}>{["Sun","Mon","Tue","Wed","Thu","Fri","Sat"].map((day,i)=><Text key={i} style={[caption(colors),{flex:1,textAlign:"center",fontSize:10}]}>{day}</Text>)}</View>
    {Array.from({length:cells.length/7},(_,week)=><View key={week} style={{flexDirection:"row",gap:3}}>{cells.slice(week*7,week*7+7).map((day,index)=>{
      const active=day>=1&&day<=count,date=month+"-"+String(day).padStart(2,"0"),events=dates.filter(value=>value===date).length,chosen=selected===date,isToday=active&&date===today;
      return <Pressable key={index} disabled={!active||!onPick} accessibilityRole={onPick?"button":undefined} accessibilityLabel={active?date+(events?", "+events+" events":""):undefined} accessibilityState={{selected:chosen}} onPress={()=>onPick?.(date)}
        style={({pressed})=>({flex:1,minWidth:0,minHeight:44,padding:3,borderRadius:7,borderWidth:1,borderColor:isToday?colors.accent:active?colors.border:colors.surface1,backgroundColor:chosen?colors.accent:active?(pressed?colors.surface2:colors.surface0):colors.surface1,justifyContent:"center",gap:4})}>
        <Text style={[caption(colors),numeric,{textAlign:"center",fontWeight:isToday||chosen?"700":"400",color:chosen?colors.accentForeground:colors.foreground}]}>{active?day:""}</Text>
        {active&&events?<View style={{flexDirection:"row",justifyContent:"center",gap:2}}>{Array.from({length:Math.min(3,events)},(_,i)=><View key={i} style={{height:4,width:4,borderRadius:2,backgroundColor:chosen?colors.accentForeground:colors.accent}}/>)}</View>:null}
      </Pressable>;
    })}</View>)}
  </View>;
}

export function shiftMonth(month:string,offset:number):string {
  const date=new Date(month+"-01T00:00:00Z");
  date.setUTCMonth(date.getUTCMonth()+offset);
  return date.getUTCFullYear()<0||date.getUTCFullYear()>9999?month:date.toISOString().slice(0,7);
}
