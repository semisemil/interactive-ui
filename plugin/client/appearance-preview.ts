import type { EditInput, Json, SurfaceView } from "../shared/surface";
import type { SettingsCopy } from "./i18n";
import type { StyledComponent } from "./theme";

export type PreviewState = {revision: number; changes: Record<string, Record<string, Json>>};
export type PreviewEdit = Pick<EditInput, "componentId" | "prop" | "itemId" | "field" | "value">;

export function buildPreview(copy: SettingsCopy, surfaceId: string, state: PreviewState, type?: StyledComponent): SurfaceView {
  const p = copy.preview;
  const release = p.release;
  const options = release.options.map(([title, detail], i) => ({
    id: ["smoke", "core", "full"][i], title, detail,
  }));
  const scores = [{speed:5,coverage:1}, {speed:4,coverage:4}, {speed:1,coverage:5}];
  const todos = [
    { id: "t1", text: p.todo1, done: true },
    { id: "t2", text: p.todo2, done: false },
  ];
  const milestones = [
    { id: "p1", text: p.milestone1, date: "2026-12-10", status: "done" },
    { id: "p2", text: p.milestone2, date: "2026-12-18", status: "in-progress" },
  ];
  const components: SurfaceView["components"] = [
    { id: "guided", type: "GuidedChoice", props: { topic: release.topic, options, recommendedId: "core" } },
    { id: "weighted", type: "WeightedChoice", props: {
      topic: release.topic,
      criteria: [{id:"speed",title:release.speed,weight:2}, {id:"coverage",title:release.coverage,weight:3}],
      options: options.map((option, i) => ({...option, scores:scores[i]})),
      basis: release.basis,
    } },
    { id: "questions", type: "QuickQuestions", props: { prompts: release.questions } },
    { id: "summary", type: "Card", props: { title: p.title }, children: ["badge", "m1", "m2", "progress", "note"] },
    { id: "m1", type: "Metric", props: { title: p.goalLabel, value: "1,284", note: p.goalNote, tone: "info" } },
    { id: "m2", type: "Metric", props: { title: p.budgetLabel, value: p.budgetValue, note: p.budgetDetail } },
    { id: "progress", type: "Progress", props: { title: p.progressTitle, value: 18, max: 25 } },
    { id: "badge", type: "Badge", props: { text: p.budgetNote, tone: "good" } },
    { id: "note", type: "Callout", props: { title: p.readyTitle, text: p.readyBody, tone: "info" } },
    { id: "charts", type: "Card", props: { title: p.sections.charts }, children: ["chart", "comp"] },
    { id: "chart", type: "Chart", props: { title: p.weeklyChart, labels: p.chartDays, values: [4, 7, 12], unit: p.chartUnit } },
    { id: "comp", type: "Comparison", props: { title: p.teamSpend, rows: [{ name: p.teamA, value: 320 }, { name: p.teamB, value: 190 }] } },
    { id: "data", type: "Card", props: { title: p.sections.data }, children: ["table", "timeline"] },
    { id: "table", type: "Table", props: { title: p.tableTitle, columns: p.tableCols, rows: p.tableRows } },
    { id: "timeline", type: "Timeline", props: { title: p.timelineTitle, items: [
      { time: p.timelineTimes[0], title: p.timelineEvents[0][0], text: p.timelineEvents[0][1] },
      { time: p.timelineTimes[1], title: p.timelineEvents[1][0], text: p.timelineEvents[1][1] },
    ] } },
    { id: "work", type: "Card", props: { title: p.sections.work }, children: ["todo", "plan", "calculator"] },
    { id: "todo", type: "Todo", props: { title: p.todoTitle, items: todos }, editable: ["items"] },
    { id: "plan", type: "Plan", props: { title: p.milestones, items: milestones }, editable: ["items"] },
    { id: "calculator", type: "Calculator", props: { title: p.calculatorTitle, quantity: 4, unitPrice: 12 }, editable: ["quantity"] },
    {id:"forms",type:"Card",props:{title:p.sections.forms},children:["form-tabs"]},
    {id:"form-tabs",type:"Tabs",props:{title:p.form.tabsTitle,labels:[p.form.inputTab,p.form.choiceTab]},children:["input-form","quick-choice"]},
    {id:"input-form",type:"InputForm",props:{title:p.form.title,fields:[
      {id:"name",label:p.form.name,type:"text",required:true},
      {id:"note",label:p.form.note,type:"textarea"},
      {id:"rollout",label:p.form.singleChoice,type:"select",options:p.form.singleOptions},
      {id:"features",label:p.form.choice,type:"multiselect",options:p.form.options},
      {id:"approved",label:p.form.approved,type:"checkbox"},
    ],answers:{},submitLabel:p.form.submit},editable:["answers"]},
    {id:"quick-choice",type:"ChoiceForm",props:{title:p.form.choice,options:p.form.options,selected:p.form.options[0]},editable:["selected"]},
    {id:"board",type:"Board",props:{title:p.todoTitle,columns:[
      {title:p.stages[0],items:[p.todo2]}, {title:p.stages[1],items:[p.todo1]},
    ]}},
    {id:"kanban",type:"Kanban",props:{title:p.todoTitle,columns:p.stages,items:[
      {id:"k1",text:p.todo2,status:p.stages[0]}, {id:"k2",text:p.todo1,status:p.stages[1]},
    ]},editable:["items"]},
    {id:"calendar",type:"Calendar",props:{title:p.milestones,month:"2026-12",events:milestones.map(item=>({date:item.date,title:item.text}))}},
    {id:"schedule",type:"Schedule",props:{title:p.milestones,month:"2026-12",items:milestones.map(({id,text,date})=>({id,text,date}))},editable:["items"]},
    {id:"diagram",type:"Diagram",props:{title:p.progressTitle,nodes:[
      {id:"draft",text:p.milestone1,detail:p.timelineEvents[0][1]},
      {id:"review",text:p.todo1,detail:p.timelineEvents[1][1]},
      {id:"launch",text:p.milestone2,detail:p.readyBody},
    ],edges:[{from:"draft",to:"review"},{from:"review",to:"launch"}]}},
  ];
  const children = !type ? ["guided","summary","charts","data","work","forms"]
    : type === "Card" ? ["summary"] : components.filter(item=>item.type===type).map(item=>item.id);
  const selected = new Set(children);
  for (const id of selected) {
    const component = components.find(item=>item.id===id);
    if (!component) continue;
    Object.assign(component.props, state.changes[id]);
    for (const child of component.children ?? []) selected.add(child);
  }
  return {
    agentId:"preview",surfaceId,title:p.title,revision:state.revision,presentation:"inline",deleted:false,conflicts:[],updatedAt:"",
    components:[{id:"root",type:"Column",props:{},children}, ...components.filter(item=>selected.has(item.id))],
  };
}

export function editPreview(state: PreviewState, surface: SurfaceView, edit: PreviewEdit): PreviewState {
  const {componentId,prop,itemId,field,value} = edit;
  const component = surface.components.find(item=>item.id===componentId);
  if (!component?.editable?.includes(prop)) return state;
  const patch = state.changes[componentId];
  let next: Json = value;
  if (itemId && field) {
    const items = patch?.[prop] ?? component.props[prop];
    if (!Array.isArray(items)) return state;
    next = items.map(item=>item && typeof item==="object" && !Array.isArray(item) && item.id===itemId ? {...item,[field]:value} : item);
  }
  return {revision:state.revision+1, changes:{...state.changes, [componentId]:{...patch,[prop]:next}}};
}
