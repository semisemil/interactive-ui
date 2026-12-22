import { savedSurface as saved } from "./surface-result.ts";
import { linkedDisplay as resolveMetric } from "../shared/links.ts";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import test, { type TestContext } from "node:test";
import type { PromoteInput } from "../shared/inline.ts";
import type { SurfaceView } from "../shared/surface.ts";

import { SurfaceRepository } from "../server/repository.ts";
import { applyProgram, project } from "../shared/engine.ts";
import { projectInline } from "../server/inline.ts";
import { paneCommand } from "../server/declarative.ts";
import { resultSchema } from "../shared/surface.ts";

function total(view:SurfaceView) {
  const byId=new Map(view.components.map(c=>[c.id,c]));
  return resolveMetric(byId.get("total~total")!,byId)!.props;
}
const agentId = "owner";
const fence = (body: string) => '```openui-pane\n'+body+'\n```';

async function fixture(t: TestContext) {
  const dir = await mkdtemp(join(tmpdir(), "interactive-ui-transfer-"));
  t.after(async () => {
    assert.equal(dirname(resolve(dir)), resolve(tmpdir()));
    await rm(dir, { recursive: true, force: true });
  });
  return { dir, repo: new SurfaceRepository(dir) };
}

function props(surface: SurfaceView, id: string) {
  const item = surface.components.find(c => c.id === id);
  assert.ok(item, "missing " + id);
  return item.props;
}

const original = `$tasks = [{id:"a",text:"Review",done:false},{id:"b",text:"Build",done:true}]
$n = 4
$plan = ""
$answers = {}
todo = Todo("Tasks",$tasks)
qty = NumberInput("Quantity",$n)
total = Calculator("Total",$n,5)
choice = ChoiceForm("Plan",["Free","Pro"],$plan)
form = InputForm("Details",[{id:"note",label:"Note",type:"text"}],$answers)
root = Column([todo,qty,total,choice,form])`;
const tasks = [{id:"a",text:"검토",done:true},{id:"b",text:"Build",done:false}];
const answers = {note:'"quoted"\n$plan = "Free" 🐾'};

for (const protocol of ["openui","a2ui"] as const) test(protocol + ": compact edits survive copying, restart and pane revisions", async t => {
  const {dir,repo} = await fixture(t);
  const source = 'bill=Calculator("금액",3,12,"원","전달")\nlabel=Text("초기")\nroot=Column([bill,label])';
  const initial = projectInline({source,protocol});
  const unit = initial.components.find(c=>c.props.label==="단가")!;
  const qty = initial.components.find(c=>c.props.label==="수량")!;
  const send = initial.components.find(c=>c.type==="Button")!;
  const {dataModel} = projectInline({source,protocol,edit:{componentId:unit.id,prop:"value",value:13}});
  const {surfaceId} = saved(await repo.promote({agentId,operationId:"copy",source,dataModel},protocol));
  const reopened = new SurfaceRepository(dir);
  const change = {agentId,surfaceId,expectedRevision:1,operationId:"volume",componentId:qty.id,prop:"value",value:4};
  const edited = saved(await reopened.edit(change));
  assert.equal(props(edited,unit.id).value,13);
  assert.equal(props(edited,qty.id).value,4);
  assert.equal((await reopened.read(agentId,surfaceId,["bill"]))?.source,'bill=Calculator("금액",4,13,"원","전달")');
  const update = (revision:number) => paneCommand(fence(JSON.stringify([surfaceId,revision])+'\nlabel=Text("변경")'),"rename-"+revision)!;
  assert.equal((await reopened.mutate(agentId,update(1))).ok,false);
  const patched = saved(await reopened.mutate(agentId,update(2)));
  assert.equal(props(patched,"label").text,"변경");
  const messages:string[] = [];
  const request = {agentId,surfaceId,expectedRevision:3,operationId:"send",componentId:send.id};
  for (let i=0;i<2;i++) {
    const result = await new SurfaceRepository(dir).submit(request,async text=>{messages.push(text);});
    assert.ok(result.ok,result.error);
  }
  assert.deepEqual(messages,["전달\n수량: 4\n단가: 13"]);
});

