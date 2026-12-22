import assert from "node:assert/strict";
import test from "node:test";
import React, { act, createElement as h } from "react";
import { deriveAccentPalette, themeColors } from "../client/theme.ts";
import { colors, loadClient, renderer } from "./render-client.ts";
import {projectInline} from "../server/inline.ts";
import {renderDiagram} from "../server/diagram-renderer.ts";
import {countDrawingItems,type DrawingPart} from "../shared/geometry.ts";
import {collectDisplayInputs} from "../shared/links.ts";
import type {Component,Json} from "../shared/surface.ts";

test("mounted timeline, pane and composer avoid unrelated commits", async t => {
  const env = globalThis as typeof globalThis & {IS_REACT_ACT_ENVIRONMENT?:boolean};
  const prior = env.IS_REACT_ACT_ENVIRONMENT;
  env.IS_REACT_ACT_ENVIRONMENT = true;
  let tree: any;
  t.after(async()=>{try { if(tree) await act(async()=>tree.unmount()); } finally {
    if(prior===undefined) delete env.IS_REACT_ACT_ENVIRONMENT; else env.IS_REACT_ACT_ENVIRONMENT=prior;
  }});
  const commits:string[]=[], rows:string[]=[], frames:(()=>void)[]=[];
  const native = {View:"View",Text:"Text",TextInput:"TextInput",ScrollView:"ScrollView",Platform:{OS:"web"},
    useWindowDimensions:()=>({width:1200,height:900}), Pressable:(props:any)=>{
      React.useLayoutEffect(()=>{if(props.accessibilityRole==="checkbox") rows.push(props.accessibilityLabel);});
      return h("Pressable",props);
    }};
  const agentListeners = new Set<()=>void>();
  const subscribe = (cb:()=>void)=>{agentListeners.add(cb);return ()=>{agentListeners.delete(cb);};};
  let agent = {labels:{},metadata:{},workspaceId:"work",tokens:0};
  let settingsCalls=0, translationCalls=0, composerHooks=0, lookups=0, prompt="", selection=-1;
  const sent:string[]=[];
  const settingsListeners = new Set<()=>void>();
  const subscribeSettings = (cb:()=>void)=>{settingsListeners.add(cb);return ()=>{settingsListeners.delete(cb);};};
  let settings = {status:"ready",revision:1,save:(_values:object,_revision:number)=>{},values:{language:"en",theme:"fieldwork",accent:"paseo",secondaryAccent:"auto",
    formDestination:"composer",paneLocation:"explorer",componentThemes:{},componentSizes:{}}};
  const paseo = {agents:{ref:()=>({send:async(text:string)=>{sent.push(text);}})}};
  const items = Array.from({length:30},(_,i)=>({id:"t"+i,text:"Task "+i,done:i<25}));
  const initialPane = {agentId:"a",surfaceId:"pane",revision:1,title:"Work",conflicts:[],
    components:[{id:"tasks",type:"Todo",editable:["items"],props:{title:"Tasks",items}}]};
  let pane = initialPane;
  const dispatched: {itemId:string; expectedRevision:number; value:boolean}[] = [];
  const replies: ((ok:boolean)=>void)[] = [];
  const rpc:Record<string,Function> = {
    "inline.project":async({source}:{source:string})=>({components:[{id:"q",type:"QuickQuestions",props:{prompts:JSON.parse(source.slice("root=QuickQuestions(".length,-1))}}],dataModel:{}}),
    "surface.get":async()=>({ok:true,surface:pane}),
    "surface.edit":(edit:typeof dispatched[number])=>new Promise(resolve=>{
      dispatched.push(edit);
      replies.push(ok=>{
        if (!ok) {resolve({ok:false,error:"Task 25 edit failed"});return;}
        assert.equal(edit.expectedRevision,pane.revision);
        pane = {...pane, revision:pane.revision+1, components:pane.components.map(component=>({...component,
          props:{...component.props,items:component.props.items.map(row=>row.id===edit.itemId?{...row,done:edit.value}:row)},
        }))};
        resolve({ok:true,surface:pane});
      });
    }),
  };
  const composer={context:"agent",agent:{metadata:{}},setMetadata:async(patch:object)=>{composer.agent.metadata=patch;}};
  const host={
    defineTranslations:()=>({message:(key:string)=>key}), useComposer:()=>composer,
    useSettings:()=>{settingsCalls++;return {...React.useSyncExternalStore(subscribeSettings,()=>settings)};},useTranslation:()=>{translationCalls++;return {locale:"en",t:(key:string)=>key};},
    usePaseo:()=>paseo,useComposers:()=>{composerHooks++;return [];},useWorkspaceLayout:()=>({}),
    useAgent:(_:string,select=(value:typeof agent)=>value)=>React.useSyncExternalStore(subscribe,()=>select(agent)),
    useRpc:(spec:{name:string})=>rpc[spec.name],
    useSubscription:(_:unknown,__:unknown,receive:Function)=>{React.useEffect(()=>{receive({surface:pane});},[]);return {status:"open"};},
  };
  const components = new Map<string,any>();
  const client = new Proxy({composers:({agentId}:{agentId:string})=>{
    assert.equal(agentId,"a");lookups++;
    return [{prompt,setPrompt:(p:string)=>{prompt=p;},focus:async({selection:s}:any)=>{selection=s.end;}}];
  }},{get(target,key){return key==="composers"?target.composers:(spec:any)=>{
    components.set(key==="addAgentPanel"?"panel":spec.kind??spec.id,spec.Component);return ()=>{};
  };}});
  const load = loadClient(host,native,cb=>frames.push(cb),commits);
  load("./index.client").default(client);
  const props = {agentId:"a",host:{id:"h"},theme:{colors}};
  const Mode=components.get("session-mode");
  assert.equal(components.has("session-protocol"),false,"runtime selection belongs in settings only");
  await act(async()=>{tree=renderer.create(h(Mode,props));});
  assert.equal(tree.toJSON(),null);
  assert.deepEqual([settingsCalls,translationCalls],[0,0],"existing agent mode controls observed preferences");
  const Timeline=components.get("protocol-message");
  function message(text:string,phase:string,key:string){
    return h(Timeline,{...props,key,timestamp:new Date(text.length),item:{data:{text,phase}}});
  }
  const fence=(name:string)=>"\x60\x60\x60openui-lang\nroot=QuickQuestions("+JSON.stringify([name])+")\n\x60\x60\x60";
  const history=Array.from({length:32},(_,i)=>message(fence("History "+i),"complete","h"+i));
  const multi=Array.from({length:10},(_,i)=>fence("Segment "+i)).join("\n")+"\n";
  const panelProps={...props,params:{agentId:"a",surfaceId:"pane"},layout:{compact:false},tab:{setState(){}}};
  const panel=h(components.get("panel"),panelProps);
  const render=(tail:string)=>h(React.Fragment,null,...history,panel,message(multi+tail,"streaming","live"));
  await act(async()=>tree.update(render("one")));
  assert.equal(commits.filter(id=>id==="inline-response").length,42);
  assert.ok(commits.includes("pane"));
  assert.equal(rows.length,30);
  assert.equal(agentListeners.size,33);
  assert.equal(composerHooks,0);
  assert.equal(settingsCalls,34,"one settings hook per message/pane provider, not per card or control");
  assert.equal(translationCalls,34);

  commits.length=0;
  await act(async()=>{agent={...agent,tokens:1};agentListeners.forEach(cb=>cb());});
  assert.deepEqual(commits,[],"agent metadata committed unchanged cards");
  await act(async()=>tree.update(render("one two")));
  assert.deepEqual(commits,[],"trailing prose committed a completed fence");
  assert.ok(tree.root.findAllByType("Markdown").some((n:any)=>n.props.children==="one two"));

  const press=(label:string)=>tree.root.findAllByType("Pressable").find((n:any)=>n.props.accessibilityLabel===label).props.onPress();
  rows.length=0;
  await act(async()=>{press("Task 25");});
  assert.equal(replies.length,1);
  await act(async()=>{replies.shift()!(true);});
  assert.deepEqual([...new Set(rows)],["Task 25"],"pending and acknowledgement touched unrelated rows");
  assert.equal(tree.root.findAllByType("Pressable").find((n:any)=>n.props.accessibilityLabel==="Task 25").props["aria-checked"],true);

  // Two Desktop publications: one already visible, one staged until the next frame.
  async function add(label:string, latest:string, staged:boolean) {
    if(!staged) prompt=latest;
    await act(async()=>{press(label);});
    assert.equal(frames.length,1);
    if(staged) prompt=latest;
    await act(async()=>{frames.shift()!();await new Promise(resolve=>setTimeout(resolve,0));});
    assert.equal(prompt,latest+"\n\n"+label);
    assert.equal(selection,prompt.length);
    assert.deepEqual(sent,[]);
  }
  await add("History 0","draft just typed",true);
  await add("History 1","published draft",false);
  assert.equal(lookups,2);
  // Each quick question has its own picker. Switch the third to direct send.
  const picker=tree.root.findAllByType("Select")[2];
  await act(async()=>picker.props.onValueChange({value:"send"}));
  await act(async()=>{press("History 2");});
  assert.deepEqual(sent,["History 2"]);
  assert.equal(lookups,2);
  assert.equal(composerHooks,0);

  for (const firstSucceeds of [true,false]) {
    await t.test("rapid Todo edits with first acknowledgement "+(firstSucceeds?"succeeding":"failing"),async()=>{
      // Independent surface identities avoid reusing a previous revision from the viewer cache.
      const surfaceId = firstSucceeds ? "success" : "failure";
      const startingItems = items.map(row=>({...row,done:row.id==="t26" || (row.id!=="t24" && row.done)}));
      pane = {...initialPane,surfaceId,components:[{...initialPane.components[0],props:{title:"Tasks",items:startingItems}}]};
      const nextProps = {...panelProps,params:{agentId:"a",surfaceId}};
      await act(async()=>tree.update(h(components.get("panel"),nextProps)));
      const button = (label:string)=>tree.root.findAllByType("Pressable").find((n:any)=>n.props.accessibilityLabel===label).props;
      const errorVisible = ()=>tree.root.findAllByType("Text").some((n:any)=>
        n.props.accessibilityRole==="alert" && n.props.children==="Task 25 edit failed");
      dispatched.length=0;
      rows.length=0;
      await act(async()=>{press("Task 25");});
      assert.equal(button("Task 25").disabled,true);
      assert.equal(button("Task 26").disabled,false);
      await act(async()=>{press("Task 26");});
      assert.equal(button("Task 26").disabled,true);
      assert.deepEqual(dispatched.map(e=>[e.itemId,e.expectedRevision,e.value]),[["t25",1,true]]);
      await act(async()=>{replies.shift()!(firstSucceeds);});
      assert.deepEqual(dispatched.map(e=>[e.itemId,e.expectedRevision,e.value]),[
        ["t25",1,true],["t26",firstSucceeds?2:1,false],
      ]);
      assert.equal(errorVisible(),!firstSucceeds);
      await act(async()=>{replies.shift()!(true);});
      assert.equal(button("Task 25")["aria-checked"],firstSucceeds);
      assert.equal(button("Task 26")["aria-checked"],false);
      assert.equal(button("Task 25").disabled,false);
      assert.equal(button("Task 26").disabled,false);
      assert.equal(errorVisible(),!firstSucceeds,"the following success must not clear a failed edit");
      assert.deepEqual(new Set(rows),new Set(["Task 25","Task 26"]));
      assert.equal(replies.length,0);
    });
  }

  await t.test("Desktop preference wrappers preserve live values and target the latest save",async()=>{
    const {PluginPreferencesProvider,usePluginPreferences} = load("./client/preferences");
    const observations: ReturnType<typeof usePluginPreferences>[] = [];
    function Consumer() {
      const preferences = usePluginPreferences();
      React.useLayoutEffect(()=>{observations.push(preferences);});
      return null;
    }
    await act(async()=>tree.update(h(PluginPreferencesProvider,null,h(Consumer))));
    const initial = observations.at(-1);
    async function publish(patch:Partial<typeof settings>) {
      await act(async()=>{
        settings={...settings,...patch,revision:settings.revision+1};
        settingsListeners.forEach(cb=>cb());
      });
    }
    for (const patch of [{theme:"ledger"},{componentSizes:{Todo:"large"}},{language:"ko"},{formDestination:"send"}]) {
      const before=observations.length;
      await publish({values:{...settings.values,...patch}});
      assert.equal(observations.length,before+1);
      const observed=observations.at(-1);
      assert.deepEqual(observed.values,settings.values);
      assert.deepEqual(observed.settings.values,settings.values);
      assert.equal(observed.uiLang,settings.values.language);
    }
    const saves:unknown[][]=[];
    const latest = observations.at(-1);
    const before = observations.length;
    await publish({save:(...args)=>{saves.push(args);}});
    assert.equal(observations.length,before,"a new save function alone should not commit consumers");
    assert.equal(latest.settings.revision,settings.revision);
    initial.save({theme:"studio"});
    latest.settings.save(settings.values,settings.revision);
    assert.deepEqual(saves,[
      [{...settings.values,theme:"studio"},settings.revision],
      [settings.values,settings.revision],
    ]);
  });
  await t.test("new chat toggles only the display mode with a single icon",async()=>{
    composer.context="draft";
    await act(async()=>tree.update(h(Mode,props)));
    assert.equal(tree.root.findAllByType("Text").length,0);
    const panels=tree.root.findByType("Icon").props.icon.svg;
    await act(async()=>press("modePanels"));
    assert.deepEqual(composer.agent.metadata,{"interactive-ui.mode":"inline"});
    await act(async()=>tree.update(h(Mode,props)));
    assert.notEqual(tree.root.findByType("Icon").props.icon.svg,panels);
    await act(async()=>press("modeChat"));
    assert.deepEqual(composer.agent.metadata,{"interactive-ui.mode":"panels"});
    await act(async()=>tree.update(h(Mode,props)));
    assert.equal(tree.root.findByType("Icon").props.icon.svg,panels);
  });

  await t.test("each component override paints its own material, never the compact reply", async()=>{
    const {SurfaceContent}=load("./client/surface-content");
    const {styledComponents}=load("./client/theme");
    const {buildPreview}=load("./client/appearance-preview");
    const {settingsCopy}=load("./client/i18n");
    const context={colors,preview:true,pending:false,dirty(){},anchor(){},async change(){return true;},async submit(){return true;}};
    const {materialPanel} = load("./client/materials");
    for (const type of styledComponents) {
      const surface=buildPreview(settingsCopy.en,"sample",{revision:1,changes:{}},type);
      for (const theme of ["glass","aurora"] as const) {
        await act(async()=>tree.update(h(SurfaceContent,{surface,context,compact:true,disableBatch:true,
          themeOverride:"fieldwork",componentThemesOverride:{byType:{[type]:theme}}})));
        const root=tree.toJSON();
        assert.deepEqual(root.props.style,{gap:24});
        const styles=tree.root.findAll((node:any)=>typeof node.type==="string")
          .flatMap((node:any)=>[node.props.style].flat(Infinity)).filter(Boolean);
        const panel = materialPanel({...themeColors(colors,theme),webMaterial:true});
        assert.ok(styles.some((style:any)=>theme==="glass" ? style.backdropFilter :
          style.backgroundImage?.includes("radial-gradient") ||
          (style.borderColor===panel.borderColor && style.backgroundColor===panel.backgroundColor)),type+" / "+theme);
      }
    }
  });
});

