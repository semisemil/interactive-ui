import {frameScript} from "./frame-channel.ts";
import { hasMaterial,displayValue,sourceValue,seriesColor,sizeStep,sizeSpace,type Colors } from "./design.ts";
import { inlineRuns,plainText } from "../shared/markdown.ts";

export type PlotKind = "line"|"bar"|"stacked"|"scatter"|"heatmap";
export type PlotData = {
  title:string;kind:PlotKind;labels:(string|number)[];
  series:{name:string;values:(number|null)[]}[];
  unit?:string;rule?:number;focus?:string;
  barDomain?:readonly [number,number];
};
export const marksPerFrame = 500;

// Each mark includes its full row and series names. Bound their repetition in
// any visible frame before building the SVG, not the size of the source table.
export function fitsPlotFrame(labels: PlotData["labels"], names: string[]): boolean {
  if (!names.length || !labels.length) return true;
  const rows = Math.floor(marksPerFrame / names.length);
  if (!rows) return false;
  const nameLength = names.reduce((total, name) => total + name.length, 0);
  let labelLength = 0;
  for (let i = 0; i < labels.length; i++) {
    labelLength += String(labels[i]).length;
    if (i >= rows) labelLength -= String(labels[i - rows]).length;
    if (labelLength * names.length + nameLength * Math.min(i + 1, rows) > 1024 * 1024) return false;
  }
  return true;
}

