import assert from "node:assert/strict";
import test from "node:test";
import React, { act, createElement as h } from "react";
import { deriveAccentPalette, themeColors } from "../client/theme.ts";
import { colors, loadClient, renderer } from "./render-client.ts";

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