test("theme and palette caches reuse identical inputs and evict old entries",()=>{
  const base={...colors}, first="#123456";
  const palette=(key:string)=>deriveAccentPalette(key,base.surface0,base.surface1);
  const themed=(key:string)=>themeColors(base,"fieldwork",key as `#${string}`);
  for(const get of [palette,themed]) {
    const original=get(first);
    assert.equal(get(first),original);
    for(let i=0;i<32;i++) get("#"+(0x654300+i).toString(16));
    const rebuilt=get(first);
    assert.notEqual(rebuilt,original);
    assert.deepEqual(rebuilt,original);
  }
});

test("composite inline controls isolate previews, playback, drawing and form drafts",async t=>{
  const env=globalThis as typeof globalThis & {IS_REACT_ACT_ENVIRONMENT?:boolean};
  const prior=env.IS_REACT_ACT_ENVIRONMENT;
  let tree:any;
  env.IS_REACT_ACT_ENVIRONMENT=true;
  t.after(async()=>{
    try { if(tree)await act(async()=>tree.unmount()); }
    finally { if(prior===undefined)delete env.IS_REACT_ACT_ENVIRONMENT;else env.IS_REACT_ACT_ENVIRONMENT=prior; }
  });
  // Account for cancellations as well as expirations. Unmount with both
  // playback and a pending projection, before either timeout can fire.
  t.mock.timers.enable({apis:["setTimeout","Date"]});
  const activeTimers=new Map<unknown,number>();
  const schedule=globalThis.setTimeout, cancel=globalThis.clearTimeout;
  t.mock.method(globalThis,"setTimeout",(fn:Function,delay:number,...args:unknown[])=>{
    const timer=schedule(()=>{activeTimers.delete(timer);fn(...args);},delay);
    activeTimers.set(timer,delay);
    return timer;
  });
  t.mock.method(globalThis,"clearTimeout",(timer:NodeJS.Timeout)=>{activeTimers.delete(timer);cancel(timer);});
  const listeners=new Set<Function>(),subscriptions=new Set<Function>();
  const subscribe=(cb:()=>void)=>{subscriptions.add(cb);return ()=>{subscriptions.delete(cb);};};
  const settings={status:"ready",values:{language:"en",theme:"fieldwork",formDestination:"composer"}};
  const agent={protocol:"openui",workspaceId:"w"};
  const rpc:Record<string,Function>={
    "inline.project":async(input:Parameters<typeof projectInline>[0])=>projectInline(input),
    "diagram.render":async(input:Parameters<typeof renderDiagram>[0])=>renderDiagram(input),
  };
  const load=loadClient({
    defineTranslations:()=>({}),useTranslation:()=>({locale:"en"}),
    useSettings:()=>React.useSyncExternalStore(subscribe,()=>settings),
    useAgent:()=>React.useSyncExternalStore(subscribe,()=>agent),
    usePaseo:()=>({}),useWorkspaceLayout:()=>({}),useRpc:({name}:{name:string})=>rpc[name],
  },{
    Platform:{OS:"web"},View:"View",Text:"Text",TextInput:"TextInput",Pressable:"Pressable",ScrollView:"ScrollView",
    useWindowDimensions:()=>({width:1440,height:1080}),
    AccessibilityInfo:{addEventListener:(_:string,fn:Function)=>{
      listeners.add(fn);return {remove(){listeners.delete(fn);}};
    }},
  },()=>{});
  const renders:string[]=[];
  const observed={Drawing:"drawing",Player:"play",ReplayPlot:"replay-plot",Diagram:"diagram",
    Table:"table",InputForm:"form-controls",QuickBoard:"quick-board",Visual:"visuals"};
  for(const [name,file] of Object.entries(observed)){
    const exports=load("./client/"+file),Component=exports[name];
    exports[name]=(props:object)=>{renders.push(name);return h(Component,props);};
  }
  const parts:DrawingPart<string|number>[]=[
    ["group",[250,85],90,1,[["polygon",[[225,100],[250,60],[275,100]],"orange"]]],
    ["curve",["@a","@b"],["@x","@y"],["@c","@d"],"accent"],
    ["handle","@a","@b","xy","Start"],["handle","@x","@y","xy","Control"],["handle","@c","@d","xy","Finish"],
    ...Array.from({length:87},(_,i):DrawingPart=>{
      const x=i%29*10+7,y=116+10*Math.floor(i/29);
      return i<35?["curve",[x,y],[x+3,y-6],[x+6,y],"muted"]:["circle",x,y,2,"blue"];
    }),
  ];
  assert.equal(countDrawingItems(parts),96);
  const source=[
    '$v=10','$answers={}','$cards=[["b","Work","Open"]]','$p={a:30,b:90,x:90,y:20,c:270,d:90}',
    'root=Column(['+[
      'Slider("Level",$v,0,100)','Metric("Live",["*",2,$v])',
      'Table("Report",["Row","Total"],'+JSON.stringify(Array.from({length:24},(_,i)=>["Entry "+i,i]))+')',
      'InputForm("Details",[["name","Name"]],$answers)',
      'Kanban("Board",["Open","Closed"],$cards,{order:true,filter:true})',
      'Scene("Lab",$p,{a:[10,290],b:[10,140],x:[10,290],y:[10,140],c:[10,290],d:[10,140]},[Drawing(300,150,'+JSON.stringify(parts)+')])',
      'Play("Transit",{x:0,site:"gate"},[["<","@step",60],{x:["+","@x",1],site:"upper"}],'+
        '[Plot("Load","line","@step",[["gate",["-",60,"@x"]],["upper","@x"]],"kg",{rule:4}),Diagram("Visit",[["gate","Door"],["upper","Loft"]],[["gate","upper"]],"@site")])',
    ].join(",")+'])',
  ].join("\n");
  const text=["\x60\x60\x60openui-lang",source,"\x60\x60\x60"].join("\n");
  const {ProtocolTimeline}=load("./client/protocol-timeline");
  let commits=0;
  const all=(type:string)=>tree.root.findAllByType(type);
  const label=(type:string,name:string)=>all(type).find((n:any)=>n.props.accessibilityLabel===name).props;
  const press=(name:string)=>act(async()=>{label("Pressable",name).onPress();});
  const point=(x:number,y=0)=>({nativeEvent:{pageX:x,pageY:y,locationX:x,locationY:y}});
  const reset=()=>{renders.length=0;commits=0;};
  await act(async()=>{
    tree=renderer.create(h(React.Profiler,{id:"composite",onRender(){commits++;}},
      h(ProtocolTimeline,{agentId:"a",timestamp:new Date(),host:{id:"h"},theme:{colors},item:{data:{text,phase:"complete"}}})),{
      createNodeMock:()=>({
        postMessage(){},getScreenCTM(){return null;},measureInWindow(fn:Function){fn(0,0,640,240);},
        addEventListener(_:string,fn:Function){listeners.add(fn);},removeEventListener(_:string,fn:Function){listeners.delete(fn);},
      }),
    });
  });
  await act(async()=>{
    for(const n of all("View"))n.props.onLayout?.({nativeEvent:{layout:{width:640,height:240,x:0,y:0}}});
  });
  assert.deepEqual(new Set(renders),new Set(Object.keys(observed)),"all instrumented siblings must mount");
  assert.ok(listeners.size>=6 && subscriptions.size>=2);
  const rows=()=>all("Pressable").filter((n:any)=>n.props.accessibilityLabel?.startsWith("Select row: "));
  const rowProps=rows().map((n:any)=>n.props);
  assert.equal(rowProps.length,10);
  const slider=()=>label("View","Level");
  await act(async()=>{slider().onResponderGrant(point(64));});
  for(const x of [160,320,480]){
    reset();
    await act(async()=>{slider().onResponderMove(point(x));});
    assert.equal(commits,1,"thumb and output must commit atomically");
    assert.equal(slider().accessibilityValue.now,x/6.4);
    assert.deepEqual(renders,["Visual"],"slider invalidated unrelated editors");
    assert.ok(all("Text").some((n:any)=>String(n.props.children)===String(x/3.2)));
  }
  await act(async()=>{slider().onResponderTerminate();});
  assert.equal(slider().accessibilityValue.now,10);
  const shapeProps=()=>tree.root.findAll((n:any)=>typeof n.type==="string" && n.props["data-testid"]?.startsWith("iui-shape-")).map((n:any)=>n.props);
  const control=()=>label("View","Control");
  await act(async()=>{control().onResponderGrant(point(0));});
  const before=shapeProps();
  assert.equal(before.length,90);
  await act(async()=>{control().onResponderMove(point(64,32));});
  const after=shapeProps();
  assert.deepEqual(after.filter((props:any,i:number)=>props!==before[i]).map((p:any)=>p["data-testid"]),["iui-shape-2"]);
  assert.equal(all("path")[0].props.d,"M 30 90 Q 120 35 270 90");
  await act(async()=>{control().onResponderTerminate();});
  await act(async()=>all("Select").find((n:any)=>n.props.title==="Speed").props.onValueChange({value:"5"}));
  await press("Play");
  const plot=()=>all("View").filter((n:any)=>n.props.testID?.startsWith("iui-point-") ||
    n.props.style?.transform?.[0]?.rotate && n.props.style.height===2).map((n:any)=>n.props.style);
  const geometry=plot();
  assert.equal(geometry.length,242);
  reset();
  await act(async()=>{t.mock.timers.tick(200);});
  assert.equal(label("View","Step").accessibilityValue.now,2);
  assert.deepEqual(renders.sort(),["Diagram","Player","ReplayPlot"]);
  assert.equal(plot().filter((style:any,i:number)=>style!==geometry[i]).length,6,
    "only two crossed segments and four highlights should change");
  reset();
  await act(async()=>{label("TextInput","Name").onChangeText("A");});
  assert.equal(label("TextInput","Name").value,"A");
  assert.deepEqual(new Set(renders),new Set(["InputForm"]));
  await press("Explore ▾");
  rows().forEach((node:any,i:number)=>assert.equal(node.props,rowProps[i],"static row rebuilt"));
  assert.deepEqual([...activeTimers.values()].sort(),[200,300]);
  await act(async()=>tree.unmount());
  tree=undefined;
  assert.deepEqual([listeners.size,subscriptions.size,activeTimers.size],[0,0,0]);
});

