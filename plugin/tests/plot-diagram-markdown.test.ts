import test from "node:test";
import assert from "node:assert/strict";
import { plotDocument, type PlotData } from "../client/plot-document.ts";
import { renderDiagram } from "../server/diagram-renderer.ts";

const colors={surface0:"#111111",surface1:"#222222",surface2:"#333333",foreground:"#eeeeee",
  foregroundMuted:"#cccccc",accent:"#338855",statusDanger:"#ff4444",border:"#323232"};

test("static reference uses the same vertical scale, including a level outside the samples",()=>{
  const data:PlotData={title:"Reading",kind:"line",labels:["a","b"],series:[{name:"Meter",values:[0,2]}],rule:4};
  const html=plotDocument(data,{...colors,statusWarning:"#bb5500"} as Parameters<typeof plotDocument>[1],400);
  const level=html.match(/class="rule"[^>]+y1="([^"]+)"/);
  const ys=Array.from(html.matchAll(/<circle cx=[^>]*cy="([^"]+)"/g),m=>Number(m[1]));
  assert.ok(level&&ys.length===2);
  assert.ok(Number(level[1])<ys[1]&&ys[1]<ys[0]);
  assert.ok(Math.abs((ys[0]+Number(level[1]))/2-ys[1])<0.001);
});

test("plot axes truncate visible text, while tooltip and accessible labels retain the full value",()=>{
  const data:PlotData={title:"**Trend**",kind:"heatmap",labels:["***12345678901234567890***"],unit:"<u>ms</>",
    series:[{name:"~~net~~",values:[3]},{name:"`**x**`",values:[4]},{name:"</template><script>",values:[5]}]};
  const html=plotDocument(data,colors as Parameters<typeof plotDocument>[1],360);
  assert.match(html,/aria-label="Trend"/);
  assert.match(html,/<tspan style="font-weight:bold;font-style:italic;">1234567890123456<\/tspan>…/);
  assert.match(html,/<tspan style="text-decoration:line-through;">net<\/tspan>/);
  assert.match(html,/<tspan style="text-decoration:underline;">ms<\/tspan>/);
  assert.match(html,/<span style="font-family:monospace;">\*\*x\*\*<\/span>/);
  assert.match(html,/aria-label="12345678901234567890, net: 3 ms"/);
  assert.match(html,/&lt;\/template&gt;&lt;script&gt;/);
  assert.equal(html.match(/<script>/g)?.length,1);
  const file=plotDocument(data,colors as Parameters<typeof plotDocument>[1],360,false,true);
  assert.ok(file.includes('aria-label="***12345678901234567890***, ~~net~~: 3 &lt;u&gt;ms&lt;/&gt;"'));
  assert.doesNotMatch(file,/<tspan style=/);
});

test("Pele applies only authored inline styles, with literal code and generated node identifiers",()=>{
  const nodes=[{id:"**x**",text:"***both*** <u>~~strike~~</u>"},{id:"x",text:"`<b>**literal**</b>` <i>raw</i>"}];
  const {svg}=renderDiagram({nodes,edges:[{from:"**x**",to:"x"}],width:540,colors});
  assert.match(svg,/data-id="n0"/);
  assert.match(svg,/data-id="n1"/);
  assert.match(svg,/font-weight="[^"]+" font-style="italic">both/);
  assert.match(svg,/text-decoration="underline line-through">strike/);
  assert.match(svg,/font-family="[^"]+">&lt;b&gt;\*\*literal\*\*&lt;\/b&gt;/);
  assert.match(svg,/&lt;i&gt;raw&lt;\/i&gt;/);
  assert.doesNotMatch(svg,/baseline-shift|<b>|<i>/);
});