const escape=(value:unknown)=>String(value).replace(/[&<>"']/g,char=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[char]!));
export function plotDocument(data:PlotData,colors:Colors,width:number,ko=false,literal=false) {
  const reading=literal?sourceValue:displayValue;
  const field=(value:string|number)=>{
    const runs=literal?[{text:String(value)}]:inlineRuns(displayValue(value));
    const text=runs.map(run=>run.text).join("");
    function markup(tag:"tspan"|"span",limit=Infinity){
      let remaining=text.length>limit?limit-2:Infinity;
      let result="";
      for(const run of runs){
        const part=escape(run.text.slice(0,remaining));
        const decoration=[run.underline?"underline":"",run.strike?"line-through":""].filter(Boolean).join(" ");
        const style=(run.bold?"font-weight:bold;":"")+(run.italic?"font-style:italic;":"")+
          (run.code?"font-family:monospace;":"")+(decoration?"text-decoration:"+decoration+";":"");
        result+=style?'<'+tag+' style="'+style+'">'+part+'</'+tag+'>':part;
        remaining-=run.text.length;
        if(remaining<=0)return result+"…";
      }
      return result;
    }
    return {text,markup};
  };
  const labels=data.labels.map(field),names=data.series.map(series=>field(series.name)),unit=field(data.unit??"");
  let compact:Intl.NumberFormat|undefined;
  const format=(value:number)=>{
    if(Math.abs(value)>=1e6&&Math.abs(value)<1e18){
      compact??=new Intl.NumberFormat(ko?"ko-KR":"en-US",{notation:"compact",maximumSignificantDigits:3});
      return compact.format(value);
    }
    return Math.abs(value)>=1e18||value!==0&&Math.abs(value)<0.001 ? value.toExponential(2) : displayValue(Number(value.toPrecision(4)));
  };
  const heat=data.kind==="heatmap",grouped=data.kind==="bar";
  const focus=typeof data.focus==="string"?data.series.findIndex(series=>series.name===data.focus):-1;
  const dim=(si:number)=>!grouped && focus>=0 && si!==focus?' opacity="0.55"':"";
  const banded=heat||grouped||data.kind==="stacked";
  const px=(n:number)=>sizeSpace(colors,n);
  const font=sizeStep(colors,11,12,14);
  const radius=sizeStep(colors,3,4,5)+(data.kind==="scatter"?1:0);
  const w=Math.max(240,Math.floor(width)),left=heat?Math.min(px(100),w*0.28):px(62),right=px(22),top=px(24),bottom=px(heat?50:38);
  const h=heat?Math.max(px(180),data.series.length*px(38)+top+bottom):px(270);
  const pw=w-left-right,ph=h-top-bottom;
  const all=grouped&&data.barDomain?[...data.barDomain]:
    data.series.flatMap(series=>series.values).filter((value):value is number=>value!==null);
  if(grouped)all.push(0);
  const rule=(data.kind==="line"||grouped)&&Number.isFinite(data.rule)?data.rule:undefined;
  if(rule!==undefined)all.push(rule);
  const extent=all.reduce((range,value)=>({min:Math.min(range.min,value),max:Math.max(range.max,value),magnitude:Math.max(range.magnitude,Math.abs(value))}),{min:Infinity,max:-Infinity,magnitude:0});
  const scale=extent.magnitude||1;
  let min=extent.min/scale,max=extent.max/scale;
  if(data.kind==="stacked") {
    const sums=data.labels.map((_,index)=>data.series.reduce((sum,series)=>({positive:sum.positive+Math.max(0,(series.values[index]??0)/scale),negative:sum.negative+Math.min(0,(series.values[index]??0)/scale)}),{positive:0,negative:0}));
    min=sums.reduce((minimum,sum)=>Math.min(minimum,sum.negative),0);max=sums.reduce((maximum,sum)=>Math.max(maximum,sum.positive),0);
  }
  if(min===max){const pad=Math.abs(min)*0.1||1;min-=pad;max+=pad;}
  const numericX=data.kind==="scatter"&&data.labels.every(label=>typeof label==="number");
  const rawXs=numericX?data.labels as number[]:data.labels.map((_,index)=>index);
  const xscale=numericX?rawXs.reduce((magnitude,value)=>Math.max(magnitude,Math.abs(value)),0)||1:1;
  const xs=rawXs.map(value=>value/xscale);
  let xmin=xs.reduce((a,b)=>Math.min(a,b),Infinity),xmax=xs.reduce((a,b)=>Math.max(a,b),-Infinity);
  if(xmin===xmax){xmin-=0.5;xmax+=0.5;}
  const x=(index:number)=>banded?left+(index+0.5)*pw/data.labels.length:left+(xs[index]-xmin)/(xmax-xmin)*pw;
  const scaledY=(value:number)=>top+(max-value)/(max-min)*ph;
  const y=(value:number)=>scaledY(value/scale);
  const tickLabel=(value:number,factor:number)=>Number.isFinite(value*factor)?format(value*factor):`${format(value)} × ${format(factor)}`;
  const label=(x:number,y:number,markup:string,anchor="middle",extra="")=>`<text x="${x}" y="${y}" text-anchor="${anchor}" ${extra}>${markup}</text>`;
  const mark=(row:number,series:number,shape:string)=>{
    const value=reading(data.series[series].values[row]);
    const description=labels[row].text+", "+names[series].text+": "+value+(unit.text?" "+unit.text:"");
    return `<g class="mark" tabindex="0" role="button" aria-pressed="false" data-row="${row}" data-series="${series}"${dim(series)} data-value="${escape(value)}" aria-label="${escape(description)}">${shape}</g>`;
  };
  const content:string[]=[];
  if(!heat) {
    for(let tick=0;tick<=4;tick++) {
      const value=min+(max-min)*tick/4,py=scaledY(value);
      content.push(`<line x1="${left}" x2="${w-right}" y1="${py}" y2="${py}" stroke="${escape(colors.border)}" stroke-dasharray="3 4"/>`,label(left-8,py+4,tickLabel(value,scale),"end"));
    }
    if(min<=0&&max>=0)content.push(`<line x1="${left}" x2="${w-right}" y1="${y(0)}" y2="${y(0)}" stroke="${escape(colors.foregroundMuted)}"/>`);
  }
  const ruleLine=rule===undefined?"":`<line class="rule" x1="${left}" x2="${w-right}" y1="${y(rule)}" y2="${y(rule)}" stroke="${escape(colors.statusWarning)}" stroke-width="2" stroke-dasharray="7 4" pointer-events="none"/>`;
  if(!grouped)content.push(ruleLine);
  const maxChars=Math.max(...labels.map(({text})=>text.length>18?17:text.length));
  const tickWidth=px(numericX?85:Math.min(180,Math.max(28,maxChars*9+10)));
  const tickCount=Math.max(2,Math.floor(pw/tickWidth)+(banded?0:1));
  const indices=[...new Set(Array.from({length:Math.min(tickCount,data.labels.length)},(_,i)=>Math.round(i*(data.labels.length-1)/Math.max(1,Math.min(tickCount,data.labels.length)-1))))];
  if(numericX)for(let tick=0;tick<tickCount;tick++)content.push(label(left+pw*tick/(tickCount-1),h-bottom+px(23),tickLabel(xmin+(xmax-xmin)*tick/(tickCount-1),xscale),tick===tickCount-1?"end":"middle"));
  else for(const index of indices) {
    const center=x(index);
    const anchor=grouped?"middle":center+tickWidth/2>w?"end":center-tickWidth/2<0?"start":"middle";
    const limit=grouped?Math.max(3,Math.min(18,Math.floor(pw/data.labels.length/font))):18;
    content.push(label(center,h-bottom+px(23),labels[index].markup("tspan",limit),anchor));
  }
  if(heat) {
    const cw=pw/data.labels.length,ch=ph/data.series.length,magnitude=extent.magnitude||1;
    data.series.forEach((series,si)=>{
      content.push(label(left-8,top+(si+0.5)*ch+4,names[si].markup("tspan",12),"end"));
      series.values.forEach((value,ri)=>{
        if(value===null)return;
        const color=value<0?colors.statusDanger:seriesColor(colors,0),opacity=0.12+Math.abs(value)/magnitude*0.88;
        content.push(mark(ri,si,`<rect x="${left+ri*cw+1}" y="${top+si*ch+1}" width="${Math.max(0.5,cw-2)}" height="${Math.max(1,ch-2)}" rx="3" fill="${escape(color)}" fill-opacity="${opacity}"/>${cw>px(58)&&ch>px(28)?label(left+(ri+0.5)*cw,top+(si+0.5)*ch+4,format(value),"middle",`fill="${escape(colors.foreground)}"`):""}`));
      });
    });
    content.push(label(left,h-5,`${format(extent.min)} – ${format(extent.max)}${unit.text?" "+unit.markup("tspan",18):""}`,"start"));
  } else if(grouped) {
    // Keep a slot for every series, even when a category has a missing value.
    const zero=y(0),count=data.series.length;
    const slot=Math.min(px(48),pw/data.labels.length*0.8/count);
    const bar=slot-Math.min(px(3),slot*0.12);
    const rx=colors.styleId==="win95"?0:colors.styleId==="soft"?px(5):1.5;
    const fills=data.series.map((_,si)=>escape(seriesColor(colors,si)));
    const emphasis=fills.map((_,si)=>focus<0?"":si===focus
      ? ` class="focus" stroke="${escape(colors.foreground)}" stroke-width="1"` : ' fill-opacity="0.55"');
    data.labels.forEach((_,ri)=>data.series.forEach((series,si)=>{
      const value=series.values[ri];
      if(value===null)return;
      const center=x(ri)+(si-(count-1)/2)*slot;
      const tip=y(value),height=Math.abs(tip-zero);
      const rect=`<rect x="${center-bar/2}" y="${Math.min(zero,tip)}" width="${bar}" height="${height}" fill="${fills[si]}" rx="${rx}"${emphasis[si]}/>`;
      // Zero and tiny values stay selectable without inflating their magnitude.
      const hairline=height===0?`<line x1="${center-bar/2}" x2="${center+bar/2}" y1="${zero}" y2="${zero}" stroke="${fills[si]}"/>`:"";
      const hit=height<px(16)?`<rect class="hit" x="${center-slot/2}" y="${(tip+zero)/2-px(8)}" width="${slot}" height="${px(16)}" fill="transparent"/>`:"";
      content.push(mark(ri,si,rect+hairline+hit));
    }));
    content.push(ruleLine);
  } else if(data.kind==="stacked") {
    const pos=data.labels.map(()=>0),neg=data.labels.map(()=>0),bar=Math.max(1,Math.min(px(60),pw/data.labels.length*sizeStep(colors,0.64,0.72,0.8)));
    data.series.forEach((series,si)=>series.values.forEach((value,ri)=>{
      if(value===null)return;
      const base=value>=0?pos[ri]:neg[ri],end=base+value/scale;
      if(value>=0)pos[ri]=end;else neg[ri]=end;
      content.push(mark(ri,si,`<rect x="${x(ri)-bar/2}" y="${Math.min(scaledY(base),scaledY(end))}" width="${bar}" height="${Math.max(1,Math.abs(scaledY(end)-scaledY(base)))}" fill="${escape(seriesColor(colors,si))}" rx="1.5" stroke="${escape(colors.surface0)}" stroke-width="0.6"/>`));
    }));
  } else {
    data.series.forEach((series,si)=>{
      const color=escape(seriesColor(colors,si));
      if(data.kind==="line")content.push(`<path fill="none" stroke="${color}"${dim(si)} stroke-width="${sizeStep(colors,2,2.5,3)}" stroke-linejoin="round" stroke-linecap="round" pointer-events="none" d="${series.values.map((value,index)=>value===null?"":`${index&&series.values[index-1]!==null?"L":"M"}${x(index)},${y(value)}`).join(" ")}"/>`);
      series.values.forEach((value,ri)=>{if(value!==null)content.push(mark(ri,si,`<circle cx="${x(ri)}" cy="${y(value)}" r="${radius}" fill="${color}" stroke="${escape(colors.surface0)}" stroke-width="1.5"/><circle class="hit" cx="${x(ri)}" cy="${y(value)}" r="8" fill="transparent"/>`));});
    });
  }
  // Only the frame styles and event handlers belong in srcdoc. Data changes are
  // delivered to the existing document alongside the selected point.
  const drawing=content.join("");
  const tooltipFields=[...labels,...names,unit].map(field=>"<span>"+field.markup("span")+"</span>").join("");
  const html=`<style>
body{margin:0;background:${hasMaterial(colors)?"transparent":escape(colors.surface0)};color:${escape(colors.foreground)};overflow:auto;font:${font}px system-ui}
svg{display:block;width:100%;min-width:240px}
text{fill:${escape(colors.foregroundMuted)};font:${font}px system-ui;font-variant-numeric:tabular-nums}
.mark{cursor:pointer;outline:none}
.mark:is(.selected,.active,:focus-visible)>:not(.hit):not(text){stroke:${escape(colors.accentInk??seriesColor(colors,0))};stroke-width:2}
.mark:is(.selected,.active,:focus-visible)>circle:not(.hit){fill:${escape(colors.surface0)}}
.mark text{paint-order:stroke;stroke:${escape(colors.surface0)};stroke-width:3px;stroke-linejoin:round;fill:${escape(colors.foreground)}}
.hit{pointer-events:all}
[role=tooltip]{pointer-events:none;position:fixed;padding:${px(7)}px ${px(10)}px;border-radius:${px(7)}px;border:1px solid ${escape(colors.border)};background:${escape(colors.surface2??colors.surface0)};color:${escape(colors.foreground)};max-width:min(280px,calc(100% - 36px));max-height:calc(100% - 30px);overflow:hidden;overflow-wrap:anywhere;font-weight:600;box-shadow:0 3px 12px #0003}
</style><svg xmlns="http://www.w3.org/2000/svg" role="group"></svg>
<template></template>
<div role="tooltip" hidden></div><script>${frameScript(`
const graph=document.querySelector('svg'),tip=document.querySelector('[role=tooltip]');
const template=document.querySelector('template'),fields=template.content.children;
let active,selected,points=[],drawing,tooltipFields,layout;
function show(node,event){
  if(active!==node){
    active?.classList.remove('active');
    active=node;
    tip.hidden=!node;
    if(!node)return;
    node.classList.add('active');
    const row=fields[Number(node.dataset.row)],name=fields[layout.rows+Number(node.dataset.series)],unit=fields[fields.length-1];
    tip.replaceChildren(row.cloneNode(true),', ',name.cloneNode(true),': '+node.dataset.value);
    if(unit.textContent)tip.append(' ',unit.cloneNode(true));
  }
  if(!node)return;
  const rect=event?null:node.getBoundingClientRect();
  const x=event?.clientX??rect.left+rect.width/2,y=event?.clientY??rect.top;
  const left=Math.max(6,Math.min(x+12,innerWidth-tip.offsetWidth-6));
  const top=y>tip.offsetHeight+16?y-tip.offsetHeight-10:Math.min(y+14,innerHeight-tip.offsetHeight-6);
  tip.style.left=left+'px';
  tip.style.top=Math.max(6,top)+'px';
}
function pointAt(event){
  const mark=event.target.closest('.mark');
  if(mark||!layout?.line)return mark;
  const p=new DOMPoint(event.clientX,event.clientY).matrixTransform(graph.getScreenCTM().inverse());
  if(p.x<layout.left||p.x>layout.right||p.y<layout.top||p.y>layout.bottom)return null;
  let closest=null, distance;
  for(const circle of points){
    const dx=circle.cx.baseVal.value-p.x;
    if(Math.abs(dx)>layout.hitWidth)continue;
    const d=dx*dx+(circle.cy.baseVal.value-p.y)**2;
    if(!closest||d<distance){distance=d;closest=circle.parentElement;}
  }
  return closest;
}
graph.addEventListener('pointermove',event=>show(pointAt(event),event));
graph.addEventListener('pointerleave',()=>show(null));
graph.addEventListener('focusin',event=>show(event.target.closest('.mark')));
graph.addEventListener('focusout',()=>show(null));
function pick(event){
  const node=event.type==='click'?pointAt(event):event.target.closest('.mark');
  if(!node)return;
  send({row:Number(node.dataset.row),series:Number(node.dataset.series)});
}
graph.addEventListener('click',pick);
graph.addEventListener('keydown',event=>{
  if(event.key==='Escape')show(null);
  if(event.key==='Enter'||event.key===' '){event.preventDefault();pick(event)}
});
function update(next,value){
  if(next){
    layout=next.layout;
    graph.setAttribute('viewBox',layout.viewBox);
    graph.setAttribute('aria-label',next.title);
    if(drawing!==next.drawing || tooltipFields!==next.tooltipFields)show(null);
    if(tooltipFields!==next.tooltipFields){
      tooltipFields=next.tooltipFields;
      template.innerHTML=tooltipFields;
    }
    if(drawing!==next.drawing){
      drawing=next.drawing;
      graph.innerHTML=drawing;
      selected=undefined;
      points=Array.from(graph.querySelectorAll('circle.hit'));
    }
  }
  const mark=graph.querySelector('.mark[data-row="'+Number(value.row)+'"][data-series="'+Number(value.series)+'"]');
  if(selected===mark)return;
  selected?.classList.remove('selected');
  selected?.setAttribute('aria-pressed','false');
  selected=mark;
  selected?.classList.add('selected');
  selected?.setAttribute('aria-pressed','true');
}
`)}</script>`;
  const layout={viewBox:`0 0 ${w} ${h}`,rows:labels.length,line:data.kind==="line",left,right:w-right,top,bottom:h-bottom,
    hitWidth:Math.max(8,pw/Math.max(1,labels.length-1)/2)};
  return {html,content:{drawing,tooltipFields,title:plainText(data.title),layout}};
}
