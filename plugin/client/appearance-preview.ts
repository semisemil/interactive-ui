import { answerNodes, answerTag, type RenderNode } from "../shared/answer-tree";
import type { AnswerSurface } from "./surface-context";
import type { ValueEditInput, Json } from "../shared/surface";
import type { SettingsCopy } from "./i18n";
import type { StyledComponent } from "./theme";

export type PreviewState = {revision: number; changes: Record<string, Record<string, Json>>};
export type PreviewEdit = Pick<ValueEditInput, "componentId" | "prop" | "itemId" | "field" | "value">;

export function buildPreview(copy: SettingsCopy, surfaceId: string, state: PreviewState, type?: StyledComponent): AnswerSurface {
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
  function sample(node: RenderNode) {
    Object.assign(node.props,state.changes[node.id]);
    return node;
  }
  const guided = sample({id:"guided",tag:"guidedchoice",children:[], props: { topic: release.topic, fields:[], options, recommendedId: "core" } });
  const weighted = sample({id:"weighted",tag:"guidedchoice",children:[], props: {
      topic: release.topic, fields:[],
      criteria: [{id:"speed",title:release.speed,weight:2}, {id:"coverage",title:release.coverage,weight:3}],
      options: options.map((option, i) => ({...option, scores:scores[i]})),
      basis: release.basis,
    } });
  const questions = sample({id:"questions",tag:"button",children:[], props: { prompts: release.questions, fields:[] } });
  const m1 = sample({id:"m1",tag:"metric",children:[], props: { title: p.goalLabel, value: "1,284", note: p.goalNote, tone: "info" } });
  const m2 = sample({id:"m2",tag:"metric",children:[], props: { title: p.budgetLabel, value: p.budgetValue, note: p.budgetDetail } });
  const progress = sample({id:"progress",tag:"metric",children:[], props: { title: p.progressTitle, value: "18 / 25", note: "72%" } });
  const note = sample({id:"note",tag:"metric",children:[], props: { title: p.readyTitle, value: p.budgetNote, note: p.readyBody, tone: "info" } });
  const chart = sample({id:"chart",tag:"chart",children:[], props: { title: p.weeklyChart, labels: p.chartDays, values: [4, 7, 12], unit: p.chartUnit } });
  const comp = sample({id:"comp",tag:"chart",children:[], props: { title: p.teamSpend, labels: [p.teamA, p.teamB], values: [320,190] } });
  const activity = sample({id:"activity",tag:"table",children:[], props: { title:p.timelineTitle, columns:p.timelineTimes, rows:[p.timelineEvents.map(([title])=>title),p.timelineEvents.map(([,detail])=>detail)] } });
  const table = sample({id:"table",tag:"table",children:[], props: { title: p.tableTitle, columns: p.tableCols, rows: p.tableRows } });
  const todo = sample({id:"todo",tag:"table",children:[], props: { title: p.todoTitle, columns:{edit:["done"]}, items: todos }, editable: ["items"] });
  const plan = sample({id:"plan",tag:"table",children:[], props: { title: p.milestones, columns:{edit:["date","status"]}, items: milestones }, editable: ["items"] });
  const estimate = sample({id:"estimate",tag:"metric",children:[], props: { title: p.estimateTitle, value: 48 } });
  const input_form = sample({id:"input-form",tag:"inputform",children:[],props:{title:p.form.title,fields:[
      {id:"name",label:p.form.name,type:"text",required:true},
      {id:"note",label:p.form.note,type:"textarea"},
      {id:"rollout",label:p.form.singleChoice,type:"select",options:p.form.singleOptions},
      {id:"features",label:p.form.choice,type:"multiselect",options:p.form.options},
      {id:"approved",label:p.form.approved,type:"checkbox"},
    ],answers:{},submitLabel:p.form.submit},editable:["answers"]});
  const quick_choice = sample({id:"quick-choice",tag:"inputform",children:[],props:{title:p.form.choice,fields:[["pick",p.form.singleChoice,"select",true,p.form.options]],answers:{pick:p.form.options[0]},submitLabel:p.form.submit},editable:["answers"]});
  const kanban = sample({id:"kanban",tag:"kanban",children:[],props:{title:p.todoTitle,columns:p.stages,items:[
      {id:"k1",text:p.todo2,status:p.stages[0]}, {id:"k2",text:p.todo1,status:p.stages[1]},
    ]},editable:["items"]});
  const schedule = sample({id:"schedule",tag:"table",children:[],props:{title:p.milestones,columns:{edit:["date"],month:"2026-12"},items:milestones.map(({id,text,date})=>({id,text,date}))},editable:["items"]});
  const diagram = sample({id:"diagram",tag:"diagram",children:[],props:{title:p.progressTitle,nodes:[
      {id:"draft",text:p.milestone1,detail:p.timelineEvents[0][1]},
      {id:"review",text:p.todo1,detail:p.timelineEvents[1][1]},
      {id:"launch",text:p.milestone2,detail:p.readyBody},
    ],edges:[{from:"draft",to:"review"},{from:"review",to:"launch"}]}});
  const form_tabs = sample({id:"form-tabs",tag:"tabs",children:[input_form,quick_choice],props:{title:p.form.tabsTitle,labels:[p.form.inputTab,p.form.choiceTab]}});
  const forms = sample({id:"forms",tag:"card",children:[form_tabs],props:{title:p.sections.forms}});
  const work = sample({id:"work",tag:"card",children:[todo, plan, estimate], props: { title: p.sections.work } });
  const data = sample({id:"data",tag:"card",children:[table, activity], props: { title: p.sections.data } });
  const charts = sample({id:"charts",tag:"card",children:[chart, comp], props: { title: p.sections.charts } });
  const summary = sample({id:"summary",tag:"card",children:[m1, m2, progress, note], props: { title: p.title } });
  const root: RenderNode={id:"root", tag:"box", props:{}, children:[guided, questions, summary, charts, data, work, forms]};
  const children = !type ? root.children : type==="Card" ? [summary] :
    [...answerNodes(root).values(),weighted,kanban,schedule,diagram].filter(item=>item.tag===answerTag(type));
  return {
    agentId:"preview",surfaceId,title:p.title,revision:state.revision,presentation:"inline",deleted:false,conflicts:[],updatedAt:"",
    root:{...root, children},
  };
}

export function editPreview(state: PreviewState, surface: AnswerSurface, edit: PreviewEdit): PreviewState {
  const {componentId,prop,itemId,field,value} = edit;
  const component = answerNodes(surface.root).get(componentId);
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
