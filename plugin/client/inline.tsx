import { useEffect,useRef,useState } from "react";
import { Text,View } from "react-native";
import { Markdown } from "@getpaseo/plugin/client/ui";
import { usePaseo,useRpc,type PluginTimelineItemProps } from "@getpaseo/plugin/client";
import type { z } from "zod";
import { inlineSchema,inlineProjectRpc } from "../shared/inline";
import type { SurfaceView } from "../shared/surface";
import { SurfaceContent } from "./surface-content";
import { errorText } from "./surface-controller";
import { card,caption } from "./design";
import { formMessage } from "../shared/forms";
import { useFormDelivery } from "./form-delivery";

type InlineData=z.infer<typeof inlineSchema>;
type Projection=z.infer<typeof inlineProjectRpc.output>;
const previews=new Map<string,Projection>();
function remember(key:string,value:Projection){previews.delete(key);previews.set(key,value);if(previews.size>48){const first=previews.keys().next().value;if(first)previews.delete(first);}}
export function InlineTimeline(props:PluginTimelineItemProps<InlineData>) {
  const {source,before,after}=props.item.data;
  return <View style={{gap:10}}>
    {before?<Markdown>{before}</Markdown>:null}
    <InlineProgram key={source} {...props}/>
    {after?<Markdown>{after}</Markdown>:null}
  </View>;
}
function InlineProgram({item,theme,agentId,host}:PluginTimelineItemProps<InlineData>){
  const delivery=useFormDelivery(agentId);
  const {colors}=theme,source=item.data.source,key=JSON.stringify([host.id,source]);
  const paseo=usePaseo(),project=useRpc(inlineProjectRpc);
  const [value,setValue]=useState<Projection|undefined>(()=>previews.get(key));
  const current=useRef(value);
  const [failure,setFailure]=useState<string>();
  const [pending,setPending]=useState(false);
  const busy=useRef(false);
  useEffect(()=>{
    if(current.current)return;
    let active=true;
    void project({source}).then(result=>{if(active){remember(key,result);current.current=result;setValue(result);}},error=>{if(active)setFailure(errorText(error));});
    return ()=>{active=false;};
  },[project,key,source]);
  const surface:SurfaceView|undefined=value?{agentId,surfaceId:"inline-response",title:"Interactive response",revision:1,presentation:"inline",deleted:false,conflicts:[],updatedAt:"",components:value.components}:undefined;
  if(!surface)return <View style={card(colors)}><Text style={caption(colors)}>{failure?"Could not render OpenUI: "+failure:"Rendering interactive response…"}</Text>{failure?<Text selectable style={{color:colors.foreground}}>{source}</Text>:null}</View>;
  return <View style={{gap:8}}>
    <SurfaceContent surface={surface} compact context={{
      colors,pending,dirty:()=>{},anchor:()=>{},
      async change(edit){
        if(!current.current||busy.current)return false;
        busy.current=true;setPending(true);
        try{
          const next=await project({source,dataModel:current.current.dataModel,edit});
          current.current=next;setValue(next);setFailure(undefined);return true;
        }catch(error){setFailure(errorText(error));return false;}
        finally{busy.current=false;setPending(false);}
      },
      async submit(componentId){
        if(busy.current)return false;
        const component=current.current?.components.find(c=>c.id===componentId);
        if(!component||!["ChoiceForm","Form","InputForm"].includes(component.type))return false;
        busy.current=true;setPending(true);
        try{
          if(!delivery.ready) throw Error("Form delivery settings are not available yet.");
          const message=formMessage(component);
          if(delivery.destination==="composer") setFailure(await delivery.stage(message));
          else {await paseo.agents.ref(agentId).send(message);setFailure(undefined);}
          return true;
        }
        catch(error){setFailure(errorText(error));return false;}
        finally{busy.current=false;setPending(false);}
      }
    }}/>
    {failure?<Text accessibilityRole="alert" style={{color:colors.statusDanger}}>{failure}</Text>:null}
  </View>;
}