test("a chat copy survives restart, keeps unsent forms private and accepts user edits and revisioned patches", async t => {
  const { dir, repo } = await fixture(t);
  const input = { agentId, operationId:"save", source:original, dataModel:{$tasks:tasks,$n:0,$plan:"Pro",$answers:answers} };
  const first = saved(await repo.promote(input));
  const { surfaceId } = first;
  assert.equal(first.presentation, "pane");
  assert.equal(first.revision, 1);
  const reopened = new SurfaceRepository(dir);
  const pane = saved(await reopened.get(agentId, surfaceId));
  assert.deepEqual(props(pane,"todo").items, tasks);
  assert.equal(props(pane,"qty").value, 0);
  assert.equal(total(pane).value, 0);
  assert.equal(props(pane,"choice").selected, "Pro");
  assert.deepEqual(props(pane,"form").answers, answers);
  assert.deepEqual(await reopened.list("other"), []);

  const snapshot = await reopened.read(agentId, surfaceId);
  assert.ok(snapshot);
  assert.deepEqual(applyProgram(undefined,snapshot.source).dataModel, {$tasks:tasks,$n:0,$plan:"",$answers:{}});
  const changed = saved(await reopened.edit({agentId,surfaceId,expectedRevision:1,operationId:"quantity",componentId:"qty",prop:"value",value:3}));
  assert.equal(total(changed).value, 15);
  assert.equal(saved(await reopened.promote(input)).surfaceId, surfaceId);
  assert.equal((await reopened.list(agentId)).length, 1);
  const update = (revision: number) => paneCommand(fence(JSON.stringify([surfaceId, revision, ["tasks","b","text","Publish"]])), "patch-"+revision)!;
  assert.equal((await reopened.mutate(agentId,update(1))).ok, false);
  const next = saved(await reopened.mutate(agentId,update(2)));
  assert.equal(next.revision, 3);
  assert.deepEqual(props(next,"todo").items, [tasks[0],{id:"b",text:"Publish",done:false}]);
  assert.deepEqual(props(next,"form").answers, answers);
  assert.equal(props(next,"choice").selected, "Pro");
  assert.equal(total(next).value, 15);
});

test("shared form and input edits keep only the latest private value across restart", async t => {
  const { dir, repo } = await fixture(t);
  const source = `$pick = "Free"
left = ChoiceForm("Plan",["Free","Pro","Team","Plus"],$pick)
right = ChoiceForm("Mirror",["Free","Pro","Team","Plus"],$pick)
entry = TextInput("Name",$pick)
root = Column([left,right,entry])`;
  const first = saved(await repo.promote({agentId,operationId:"shared",source,dataModel:{$pick:"Team"}}));
  const { surfaceId } = first;
  function check(surface: SurfaceView, value: string) {
    assert.equal(props(surface,"left").selected, value);
    assert.equal(props(surface,"right").selected, value);
    assert.equal(props(surface,"entry").value, value);
  }
  check(first,"Team");
  for (const [expectedRevision,componentId,value] of [[1,"left","Pro"],[2,"right","Plus"],[3,"left","Team"],[4,"entry","Pro"]] as const) {
    const prop = componentId === "entry" ? "value" : "selected";
    check(saved(await repo.edit({agentId,surfaceId,expectedRevision,operationId:"edit"+expectedRevision,componentId,prop,value})), value);
  }
  const reopened = new SurfaceRepository(dir);
  check(saved(await reopened.get(agentId,surfaceId)), "Pro");
  const snapshot = await reopened.read(agentId,surfaceId);
  assert.ok(snapshot);
  assert.deepEqual(applyProgram(undefined,snapshot.source).dataModel, {$pick:"Free"});
});

test("a saved decision keeps the chosen option, zero weight and checked questions independently of the source", async t => {
  const { dir, repo } = await fixture(t);
  const source = `pick = WeightedChoice("Scope",[{id:"time",title:"Time",weight:4},{id:"depth",title:"Depth",weight:2}],[{id:"a",title:"Fast",detail:"Short",scores:{time:5,depth:1}},{id:"b",title:"Full",detail:"Thorough",scores:{time:1,depth:5}}],"Test matrix")
ask = QuickQuestions(["When?","Why?","How?"])
root = Column([pick,ask])`;
  const selections = {pick:{optionId:"b",weights:{time:0,depth:5}},ask:{promptIndices:[0,2]}};
  const input = {agentId,source,dataModel:{},selections,operationId:"pick"};
  const { surfaceId } = saved(await repo.promote(input));
  const reopened = saved(resultSchema.parse(await new SurfaceRepository(dir).get(agentId,surfaceId)));
  assert.deepEqual(reopened.selections, selections);
  const invalid = await repo.promote({...input,operationId:"bad",selections:{...selections,ask:{promptIndices:[3]}}});
  assert.equal(invalid.ok, false);
  assert.equal((await repo.list(agentId)).length, 1);
  const edited = saved(await repo.mutate(agentId,{operation:"update",operationId:"replace-questions",surfaceId,
    expectedRevision:1,source:'ask=QuickQuestions(["Where?","What?","Who?"])'}));
  assert.equal(edited.selections?.ask,undefined);
  assert.deepEqual(edited.selections?.pick,selections.pick);
});

