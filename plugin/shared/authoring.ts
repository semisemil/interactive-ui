import { gallery } from "./gallery.ts";
import { defaultProactiveUi, type ProactiveLevel } from "./session-mode.ts";

const imageRule = "Use Markdown ![alt](path) for standalone images. ";
const calcExample=`\`\`\`answer
const state={n:2};
const cost=state.n*10;
<box><slider label="Units" min={0} max={10} value={state.n} onChange={n=>({n})}/><text>{state.n} units</text><metric title="USD" value={cost}/></box>
\`\`\``;

const choiceExample=`\`\`\`answer
const state={note:""};
<box>
<tabs labels={["Scope","Timing"]}>
  <guidedchoice id="s" topic="Scope" options={[["a","Pilot","10%"],["b","Full","Everyone"]]} recommendedId="a"/>
  <guidedchoice id="t" topic="Timing" options={[["a","Today","Immediate"],["b","Friday","After review"]]}/>
</tabs>
<input id="n" label="Notes" type="textarea" value={state.note} onChange={note=>({note})}/>
<button label="Submit" fields={["s","t","n"]}/>
</box>
\`\`\``;

const flowExample=`\`\`\`answer
<diagram title="Which delivery meets tomorrow's deadline?" mermaid={\`flowchart TB
  Ship --> A[Standard]
  Ship --> B[Express]\`} details={{nodes:{A:"Two business days: too late.",B:"Arrives today if ordered before 2pm; costs $3 extra."}}}/>
\`\`\``;

const lines = {
  rules: "Sync JS + one JSX root or bare JSX. Read-only const state initializes once; calculations rerun; callbacks return patches to existing keys. No imports/hooks/randomness/system time/host access.",
  display: "box(gap,row,wrap,title); text(color,size,bold,italic; Markdown ok); math(tex); metric(title,value,note,tone,max; neutral/info/good/warn/bad); tabs(title,labels; 1 child/label); details(title,open); steps(title,items={[[title,detail,status]]},current,onChange; pending/active/done/warn/bad). Braces for non-strings.",
  choiceRule: "When the user wants to choose, make options selectable to apply or submit. Comparison alone needs no selection.",
  controls: "input(id,label,type,value required,onChange to edit,options,lineLimit; text/textarea/number/checkbox/date/select/multiselect); slider(id,label,min,max,step,value,onChange); button(onClick+children local; label+fields={[\"id\"]} submit; label={[\"Q1\",\"Q2\"]} follow-ups). Honor explicit layout requests. Otherwise use tabs for 2+ choice questions, not stacked selects or inputform. One box per submission: one guidedchoice per tab (short labels, distinct contextual topics), then shared inputs and one submit listing all intended question/form/input IDs (exclude private notes). Keep conditional labels, children and fields in sync.",
  form: 'inputform(id,title,fields={[[id,label,type,required,options]]},answers={state.a},onChange={a=>({a})}); a:{} private.',
  guided: '2-5 choices: guidedchoice(id,topic,options={[[id,title,nonemptyDetail]]},fields,recommendedId? ID or {{criteria:[[id,title,weight0to5]],basis:"..."}} with options=[[id,title,detail,[score1,score2]]] (1-5 per criterion)).',
  data: 'table(title,columns,rows,filter; read-only: one cell per column, no ID; editable fields="done" or "date status": [hiddenId,label,...cells,...fields], headers omit ID, editable cells last, calendar columns={{edit:["date"],month:"YYYY-MM"}}, rows={state.rows} onChange={rows=>({rows})}); kanban(title,columns,items,onChange,quick={{filter,order,axis,notes,sizes,limit,unit}}); dataview(title,path,x,series,kind,filter); bar(label,value,max); chart(title,labels,values,unit); plot(title,kind,labels,series={[[name,values]]},unit; line/stacked/scatter/heatmap)',
  visual: 'diagram(title,mermaid={`sequenceDiagram\\nA->>B: Hi`},details={{nodes:{A:"..."},messages:["..."]}} (extra facts by item ID or visible label / arrow order) OR nodes={[[id,text,detail]]},edges={[[from,to,open]]},focus={{source}}; open: optional boolean gate, not label); grid(label,rows,cols,value,onChange,transforms); track(title,min,max,mark={{at}|{from,to}|{step,unit}},spans,onChange); swatch(title,rgb); sample(markup,styles={{fontSize:14}})',
  drawing: imageRule + "image(path,alt); drawing(src? workspace PNG/JPEG/GIF/WebP,width,height both or omit for 100x100 with src,label,onClick={(x,y)=>...}; rect(x,y,width,height,fill,stroke,label,onClick),circle(key,label,cx,cy,r,fill,onClick,onDrag,onDrop(x,y,vx,vy)),line(x1,y1,x2,y2,stroke),label(x,y)).",
  drawingCompact: imageRule + "image(workspace path,alt); drawing(src? default 100x100,width,height,label,onClick(x,y); rect(x,y,width,height,fill,stroke,label,onClick),circle(cx,cy,r,onDrag,onDrop(x,y,vx,vy)),line,label).",
  motion: "const tick=dt=>({...}) patches at 30Hz; {} stops. Starts unless const autoplay=false; no added controls. serial: fresh ID. Commands: {$play:!clock.running},{$seek:0},{$step:1|-1}; clock.position/last/time.",
  paneIntro: "Persistent pane: one closed openui-pane fence, [id,title] then answer source. Reuse on follow-ups; questions and choices stay in chat.",
  paneExample: '```openui-pane\n["plan","Tasks"]\nconst state={tasks:[["a","Draft",false]]};\n<table title="Tasks" fields="done" rows={state.tasks} onChange={tasks=>({tasks})}/>\n```',
  paneEdit: 'In-place patch: [id,expectedRevision,[stateName,value]]. Rows: [stateName,rowId,field,value] edits text/done/date/status, [stateName,"-",rowId] deletes, [stateName,"+",row] only appends.',
  paneReorder: 'Insert/reorder: replace full list, preserving IDs and values, prerequisites first: ["plan",1,["tasks",[["b","Research",false],["a","Draft",false]]]]',
  paneLayout: "Relayout: [id,expectedRevision] then full answer source; matching keys retain values.",
} as const;

