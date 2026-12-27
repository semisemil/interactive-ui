import {useState} from "react";
import {Text,TextInput,View} from "react-native";
import {decimalResult} from "../shared/decimal";
import {displayValue} from "../shared/number-format";
import {plainText} from "../shared/markdown";
import {packing,place,type Destination,type Part} from "../shared/placement";
import {amount,Lane,Ruler} from "./axis";
import {body,caption,heading,input,numeric,row} from "./design";
import {DisplayText} from "./display-text";
import {usePlacement,type EditorProps} from "./placement-edit";
import {Action,Title} from "./presentation";

type Selection = {id:string;target?:string;destination?:Destination};

export function ScaledBoard({component,context}:EditorProps) {
  const {colors,ko}=context, {props}=component;
  const {selection,choose,disabled,actions}=usePlacement<Selection>({component,context});
  const [width,setWidth]=useState(0),[query,setQuery]=useState("");
  const items=props.items as Part[], columns=props.columns as string[];
  const {limit,sizes,unit="",filter,notes}=props.quick as {
    limit:number;sizes:Record<string,number>;unit?:string;filter?:boolean;notes?:Record<string,string>;
  };
  const ids=Object.keys(sizes);
  const needle=filter?query.trim().toLowerCase():"";
  const matches=(part:Part)=>!needle||plainText(part.text).toLowerCase().includes(needle);
  const picked=items.find(item=>item.id===selection?.id);
  const target=items.find(item=>item.id===selection?.target);
  const destination=selection?.destination;
  const next=picked&&destination ? place(items,picked.id,destination) : items;
  const changed=next!==items;
  const original=props.ranges as Record<string,[number,number]>, totals=props.totals as number[];
  const preview=changed?packing(columns,next,sizes):{ranges:original,totals};
  const scale={colors,min:0,max:Math.max(limit,...totals,...preview.totals),width,unit};
  const note=picked&&notes&&Object.hasOwn(notes,picked.id)?notes[picked.id]:undefined;

  function pick(id:string) {
    if(!picked)choose({id});
    else if(id===picked.id)choose();
    else choose({id:picked.id,target:target?.id===id?undefined:id});
  }

  function propose(destination:Destination) {
    if(!picked)return;
    choose({id:picked.id,target:destination.kind==="end"?undefined:destination.id,destination});
  }

  const positions=[["before",ko?"앞에":"Before"],["after",ko?"뒤에":"After"],["swap",ko?"교환":"Swap"]] as const;
  const prompt=changed?(ko?"변경 후 배치":"Proposed layout"):picked?
    (target?(ko?"놓을 위치나 교환을 선택하세요.":"Choose a position or swap."):(ko?"다른 항목이나 끝자리를 고르세요.":"Choose another item or a row end.")):
    (needle&&!items.some(matches)?(ko?"일치하는 항목 없음":"No matches"):ko?"옮기거나 교환할 항목을 고르세요.":"Select an item to move or swap.");

  return <View testID="iui-placement" style={{gap:10}} onLayout={e=>setWidth(e.nativeEvent.layout.width)}>
    <Title colors={colors} value={props.title} trailing={context.trailingAction}/>
    {filter&&<TextInput accessibilityLabel={ko?"항목 찾기":"Filter items"} placeholder={ko?"항목 찾기":"Filter items"}
      placeholderTextColor={colors.foregroundMuted} value={query} onChangeText={val=>{setQuery(val);choose();}} style={input(colors)}/>}
    <Ruler scale={scale} limit={limit}/>
    {columns.map((status,i)=>{
      const total=preview.totals[i],before=totals[i];
      const delta=decimalResult(["-",limit,total]);
      const surplus=delta<0 ? amount(-delta,unit)+(ko?" 초과":" over") :
        delta===0 ? (ko?"정확히 맞음":"Exact fit") : amount(delta,unit)+(ko?" 여유":" free");
      const blocks=next.filter(item=>item.status===status).map(item=>{
        const [from,to]=preview.ranges[item.id];
        return {id:item.id,label:item.text,from,to,index:ids.indexOf(item.id),active:picked?.id===item.id,
          target:target?.id===item.id,dim:!matches(item),disabled:disabled||!matches(item)};
      });
      const previous=changed?items.filter(p=>p.status===status&&(picked===p||target===p)).map(p=>original[p.id]):undefined;
      return <View key={status} testID={"iui-group-"+i} style={{gap:5,marginBottom:3}}>
        <View style={[row,{gap:5}]}>
          <DisplayText style={[heading(colors),{flexShrink:1}]}>{status}</DisplayText>
          <Text testID={"iui-total-"+i} style={[caption(colors),numeric,{flexShrink:1,color:colors.foreground}]}>
            {total!==before?displayValue(before)+" → ":""}{displayValue(total)} / {amount(limit,unit)}
          </Text>
          <Text testID={"iui-balance-"+i} style={[caption(colors),numeric,{fontWeight:"700",marginLeft:"auto",
            color:delta<0?colors.statusDanger:delta===0?colors.statusSuccess:colors.accentInk??colors.foreground}]}>{surplus}</Text>
        </View>
        <Lane scale={scale} blocks={blocks} limit={limit} previous={previous} pick={pick}/>
      </View>;
    })}
    {actions(prompt,next,picked&&<View style={{gap:6}}>
      <View style={[row,{gap:6}]}>
        <DisplayText style={[body(colors),{fontWeight:"700",flexShrink:1}]}>{picked.text}</DisplayText>
        <Text style={[caption(colors),numeric]}>{amount(sizes[picked.id],unit)}</Text>
        {target&&<DisplayText style={[body(colors),{flexShrink:1}]}>{(destination?.kind==="swap"?"↔ ":"→ ")+target.text}</DisplayText>}
        {destination?.kind==="end"&&<DisplayText style={[body(colors),{flexShrink:1}]}>{'→ '+destination.column+(ko?" 끝":" end")}</DisplayText>}
      </View>
      {!!note&&<DisplayText style={caption(colors)}>{note}</DisplayText>}
      {target?<View style={[row,{gap:5}]}>
        {positions.map(([kind,label])=>{
          const dest={kind,id:target.id};
          return <Action chip key={kind} colors={colors} label={label} selected={destination?.kind===kind}
            disabled={disabled||place(items,picked.id,dest)===items} onPress={()=>propose(dest)}/>;
        })}
      </View>:<View style={[row,{gap:5}]}>
        {columns.map(column=>{
          const dest={kind:"end",column} as const;
          return <Action chip key={column} colors={colors} label={column+(ko?" 끝":" end")}
            selected={destination?.kind==="end"&&destination.column===column}
            disabled={disabled||place(items,picked.id,dest)===items} onPress={()=>propose(dest)}/>;
        })}
      </View>}
    </View>)}
  </View>;
}
