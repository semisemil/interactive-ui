import {Fragment,useState} from "react";
import {Pressable,Text,TextInput,View} from "react-native";
import {displayValue} from "../shared/number-format";
import {plainText} from "../shared/markdown";
import type { RenderNode } from "../shared/answer-tree";
import {body,border,caption,numeric,controlRadius,desktopPanel,heading,input,isDesktop,materialInset,hasMaterial,row,sizeStep} from "./design";
import {DisplayText,reserveHeight} from "./display-text";
import {MotionPressable} from "./motion";
import {Action,controlBoxFor,Title} from "./presentation";
import type {Context} from "./surface-context";

type Item={id:string;text:string;status:string};

// A direct-action view of the same Kanban records. Filtering and selection
// never replace the backing list or open a detached title editor.
export function QuickBoard({component,context}:{component:RenderNode;context:Context}) {
  const {colors,ko}=context;
  const {props}=component;
  const items=props.items as Item[], columns=props.columns as string[];
  const {filter,order,notes,limit,unit=""}=props.quick as {filter?:boolean;order?:boolean;notes?:Record<string,string>;limit?:number;unit?:string};
  const ranges=props.ranges as Record<string,[number,number]>|undefined;
  const totals=props.totals as number[]|undefined;
  const amount=(v:number)=>displayValue(v)+(unit?"\u00a0"+unit:"");
  const [picked,setPicked]=useState<string>(),[query,setQuery]=useState("");
  const needle=filter?query.trim().toLowerCase():"";
  const visible=items.filter(item=>plainText(item.text).toLowerCase().includes(needle));
  const selected=visible.find(item=>item.id===picked);
  const siblings=selected?visible.filter(item=>item.status===selected.status):[];
  const at=selected?siblings.indexOf(selected):-1;
  const disabled=!component.editable?.includes("items")||context.pending;
  const note=selected&&notes&&Object.hasOwn(notes,selected.id)?notes[selected.id]:undefined;
  const box=controlBoxFor(colors);
  function swap(offset:number) {
    const neighbor=siblings[at+offset];
    if(!selected||!neighbor||disabled)return;
    const next=items.slice();
    next[items.indexOf(selected)]=neighbor;
    next[items.indexOf(neighbor)]=selected;
    void context.change({componentId:component.id,prop:"items",value:next});
  }
  function move(status:string) {
    if(!selected || disabled || status===selected.status)return;
    void context.change({componentId:component.id,prop:"items",itemId:selected.id,field:"status",value:status});
  }
  const pair=columns.length===2;
  const [width,setWidth]=useState(0);
  const stacked=pair&&width>0&&width<230;
  const narrow=pair&&!stacked&&width<340;
  const columnStyle=pair?(stacked?{}:{flex:1,minWidth:0}):{flexBasis:sizeStep(colors,114,138,162),flexGrow:1};
  const toFirst=selected?.status===columns[1];
  const destination=columns[toFirst?0:1];
  const prompt=ko?"항목을 선택하세요.":"Select an item.";
  const transfer=(item?:Item)=>{
    const reverse=item?.status===columns[1];
    return <DisplayText style={[body(colors),{textAlign:"center",fontWeight:"600"}]}>
      {item?item.text:prompt}{"\n"}{columns[reverse?1:0]}{reverse?" ↑ ":" ↓ "}{columns[reverse?0:1]}
    </DisplayText>;
  };
  const reorder=order&&<>
    <Action colors={colors} label="↑" accessibilityLabel={ko?"위로 이동":"Move up"} disabled={disabled||at<1} onPress={()=>swap(-1)}/>
    <Action colors={colors} label="↓" accessibilityLabel={ko?"아래로 이동":"Move down"} disabled={disabled||at<0||at>=siblings.length-1} onPress={()=>swap(1)}/>
  </>;
  return <View style={{gap:6}}>
    <Title colors={colors} value={props.title} trailing={context.trailingAction}/>
    {filter&&<TextInput accessibilityLabel={ko?"항목 찾기":"Filter items"} placeholder={ko?"항목 찾기":"Filter items"}
      placeholderTextColor={colors.foregroundMuted} value={query} onChangeText={setQuery} style={[input(colors),box]}/>}
    <View onLayout={pair?e=>setWidth(e.nativeEvent.layout.width):undefined}
      style={[row,{alignItems:"stretch",gap:6},pair&&{flexWrap:"nowrap",flexDirection:stacked?"column":"row"}]}>
      {columns.map((status,index)=>{
        const cards=visible.filter(item=>item.status===status);
        return <Fragment key={status}>
          {pair&&index===1&&<View style={{alignSelf:stacked?"stretch":"center",gap:6,alignItems:"center"}}>
            {stacked&&order?<View style={row}>{reorder}</View>:reorder}
            {stacked?<MotionPressable accessibilityRole="button" disabled={!selected||disabled}
              accessibilityLabel={selected?plainText(selected.text+", "+selected.status+" → "+destination):plainText(destination)}
              accessibilityState={{disabled:!selected||disabled}} onPress={()=>move(destination)}
              style={[border(colors),box,{alignSelf:"stretch",paddingHorizontal:4,backgroundColor:colors.surface0},
                isDesktop(colors)&&desktopPanel(colors,"button"),(!selected||disabled)&&{opacity:0.65}]}>
              {reserveHeight(transfer(selected),[undefined,...visible].filter(item=>item!==selected).map(transfer))}
            </MotionPressable>:<Action colors={colors} label={toFirst?"←":"→"} accessibilityLabel={destination}
              disabled={!selected||disabled} onPress={()=>move(destination)}/>}
          </View>}
          <View testID={"iui-group-"+index}
            style={{...columnStyle,gap:4,padding:6,borderRadius:controlRadius(colors),
              backgroundColor:colors.surface1,...(hasMaterial(colors)?materialInset(colors):isDesktop(colors)?desktopPanel(colors,"well"):{})}}>
            <View style={[row,{justifyContent:"space-between",gap:4}]}>
              <DisplayText style={[heading(colors),{flexShrink:1}]}>{status}</DisplayText>
              <Text style={[caption(colors),numeric,{flexShrink:1}]}>
                {totals?(needle?(ko?"전체 ":"All "):"")+(limit===undefined?amount(totals[index]):displayValue(totals[index])+" / "+amount(limit)):cards.length}
              </Text>
            </View>
            {cards.map(item=>{
              const active=selected===item;
              const range=ranges?.[item.id];
              const fits=range&&limit!==undefined?range[1]<=limit:undefined;
              const over=fits===false?(ko?"초과":"over"):"";
              const reading=range?displayValue(range[0])+"–"+amount(range[1])+(fits?" ✓":""):"";
              return <Pressable key={item.id} accessibilityRole="button" testID={"iui-card-"+item.id} aria-selected={active} aria-pressed={active}
                accessibilityLabel={plainText(item.text)+", "+plainText(status)+(reading?", "+reading:"")+(over?", "+over:"")} accessibilityState={{selected:active}}
                onPress={()=>{context.anchor({componentId:component.id});setPicked(active?undefined:item.id);}}
                style={({pressed})=>[border(colors),box,{paddingHorizontal:narrow?4:8,justifyContent:"center",backgroundColor:active?colors.accentSoft??colors.surface2:colors.surface0},
                  isDesktop(colors)&&desktopPanel(colors,active?"selected":"button"),active&&{borderColor:colors.accentInk??colors.accent},pressed&&{opacity:0.8}]}>
                <View style={[row,{gap:4,justifyContent:"space-between"}]}>
                  <DisplayText style={[body(colors),{flexShrink:1},active&&{textDecorationLine:"underline"}]}>{item.text}</DisplayText>
                  {narrow&&!!over&&<Text style={[caption(colors),{color:colors.statusDanger}]}>{over}</Text>}
                  {!!reading&&<Text testID={"iui-range-"+item.id} style={[numeric,caption(colors),{flexShrink:1},!!over&&{color:colors.statusDanger}]}>
                    {reading}{!narrow&&over?" "+over:""}
                  </Text>}
                </View>
              </Pressable>;
            })}
          </View>
        </Fragment>;
      })}
    </View>
    {selected&&!pair&&<View style={[row,{gap:5}]}>
      <DisplayText style={[heading(colors),{flexShrink:1}]}>{selected.text}</DisplayText>
      {reorder}
      {columns.length>1&&<DisplayText style={caption(colors)}>→</DisplayText>}
      {columns.filter(status=>status!==selected.status).map(status=>
        <Action chip key={status} colors={colors} label={status} disabled={disabled} onPress={()=>move(status)}/>)}
    </View>}
    {notes&&reserveHeight(note&&<DisplayText selectable style={body(colors)}>{note}</DisplayText>,
      Object.values(notes).filter(text=>text!==note).map(text=><DisplayText style={body(colors)}>{text}</DisplayText>))}
    {(!visible.length||(!selected&&!pair))&&<DisplayText style={caption(colors)}>
      {!visible.length?(ko?"일치하는 항목 없음":"No matches"):prompt}
    </DisplayText>}
  </View>;
}