const groups = (proactive: ProactiveLevel = defaultProactiveUi) => ({
  basics: [
    calcExample,
    proactive !== "conservative" && choiceExample,
    proactive === "max" && flowExample,
    lines.rules,
    lines.display,
  ],
  controls: [lines.choiceRule, lines.controls, lines.form, lines.guided],
  data: [lines.data, lines.visual],
  motion: [proactive === "conservative" ? lines.drawingCompact : lines.drawing, lines.motion],
  pane: [lines.paneIntro, lines.paneExample, lines.paneEdit, lines.paneReorder, lines.paneLayout],
});

export function authoring(inline: boolean, proactive: ProactiveLevel = defaultProactiveUi) {
  const { basics, controls, data, motion, pane } = groups(proactive);
  return [...basics, ...controls, ...data, ...motion, ...(inline ? [] : pane)].filter(Boolean).join("\n");
}

export function compactAuthoringReminder(inline: boolean) {
  return [
    "Write a closed `answer` fence.",
    lines.rules,
    lines.display,
    lines.controls,
    lines.guided,
    lines.data,
    lines.visual,
    ...(inline ? [] : [lines.paneIntro, lines.paneEdit]),
    lines.drawingCompact,
  ].join("\n");
}

const catalogExampleIds: Record<string, readonly string[]> = {
  basics: ["step", "exploration"],
  controls: ["decision", "compare", "knowledge-check", "input-tabs"],
  data: ["plots", "mermaid", "mermaid-pie", "diagram", "network", "intervals", "packing"],
  motion: ["case-width", "boss", "workspace-image", "image-point", "image-region"],
  pane: ["work", "planning"],
};

export const catalogGroups = Object.keys(groups("max")).join(",");
export function catalogHelp(group?:string, fallback?:string) {
  const requested=group?.toLowerCase().split(",").map(name=>name.trim());
  const all=requested?.includes("full") ?? fallback===undefined;
  const sections=Object.entries(groups("max")).filter(([name])=>all || requested?.includes(name));
  if(!sections.length)return fallback ?? catalogGroups;
  return sections.flatMap(([name,sectionLines])=>{
    const examples=(catalogExampleIds[name]??[]).map(id=>gallery.find(item=>item.id===id)).filter(Boolean).map(item=>
      name==="pane"
        ? '```openui-pane\n'+JSON.stringify([item!.id,item!.title])+'\n'+item!.source+'\n```'
        : '```answer\n'+item!.source+'\n```');
    return [...sectionLines,...(name==="controls" && !all && !requested?.includes("basics") ? [choiceExample] : []),...examples];
  }).filter(Boolean).join("\n");
}