test("display input index visits every expression slot without reading control values or treating labels as IDs",()=>{
  const controls=new Map<string,Component>();
  for(const id of ["x","y","z","label","mode","gate"]){
    controls.set(id,{id,type:id==="mode"?"Select":id==="gate"?"Checkbox":"Slider",
      get props():never {throw Error("Dependency discovery must not evaluate "+id);}});
  }
  const x={$:"x"},y={$:"y"},z={$:"z"},mode={$:"mode"},gate={$:"gate"};
  const invalid=["/",100,x],branch=["if",gate,invalid,["!=","y","@v"]];
  function check(type:string,props:Record<string,Json>,expected:string[]){
    const ids=new Set<string>();
    collectDisplayInputs({id:"view",type,props},controls,ids,true);
    assert.deepEqual(ids,new Set(expected),type);
  }
  check("Metric",{title:"label",value:branch,max:z},["gate","x","y","z"]);
  check("Metric",{value:["==","label",mode]},["mode"]);
  check("Text",{text:["if",gate,["+",x,y],"label"]},["gate","x","y"]);
  check("Table",{rows:[[invalid,["+",null,y]],["label",null]],inputs:{3:"z"},filter:["mode","label"]},["x","y","z","mode"]);
  check("Sample",{styles:{width:invalid,padding:y,color:"label"}},["x","y"]);
  check("Chart",{labels:["label","x","y"],values:[invalid,branch,0],inputs:{2:"z"}},["x","gate","y","z"]);
  check("Plot",{labels:"@step",series:[{name:"label",values:invalid},{name:"z",values:branch}],
    options:{focus:mode,flows:[["label","x",z]]}},["x","gate","y","mode","z"]);
  check("Track",{title:["if",gate,"label","x"],mark:{at:y,via:null,dir:z}},["gate","y","z"]);
  check("Track",{mark:{marks:[{label:"label",at:invalid},{label:"label",center:y,radius:"z"}]}},["x","y","z"]);
  check("Drawing",{parts:[["group",[invalid,0],y,1,[["target","label","label",["text",z,0,"label"]]]]]},["x","y","z"]);
  check("Swatch",{rgb:[invalid,branch,z]},["x","gate","y","z"]);
  check("Diagram",{focus:{source:"label"},edges:[{from:"label",to:"x",open:gate}]},["gate"]);
  check("Diagram",{focus:mode,edges:[]},["mode"]);
  check("Reveal",{inputId:"mode",equals:"label"},["mode"]);
  check("Play",{inputs:["x","y"],initial:{v:"label"}},["x","y"]);
});

