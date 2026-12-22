import test from "node:test";
import assert from "node:assert/strict";
import { applyProgram, changeValue, project } from "../shared/engine.ts";
import { gallery } from "../shared/gallery.ts";
import { linkedDisplay } from "../shared/links.ts";
import { submissionMessage } from "../shared/choices.ts";

const card = gallery.find(item => item.id === "card-preview")!.source;
const cost = gallery.find(item => item.id === "cache-cost")!.source;
for (const id of [undefined, "preview"]) {
  const backend = id ? "A2UI" : "OpenUI";
  test(backend + ": calculator and cache estimates use the decimal unit price", () => {
    const calc = project(applyProgram(undefined,'$n=3\nroot=Calculator("Price",$n,0.1)',id)).components;
    assert.equal(linkedDisplay(calc.find(c=>c.type==="Metric")!,new Map(calc.map(c=>[c.id,c])))?.props.value,0.3);
    const {components} = project(applyProgram(undefined,'root=CacheCost("Estimate",3,10,0.1,0.01,"USD")',id));
    const map = new Map(components.map(item => [item.id,item]));
    assert.deepEqual(components.filter(c=>c.type==="Metric").map(c=>linkedDisplay(c,map)?.props.value),[0.273,0.3,0.027]);
  });
  test(backend + ": transient preview is separate from committed settings", () => {
    const initial = applyProgram(undefined,card,id);
    const edited = changeValue(changeValue(initial,"s","value","Strong"),"p","value",24);
    const {components} = project(edited);
    const map = new Map(components.map(item => [item.id,item]));
    const sample = map.get("sample")!;
    const style = {padding:24,borderRadius:12,gap:8,fontSize:14,width:320,boxShadow:"0 6px 18px #0006"};
    assert.deepEqual(linkedDisplay(sample,map,new Map([["p",0]]))?.props.styles,{...style,padding:0});
    assert.deepEqual(linkedDisplay(sample,map)?.props.styles,style);
    assert.equal(submissionMessage(components,"send"),"Use these styles\nPadding (px): 24\nCorner radius (px): 12\nGap (px): 8\nBody font (px): 14\nWidth (px): 320\nShadow: Strong");
  });
  test(backend + ": cache estimate follows both controls and sends only selected inputs", () => {
    const start = applyProgram(undefined,cost,id);
    for (const [requests,hit,total,savings] of [[0,60,0,0],[10000,0,20,0],[10000,60,11,9],[20000,100,10,30]]) {
      const {components} = project(changeValue(changeValue(start,"n","value",requests),"h","value",hit));
      const map = new Map(components.map(item => [item.id,item]));
      assert.deepEqual(components.filter(c=>c.type==="Metric").map(c=>linkedDisplay(c,map)?.props.value),[total,requests*0.002,savings]);
      assert.equal(submissionMessage(components,"send"),"Use this scenario\nRequests: "+requests+"\nHit rate (%): "+hit);
    }
  });
  test(backend + ": invalid references and unsafe ranges cannot produce previews", () => {
    const card='$p=16\n$r=12\n$g=8\n$f=14\n$w=320\n$s="Soft"\np=Slider("Padding",$p,0,64)\nr=Slider("Radius",$r,0,64)\ng=Slider("Gap",$g,0,64)\nf=Slider("Font",$f,8,48)\nw=Slider("Width",$w,160,500)\ns=Select("Shadow",["None","Soft","Strong"],$s)\nColumn([p,r,g,f,w,s,CardPreview("X","Body",["p","r","g","f","w","s"])])';
    const cost='$n=100\n$h=50\nn=Slider("N",$n,0,1000)\nh=Slider("H",$h,0,100,5)\nColumn([n,h,CacheCost("X","n","h",0.002,0.0005,"USD")])';
    for (const source of [card.replace('"p","r"','"s","r"'),card.replace('"Strong"','"other"'),
      cost.replace('"n","h"','"missing","h"'),cost.replace("0,100,5","0,105,5"),cost.replace("0.0005","0.003")])
      assert.throws(()=>applyProgram(undefined,source,id));
  });
}
