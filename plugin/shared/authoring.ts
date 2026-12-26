import type { UsageComponent } from "./component-usage.ts";
import { gallery } from "./gallery.ts";

const inputTypes = {
  TextInput:"text", TextArea:"textarea", NumberInput:"number", Checkbox:"checkbox",
  DatePicker:"date", Select:"select", MultiSelect:"multiselect",
} as const;

const groups = (disabled: readonly string[]) => {
  const on = (name: UsageComponent) => !disabled.includes(name);
  const types = (Object.keys(inputTypes) as (keyof typeof inputTypes)[]).filter(on).map(name=>inputTypes[name]);
  const example = on("Column") && on("Slider") && on("Text")
    ? 'const state={n:2};\nconst cost=state.n*10;\n<box><text>Cost: {cost}</text><slider label="Units" min={0} max={10} step={1} value={state.n} onChange={n=>({n})}/></box>'
    : on("Text") ? '<text>{2*10}</text>' : on("Column") ? '<box>Total: {2*10}</box>' : '<math tex="E=mc^2"/>';
  return {
    basics:[
      '```answer\n'+example+'\n```',
      "Use synchronous JavaScript then one JSX root. const state initializes once and is read-only. Calculations rerun; use standard built-ins, functions, loops and local collections. Callbacks return patches to existing state keys. No imports, hooks, randomness, system time or host access.",
      "JSX tags and props: "+[on("Column") && ("box: gap"+(on("Row")?",row,wrap":"")+(on("Card")?",title":"")), on("Text") && "text: color,size,bold",
        "math: tex (LaTeX string)",on("Metric") && "metric: title,value,note",on("Tabs") && "tabs: title,labels; one child per label"].filter(Boolean).join("; ")+". Use braces for non-string props.",
    ],
    controls:[
      "When the user wants to choose between alternatives, make the options selectable in the answer and let the user apply or submit the selection. A static table alone cannot capture a choice. For comparison only, no selection is needed.",
      [types.length && "input: label,type,value,onChange,options; types "+types.join("/"),on("Slider") && "slider: label,min,max,step,value,onChange",
        on("Button") && "button: onClick with label as children for local changes, or label and fields (input IDs) to submit"].filter(Boolean).join("; "),
      on("InputForm") && 'inputform: id,title,fields={[[id,label,type,required,options]]} answers={state.a} onChange={a=>({a})}; initialize a:{}, keep it private to this form.',
      on("GuidedChoice") && 'One way to select and submit among 2-5 alternatives: <guidedchoice topic="..." options={[[id,title,detail]]}/> with optional recommendedId. For weights append scores to each row and set recommendedId={{criteria:[[id,title,weight]],basis:"..."}}.',
    ],
    data:[
      [on("Table") && 'table: title,columns,rows; editable: fields="done" or "date status" instead of columns, rows={state.rows} onChange={rows=>({rows})}',
        on("Kanban") && "kanban: title,columns,items,onChange",on("DataView") && "dataview: title,path,x,series,kind,filter",
        on("Chart") && "bar: label,value,max; chart: title,labels,values,unit",
        on("Plot") && "plot: title,kind,labels,series={[[name,values]]},unit; line/stacked/scatter/heatmap"].filter(Boolean).join("; "),
      [on("Diagram") && "diagram: title,nodes={[[id,text,detail]]},edges={[[from,to]]}",on("Grid") && "grid: label,rows,cols,value,onChange",
        on("Track") && "track: title,min,max,mark={{at}} or mark={{from,to}}",on("Swatch") && "swatch: title,rgb",
        on("Sample") && "sample: markup (provided HTML),styles"].filter(Boolean).join("; "),
    ],
    motion:[
      on("Drawing") && "drawing: width,height,label,onClick={(x,y)=>...}; children circle: key,label,cx,cy,r,fill,onDrag,onDrop={(x,y,vx,vy)=>...}; line: x1,y1,x2,y2,stroke; label: x,y.",
      on("Play") && "const tick=dt=>({...}) returns a patch per fixed step or {} to stop. serial supplies a fresh numeric ID. Starts automatically unless const autoplay=false. No controls added. For requested controls return one command {$play:!clock.running}, {$seek:0} or {$step:1} (or -1); clock.position and clock.last count history entries; clock.time is seconds.",
    ],
    pane:[
      "For a persistent work pane use one closed openui-pane fence with [id,title] then answer source. Reuse the pane on follow-ups; keep questions and choices in chat.",
      on("Table") && '```openui-pane\n["plan","Tasks"]\nconst state={tasks:[["a","Draft",false]]};\n<table title="Tasks" fields="done" rows={state.tasks} onChange={tasks=>({tasks})}/>\n```',
      'Update in place with [id,expectedRevision,[stateName,value]]. For row edits: [stateName,rowId,field,value] (text/done/date/status), [stateName,"-",rowId] removes, [stateName,"+",row] appends only.',
      'To insert or reorder, set the full current list in the required order, preserving existing IDs and field values. Put prerequisites before dependent tasks.'+
        (on("Table")?' Example: ["plan",1,["tasks",[["b","Research",false],["a","Draft",false]]]]':''),
      "For layout changes use [id,expectedRevision] then the full answer source. Same keys retain current values.",
    ],
  };
};

export function authoring(disabled: readonly string[], inline: boolean) {
  const {basics,controls,data,motion,pane}=groups(disabled);
  return [...basics,...controls,...data,...motion,...(inline?[]:pane)].filter(Boolean).join("\n");
}

export const catalogGroups=Object.keys(groups([])).join(",");
export function catalogHelp(group?:string, fallback?:string, disabled:readonly string[]=[]) {
  const requested=group?.toLowerCase().split(",").map(name=>name.trim());
  const all=requested?.includes("full") ?? fallback===undefined;
  const sections=Object.entries(groups(disabled)).filter(([name])=>all || requested?.includes(name));
  if(!sections.length)return fallback ?? catalogGroups;
  const examples:Record<string,string>={controls:"guided",data:"plots",motion:"case-width"};
  return sections.flatMap(([name,lines])=>{
    const example=!disabled.length && gallery.find(item=>item.id===examples[name]);
    return [...lines,example && '```answer\n'+example.source+'\n```'];
  }).filter(Boolean).join("\n") || "No enabled elements in this group.";
}