for(const protocol of ["openui","a2ui"] as const)test(protocol+" previews survive invalid declarations and changing frame types",async t=>{
  const env=globalThis as typeof globalThis & {IS_REACT_ACT_ENVIRONMENT?:boolean};
  const prior=env.IS_REACT_ACT_ENVIRONMENT;
  env.IS_REACT_ACT_ENVIRONMENT=true;
  let tree:any;
  t.after(async()=>{
    try {if(tree)await act(async()=>tree.unmount());}
    finally {if(prior===undefined)delete env.IS_REACT_ACT_ENVIRONMENT;else env.IS_REACT_ACT_ENVIRONMENT=prior;}
  });
  t.mock.timers.enable({apis:["setTimeout"]});
  const projections:string[]=[];
  const project=async(input:Parameters<typeof projectInline>[0])=>{
    projections.push(input.protocol!);
    return projectInline(input);
  };
  const settings={status:"ready",values:{language:"en",theme:"paseo",formDestination:"composer"}};
  const load=loadClient({
    defineTranslations:()=>({}),useTranslation:()=>({locale:"en"}),useSettings:()=>settings,
    usePaseo:()=>({}),useAgent:()=>({protocol}),useRpc:({name}:{name:string})=>name==="inline.project"?project:undefined,
  },{
    Platform:{OS:"web"},View:"View",Text:"Text",Pressable:"Pressable",ScrollView:"ScrollView",
    useWindowDimensions:()=>({width:1440,height:1080}),
  },()=>{});
  const visuals=load("./client/visuals"),Visual=visuals.Visual;
  const renders:string[]=[];
  visuals.Visual=(props:any)=>{renders.push(props.component.props.title);return h(Visual,props);};
  const {Sample}=load("./client/sample"),{Analytics}=load("./client/analytics");
  const {InlineTimeline}=load("./client/inline");
  const source=[
    '$x=0','$y=2','$kind="A"','x=Slider("Width",$x,0,2)','y=Slider("Padding",$y,0,10)',
    'root=Column([x,y,Select("Kind",["A","B"],$kind),',
    'Sample("<button>Save</button>",{width:["/",100,$x],padding:$y}),',
    'Table("Group",["Type","Value"],[["A",["/",100,$x]],["B",2]],[$kind,"Type"]),',
    'Play("Compare",{v:"a"},[{v:1}],[Metric("Equal",["==","@v","x"])]),Metric("x",9)])',
  ].join("\n");
  await act(async()=>{
    tree=renderer.create(h(InlineTimeline,{agentId:"a",timestamp:new Date(),host:{id:"h"},theme:{colors},
      item:{data:{source,before:"",after:""}}}),{createNodeMock:()=>({
        postMessage(){},addEventListener(){},removeEventListener(){},measureInWindow(fn:Function){fn(0,0,100,30);},
      })});
  });
  const label=(type:string,name:string)=>tree.root.findAllByType(type).find((n:any)=>n.props.accessibilityLabel===name).props;
  const slider=(name:string)=>label("View",name);
  const press=(name:string)=>act(async()=>{label("Pressable",name).onPress();});
  const point=(x:number)=>({nativeEvent:{pageX:x,pageY:0,locationX:x,locationY:0}});
  const sample=()=>tree.root.findByType(Sample).props.component.props.styles;
  const rows=()=>tree.root.findByType(Analytics).props.component.props.rows;
  const equal=()=>tree.root.findAllByType(Visual).find((n:any)=>n.props.component.props.title==="Equal").props.component.props.value;
  assert.equal(tree.root.findAllByType(Sample).length,0);
  assert.equal(tree.root.findAllByType(Analytics).length,0);
  assert.equal(equal(),0);
  renders.length=0;
  await act(async()=>{slider("Width").onAccessibilityAction({nativeEvent:{actionName:"increment"}});});
  assert.equal(sample().width,100);
  assert.deepEqual(rows(),[["A",100]]);
  await t.test("later Sample styles follow drag previews after division by zero",async()=>{
    await act(async()=>{slider("Padding").onResponderGrant(point(20));});
    await act(async()=>{slider("Padding").onResponderMove(point(70));});
    assert.equal(slider("Padding").accessibilityValue.now,7);
    assert.equal(sample().padding,7);
  });
  await act(async()=>{slider("Padding").onResponderTerminate();});
  await t.test("Table filter applies before the 300 ms projection",async()=>{
    await press("Kind: B");
    assert.deepEqual(rows(),[["B",2]]);
  });
  await t.test("a frame label can become a numeric comparison against a bare slider id",async()=>{
    await press("Next");
    assert.equal(equal(),1);
    await act(async()=>{slider("Width").onResponderGrant(point(50));});
    await act(async()=>{slider("Width").onResponderMove(point(100));});
    assert.equal(slider("Width").accessibilityValue.now,2);
    assert.equal(equal(),0);
  });
  assert.equal(renders.filter(title=>title==="x").length,0,"literal title matching the slider id is not a dependency");
  assert.deepEqual(projections,[protocol]);
});

