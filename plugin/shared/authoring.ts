import { gallery } from "./gallery.ts";
import { defaultProactiveUi, type ProactiveLevel } from "./session-mode.ts";

const calcExample=`\`\`\`answer
const state={n:2};
const cost=state.n*10;
<box title="Cost"><slider label="Units" min={0} max={10} step={1} value={state.n} onChange={n=>({n})}/><metric title="Total" value={cost} note="USD"/><text>{state.n} units: \${cost}.</text></box>
\`\`\``;

const choiceExample=`\`\`\`answer
<box>
  <guidedchoice topic="Rollout" options={[["canary","Canary","10% traffic first."],["full","Full","Immediate switch."]]} recommendedId="canary"/>
  <button label={["Rollback plan?","Metrics to watch?"]}/>
</box>
\`\`\``;

const flowExample=`\`\`\`answer
<box title="Login flow">
  <diagram nodes={[["req","POST /login","Rate-limited"],["auth","Verify","bcrypt check"],["ok","Session","Set cookie"]]} edges={[["req","auth"],["auth","ok"]]}/>
  <steps items={[["Rate limit","5 tries/min (login.ts:14)","done"],["Verify","401 on miss (login.ts:22)","active"],["Session","30-day cookie (session.ts:8)","pending"]]}/>
  <details title="Edge cases"><text>Expired tokens redirect to sign-in.</text></details>
</box>
\`\`\``;

const lines = {
  rules: "Sync JS then one JSX root (or bare JSX). const state initializes once (read-only); calculations rerun; callbacks return patches to existing keys. No imports, hooks, randomness, system time or host access.",
  display: "Display: box(gap,row,wrap,title); text(color,size,bold,italic; Markdown ok); math(tex); metric(title,value,note,tone,max; neutral/info/good/warn/bad); tabs(title,labels; 1 child/label); details(title,open); steps(title,items={[[title,detail,status]]},current,onChange; pending/active/done/warn/bad). Braces for non-strings.",
  choiceRule: "When the user wants to choose between alternatives, make options selectable so the user can apply or submit (a static table cannot capture a choice; comparison alone needs no selection).",
  controls: "input(id,label,type,value,onChange,options,lineLimit; text/textarea/number/checkbox/date/select/multiselect); slider(id,label,min,max,step,value,onChange); button(onClick+children local; label+fields={[\"id\"]} submit; label={[\"Q1\",\"Q2\"]} follow-ups). Combine multiple decisions/forms/follow-ups in one block to submit together.",
  form: 'inputform(id,title,fields={[[id,label,type,required,options]]},answers={state.a},onChange={a=>({a})}); a:{} private.',
  guided: 'Selectable 2-5 alternatives: <guidedchoice id topic="..." options={[[id,title,detail]]} fields/> + optional recommendedId or weights recommendedId={{criteria:[[id,title,weight]],basis:"..."}} with scores appended.',
  data: 'table(title,columns,rows,filter; editable fields="done" or "date status", calendar columns={{edit:["date"],month:"YYYY-MM"}}, rows={state.rows} onChange={rows=>({rows})}); kanban(title,columns,items,onChange,quick={{filter,order,axis,notes,sizes,limit,unit}}); dataview(title,path,x,series,kind,filter); bar(label,value,max); chart(title,labels,values,unit); plot(title,kind,labels,series={[[name,values]]},unit; line/stacked/scatter/heatmap)',
  visual: 'diagram(title,nodes={[[id,text,detail]]},edges={[[from,to,open]]},focus={{source}}); open is an optional boolean gate, not a label; grid(label,rows,cols,value,onChange,transforms); track(title,min,max,mark={{at}|{from,to}|{step,unit}},spans,onChange); swatch(title,rgb); sample(markup,styles={{fontSize:14}})',
  drawing: "drawing(width,height,label,onClick={(x,y)=>...}; circle(key,label,cx,cy,r,fill,onDrag,onDrop={(x,y,vx,vy)=>...}), line(x1,y1,x2,y2,stroke), label(x,y)).",
  motion: "const tick=dt=>({...}) patches per 1/30s or {} to stop; serial gives fresh ID; starts unless const autoplay=false; adds no controls. Commands: {$play:!clock.running}, {$seek:0}, {$step:1|-1}; clock.position/last/time.",
  paneIntro: "For a persistent work pane use one closed openui-pane fence with [id,title] then answer source. Reuse the pane on follow-ups; keep questions and choices in chat.",
  paneExample: '```openui-pane\n["plan","Tasks"]\nconst state={tasks:[["a","Draft",false]]};\n<table title="Tasks" fields="done" rows={state.tasks} onChange={tasks=>({tasks})}/>\n```',
  paneEdit: 'In-place update: [id,expectedRevision,[stateName,value]]. Row edits: [stateName,rowId,field,value] (text/done/date/status), [stateName,"-",rowId] removes, [stateName,"+",row] appends only.',
  paneReorder: 'To insert or reorder, set the full current list in order preserving IDs and values (prerequisites before dependents): ["plan",1,["tasks",[["b","Research",false],["a","Draft",false]]]]',
  paneLayout: "Layout change: [id,expectedRevision] then full answer source (same keys retain values).",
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
  motion: [lines.drawing, lines.motion],
  pane: [lines.paneIntro, lines.paneExample, lines.paneEdit, lines.paneReorder, lines.paneLayout],
});

export function authoring(inline: boolean, proactive: ProactiveLevel = defaultProactiveUi) {
  const { basics, controls, data, motion, pane } = groups(proactive);
  return [...basics, ...controls, ...data, ...motion, ...(inline ? [] : pane)].filter(Boolean).join("\n");
}

export function compactAuthoringReminder(inline: boolean) {
  return [
    "Write a closed `answer` fence (sync JS + one JSX root, or bare JSX).",
    lines.rules,
    lines.display,
    lines.controls,
    lines.guided,
    lines.data,
    lines.visual,
    ...(inline ? [] : [lines.paneIntro, lines.paneEdit]),
  ].join("\n");
}

const catalogExampleIds: Record<string, readonly string[]> = {
  basics: ["step", "exploration"],
  controls: ["decision", "compare", "knowledge-check", "input-tabs"],
  data: ["plots", "diagram", "network", "intervals", "packing"],
  motion: ["case-width", "boss"],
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
    return [...sectionLines,...examples];
  }).filter(Boolean).join("\n");
}
