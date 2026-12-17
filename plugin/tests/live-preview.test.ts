import test from "node:test";
import assert from "node:assert/strict";
import { applyProgram, changeValue, project } from "../shared/engine.ts";
import { gallery } from "../shared/gallery.ts";
import { livePreview } from "../shared/live-preview.ts";
import { submissionMessage } from "../shared/choices.ts";

const card = gallery.find(item => item.id === "card-preview")!.source;
const cost = gallery.find(item => item.id === "cache-cost")!.source;
for (const id of [undefined, "preview"]) {
  const backend = id ? "A2UI" : "OpenUI";
  test(backend + ": calculator and cache estimates use the decimal unit price", () => {
    const calc = project(applyProgram(undefined,'$n=3\nroot=Calculator("Price",$n,0.1)',id)).components[0];
    assert.equal(calc.props.total, 0.3);
    const {components} = project(applyProgram(undefined,'root=CacheCost("Estimate",3,10,0.1,0.01,"USD")',id));
    const map = new Map(components.map(item => [item.id,item]));
    const preview = livePreview(components.find(c=>c.type==="CacheCost")!,map);
    assert.deepEqual(preview,{kind:"CacheCost",requests:3,hit:10,baseline:0.3,total:0.273,savings:0.027});
  });
  test(backend + ": transient preview is separate from committed settings", () => {
    const initial = applyProgram(undefined,card,id);
    const edited = changeValue(changeValue(initial,"s","value","Strong"),"p","value",24);
    const {components} = project(edited);
    const map = new Map(components.map(item => [item.id,item]));
    const sample = map.get("sample")!;
    const style = {kind:"CardPreview",padding:24,borderRadius:12,gap:8,fontSize:14,width:320,level:3};
    assert.deepEqual(livePreview(sample,map,new Map([["p",0]])),{...style,padding:0});
    assert.deepEqual(livePreview(sample,map),style);
    assert.equal(submissionMessage(components,"send"),"Use these styles\nPadding (px): 24\nCorner radius (px): 12\nGap (px): 8\nBody font (px): 14\nWidth (px): 320\nShadow: Strong");
  });
  test(backend + ": cache estimate follows both controls and sends only selected inputs", () => {
    const start = applyProgram(undefined,cost,id);
    for (const [requests,hit,total,savings] of [[0,60,0,0],[10000,0,20,0],[10000,60,11,9],[20000,100,10,30]]) {
      const {components} = project(changeValue(changeValue(start,"n","value",requests),"h","value",hit));
      const map = new Map(components.map(item => [item.id,item]));
      assert.deepEqual(livePreview(map.get("cost")!,map),{kind:"CacheCost",requests,hit,baseline:requests*0.002,total,savings});
      assert.equal(submissionMessage(components,"send"),"Use this scenario\nRequests: "+requests+"\nHit rate (%): "+hit);
    }
  });
  test(backend + ": invalid references and unsafe ranges cannot produce previews", () => {
    for (const source of [card.replace('"p","r"','"s","r"'),card.replace('"Strong"','"other"'),
      cost.replace('"n","h"','"missing","h"'),cost.replace("0,100,5","0,105,5"),cost.replace("0.0005","0.003")])
      assert.throws(()=>applyProgram(undefined,source,id));
  });
}
