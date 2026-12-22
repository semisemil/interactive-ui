import type { UsageComponent } from "./component-usage.ts";

export const sceneViewNames = ["Drawing","Track","Text","Metric","Swatch","Chart"] as const;
export const paneCreate = '```openui-pane\n["plan","Tasks"]\nTable("Tasks","done",$tasks=[["a","Draft"]])\n```';

const inputControls = {
  TextInput:"text", NumberInput:"number", Checkbox:"checkbox", DatePicker:"date",
  TextArea:"textarea", Select:"select", MultiSelect:"multiselect",
} as const satisfies Partial<Record<UsageComponent,string>>;
const inputs = Object.keys(inputControls) as (keyof typeof inputControls)[];

export function authoring(disabled: readonly string[]) {
  const on = (name: UsageComponent) => !disabled.includes(name);
  const names = (...ids: UsageComponent[]) => ids.filter(on).join("/");
  const call = (ids: UsageComponent[], args: string) => {
    const available = names(...ids);
    return available && available + args;
  };

  // Input is an alias for seven switches. Form fields belong to the form,
  // not those switches. Share their vocabulary only when the sets coincide.
  const types = inputs.filter(on).map(id=>inputControls[id]);
  const allInputs = types.length===inputs.length;
  const form = on("InputForm") && "InputForm(t,[[id,t,type,required,options]],$a={}) "+
    (allInputs?"":"form fields: ")+Object.values(inputControls).join(" ");
  const input = types.length ? "Input(t,$v,type/options)"+
    (form && allInputs ? "" : " only: "+types.join(" ")) : "";
  const table = on("Table") && 'Table(t,cols,rows'+(on("Select")?',[$filter,col]':'')+') or Table(t,"done"|"date status",$rows=[[id,text,...]])';
  const kanban = on("Kanban") && 'Kanban(t,cols,$items=[[id,text,status]],"order filter axis",sizes,limit,unit,notes)';
  const plot = on("Plot") && "Plot(t,kind,labels,values/[[name,values]],unit,opts) "+
    (on("Chart")?"bar ":"")+"line stacked scatter heatmap"+(on("Play")?"; Play @step line events units":"");
  const focus = [on("Checkbox") && "{source:id}",on("Play") && "@node",on("Select") && "$focus"].filter(Boolean);
  const diagram = on("Diagram") && "Diagram(t,[[id,t,detail]],[[from,to"+(on("Checkbox")?",$gate":"")+"]]"+
    (focus.length ? ","+focus.join("/") : "")+")";
  const grid = on("Grid") && "Grid(t,$v,R,C,[[@c,@r]]/[h,w,marks],empty/selected) toggle mirror window";

  // Only marks have endpoint events. Handles support move, not start/end.
  const scene = on("Scene") && names(...sceneViewNames) &&
    "Scene(t,$s={x:[init,min,max,step]},views,live/apply,rules) "+
    (on("Drawing") || on("Track")
      ? "action(id,t,...)/pick/"+(on("Track")?"move/start/end":"move")+"(id,{x:expr},when,reason) @x prior @next.x proposal"
      : "action(id,t,{x:expr},when,reason) @x prior");
  const track = on("Track") && "Track(t,min,max,{at,dir,via}/{from,to}/[[t,start,end"+(scene?",drag,id":"")+
    ']],compare,inside) center,"±",radius; '+(scene?"move resize both start end; ":"")+"[step,unit],$rows start,end";
  const drawing = on("Drawing") && "Drawing(w,h,parts) circle/ring(x,y,r) box(x,y,w,h) line/arrow(x,y,X,Y) "+
    "text(x,y,t) polygon(points) curve(p,c,q) +color; group(p,deg,scale,parts)"+
    (scene?" target(id,t,part) x/y/xy(@x,@y,t)":"");
  const play = on("Play") && 'Play(t,initial,patch/[while,patch]/[patches]/each/pairs(@a,patch,"repeat"),views) @i @x @j @y len at set swap argmin argmax';
  const sample = on("Sample") && "Sample(givenHTML,CSS)";
  const reveal = on("Reveal") && names("Checkbox","Select","NumberInput","Slider") && "Reveal($v,is,views)";
  const swatch = on("Swatch") && "Swatch(t,rgb)";
  const grammar = [
    [call(["Column","Row"],"([views])"),on("Card") && "Card(t,views)",on("Tabs") && "Tabs(t,labels,views)",
      on("Text") && "Text(md)",on("Metric") && "Metric(t,value,note)",reveal,swatch],
    [input,on("Slider") && "Slider(t,$v,min,max,step)",on("Button") && "Button(t,[$v])/Button([prompts])"],
    form,
    on("GuidedChoice") && "GuidedChoice(t,[[id,t,detail]],recommendedId?,inputs?) for 2-5 trade-offs; weighted: append scores[] per row, replace recommendedId with {criteria:[[id,t,weight]],basis}",
    table,kanban,
    [on("DataView") && "DataView(t,path,x,series,kind,filter)",plot || on("Chart") && "Chart(t,labels,values,unit)"],
    diagram,grid,track,scene,drawing,play,sample,
  ].map(line=>Array.isArray(line)?line.filter(Boolean).join(" "):line).filter(Boolean).join("\n");
  return {on,names,call,grammar,types,table,kanban,plot,diagram,grid,track,scene,drawing,play,sample,reveal,swatch};
}
