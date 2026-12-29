import test, {type TestContext} from "node:test";
import assert from "node:assert/strict";
import {mkdtemp,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {act,createElement} from "react";
import {SurfaceRepository} from "../server/repository.ts";
import {answerNodes} from "../shared/answer-tree.ts";
import type {EditInput,SurfaceView} from "../shared/surface.ts";
import {testClient} from "./test-client.ts";
import {projectInline} from "../server/inline.ts";
import {hydrateAnswer} from "../shared/answer.ts";
import {submissionLayout,submissionMessage} from "../shared/choices.ts";
import {batchSelection,evaluateBatch,restoreSelections,type Picks,type SegmentBatchState} from "../client/batch-state.ts";
import type {Context} from "../client/surface-context.ts";
import type {PromoteInput} from "../shared/inline.ts";

function reactTest(t:TestContext) {
  const env=globalThis as {IS_REACT_ACT_ENVIRONMENT?:boolean};
  const previous=env.IS_REACT_ACT_ENVIRONMENT;
  env.IS_REACT_ACT_ENVIRONMENT=true;
  t.after(()=>{env.IS_REACT_ACT_ENVIRONMENT=previous;});
}

function controlProps(tree:any,label:string){
  const item=tree.root.findAllByType("Pressable").find((n:any)=>n.props.accessibilityLabel?.startsWith(label));
  assert.ok(item,label);
  return item.props;
}

const questions=`const state={replace:false,rename:false,criteria:false,n:0};
<box>
  <text>{state.n}</text>
  <guidedchoice id="first" topic="Plan" options={[["a",state.rename?"Changed":"Alpha","One"],["b","Beta","Two"]]}/>
  <guidedchoice id="second" topic="Scope" options={[["x","Fast","One",[5,2]],["y","Full","Two",[1,4]]]}
    recommendedId={{criteria:[["time",state.criteria?"Duration":"Time",2],["cost","Cost",3]],basis:"Relative estimates"}}/>
  <button id="follow" label={[state.replace?"Ask B":"Ask A"]}/>
</box>`;

test("select and multiselect keep option values in state and submit visible labels",async t=>{
  reactTest(t);
  const source=`const state={mode:"edit",tags:["CSV"]};
    <box>
      <input id="mode" type="select" label="Mode" options={[["edit","Edit"],["code","Implement"]]} value={state.mode} onChange={mode=>({mode})}/>
      <input id="tags" type="multiselect" label="Tags" options={["CSV",["auth","Sign in"]]} value={state.tags} onChange={tags=>({tags})}/>
      <button id="send" label="Submit" fields={["mode","tags"]}/>
    </box>`;
  const {renderer,load,native,colors}=testClient({useRpc:()=>async()=>projectInline({source})});
  Reflect.deleteProperty(native,"Animated");
  const {useInlineSurface}=load("../client/inline-controller");
  const {AnswerRenderer}=load("../client/answer-renderer");
  let card:any,tree:any;
  function App(){
    card=useInlineSurface({source,colors,agentId:"a",hostId:"h"},false);
    return card.surface?createElement(AnswerRenderer,{surface:card.surface,context:card.context}):null;
  }
  await act(async()=>{tree=renderer.create(createElement(App));});
  t.after(async()=>{await act(async()=>tree.unmount());});
  const nodes=()=>answerNodes(card.surface.root);
  const press=async(label:string)=>act(async()=>controlProps(tree,label).onPress());
  await press("Mode: Implement");
  await press("Tags: Sign in");
  assert.equal(nodes().get("mode")!.props.value,"code");
  assert.deepEqual(nodes().get("tags")!.props.value,["CSV","auth"]);
  assert.equal(submissionMessage([...nodes().values()],"send"),"Submit\nMode: Implement\nTags: CSV, Sign in");
  await press("Tags: Sign in");
  assert.deepEqual(nodes().get("tags")!.props.value,["CSV"]);
});

test("select rejects ambiguous options, malformed pairs and labels used as values",()=>{
  const project=(options:unknown[],value="x")=>projectInline({source:
    `<input type="select" label="Mode" options={${JSON.stringify(options)}} value={${JSON.stringify(value)}}/>`});
  project(["x","y"]);
  assert.throws(()=>project([["x","Edit"],"x"]));
  assert.throws(()=>project([["x","Edit"],["y","**Edit**"]]));
  assert.throws(()=>project([["x","Edit","extra"]]));
  assert.throws(()=>project([["x","Edit"]],"Edit"));
});

test("sorted table edits use the latest pane and the displayed row ID",async t=>{
  reactTest(t);
  const {renderer,load,native,colors}=testClient({});
  Reflect.deleteProperty(native,"Animated");
  const {EditableRecords}=load("../client/work-editors");
  const source=`const state={rows:[["b","Beta",false],["a","Alpha",false]]};
    <table id="tasks" columns={["Task","Done"]} fields="done" rows={state.rows} onChange={rows=>({rows})}/>`;
  const program=hydrateAnswer(projectInline({source}).plan!);
  const writes:unknown[]=[];
  function view(revision:number,pending=false){
    const context={colors,pending,anchor:()=>{},change:async (edit:unknown)=>{writes.push({revision,edit});return true;}};
    return createElement(EditableRecords,{component:program.render(program.initial,revision),context});
  }
  let tree:any;
  await act(async()=>{tree=renderer.create(view(1));});
  t.after(async()=>{await act(async()=>tree.unmount());});
  await act(async()=>{controlProps(tree,"Sort by Task").onPress();});
  await act(async()=>{tree.update(view(2));});
  await act(async()=>{controlProps(tree,"Done: Alpha").onPress();});
  assert.deepEqual(writes,[{revision:2,edit:{componentId:"tasks",prop:"items",itemId:"a",field:"done",value:true}}]);
  await act(async()=>{tree.update(view(2,true));});
  assert.equal(controlProps(tree,"Done: Beta").disabled,true);
});

test("saving a normalized table cell clears its draft even when the row is unchanged",async t=>{
  reactTest(t);
  const source=`const state={saves:0,rows:[["a","Alpha","old"]]};
    <box><text>Saved {state.saves}</text>
      <table columns={["Task","Status"]} fields="status" rows={state.rows}
        onChange={rows=>rows[0][2]==="reject" ? {unknown:true} :
          {saves:state.saves+1,rows:rows.map(([id,name,status])=>[id,name,status.toLowerCase()])}}/>
    </box>`;
  const {renderer,load,native,colors}=testClient({useRpc:()=>async()=>projectInline({source})});
  Reflect.set(native,"TextInput","TextInput");
  Reflect.deleteProperty(native,"Animated");
  const {useInlineSurface}=load("../client/inline-controller");
  const {AnswerRenderer}=load("../client/answer-renderer");
  let card:any,tree:any;
  function App(){
    card=useInlineSurface({source,colors,agentId:"a",hostId:"h"},false);
    return card.surface?createElement(AnswerRenderer,{surface:card.surface,context:card.context}):null;
  }
  await act(async()=>{tree=renderer.create(createElement(App));});
  t.after(async()=>{await act(async()=>tree.unmount());});
  const input=()=>tree.root.findByType("TextInput").props;
  const save=async(text:string)=>{
    await act(async()=>input().onChangeText(text));
    assert.equal(card.blocked,true);
    await act(async()=>controlProps(tree,"Save Status: Alpha").onPress());
  };
  await save("OLD");
  assert.equal(card.surface.root.children[0].props.text,"Saved 1");
  assert.equal(card.blocked,false);
  assert.equal(tree.root.findAllByType("Pressable").some((node:any)=>
    ["Save Status: Alpha","Reset"].includes(node.props.accessibilityLabel)),false);
  assert.equal(input().value,"old");
  await save("reject");
  assert.equal(card.blocked,true);
  assert.equal(input().value,"reject");
  assert.equal(card.surface.root.children[0].props.text,"Saved 1");
  await save("NEW");
  assert.equal(input().value,"new");
  assert.equal(card.surface.root.children[0].props.text,"Saved 2");
  assert.equal(card.blocked,false);
});

test("one selection state drives the screen, footer and cross-block report",async t=>{
  reactTest(t);
  const {renderer,load,native,colors}=testClient({});
  Reflect.deleteProperty(native,"Animated");
  const {AnswerRenderer}=load("../client/answer-renderer");
  const {DecisionControl}=load("../client/decisions");
  const {BatchActionFooter}=load("../client/batch-submit");
  const program=hydrateAnswer(projectInline({source:questions}).plan!);
  async function mount(t:TestContext,selections?:Context["selections"]){
    let tree:any, report:SegmentBatchState|null=null, saved:Context["selections"];
    const render=(state:Record<string,boolean|number>)=>createElement(AnswerRenderer,{
      surface:{root:program.render({...program.initial,...state},1),agentId:"a",selections},
      context:{colors,pending:false,submit:async()=>true,syncSelections:(next:Picks)=>{saved=next.selections;}},
      onBatchReport:(next:SegmentBatchState|null)=>{report=next;},
    });
    await act(async()=>{tree=renderer.create(render({}));});
    t.after(async()=>{await act(async()=>tree.unmount());});
    const control=(label:string)=>controlProps(tree,label);
    return {
      press:async(label:string)=>act(async()=>{control(label).onPress();}),
      checked:(label:string)=>control(label).accessibilityState.checked,
      submit:()=>tree.root.findByType(BatchActionFooter).props.onSubmit,
      update:async(state:Record<string,boolean|number>)=>act(async()=>tree.update(render(state))),
      inspect(){
        const {context,components}=tree.root.findAllByType(DecisionControl)[0].props;
        assert.equal(saved,context.selections);
        const {groups,batch}=submissionLayout(components);
        const ready=evaluateBatch(components,groups,batch!,context.selections);
        assert.equal(report?.followUpCount,ready.followUpCount);
        assert.equal(report?.answeredCount,ready.answeredCount);
        const message=ready.answeredCount?submissionMessage([...components.values()],batch!.id,batchSelection(ready)):"";
        assert.equal(report?.build().join(""),message);
        return {ready,message,selections:context.selections};
      },
    };
  }
  await t.test("replacing a checked follow-up clears it permanently",async t=>{
    const card=await mount(t);
    await card.press("Alpha.");
    await card.press("Ask A");
    assert.equal(card.checked("Ask A"),true);
    assert.match(card.inspect().message,/Ask A/);
    const staleSubmit=card.submit();
    for(const replace of [true,false]){
      await card.update({replace});
      assert.equal(card.checked(replace?"Ask B":"Ask A"),false);
      const {ready,message}=card.inspect();
      assert.equal(ready.followUpCount,0);
      assert.equal(ready.promptIndices,undefined);
      assert.doesNotMatch(message,/Ask [AB]/);
      assert.equal(await staleSubmit("send"),false);
    }
  });
  await t.test("unrelated state updates preserve both answers and follow-ups",async t=>{
    const card=await mount(t);
    for(const label of ["Alpha.","Fast.","Ask A"])await card.press(label);
    const before=card.inspect();
    assert.equal(before.ready.answeredCount,2);
    assert.equal(before.ready.followUpCount,1);
    await card.update({n:5});
    for(const label of ["Alpha.","Fast.","Ask A"])assert.equal(card.checked(label),true);
    assert.deepEqual(card.inspect(),before);
  });
  for(const weighted of [false,true])await t.test(weighted?"criteria changes discard weights and option":"renamed option drops only its own selection",async t=>{
    const card=await mount(t,{second:{optionId:"x",weights:{time:4,cost:1}}});
    await card.press("Alpha.");
    assert.deepEqual(card.inspect().ready.answers.second.weights,{time:4,cost:1});
    await card.update(weighted?{criteria:true}:{rename:true});
    assert.equal(card.checked(weighted?"Fast.":"Changed."),false);
    assert.equal(card.checked(weighted?"Alpha.":"Fast."),true);
    const {selections,ready,message}=card.inspect();
    assert.equal(selections[weighted?"second":"first"],undefined);
    assert.deepEqual(ready.included,[weighted?"first":"second"]);
    assert.doesNotMatch(message,weighted?/Scope|Duration/:/Changed/);
  });
  await t.test("invalid restored ids, weights and follow-up indices are not answers",async t=>{
    const card=await mount(t,{first:{optionId:"missing"},second:{optionId:"x",weights:{old:1}},follow:{promptIndices:[3]}});
    assert.deepEqual(card.inspect().selections,{});
  });
});

const single=`const state={n:0};
<box>
  <slider id="s" label="Mode" min={0} max={3} value={state.n} onChange={n=>({n})}/>
  {state.n===2?null:<guidedchoice id="q" topic="Plan" options={[["a",state.n===3?"Changed":"Alpha","First"],["b","Beta","Other"]]}/>}
  <button id="follow" label={[state.n===1?"Ask B":"Ask A"]}/>
</box>`;

test("concurrent copies share an initial request, not edits or callbacks",async t=>{
  reactTest(t);
  const source=`const state={n:1,delta:0};<box>
    <slider id="n" label="Units" value={state.n} onChange={n=>({n:n+state.delta})}/>
    <slider id="delta" label="Offset" value={state.delta} onChange={delta=>({delta})}/>
    <text>{state.n}</text></box>`;
  let requests=0;
  const project=async()=>{requests++;return projectInline({source});};
  const {renderer,load,native,colors}=testClient({useRpc:()=>project});
  Reflect.deleteProperty(native,"Animated");
  const {useInlineSurface}=load("../client/inline-controller");
  const {AnswerRenderer}=load("../client/answer-renderer");
  const cards:any[]=[];
  function Card({index}:{index:number}){
    const card=cards[index]=useInlineSurface({source,colors,agentId:"a",hostId:index===2?"other":"host"},false);
    return card.surface?createElement(AnswerRenderer,{surface:card.surface,context:card.context}):null;
  }
  let tree:any;
  await act(async()=>{tree=renderer.create([0,1,2].map(index=>createElement(Card,{key:index,index})));});
  t.after(async()=>{await act(async()=>tree.unmount());});
  assert.equal(requests,2);
  await act(async()=>{assert.equal(await cards[0].context.change({componentId:"delta",prop:"value",value:3}),true);});
  await act(async()=>{controlProps(tree,"Increase Units by 1").onPress();});
  assert.deepEqual(cards.map(card=>answerNodes(card.surface.root).get("n")!.props.value),[5,1,1]);
});

test("a closed block recovers from a failed preview and transient final RPC without manual retry",async t=>{
  reactTest(t);
  const source='<text>Recovered after completion</text>';
  let attempts=0,card:any,tree:any;
  const project=async()=>{
    if(++attempts<=2)throw Error("Connection interrupted");
    return projectInline({source});
  };
  const {renderer,load,colors}=testClient({useRpc:()=>project});
  const {useInlineSurface}=load("../client/inline-controller");
  function App({provisional}:{provisional:boolean}){
    card=useInlineSurface({source,colors,provisional},false);
    return null;
  }
  await act(async()=>{tree=renderer.create(createElement(App,{provisional:true}));});
  t.after(async()=>{await act(async()=>tree.unmount());});
  assert.equal(card.loadError,undefined);
  assert.equal(attempts,1);
  await act(async()=>tree.update(createElement(App,{provisional:false})));
  assert.ok(card.surface);
  assert.equal(card.loadError,undefined);
  assert.equal(attempts,3);
});

test("pane copy checks the actual queued view",async t=>{
  reactTest(t);
  const dir=await mkdtemp(join(tmpdir(),"copy-frame-"));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const repo=new SurfaceRepository(dir);
  const sent:PromoteInput[]=[];
  const {renderer,load,colors,native}=testClient({
    useRpc:({name}:{name:string})=>name==="inline.project"?async()=>projectInline({source:single}):
      async(input:PromoteInput)=>{sent.push(input);return {ok:true,surface:{surfaceId:"test"}};},
  });
  Reflect.deleteProperty(native,"Animated");
  const {useInlineSurface}=load("../client/inline-controller");
  const {useSurfaceSubmissions}=load("../client/surface-submissions");
  for(const mode of [1,2])await t.test(mode===1?"same-frame replacement cannot transfer Ask A to Ask B":"detached follow-up is pruned before promotion",async t=>{
    let card:any,selection:any,tree:any;
    function Choices(){
      selection=useSurfaceSubmissions(card.surface,card.context,false,{}).selection;
      return null;
    }
    function App(){
      card=useInlineSurface({source:single,agentId:"a",workspaceId:"w",colors,delivery:{}},false);
      return card.surface?createElement(Choices):null;
    }
    await act(async()=>{tree=renderer.create(createElement(App));});
    t.after(async()=>{await act(async()=>tree.unmount());});
    await act(async()=>{selection.select("q",{optionId:"a"});selection.select("follow",{promptIndices:[0]});});
    assert.deepEqual(selection.selections.follow.promptIndices,[0]);
    await act(async()=>{
      const change=card.context.change(slider(mode));
      if(mode===1)card.copyToPane(()=>{});
      assert.equal(await change,true);
    });
    if(mode===2){
      assert.equal(selection.selections.follow,undefined);
      assert.deepEqual(restoreSelections(answerNodes(card.surface.root),{follow:{promptIndices:[0]}}).selections,{});
      await act(async()=>{selection.select("follow",{promptIndices:[0]});});
      assert.equal(selection.selections.follow,undefined);
      await act(async()=>{card.copyToPane(()=>{});});
    }
    const input=sent.at(-1)!;
    assert.equal(input.dataModel.n,mode);
    assert.equal(input.selections?.follow,undefined);
    const result=await repo.promote(input);
    assert.ok(result.surface,result.error);
    const reopened=(await repo.get("a",result.surface.surfaceId)).surface!;
    assert.equal(reopened.selections?.follow,undefined);
    if(mode===1){
      const program=hydrateAnswer(reopened.plan!);
      const nodes=answerNodes(program.render(program.initial,1));
      assert.deepEqual(nodes.get("follow")!.props.prompts,["Ask B"]);
      const {DecisionControl}=load("../client/decisions");
      await act(async()=>tree.update(createElement(DecisionControl,{
        component:nodes.get("q"),components:nodes,actionColors:colors,group:submissionLayout(nodes).groups.get("q"),
        context:{colors,pending:false,selections:reopened.selections},
      })));
      assert.equal(controlProps(tree,"Ask B").accessibilityState.checked,false);
      assert.doesNotMatch(submissionMessage([...nodes.values()],"q",reopened.selections!.q),/Ask B/);
    }
  });
});

test("a timeline link tracks its pane title without starting a second playback clock",async t=>{
  reactTest(t);
  let watch:(event:{surface:SurfaceView})=>void;
  const {renderer,load,colors}=testClient({
    useAgent:()=>undefined,usePaseo:()=>({}),useRpc:()=>()=>{},
    useSubscription:(_:unknown,__:unknown,callback:typeof watch)=>{watch=callback;return {status:"ready"};},
  });
  const {SurfaceTimeline}=load("../client/surfaces");
  const source='const state={n:0};const tick=dt=>({n:state.n+1});<text>Time {state.n}</text>';
  const surface:SurfaceView={agentId:"a",surfaceId:"clock",revision:1,title:"Clock",presentation:"pane",updatedAt:"",
    deleted:false,conflicts:[],components:[],plan:projectInline({source}).plan};
  const view=(presentation:string)=>createElement(SurfaceTimeline,{host:{id:"host"},theme:{colors},agentId:"a",
    item:{data:{surfaceId:"clock",revision:1,presentation}}});
  const timer=t.mock.method(globalThis,"setInterval");
  let tree:any;
  await act(async()=>{tree=renderer.create(view("pane"));});
  t.after(async()=>{await act(async()=>tree.unmount());});
  await act(async()=>watch({surface}));
  await act(async()=>watch({surface:{...surface,revision:2,title:"New title"}}));
  assert.match(JSON.stringify(tree.toJSON()),/New title/);
  assert.equal(timer.mock.callCount(),0);
  await act(async()=>tree.update(view("inline")));
  assert.equal(timer.mock.callCount(),1);
});

test("cached pane receives authoritative removals without erasing new local choices",async t=>{
  let tree:any;
  t.after(async()=>{if(tree)await act(async()=>tree.unmount());});
  reactTest(t);
  let watch:(event:{surface:SurfaceView})=>void;
  const {renderer,load,colors,native}=testClient({
    usePaseo:()=>({}),useRpc:()=>()=>{},
    useSubscription:(_:unknown,__:unknown,callback:typeof watch)=>{watch=callback;},
  });
  Reflect.deleteProperty(native,"Animated");
  const {useSurface}=load("../client/surface-controller");
  const {AnswerRenderer}=load("../client/answer-renderer");
  const {DecisionControl}=load("../client/decisions");
  const second={optionId:"x",weights:{time:4,cost:1}};
  const initial:SurfaceView={agentId:"a",surfaceId:"p",revision:1,title:"Plan",presentation:"pane",updatedAt:"",
    deleted:false,conflicts:[],components:[],plan:projectInline({source:questions}).plan,
    selections:{first:{optionId:"a"},second,follow:{promptIndices:[0]}}};
  function App(){
    const {surface}=useSurface("host","a","p");
    return surface?createElement(AnswerRenderer,{surface,context:{colors,pending:false}}):null;
  }
  await act(async()=>{tree=renderer.create(createElement(App));});
  await act(async()=>watch({surface:initial}));
  await act(async()=>tree.unmount());
  await act(async()=>{tree=renderer.create(createElement(App));});
  const picks=()=>tree.root.findAllByType(DecisionControl)[0].props.context.selections;
  assert.deepEqual(picks(),initial.selections);
  await act(async()=>watch({surface:{...initial,revision:4,selections:{second}}}));
  assert.deepEqual(picks(),{second});
  for(const label of ["Alpha.","Ask A"])assert.equal(controlProps(tree,label).accessibilityState.checked,false);
  assert.equal(controlProps(tree,"Fast.").accessibilityState.checked,true);
  await act(async()=>{controlProps(tree,"Beta.").onPress();});
  await act(async()=>watch({surface:{...initial,revision:5,selections:undefined}}));
  assert.deepEqual(picks(),{first:{optionId:"b"}});
  const local=picks();
  await act(async()=>watch({surface:{...initial,revision:6,selections:undefined}}));
  assert.equal(picks(),local,"an unrelated ack must not cancel a batch awaiting form saves");
});

test("standalone decision keeps its own definition separate from grouped prompts",async t=>{
  reactTest(t);
  const {renderer,load,colors,native}=testClient({});
  Reflect.deleteProperty(native,"Animated");
  const {DecisionControl}=load("../client/decisions");
  const program=hydrateAnswer(projectInline({source:single}).plan!);
  await t.test("invalid standalone weights cannot seed a radio",async t=>{
    const weighted=hydrateAnswer(projectInline({source:questions}).plan!);
    const components=answerNodes(weighted.render(weighted.initial,1));
    let tree:any;
    await act(async()=>{tree=renderer.create(createElement(DecisionControl,{
      component:components.get("second"),components,actionColors:colors,
      context:{colors,pending:false,selections:{second:{optionId:"x",weights:{old:1}}}},
    }));});
    t.after(async()=>{await act(async()=>tree.unmount());});
    assert.equal(controlProps(tree,"Fast.").accessibilityState.checked,false);
  });
  for(const seeded of [true,false])await t.test(seeded?"standalone seed never follows a renamed option":"changing only prompts preserves standalone choice",async t=>{
    const render=(n:number)=>{
      const components=answerNodes(program.render({n},1));
      return createElement(DecisionControl,{component:components.get("q"),components,actionColors:colors,
        context:{colors,pending:false,selections:seeded?{q:{optionId:"a"}}:{}},group:submissionLayout(components).groups.get("q")});
    };
    let tree:any;
    await act(async()=>{tree=renderer.create(render(0));});
    t.after(async()=>{await act(async()=>tree.unmount());});
    if(!seeded)await act(async()=>{controlProps(tree,"Alpha.").onPress();});
    assert.equal(controlProps(tree,"Alpha.").accessibilityState.checked,true);
    await act(async()=>{controlProps(tree,"Ask A").onPress();});
    await act(async()=>tree.update(render(seeded?3:1)));
    assert.equal(controlProps(tree,seeded?"Changed.":"Alpha.").accessibilityState.checked,!seeded);
    if(!seeded)assert.equal(controlProps(tree,"Ask B").accessibilityState.checked,false);
    await act(async()=>tree.update(render(0)));
    assert.equal(controlProps(tree,"Alpha.").accessibilityState.checked,!seeded);
  });
});

test("reopening a copied pane cannot restore a replaced prompt or decision",async t=>{
  const dir=await mkdtemp(join(tmpdir(),"pane-choice-"));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const repo=new SurfaceRepository(dir), agentId="agent";
  const second={optionId:"x",weights:{time:4,cost:1}};
  const selections={first:{optionId:"a"},second,follow:{promptIndices:[0]}};
  const copied=await repo.promote({agentId,operationId:"copy",source:questions,
    dataModel:projectInline({source:questions}).dataModel,selections});
  assert.ok(copied.surface,copied.error);
  const {surfaceId}=copied.surface;
  const patches:Record<string,boolean|number>[]=[{n:1},{replace:true,rename:true},{replace:false,rename:false}];
  for(const [index,patch] of patches.entries()){
    const result=await repo.edit({agentId,surfaceId,operationId:"edit"+index,expectedRevision:index+1,patch});
    assert.ok(result.ok,result.error);
    const reopened=await new SurfaceRepository(dir).get(agentId,surfaceId);
    assert.deepEqual(reopened.surface?.selections,index===0?selections:{second});
  }
});

const source=`const state={n:0,rows:[["a","A",false],["b","B",false]]};
<box>
  <button id="inc" onClick={()=>({n:state.n+1})}>Plus</button>
  <slider id="s" label="Count" min={0} max={10} value={state.n} onChange={n=>({n})}/>
  <table id="t" fields="done" rows={state.rows} onChange={rows=>({rows})}/>
</box>`;
const slider=(value:number)=>({componentId:"s",prop:"value",value});
const todo=(itemId:string)=>({componentId:"t",prop:"items",field:"done",itemId,value:true});

test("queued pane edits keep their origin across acknowledgements and watch updates",async t=>{
  reactTest(t);
  const dir=await mkdtemp(join(tmpdir(),"pane-queue-"));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const repo=new SurfaceRepository(dir);
  const requests:EditInput[]=[];
  let beforeEdit:((input:EditInput)=>Promise<void>)|undefined;
  let watch:(e:{surface:SurfaceView})=>void;
  const {renderer,load}=testClient({
    usePaseo:()=>({}),
    useRpc:()=>async (input:EditInput)=>{requests.push(input);await beforeEdit?.(input);return repo.edit(input);},
    useSubscription:(_:unknown,__:unknown,callback:typeof watch)=>{watch=callback;},
  });
  const {useSurface}=load("../client/surface-controller") as typeof import("../client/surface-controller");
  async function mount(t:TestContext){
    requests.length=0;
    beforeEdit=undefined;
    const surfaceId=t.name, agentId="agent";
    const initial=await repo.mutate(agentId,{operation:"create",surfaceId,title:"Pane",operationId:surfaceId,source});
    assert.ok(initial.surface,initial.error);
    let pane:ReturnType<typeof useSurface>, tree:any;
    function App(){pane=useSurface("host",agentId,surfaceId);return null;}
    await act(async()=>{tree=renderer.create(createElement(App));});
    t.after(async()=>{await act(async()=>tree.unmount());});
    await act(async()=>watch({surface:initial.surface!}));
    const nodes=()=>answerNodes(pane.surface!.root!);
    return {
      nodes, get view(){return pane.surface!;}, get failure(){return pane.failure;},
      change:(input:ReturnType<typeof slider|typeof todo>)=>pane.change(input),
      increment:()=>pane.events!.dispatch(nodes().get("inc")!.props.onClick),
      async external(input:ReturnType<typeof slider|typeof todo>){
        const result=await repo.edit({agentId,surfaceId,...input,operationId:"external-"+surfaceId,expectedRevision:1});
        assert.ok(result.surface,result.error);
        return ()=>watch({surface:result.surface!});
      },
    };
  }
  for(const external of [false,true])await t.test(external?"conflicted patches restore the external value":"rapid patches advance on our own acknowledgements",async t=>{
    const pane=await mount(t);
    if(external)await pane.external(slider(10));
    await act(async()=>{
      assert.deepEqual(await Promise.all([pane.increment(),pane.increment()]),[!external,!external]);
    });
    assert.deepEqual(requests.map(r=>r.expectedRevision),external?[1]:[1,2]);
    assert.equal(pane.view.revision,external?2:3);
    assert.equal(pane.nodes().get("s")!.props.value,external?10:2);
  });
  await t.test("queued slider cannot overwrite a concurrent change",async t=>{
    const pane=await mount(t);
    await pane.external(slider(10));
    await act(async()=>{assert.deepEqual(await Promise.all([pane.change(slider(1)),pane.change(slider(2))]),[false,false]);});
    assert.deepEqual(requests.map(r=>r.expectedRevision),[1]);
    assert.equal(pane.view.revision,2);
    assert.equal(pane.nodes().get("s")!.props.value,10);
  });
  for(const patch of [true,false])await t.test("watch between rapid "+(patch?"patches":"sliders")+" cannot change rendered origin",async t=>{
    const pane=await mount(t);
    const notify=await pane.external(slider(10));
    await act(async()=>{
      const first=patch?pane.increment():pane.change(slider(1));
      notify();
      const second=patch?pane.increment():pane.change(slider(2));
      assert.deepEqual(await Promise.all([first,second]),[false,false]);
    });
    assert.equal(requests.length,0);
    assert.equal(pane.view.revision,2);
    assert.equal(pane.nodes().get("s")!.props.value,10);
  });
  await t.test("rapid slider changes continue on our own acknowledgements",async t=>{
    const pane=await mount(t);
    await act(async()=>{assert.deepEqual(await Promise.all([pane.change(slider(1)),pane.change(slider(2))]),[true,true]);});
    assert.deepEqual(requests.map(r=>r.expectedRevision),[1,2]);
    assert.equal(pane.nodes().get("s")!.props.value,2);
  });
  await t.test("a successful A rebase cannot carry a dependent patch over external B",async t=>{
    const pane=await mount(t);
    await pane.external(todo("b"));
    await act(async()=>{assert.deepEqual(await Promise.all([pane.change(todo("a")),pane.increment()]),[true,false]);});
    assert.deepEqual(requests.map(r=>r.expectedRevision),[1,2]);
    assert.equal(pane.view.revision,3);
    assert.equal(pane.nodes().get("s")!.props.value,0);
    await act(async()=>{assert.equal(await pane.increment(),true);});
    assert.equal(pane.nodes().get("s")!.props.value,1);
  });
  await t.test("a second slider conflict compares with origin, not the first slider ack",async t=>{
    const pane=await mount(t);
    beforeEdit=async({surfaceId,agentId,expectedRevision})=>{
      if(expectedRevision===2) {
        const result=await repo.edit({agentId,surfaceId,...todo("b"),operationId:"between",expectedRevision});
        assert.ok(result.ok,result.error);
      }
    };
    await act(async()=>{assert.deepEqual(await Promise.all([pane.change(slider(1)),pane.change(slider(2))]),[true,false]);});
    assert.deepEqual(requests.map(r=>r.expectedRevision),[1,2]);
    assert.equal(pane.view.revision,3);
    assert.equal(pane.nodes().get("s")!.props.value,1);
  });
  for(const push of [false,true])await t.test(push?"watch changes B before dequeue, only A saves":"A conflicts, independent B still saves",async t=>{
    const pane=await mount(t);
    const notify=await pane.external(todo(push?"b":"a"));
    await act(async()=>{
      const edits=[pane.change(todo("a")),pane.change(todo("b"))];
      if(push)notify();
      assert.deepEqual(await Promise.all(edits),push?[true,false]:[false,true]);
    });
    assert.deepEqual(requests.map(r=>r.expectedRevision),push?[2]:[1,2]);
    assert.equal(pane.view.revision,3);
    assert.ok(pane.failure);
    assert.deepEqual((pane.nodes().get("t")!.props.items as {done:boolean}[]).map(item=>item.done),[true,true]);
  });
});
