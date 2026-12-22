import type { ValueEditInput, Json, SurfaceView } from "../shared/surface";
import type { SettingsCopy } from "./i18n";
import type { StyledComponent } from "./theme";

export type PreviewState = {revision: number; changes: Record<string, Record<string, Json>>};
export type PreviewEdit = Pick<ValueEditInput, "componentId" | "prop" | "itemId" | "field" | "value">;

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
    { id: "guided", type: "GuidedChoice", props: { topic: release.topic, fields:[], options, recommendedId: "core" } },
    { id: "weighted", type: "GuidedChoice", props: {
      topic: release.topic, fields:[],
      criteria: [{id:"speed",title:release.speed,weight:2}, {id:"coverage",title:release.coverage,weight:3}],
      options: options.map((option, i) => ({...option, scores:scores[i]})),
      basis: release.basis,
    } },
    { id: "questions", type: "Button", props: { prompts: release.questions, fields:[] } },
    { id: "summary", type: "Card", props: { title: p.title }, children: ["m1", "m2", "progress", "note"] },
    { id: "m1", type: "Metric", props: { title: p.goalLabel, value: "1,284", note: p.goalNote, tone: "info" } },
    { id: "m2", type: "Metric", props: { title: p.budgetLabel, value: p.budgetValue, note: p.budgetDetail } },
    { id: "progress", type: "Metric", props: { title: p.progressTitle, value: "18 / 25", note: "72%" } },
    { id: "note", type: "Metric", props: { title: p.readyTitle, value: p.budgetNote, note: p.readyBody, tone: "info" } },
    { id: "charts", type: "Card", props: { title: p.sections.charts }, children: ["chart", "comp"] },
    { id: "chart", type: "Chart", props: { title: p.weeklyChart, labels: p.chartDays, values: [4, 7, 12], unit: p.chartUnit } },
    { id: "comp", type: "Chart", props: { title: p.teamSpend, labels: [p.teamA, p.teamB], values: [320,190] } },
    { id: "data", type: "Card", props: { title: p.sections.data }, children: ["table", "activity"] },
    { id: "activity", type: "Table", props: { title:p.timelineTitle, columns:p.timelineTimes, rows:[p.timelineEvents.map(([title])=>title),p.timelineEvents.map(([,detail])=>detail)] } },
    { id: "table", type: "Table", props: { title: p.tableTitle, columns: p.tableCols, rows: p.tableRows } },
    { id: "work", type: "Card", props: { title: p.sections.work }, children: ["todo", "plan", "estimate"] },
    { id: "todo", type: "Table", props: { title: p.todoTitle, columns:{edit:["done"]}, items: todos }, editable: ["items"] },
    { id: "plan", type: "Table", props: { title: p.milestones, columns:{edit:["date","status"]}, items: milestones }, editable: ["items"] },
    { id: "estimate", type: "Metric", props: { title: p.estimateTitle, value: 48 } },
    {id:"forms",type:"Card",props:{title:p.sections.forms},children:["form-tabs"]},
    {id:"form-tabs",type:"Tabs",props:{title:p.form.tabsTitle,labels:[p.form.inputTab,p.form.choiceTab]},children:["input-form","quick-choice"]},
    {id:"input-form",type:"InputForm",props:{title:p.form.title,fields:[
      {id:"name",label:p.form.name,type:"text",required:true},
      {id:"note",label:p.form.note,type:"textarea"},
      {id:"rollout",label:p.form.singleChoice,type:"select",options:p.form.singleOptions},
      {id:"features",label:p.form.choice,type:"multiselect",options:p.form.options},
      {id:"approved",label:p.form.approved,type:"checkbox"},
    ],answers:{},submitLabel:p.form.submit},editable:["answers"]},
    {id:"quick-choice",type:"InputForm",props:{title:p.form.choice,fields:[["pick",p.form.singleChoice,"select",true,p.form.options]],answers:{pick:p.form.options[0]},submitLabel:p.form.submit},editable:["answers"]},
    {id:"kanban",type:"Kanban",props:{title:p.todoTitle,columns:p.stages,items:[
      {id:"k1",text:p.todo2,status:p.stages[0]}, {id:"k2",text:p.todo1,status:p.stages[1]},
    ]},editable:["items"]},
    {id:"schedule",type:"Table",props:{title:p.milestones,columns:{edit:["date"],month:"2026-12"},items:milestones.map(({id,text,date})=>({id,text,date}))},editable:["items"]},
    {id:"diagram",type:"Diagram",props:{title:p.progressTitle,nodes:[
      {id:"draft",text:p.milestone1,detail:p.timelineEvents[0][1]},
      {id:"review",text:p.todo1,detail:p.timelineEvents[1][1]},
      {id:"launch",text:p.milestone2,detail:p.readyBody},
    ],edges:[{from:"draft",to:"review"},{from:"review",to:"launch"}]}},
  ];
  const children = !type ? ["guided","questions","summary","charts","data","work","forms"]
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