test("playback compensates for late commits without skipping, and resume starts a full interval",async t=>{
  const env=globalThis as typeof globalThis & {IS_REACT_ACT_ENVIRONMENT?:boolean};
  const prior=env.IS_REACT_ACT_ENVIRONMENT;
  env.IS_REACT_ACT_ENVIRONMENT=true;
  t.mock.timers.enable({apis:["setTimeout","Date"]});
  const load=loadClient({defineTranslations:()=>({})},{
    Platform:{OS:"web"},View:"View",Text:"Text",Pressable:"Pressable",useWindowDimensions:()=>({width:1000,height:800}),
  },()=>{});
  const {Player}=load("./client/play");
  const component={id:"play",props:{title:"Steps",initial:{n:0},next:[["<","@n",10],{n:["+","@n",1]}],playback:{speed:5}}};
  const context={colors,pending:false,dirty(){},anchor(){}};
  let tree:any;
  try {
    await act(async()=>{tree=renderer.create(h(Player,{component,context}));});
    const label=(type:string,name:string)=>tree.root.findAllByType(type).find((n:any)=>n.props.accessibilityLabel===name).props;
    const press=(name:string)=>act(async()=>{label("Pressable",name).onPress();});
    const step=async(ms:number,expected:number)=>{
      await act(async()=>{t.mock.timers.tick(ms);});
      assert.equal(label("View","Step").accessibilityValue.now,expected);
    };
    await press("Play");
    await step(216,2);
    await step(183,2);
    await step(1,3);
    await step(800,4);
    await step(50,4);
    await press("Pause");
    await step(100,4);
    await press("Play");
    await step(199,4);
    await step(1,5);
  } finally {
    if(tree)await act(async()=>tree.unmount());
    if(prior===undefined)delete env.IS_REACT_ACT_ENVIRONMENT;else env.IS_REACT_ACT_ENVIRONMENT=prior;
  }
});

