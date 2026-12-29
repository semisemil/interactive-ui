import { gallery } from "./gallery.ts";
import { defaultProactiveUi, type ProactiveLevel } from "./session-mode.ts";

const imageRule = "Use Markdown ![alt](path) for standalone images.";
const calcExample = `\`\`\`answer
const state={n:2};
const cost=state.n*10;
<box><slider label="Units" min={0} max={10} value={state.n} onChange={n=>({n})}/><text>{state.n} units</text><metric title="USD" value={cost}/></box>
\`\`\``;

const choiceExample = `\`\`\`answer
const state={n:1,note:""};
<box>
<tabs labels={["Scope","People"]}>
<guidedchoice id="s" topic="Scope" options={[["a","Pilot","10%"],["b","Full","All"]]} recommendedId="a"/>
<input id="n" label="People" type="number" value={state.n} onChange={n=>({n})}/>
</tabs>
<input id="note" label="Notes" type="text" value={state.note} onChange={note=>({note})}/>
<box><button label="Submit" fields={["s","n","note"]}/></box>
</box>
\`\`\``;

const flowExample = `\`\`\`answer
<diagram title="Which delivery meets tomorrow's deadline?" mermaid={\`flowchart TB
  Ship --> A[Standard]
  Ship --> B[Express]\`} details={{nodes:{A:"Two business days: too late.",B:"Arrives today if ordered before 2pm; costs $3 extra."}}}/>
\`\`\``;

const conservativeStubExample = `\`\`\`answer
<box><text>UI root</text></box>
\`\`\``;

const lines = {
  rules: "Sync JS + one JSX root or bare JSX. Read-only const state inits once; calcs rerun; callbacks patch existing keys. No imports/hooks/random/time/host.",
  display: "box(gap,row,wrap,title); text(color,size,bold,italic; Markdown ok); math(tex); metric(title,value,note,tone,max; neutral/info/good/warn/bad); tabs(title,labels; 1 child/label); details(title,open); steps(title,items={[[title,detail,status]]},current,onChange; pending/active/done/warn/bad). Braces for non-strings.",
  questions: "2+ independent questions (incl. optional/unrelated): ONE answer block, 1 tab/value (split compound prompts like role+duration). Tap-first guidedchoice; number for exact counts; text only if options cannot fit one fact. Short tab labels, distinct questions; after </tabs>: optional notes + ONE <box><button .../></box> listing submitted IDs in fields (omit private notes); no extra questions in notes/prose.",
  choiceRule: "Comparison alone needs no selection; make options selectable when choosing.",
  controls: 'input(id,label,type,value,onChange,options,lineLimit; text/textarea/number/checkbox/date/select/multiselect); slider(id,label,min,max,step,value,onChange); button(onClick+children local; label+fields={["id"]} submit; label={["Q1","Q2"]} follow-ups). Init all input keys in state (incl. notes), bind value+onChange; sync conditional labels/children/fields.',
  form: 'inputform(id,title,fields={[[id,label,type,required,options]]},answers={state.a},onChange={a=>({a})}); a:{} private.',
  guidedCore: "guidedchoice(id,topic,options={[[id,title,nonemptyDetail]]},fields,recommendedId?).",
  guidedFull: '2-5 choices: guidedchoice(id,topic,options={[[id,title,nonemptyDetail]]},fields,recommendedId? ID or {{criteria:[[id,title,weight0to5]],basis:"..."}} with options=[[id,title,detail,[score1,score2]]] (1-5 per criterion)).',
  dataCore: 'table(title,columns,rows,filter; read-only 1 cell/col; editable fields="done"|"date status": [id,label,...cells,...fields], omit id from columns, editable last, rows+onChange); bar(label,value,max); chart(title,labels,values,unit); plot(title,kind,labels,series={[[name,values]]},unit; line/stacked/scatter/heatmap)',
  dataFull: 'table(title,columns,rows,filter; read-only: one cell per column, no ID; editable fields="done" or "date status": [hiddenId,label,...cells,...fields], headers omit ID, editable cells last, calendar columns={{edit:["date"],month:"YYYY-MM"}}, rows={state.rows} onChange={rows=>({rows})}); kanban(title,columns,items,onChange,quick={{filter,order,axis,notes,sizes,limit,unit}}); dataview(title,path,x,series,kind,filter); bar(label,value,max); chart(title,labels,values,unit); plot(title,kind,labels,series={[[name,values]]},unit; line/stacked/scatter/heatmap)',
  visualCore: 'diagram(title,mermaid={`sequenceDiagram\\nA->>B: Hi`},details={{nodes:{A:"..."},messages:["..."]}})',
  visualFull: 'diagram(title,mermaid={`sequenceDiagram\\nA->>B: Hi`},details={{nodes:{A:"..."},messages:["..."]}} (extra facts by item ID or visible label / arrow order) OR nodes={[[id,text,detail]]},edges={[[from,to,open]]},focus={{source}}; open: optional boolean gate, not label); grid(label,rows,cols,value,onChange,transforms); track(title,min,max,mark={{at}|{from,to}|{step,unit}},spans,onChange); swatch(title,rgb); sample(markup,styles={{fontSize:14}})',
  drawing: imageRule + " image(path,alt); drawing(src? workspace PNG/JPEG/GIF/WebP,width,height both or omit for 100x100 with src,label,onClick={(x,y)=>...}; rect(x,y,width,height,fill,stroke,label,onClick),circle(key,label,cx,cy,r,fill,onClick,onDrag,onDrop(x,y,vx,vy)),line(x1,y1,x2,y2,stroke),label(x,y)).",
  drawingCompact: imageRule + " image(workspace path,alt); drawing(src? default 100x100,width,height,label,onClick(x,y); rect(x,y,width,height,fill,stroke,label,onClick),circle(cx,cy,r,onDrag,onDrop(x,y,vx,vy)),line,label).",
  motion: "const tick=dt=>({...}) patches at 30Hz; {} stops. Starts unless const autoplay=false; no added controls. serial: fresh ID. Commands: {$play:!clock.running},{$seek:0},{$step:1|-1}; clock.position/last/time.",
  paneIntro: "Persistent pane: one closed openui-pane fence, [id,title] then answer source. Reuse on follow-ups; questions/choices stay in chat.",
  panePointer: 'Persistent pane: openui-pane fence (reuse on follow-ups; questions stay in chat); syntax via interactive_ui_catalog("pane").',
  paneExample: '```openui-pane\n["plan","Tasks"]\nconst state={tasks:[["a","Draft",false]]};\n<table title="Tasks" fields="done" rows={state.tasks} onChange={tasks=>({tasks})}/>\n```',
  paneEditCore: 'Patch: [id,rev,[state,val]], rows [state,rowId,field,val] (text/done/date/status), [state,"-",rowId], [state,"+",row] (append). Insert/reorder: replace full list preserving IDs. Relayout: [id,rev] then full source (matching keys keep values). Delete: [id,rev,"-"].',
  paneEditFull: 'In-place patch: [id,expectedRevision,[stateName,value]]. Rows: [stateName,rowId,field,value] edits text/done/date/status, [stateName,"-",rowId] deletes, [stateName,"+",row] only appends. Delete pane: [id,expectedRevision,"-"].',
  paneReorder: 'Insert/reorder: replace full list, preserving IDs and values, prerequisites first: ["plan",1,["tasks",[["b","Research",false],["a","Draft",false]]]]',
  paneLayout: "Relayout: [id,expectedRevision] then full answer source; matching keys retain values.",
} as const;

