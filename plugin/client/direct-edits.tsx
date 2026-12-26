import {ScrollView} from "@getpaseo/plugin/client/ui";
import {useState} from "react";
import {Platform,Pressable,Text,View} from "react-native";
import {gridTargets,toggleCells,type Cell} from "../shared/coordinates";
import type { RenderNode } from "../shared/answer-tree";
import {caption,controlRadius,desktopPanel,hasMaterial,isDesktop,materialInset,numeric,row,sizeStep,type Colors} from "./design";
import {Action,HeaderRow,Title} from "./presentation";
import type {Context} from "./surface-context";

export function GridControl({component,context,cells,onChange,disabled}:{
  component:RenderNode;context:Context;cells:Cell[];onChange:(cells:Cell[])=>void;disabled:boolean;
}) {
  const {colors,ko}=context;
  const {props}=component, rows=Number(props.rows),cols=Number(props.cols);
  const [width,setWidth]=useState(0);
  const counts=props.counts,empty=counts==="empty";
  const margin=counts?sizeStep(colors,28,33,38):0;
  const size=Math.max(Platform.OS==="web"?22:32,Math.min(sizeStep(colors,32,40,46),Math.floor((width-margin)/cols)));
  const extent=size*cols+margin;
  const count=(n:number,total:number)=>empty?total-n:n;
  const rowCounts=Array<number>(rows).fill(0),colCounts=Array<number>(cols).fill(0);
  for(const [r,c] of cells){rowCounts[r-1]++;colCounts[c-1]++;}
  const summary=empty?(ko?"빈칸":"empty"):(ko?"선택":"selected");
  const total=count(cells.length,rows*cols);
  const keys=new Set(cells.map(String));
  const ink=colors.accentInk??colors.accent;
  const clear=<Action colors={colors} chip label={ko?"초기화":"Clear"} disabled={disabled||!cells.length} onPress={()=>onChange([])}/>;
  const actions=<View style={[row,{gap:6}]}>
    <Text style={[caption(colors),numeric]}>{ko?summary+" "+total+(empty?"":"칸"):total+" "+summary}</Text>
    {clear}
  </View>;
  return <View style={{gap:5}} onLayout={e=>setWidth(e.nativeEvent.layout.width)}>
    {colors.windowCaption?<Title value={props.label} colors={colors} trailing={context.trailingAction}/>:
      <HeaderRow trailing={context.trailingAction}><Title value={props.label} colors={colors}/>{actions}</HeaderRow>}
    <ScrollView horizontal showsHorizontalScrollIndicator={extent>width} contentContainerStyle={{flexGrow:1,justifyContent:extent>width?"flex-start":"center"}}>
      <View style={{width:extent}}>
        {Array.from({length:rows},(_,i)=><View key={i} style={{flexDirection:"row"}}>
          {Array.from({length:cols},(_,j)=>{
            const r=i+1,c=j+1,active=keys.has(r+","+c);
            return <Pressable key={j} testID={"iui-cell-"+r+"-"+c} accessibilityRole="button" disabled={disabled}
              accessibilityState={{selected:active,disabled}} aria-pressed={active}
              accessibilityLabel={ko?r+"행 "+c+"열":"Row "+r+", column "+c}
              style={({pressed})=>({width:size,height:size,padding:1,opacity:pressed ? .65 : 1})}
              onPress={()=>{context.anchor({componentId:component.id});onChange(toggleCells(cells,gridTargets(r,c,props)));}}>
              <View style={{flex:1,borderWidth:1,borderRadius:Math.min(5,controlRadius(colors)),
                borderColor:active?ink:colors.border,backgroundColor:active?ink:colors.surface1,
                ...(!active&&hasMaterial(colors)?materialInset(colors):{}),
                ...(isDesktop(colors)?desktopPanel(colors,active?"selected":"button"):{})}}>
                {active&&<View style={{flex:1,margin:isDesktop(colors)?2:0,borderRadius:Math.min(4,controlRadius(colors)),backgroundColor:ink}}/>}
              </View>
            </Pressable>;
          })}
          {!!counts&&<Text testID={"iui-row-count-"+(i+1)} style={[caption(colors),numeric,{width:margin,textAlign:"center",alignSelf:"center"}]}
            accessibilityLabel={ko?(i+1)+"행 "+summary+" "+count(rowCounts[i],cols):"Row "+(i+1)+", "+count(rowCounts[i],cols)+" "+summary}>
            {count(rowCounts[i],cols)}
          </Text>}
        </View>)}
        {!!counts&&<View style={{flexDirection:"row",paddingTop:2}}>
          {colCounts.map((n,j)=><Text key={j} testID={"iui-col-count-"+(j+1)} style={[caption(colors),numeric,{width:size,textAlign:"center"}]}
            accessibilityLabel={ko?(j+1)+"열 "+summary+" "+count(n,rows):"Column "+(j+1)+", "+count(n,rows)+" "+summary}>
            {count(n,rows)}
          </Text>)}
          <Text style={[caption(colors),numeric,{width:margin,textAlign:"center",fontWeight:"700"}]}>{total}</Text>
        </View>}
        {colors.windowCaption&&<View style={{alignItems:"flex-end",marginTop:4}}>{actions}</View>}
      </View>
    </ScrollView>
  </View>;
}

// Count code points, including spaces and empty logical lines. No write-back:
// the platform editor retains selection, composition and the original text.
export function LineCounts({value,limit,colors,ko}:{value:string;limit:number;colors:Colors;ko?:boolean}) {
  const [page,setPage]=useState(0);
  const counts=value.split(/\r\n?|\n/).map(line=>Array.from(line).length);
  const perPage=24, pages=Math.ceil(counts.length/perPage), start=Math.min(page,pages-1)*perPage;
  return <View style={{gap:4}}>
    <View style={[row,{columnGap:12,rowGap:4}]}>
      <Text style={caption(colors)}>{ko?"줄당 "+limit+"자":"Limit "+limit+" / line"}</Text>
      {counts.slice(start,start+perPage).map((n,i)=><Text key={i} testID={"iui-line-"+(start+i+1)}
        style={[caption(colors),numeric,n>limit&&{color:colors.statusDanger,fontWeight:"700"}]}>
        {ko?(start+i+1)+"줄 · "+n+"자"+(n>limit?" ("+(n-limit)+"자 초과)":""):
          "L"+(start+i+1)+" · "+n+(n>limit?" ("+(n-limit)+" over)":"")}
      </Text>)}
    </View>
    {pages>1&&<View style={row}>
      <Action colors={colors} label={ko?"이전 줄":"Earlier"} disabled={!start} onPress={()=>setPage(start/perPage-1)}/>
      <Text style={caption(colors)}>{start/perPage+1} / {pages}</Text>
      <Action colors={colors} label={ko?"다음 줄":"Later"} disabled={start+perPage>=counts.length} onPress={()=>setPage(start/perPage+1)}/>
    </View>}
  </View>;
}
