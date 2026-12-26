import {useMemo,useState} from "react";
import {Text,View} from "react-native";
import {HtmlFrame} from "@getpaseo/plugin/client/ui";
import type { RenderNode } from "../shared/answer-tree";
import type { Json } from "../shared/surface";
import {sampleStyle} from "../shared/sample";
import {DataFrame} from "./data-frame";
import {Title} from "./presentation";
import type {Context} from "./surface-context";

// The document is fixed. Changes to inputs update the same node, not srcdoc.
// The server has already reduced the snippet to display nodes and styles.
const page=`<style>
body{margin:0;padding:6px;display:flex;justify-content:safe center;align-items:center;font:14px/1.4 system-ui,sans-serif;overflow-wrap:anywhere}
</style><script>
addEventListener('DOMContentLoaded',()=>{
  let last,root,base;
  function build(node){
    if(typeof node==="string")return document.createTextNode(node);
    const el=document.createElement(node.tag);
    for(const [name,value] of Object.entries(node.styles))el.style.setProperty(name,value);
    for(const child of node.children)el.appendChild(build(child));
    return el;
  }
  addEventListener("message",event=>{
    if(event.source!==window.parent || event.data?.type!=="sample")return;
    const {tree,styles,foreground,dark}=event.data;
    const key=JSON.stringify(tree);
    if(key!==last){
      root=build(tree);root.inert=true;base=root.style.cssText;
      document.body.replaceChildren(root);last=key;
    }
    document.body.style.colorScheme=dark?"dark":"light";
    document.body.style.color=foreground;
    root.style.cssText=base;
    for(const [key,value] of styles)root.style.setProperty(key,value);
  });
  window.parent.postMessage("ready","*");
});
</script><body></body>`;

export function Sample({component,context}:{component:RenderNode;context:Context}) {
  const {colors,ko,hidden,trailingAction}=context;
  const {tree,styles}=component.props;
  const [height,setHeight]=useState(48);
  const [error,setError]=useState("");
  const selection=useMemo(()=>({type:"sample",tree,foreground:colors.foreground,dark:colors.dark,
    styles:Object.entries(styles as Record<string,Json>).map(([name,value])=>sampleStyle(name,value)),
  }),[tree,styles,colors.foreground,colors.dark]);
  if(hidden)return null;
  return <View style={{gap:4}}>
    {(colors.windowCaption||trailingAction) && <Title value={ko?"컴포넌트":"Component"} colors={colors} trailing={trailingAction}/>}
    {error||!HtmlFrame?<Text accessibilityRole="alert" style={{color:colors.statusDanger}}>
      {ko?"컴포넌트를 표시할 수 없습니다.":"Cannot show the component."}
    </Text>:<DataFrame html={page} height={height} autoHeight={{min:28,max:520}} onHeight={setHeight}
      selection={selection} onSelect={()=>{}} onFailure={setError}/>}
  </View>;
}