export const paneEditHint = lines.paneEditCore;

const fullGroups = {
  basics: [lines.questions, calcExample, choiceExample, flowExample, lines.rules, lines.display],
  controls: [lines.choiceRule, lines.controls, lines.form, lines.guidedFull],
  data: [lines.dataFull, lines.visualFull, flowExample],
  motion: [lines.drawing, lines.motion],
  pane: [lines.paneIntro, lines.paneExample, lines.paneEditFull, lines.paneReorder, lines.paneLayout],
} as const;

export const catalogGroups = Object.keys(fullGroups).join(",");
const inlineCatalogGroups = Object.keys(fullGroups).filter(name => name !== "pane").join(",");

function catalogIndex() {
  return "Extra via interactive_ui_catalog(group): controls(weighted guidedchoice,inputform), data(calendar table,kanban,dataview,node-diagram,grid,track,swatch,sample), motion(image,drawing,tick/clock).";
}

export function authoring(inline: boolean, proactive: ProactiveLevel = defaultProactiveUi, hasCatalog = true) {
  if (proactive === "conservative") {
    if (hasCatalog) {
      return [
        `Before writing UI, call interactive_ui_catalog(group) for syntax/examples (groups: ${inline ? inlineCatalogGroups : catalogGroups}; or full).`,
        conservativeStubExample,
      ].join("\n");
    }
    return [calcExample, compactAuthoringReminder(inline)].join("\n");
  }
  const core = [
    lines.questions,
    calcExample,
    choiceExample,
    lines.rules,
    lines.display,
    lines.controls,
    hasCatalog ? lines.guidedCore : lines.guidedFull,
    !hasCatalog && lines.form,
    hasCatalog ? lines.dataCore : lines.dataFull,
    hasCatalog ? lines.visualCore : lines.visualFull,
    !hasCatalog && lines.drawingCompact,
    !hasCatalog && lines.motion,
    hasCatalog && catalogIndex(),
  ];
  const pane = inline
    ? []
    : hasCatalog
      ? [lines.panePointer]
      : [lines.paneIntro, lines.paneExample, lines.paneEditCore];
  return [...core, ...pane].filter(Boolean).join("\n");
}

export function compactAuthoringReminder(inline: boolean) {
  return [
    "Write a closed `answer` fence.",
    lines.questions,
    lines.rules,
    lines.display,
    lines.controls,
    lines.guidedCore,
    lines.dataCore,
    lines.visualCore,
    ...(inline ? [] : [lines.paneIntro, lines.paneEditCore]),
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

export function catalogHelp(group?: string, fallback?: string) {
  const requested = group?.toLowerCase().split(",").map(name => name.trim());
  const all = requested?.includes("full") ?? fallback === undefined;
  const sections = Object.entries(fullGroups).filter(([name]) => all || requested?.includes(name));
  if (!sections.length) return fallback ?? catalogGroups;
  return sections.flatMap(([name, sectionLines]) => {
    const examples = (catalogExampleIds[name] ?? []).map(id => gallery.find(item => item.id === id)).filter(Boolean).map(item =>
      name === "pane"
        ? '```openui-pane\n' + JSON.stringify([item!.id, item!.title]) + '\n' + item!.source + '\n```'
        : '```answer\n' + item!.source + '\n```');
    return [...sectionLines, ...(name === "controls" && !all && !requested?.includes("basics") ? [lines.questions, choiceExample] : []), ...examples];
  }).filter(Boolean).join("\n");
}