test("compact scores follow criterion order and reject mismatched lengths",()=>{
  const source='root=WeightedChoice("Test",[["z","Speed",0],["a","Depth",5]],[["q","Quick","Short",[5,1]],["f","Full","Long",[2,5]]],"Timing")';
  const result=project(applyProgram(undefined,source)).components[0];
  assert.equal(result.type,"GuidedChoice");
  assert.deepEqual(result.props.options,[
    {id:"q",title:"Quick",detail:"Short",scores:{z:5,a:1}},
    {id:"f",title:"Full",detail:"Long",scores:{z:2,a:5}},
  ]);
  assert.throws(()=>applyProgram(undefined,source.replace("[5,1]","[5]")));
});

test("promotion rejects invalid state, oversized data and operation ID reuse without a second pane",async t=>{
  const {repo}=await fixture(t);
  const input={agentId,source:'$n=1\nroot=NumberInput("Seats",$n)',operationId:"once",dataModel:{$n:2}};
  const first=saved(await repo.promote(input));
  const rejected:PromoteInput[]=[
    {...input,dataModel:{$n:3}},
    {...input,operationId:"invalid",dataModel:{$n:"invalid"}},
    {...input,operationId:"unknown",dataModel:{$n:1,$other:true}},
    {...input,operationId:"large",source:'$n=""\nroot=TextInput("Note",$n)',dataModel:{$n:"가".repeat(24000)}},
  ];
  for(const bad of rejected)assert.equal((await repo.promote(bad)).ok,false);
  assert.deepEqual((await repo.list(agentId)).map(s=>s.surfaceId),[first.surfaceId]);
});

test("short pane commands create editable items and apply multiple changes without accepting duplicate IDs", async t => {
  const { repo } = await fixture(t);
  const source = `$tasks = [["a","a, b|c"],["b","검토",true]]
root = Table("Tasks",{edit:["done"]},$tasks)`;
  const create = paneCommand(fence('["launch","Launch"]\n'+source), "create")!;
  const pane = saved(await repo.mutate(agentId, create));
  assert.equal(pane.surfaceId, "launch");
  assert.equal(pane.title, "Launch");
  assert.equal(pane.presentation, "pane");
  assert.deepEqual(props(pane,"root").items, [{id:"a",text:"a, b|c",done:false},{id:"b",text:"검토",done:true}]);
  const update = paneCommand(fence('["launch",1,["tasks","b","done",false],["tasks","a","text","Review"]]'), "update")!;
  const next = saved(await repo.mutate(agentId, update));
  assert.deepEqual(props(next,"root").items, [{id:"a",text:"Review",done:false},{id:"b",text:"검토",done:false}]);
  const replace = {operation:"update" as const,surfaceId:"launch",expectedRevision:2};
  const invalid = await repo.mutate(agentId, {...replace,operationId:"duplicate",source:'$tasks = [["a","one"],["a","two"]]'});
  assert.equal(invalid.ok, false);
  const renamed = saved(await repo.mutate(agentId, {...replace,operationId:"rename",source:'root = Table("Renamed",{edit:["done"]},$tasks)'}));
  assert.equal(props(renamed,"root").title, "Renamed");
  assert.deepEqual(props(renamed,"root").items, props(next,"root").items);
});

test("short rows match existing Plan, GuidedChoice and Plot output without changing unrelated Table data", () => {
  const wrap = (rows: string) => rows+'\nroot = Column([Plan("Next",$work),choice,plot,Table("Raw",["Name","Value"],[["flag",false]])])';
  const legacy = wrap(`$work = [{id:"w",text:"Draft",date:"2027-01-02",status:"pending"}]
choice = GuidedChoice("Pick",[{id:"a",title:"A",detail:"Fast"},{id:"b",title:"B",detail:"Thorough"}],"b")
plot = Plot("Cost","line",["Q1","Q2"],[{name:"Net",values:[0,-1]}],"USD")`);
  const compact = wrap(`$work = [["w","Draft","2027-01-02","pending"]]
choice = GuidedChoice("Pick",[["a","A","Fast"],["b","B","Thorough"]],"b")
plot = Plot("Cost","line",["Q1","Q2"],[["Net",[0,-1]]],"USD")`);
  assert.deepEqual(project(applyProgram(undefined,compact)), project(applyProgram(undefined,legacy)));
});
