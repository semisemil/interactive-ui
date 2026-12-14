import { displayValue,seriesColor,type Colors } from "./design";

export type PlotKind = "line"|"stacked"|"scatter"|"heatmap";
export type PlotData = {title:string;kind:PlotKind;labels:(string|number)[];series:{name:string;values:(number|null)[]}[];unit?:string};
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
const short=(value:unknown)=>String(value).length>18?String(value).slice(0,16)+"…":String(value);
export function plotDocument(data:PlotData,colors:Colors,width:number,ko=false) {
  const compact=new Intl.NumberFormat(ko?"ko-KR":"en-US",{notation:"compact",maximumSignificantDigits:3});
  const format=(value:number)=>{
    if(Math.abs(value)>=1e6&&Math.abs(value)<1e18)return compact.format(value);
    return Math.abs(value)>=1e18||value!==0&&Math.abs(value)<0.001 ? value.toExponential(2) : displayValue(Number(value.toPrecision(4)));
  };
  const heat=data.kind==="heatmap";
  const w=Math.max(240,Math.floor(width)),left=heat?Math.min(100,w*0.28):62,right=22,top=24,bottom=heat?50:38;
  const h=heat?Math.max(180,data.series.length*38+top+bottom):270;
  const pw=w-left-right,ph=h-top-bottom;
  const all=data.series.flatMap(series=>series.values).filter((value):value is number=>value!==null);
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
  const x=(index:number)=>data.kind==="stacked"||heat?left+(index+0.5)*pw/data.labels.length:left+(xs[index]-xmin)/(xmax-xmin)*pw;
  const scaledY=(value:number)=>top+(max-value)/(max-min)*ph;
  const y=(value:number)=>scaledY(value/scale);
  const tickLabel=(value:number,factor:number)=>Number.isFinite(value*factor)?format(value*factor):`${format(value)} × ${format(factor)}`;
  const label=(x:number,y:number,text:unknown,anchor="middle",extra="")=>`<text x="${x}" y="${y}" text-anchor="${anchor}" ${extra}>${escape(text)}</text>`;
  const mark=(row:number,series:number,shape:string)=>{
    const description=String(data.labels[row])+", "+data.series[series].name+": "+displayValue(data.series[series].values[row])+(data.unit?" "+data.unit:"");
    return `<g class="mark" tabindex="0" role="button" data-row="${row}" data-series="${series}" aria-label="${escape(description)}">${shape}</g>`;
  };
  const content:string[]=[];
  if(!heat) {
    for(let tick=0;tick<=4;tick++) {
      const value=min+(max-min)*tick/4,py=scaledY(value);
      content.push(`<line x1="${left}" x2="${w-right}" y1="${py}" y2="${py}" stroke="${escape(colors.foregroundMuted)}" stroke-opacity="0.23" stroke-dasharray="3 4"/>`,label(left-8,py+4,tickLabel(value,scale),"end"));
    }
    if(min<0&&max>0)content.push(`<line x1="${left}" x2="${w-right}" y1="${y(0)}" y2="${y(0)}" stroke="${escape(colors.foregroundMuted)}"/>`);
  }
  const banded=heat||data.kind==="stacked";
  const maxChars=Math.max(...data.labels.map(value=>short(value).length));
  const tickWidth=numericX?85:Math.min(180,Math.max(28,maxChars*9+10));
  const tickCount=Math.max(2,Math.floor(pw/tickWidth)+(banded?0:1));
  const indices=[...new Set(Array.from({length:Math.min(tickCount,data.labels.length)},(_,i)=>Math.round(i*(data.labels.length-1)/Math.max(1,Math.min(tickCount,data.labels.length)-1))))];
  if(numericX)for(let tick=0;tick<tickCount;tick++)content.push(label(left+pw*tick/(tickCount-1),h-bottom+23,tickLabel(xmin+(xmax-xmin)*tick/(tickCount-1),xscale),tick===tickCount-1?"end":"middle"));
  else for(const index of indices) {
    const center=x(index);
    const anchor=center+tickWidth/2>w?"end":center-tickWidth/2<0?"start":"middle";
    content.push(label(center,h-bottom+23,short(data.labels[index]),anchor));
  }
  if(heat) {
    const cw=pw/data.labels.length,ch=ph/data.series.length,magnitude=extent.magnitude||1;
    data.series.forEach((series,si)=>{
      content.push(label(left-8,top+(si+0.5)*ch+4,series.name.length>12?series.name.slice(0,10)+"…":series.name,"end"));
      series.values.forEach((value,ri)=>{
        if(value===null)return;
        const color=value<0?colors.statusDanger:seriesColor(colors,0),opacity=0.12+Math.abs(value)/magnitude*0.88;
        content.push(mark(ri,si,`<rect x="${left+ri*cw+1}" y="${top+si*ch+1}" width="${Math.max(0.5,cw-2)}" height="${Math.max(1,ch-2)}" rx="3" fill="${escape(color)}" fill-opacity="${opacity}"/>${cw>58&&ch>28?label(left+(ri+0.5)*cw,top+(si+0.5)*ch+4,format(value),"middle",`fill="${escape(colors.foreground)}"`):""}`));
      });
    });
    content.push(label(left,h-5,`${format(extent.min)} – ${format(extent.max)}${data.unit?" "+short(data.unit):""}`,"start"));
  } else if(data.kind==="stacked") {
    const pos=data.labels.map(()=>0),neg=data.labels.map(()=>0),bar=Math.max(1,Math.min(60,pw/data.labels.length*0.72));
    data.series.forEach((series,si)=>series.values.forEach((value,ri)=>{
      if(value===null)return;
      const base=value>=0?pos[ri]:neg[ri],end=base+value/scale;
      if(value>=0)pos[ri]=end;else neg[ri]=end;
      content.push(mark(ri,si,`<rect x="${x(ri)-bar/2}" y="${Math.min(scaledY(base),scaledY(end))}" width="${bar}" height="${Math.max(1,Math.abs(scaledY(end)-scaledY(base)))}" fill="${escape(seriesColor(colors,si))}" rx="1.5" stroke="${escape(colors.surface0)}" stroke-width="0.6"/>`));
    }));
  } else {
    data.series.forEach((series,si)=>{
      const color=escape(seriesColor(colors,si));
      if(data.kind==="line")content.push(`<path fill="none" stroke="${color}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" pointer-events="none" d="${series.values.map((value,index)=>value===null?"":`${index&&series.values[index-1]!==null?"L":"M"}${x(index)},${y(value)}`).join(" ")}"/>`);
      series.values.forEach((value,ri)=>{if(value!==null)content.push(mark(ri,si,`<circle cx="${x(ri)}" cy="${y(value)}" r="${data.kind==="scatter"?5:4}" fill="${color}" stroke="${escape(colors.surface0)}" stroke-width="1.5"/><circle class="hit" cx="${x(ri)}" cy="${y(value)}" r="8" fill="transparent"/>`));});
    });
  }
  return `<style>
body{margin:0;background:${escape(colors.surface0)};color:${escape(colors.foreground)};overflow:auto;font:12px system-ui}
svg{display:block;width:100%;min-width:240px}
text{fill:${escape(colors.foregroundMuted)};font:12px system-ui;font-variant-numeric:tabular-nums}
.mark{cursor:pointer;outline:none}
.mark.selected>:not(.hit):not(text),.mark:focus-visible>:not(.hit):not(text){stroke:${escape(colors.foreground)};stroke-width:2}
.mark.active>:not(.hit):not(text){stroke:${escape(colors.foreground)};stroke-width:2;filter:brightness(1.12)}
.mark text{paint-order:stroke;stroke:${escape(colors.surface0)};stroke-width:3px;stroke-linejoin:round;fill:${escape(colors.foreground)}}
.hit{pointer-events:all}
[role=tooltip]{pointer-events:none;position:fixed;padding:7px 10px;border-radius:7px;background:${escape(colors.foreground)};color:${escape(colors.surface0)};max-width:min(280px,calc(100% - 36px));max-height:calc(100% - 30px);overflow:hidden;overflow-wrap:anywhere;font-weight:600;box-shadow:0 3px 12px #0003}
</style><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" role="group" aria-label="${escape(data.title)}">${content.join("")}</svg>
<div role="tooltip" hidden></div><script>
const graph=document.querySelector('svg'),tip=document.querySelector('[role=tooltip]');
const points=Array.from(graph.querySelectorAll('circle.hit'));
let active;
function show(node,event){
  if(active!==node){
    active?.classList.remove('active');
    active=node;
    tip.hidden=!node;
    if(!node)return;
    node.classList.add('active');
    tip.textContent=node.getAttribute('aria-label');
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
  if(mark||!${data.kind==="line"})return mark;
  const p=new DOMPoint(event.clientX,event.clientY).matrixTransform(graph.getScreenCTM().inverse());
  if(p.x<${left}||p.x>${w-right}||p.y<${top}||p.y>${h-bottom})return null;
  let closest=null, distance;
  for(const circle of points){
    const dx=circle.cx.baseVal.value-p.x;
    if(Math.abs(dx)>${Math.max(8,pw/Math.max(1,data.labels.length-1)/2)})continue;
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
  window.parent.postMessage({row:Number(node.dataset.row),series:Number(node.dataset.series)},'*');
}
graph.addEventListener('click',pick);
graph.addEventListener('keydown',event=>{
  if(event.key==='Escape')show(null);
  if(event.key==='Enter'||event.key===' '){event.preventDefault();pick(event)}
});
window.addEventListener('message',event=>{const value=event.data;if(!Number.isInteger(value?.row)||!Number.isInteger(value?.series))return;for(const node of graph.querySelectorAll('.mark')){const selected=Number(node.dataset.row)===value.row&&Number(node.dataset.series)===value.series;node.classList.toggle('selected',selected);node.setAttribute('aria-pressed',String(selected))}});
window.parent.postMessage('ready','*');
</script>`;
}