test("pane previews update only linked readers, preserve other sliders and release the surface subscription",async t=>{
  const env=globalThis as typeof globalThis & {IS_REACT_ACT_ENVIRONMENT?:boolean};
  const prior=env.IS_REACT_ACT_ENVIRONMENT;
  env.IS_REACT_ACT_ENVIRONMENT=true;
  let tree:any;
  t.after(async()=>{
    try {if(tree)await act(async()=>tree.unmount());}
    finally {if(prior===undefined)delete env.IS_REACT_ACT_ENVIRONMENT;else env.IS_REACT_ACT_ENVIRONMENT=prior;}
  });
  const source=[
    "$x=10","$y=30",'Column([Slider("Width",$x,0,100),Slider("Height",$y,0,100),',
    'Metric("Area",["*",$x,$y]),Metric("Double height",["*",2,$y]),',
    'Drawing(100,100,[["circle",$x,50,1,"ink"],["circle",50,$y,1,"blue"]])])',
  ].join("\n");
  const surface={...projectInline({source,protocol:"openui"}),agentId:"a",surfaceId:"dimensions",revision:1,title:"Size",conflicts:[]};
  const subscribed=new Set<Function>(),metrics:string[]=[];
  let commits=0;
  const load=loadClient({
    defineTranslations:()=>({}),useTranslation:()=>({locale:"en"}),
    useSettings:()=>({status:"ready",values:{language:"en",theme:"fieldwork",formDestination:"composer"}}),
    useRpc:()=>undefined,usePaseo:()=>({}),
    useSubscription:(_:unknown,input:{surfaceId:string},receive:Function)=>{
      React.useEffect(()=>{
        subscribed.add(receive);receive({surface});
        return ()=>{subscribed.delete(receive);};
      },[input.surfaceId]);
      return {status:"open"};
    },
  },{
    Platform:{OS:"web"},View:"View",Text:"Text",Pressable:"Pressable",ScrollView:"ScrollView",
    useWindowDimensions:()=>({width:1440,height:1080}),
  },()=>{});
  const visuals=load("./client/visuals"),Visual=visuals.Visual;
  visuals.Visual=(props:any)=>{metrics.push(props.component.props.title);return h(Visual,props);};
  const {SurfacePanel}=load("./client/surfaces");
  await act(async()=>{
    tree=renderer.create(h(React.Profiler,{id:"pane",onRender(){commits++;}},h(SurfacePanel,{
      params:{agentId:"a",surfaceId:"dimensions"},theme:{colors},host:{id:"h"},layout:{compact:false},tab:{setState(){}},
    })),{createNodeMock:()=>({measureInWindow(fn:Function){fn(0,0,640,240);},addEventListener(){},removeEventListener(){}})});
  });
  const views=()=>tree.root.findAllByType("View");
  const slider=(name:string)=>views().find((n:any)=>n.props.accessibilityLabel===name).props;
  const circles=()=>tree.root.findAllByType("circle").map((n:any)=>n.props);
  const point=(x:number)=>({nativeEvent:{pageX:x,pageY:0,locationX:x,locationY:0}});
  await act(async()=>{for(const n of views())n.props.onLayout?.({nativeEvent:{layout:{width:640,height:240,x:0,y:0}}});});
  assert.equal(subscribed.size,1);
  await act(async()=>{slider("Width").onResponderGrant(point(64));});
  const height=slider("Height"),fixed=circles()[1];
  metrics.length=0;commits=0;
  await act(async()=>{slider("Width").onResponderMove(point(320));});
  assert.equal(commits,1);
  assert.deepEqual(metrics,["Area"]);
  assert.equal(slider("Height"),height);
  assert.equal(circles()[0].cx,50);
  assert.equal(circles()[1],fixed);
  await act(async()=>{slider("Width").onResponderTerminate();});
  assert.equal(circles()[0].cx,10);
  await act(async()=>tree.unmount());
  tree=undefined;
  assert.equal(subscribed.size,0);
});

