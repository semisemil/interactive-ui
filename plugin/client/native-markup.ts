import {frameScript} from "./frame-channel.ts";
// Only client-generated KaTeX MathML and escaped nativeVector SVG go here.
// Pin the one fixed listener; content cannot supply scripts or load assets.
const listener=frameScript(`const root=document.getElementById('content');
let last;
function update(data){
  if(last!==data.markup){
    root.innerHTML=data.markup;
    last=data.markup;
  }
  if(data.measure){
    send(Array.from(root.querySelectorAll('svg text'),node=>{
      const {x,y,width,height}=node.getBBox();
      return [node.getAttribute('data-testid'),node.textContent,Number(node.getAttribute('font-size')),
        x-Number(node.getAttribute('x')),y-Number(node.getAttribute('y')),width,height];
    }));
  }
}`);
const hash="sha256-SbuKrqRlWQs5MDTgTehhGvZQbIX51ov+eszKjyh7yJ0=";

export function nativeMarkupPage(css="") {
  return `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src '${hash}'">
<style>html,body{margin:0;padding:0;background:transparent}${css}</style>
<div id="content"></div><script>${listener}</script>`;
}
