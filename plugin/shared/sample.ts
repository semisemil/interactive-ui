import {parseFragment,type DefaultTreeAdapterTypes} from "parse5";
import type {Json} from "./surface.ts";

// This is a display tree, never a page. Only text, supported tags and simple
// style declarations cross the frame boundary. No user HTML is injected.
const tags=new Set("article aside b blockquote br button code div em footer h1 h2 h3 h4 header i label li main nav ol p pre section small span strong sub sup ul".split(" "));
const properties=new Set(("width height min-width min-height max-width max-height box-sizing display "+
  "color background background-color border border-color border-style border-width border-radius box-shadow "+
  "font font-size font-family font-weight font-style line-height text-align text-transform text-decoration letter-spacing white-space "+
  "opacity gap row-gap column-gap flex flex-direction flex-wrap justify-content align-items align-self "+
  "padding padding-left padding-right padding-top padding-bottom padding-inline padding-block "+
  "margin margin-left margin-right margin-top margin-bottom margin-inline margin-block").split(" "));
const unitless=new Set(["opacity","font-weight","flex","line-height"]);
export function sampleStyle(key:string,value:Json):[string,string] {
  const name=key.replace(/[A-Z]/g,c=>"-"+c.toLowerCase());
  if(!properties.has(name))throw Error("Unsupported style: "+key);
  if(typeof value==="number" && Number.isFinite(value) && Math.abs(value)<=4096)
    return [name,String(value)+(unitless.has(name)?"":"px")];
  if(typeof value!=="string" || value.length>160 ||
    !/^[\p{L}0-9 .#,%'"+()_-]+$/u.test(value) || value.replace(/\b(?:rgb|rgba|hsl|hsla)\([0-9 .,%+-]+\)/gi,"").includes("("))
    throw Error("Expected a plain style value for "+name);
  return [name,value];
}

export function sampleTree(markup:string) {
  let count=0;
  function node(child:DefaultTreeAdapterTypes.ChildNode,depth:number):Json {
    if(++count>80 || depth>8)throw Error("Sample exceeds size limits");
    if(child.nodeName==="#text" && "value" in child)return child.value;
    if(!("tagName" in child)||!tags.has(child.tagName))throw Error("Use display elements only in Sample");
    const styles:Record<string,Json>={};
    for(const attr of child.attrs){
      if(attr.name==="class"||attr.name==="id"||attr.name==="type"&&child.tagName==="button")continue;
      if(attr.name!=="style")throw Error("Only inline styles are supported in Sample");
      for(const pair of attr.value.split(";")){
        if(!pair.trim())continue;
        const colon=pair.indexOf(":");
        if(colon<1)throw Error("Expected an inline style declaration");
        const [key,value]=sampleStyle(pair.slice(0,colon).trim(),pair.slice(colon+1).trim());
        styles[key]=value;
      }
    }
    return {tag:child.tagName,styles,children:child.childNodes.map(item=>node(item,depth+1))};
  }
  const children=parseFragment(markup.trim()).childNodes;
  if(children.length!==1||!("tagName" in children[0]))throw Error("Sample expects one static root element");
  return node(children[0],0);
}
