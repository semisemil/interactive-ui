import assert from "node:assert/strict";
import test from "node:test";
import { dragRatio, sliderValue } from "../client/drag-math.ts";
import { dataStyle } from "../client/data-styles.ts";
import { hslToRgb, rgbToHsl, rgbToHex } from "../client/theme.ts";

test("drag coordinates use fixed track origin and clamp outside the track", () => {
  assert.equal(sliderValue(dragRatio(225,100,250), 10), 5);
  assert.equal(sliderValue(dragRatio(400,100,250), 255), 255);
  assert.equal(sliderValue(dragRatio(-30,100,250), 255), 0);
  assert.equal(dragRatio(100,100,0), 0);
  assert.equal(dragRatio(NaN,0,100), 0);
  assert.deepEqual([100,150,200,250,300].map(x=>sliderValue(dragRatio(x,100,200),10)),[0,3,5,8,10]);
});

test("data themes select different table and timeline structures", () => {
  const styles = ["fieldwork","ledger","paseo","editorial","soft"] as const;
  assert.deepEqual(styles.map(style=>dataStyle(style).table),["rounded-header","grid","flat","document","cards"]);
  assert.deepEqual(styles.map(style=>dataStyle(style).timeline),["ring","log","dot","rail","bubble"]);
  assert.deepEqual(styles.map(style=>dataStyle(style).reflow),[true,false,false,false,true]);
  assert.deepEqual(styles.map(style=>dataStyle(style).rowPadding),[8,6,8,12,10]);
  assert.deepEqual(styles.map(style=>dataStyle(style).marker),[12,10,8,0,14]);
  assert.equal(dataStyle(undefined),dataStyle("fieldwork"));
});

test("in-app color picker maps HSL hue and plane coordinates to valid RGB", () => {
  assert.equal(rgbToHex(hslToRgb({h:0,s:1,l:0.5})),"#FF0000");
  assert.equal(rgbToHex(hslToRgb({h:120,s:1,l:0.5})),"#00FF00");
  assert.equal(rgbToHex(hslToRgb({h:240,s:1,l:0.5})),"#0000FF");
  assert.equal(rgbToHex(hslToRgb({h:240,s:0.5,l:1})),"#FFFFFF");
  assert.equal(rgbToHex(hslToRgb({h:240,s:1,l:0})),"#000000");
  assert.deepEqual(hslToRgb(rgbToHsl({r:101,g:201,b:186})),{r:101,g:201,b:186});
});
