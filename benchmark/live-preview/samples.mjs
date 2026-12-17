// Hand-written, fixed compact output fixtures, not sampled model responses.
const cardControls=`$p=24
$r=12
$g=16
$f=16
$w=320
$s="Soft"
padding=Slider("Padding (px)",$p,0,48)
radius=Slider("Corner radius (px)",$r,0,32)
gap=Slider("Gap (px)",$g,0,32)
font=Slider("Font size (px)",$f,10,24)
width=Slider("Width (px)",$w,200,500)
shadow=Select("Shadow",["None","Soft","Medium","Strong"],$s)`;
const costControls=`$n=10000
$h=50
requests=Slider("Requests",$n,0,100000,1000)
hit=Slider("Cache hit (%)",$h,0,100,5)`;
export const samples=[{
  id:"web-card",
  request:'Let me adjust a web card with title "Product update" and body "See what is new this week." Preview padding 24px, corner radius 12px, gap 16px, font size 16px, width 320px and Soft shadow live. Include an Apply button.',
  previewType:"CardPreview",controlIds:["padding","radius","gap","font","width","shadow"],
  baseline:cardControls+'\nroot=Column([padding,radius,gap,font,width,shadow,Button("Apply",["padding","radius","gap","font","width","shadow"])])',
  current:cardControls+'\npreview=CardPreview("Product update","See what is new this week.",["padding","radius","gap","font","width","shadow"])\nroot=Column([padding,radius,gap,font,width,shadow,preview,Button("Apply",["padding","radius","gap","font","width","shadow"])])',
},{
  id:"cache-cost",
  request:'Let me adjust request count and cache-hit percentage with sliders and see total cost and savings live. Start at 10000 requests and 50% hits. Normal price is 0.002 USD per request; cached price is 0.0005 USD per request. Include an Apply button.',
  previewType:"CacheCost",controlIds:["requests","hit"],
  baseline:costControls+'\nroot=Column([requests,hit,Button("Apply",["requests","hit"])])',
  current:costControls+'\npreview=CacheCost("Cache estimate","requests","hit",0.002,0.0005,"USD")\nroot=Column([requests,hit,preview,Button("Apply",["requests","hit"])])',
}];
export const fenced=source=>'```openui-lang\n'+source+'\n```';
