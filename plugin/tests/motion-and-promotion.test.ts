import {estimateTextWidth} from "../client/responsive.ts";
import assert from "node:assert/strict";
import { loadNative } from "./render-client.ts";
import test from "node:test";
import { findSvgIconProblem } from "@getpaseo/plugin";
import * as theme from "../client/theme.ts";
import * as design from "../client/design.ts";
import * as styles from "../client/form-styles.ts";

type Node = { type:string; children:Node[]; [key:string]:any };
const native = {View:"View",Text:"Text",TextInput:"TextInput",Pressable:"Pressable",Platform:{OS:"web"},useWindowDimensions:()=>({width:320})};
function element(type:string|Function, props:object|null, ...children:Node[]):Node {
  if (typeof type==="function") return type({...props,children:children.length===1?children[0]:children});
  const items = children.length ? children : [(props as Node)?.children];
  return {type,...props,children:items.flat(Infinity).filter(Boolean) as Node[]};
}

test("motion is safe without native animation and respects live preference changes and teardown", async () => {
  const staticMotion = loadNative(element, "motion",{"react-native":native});
  assert.equal(staticMotion.MotionPressable({}).type,"Pressable");
  assert.equal(staticMotion.MotionFill({percent:42}).style[1].width,"42%");
  assert.equal(staticMotion.MotionDisclosure({}).type,"View");

  let change!:(value:boolean)=>void, resolve!:(value:boolean)=>void;
  let removed = 0;
  const unsubscribers:(()=>void)[] = [];
  const played:string[] = [];
  const animate = (kind:string)=>(_:unknown, options:{useNativeDriver:boolean; duration:number})=>{
    assert.equal(options.useNativeDriver,false);
    if (kind==="reveal") assert.equal(options.duration,190);
    return {start:()=>played.push(kind),stop:()=>{}};
  };
  const motion = loadNative(element, "motion",{
    react:{
      useSyncExternalStore:(subscribe:Function,snapshot:Function)=>{
        unsubscribers.push(subscribe(()=>{}));
        return snapshot();
      },
      useRef:(current:unknown)=>({current}),useState:(init:Function)=>[init()],useEffect:(start:Function)=>start(),
    },
    "react-native":{...native,
      AccessibilityInfo:{
        addEventListener:(event:string,listener:typeof change)=>{
          assert.equal(event,"reduceMotionChanged");
          change = listener;
          return {remove:()=>removed++};
        },
        isReduceMotionEnabled:()=>new Promise<boolean>(done=>{resolve=done;}),
      },
      Easing:{bezier:(...points:number[])=>assert.deepEqual(points,[0.22,1,0.36,1])},
      Animated:{View:"AnimatedView",timing:animate("reveal"),spring:animate("mark"),
        Value:class {
          current:number;
          constructor(value:number){this.current=value;}
          interpolate(){return this.current;}
        }},
    },
  });
  assert.equal(motion.useReducedMotion(),true);
  change(false);
  resolve(true);
  await Promise.resolve();
  assert.equal(motion.useReducedMotion(),false,"stale query overwrote the live preference");
  motion.MotionMark({});
  motion.MotionDisclosure({});
  assert.deepEqual(played,["mark","reveal"]);
  change(true);
  assert.equal(motion.MotionMark({}).style[1].opacity.current,1);
  assert.equal(motion.MotionDisclosure({}).style[1].opacity.current,1);
  assert.equal(played.length,2);
  unsubscribers.forEach(remove=>remove());
  assert.equal(removed,1);
});

const host:design.Colors = {
  surface0:"#14171A",surface1:"#202427",surface2:"#303539",foreground:"#F0F2F4",foregroundMuted:"#9AA4AE",
  border:"#404648",accent:"#60A5FA",accentForeground:"#101418",statusSuccess:"#34D399",statusWarning:"#F59E0B",statusDanger:"#EF4444",
};
function fixture(os="web", analytics=false) {
  const values = {language:"ko",theme:"fieldwork",formDestination:"send",componentSizes:{GuidedChoice:"large"}};
  const tabs = new Map<string,string>();
  // Render the real component graph, including hidden panels, without mounting a native runtime.
  const modules:Record<string,unknown> = {
    react:{
      memo:(component:Function)=>component, createContext:(value:unknown)=>({value}), useCallback:(fn:Function)=>fn,
      useState:(initial:unknown)=>{
        const value = typeof initial==="function" ? initial() : initial;
        return [Object.prototype.toString.call(value)==="[object Map]" ? tabs : value,()=>{}];
      },
      useMemo:(init:Function)=>init(), useRef:(current:unknown)=>({current}),useEffect:()=>{},useLayoutEffect:()=>{},
    },
    "react-native":{...native,Platform:{OS:os}}, "./design":design, "./theme":theme,"./form-styles":styles,
    "@getpaseo/plugin/client":{
      useWorkspaceLayout:()=>({}), useSettings:()=>({status:"ready",values}), useTranslation:()=>({locale:"en"}), useRpc:()=>()=>{},
    },
    "@getpaseo/plugin/client/ui":{Select:"Select",Icon:"Icon"},
    "./preferences":{useUiPreferences:()=>({preferences:{status:"ready",values},ko:values.language==="ko"}),PluginPreferencesProvider:({children}:any)=>children},
    "./i18n":{settingsCopy:{en:{},ko:{}}},
    "./visuals":{Visual:({component}:any)=>element("Text",null,component.props.text)},
    "./feedback":{HistoryBar:"HistoryBar"}, "./field-controls":{ChoiceIndicator:"Indicator",ChoiceControl:"Choice"},
    "./responsive":{estimateTextWidth,bareControls:new Set(),groupSiblings:(items:string[])=>items.map(id=>[id])},
    "./field-draft":{useInputDraft:()=>({value:{}})},
    "../shared/forms":{formFields:{parse:()=>[]},answerErrors:()=>({})},
    "../shared/controls":{pendingControls:()=>new Set()},
  };
  if (analytics) {
    modules["../shared/dataset"] = {};
    modules["./plot-document"] = { marksPerFrame: 1000 };
  }
  const editors = loadNative(element, "work-editors", modules, "Object.assign(exports,{EditField,AddItem});");
  const { SurfaceContent } = loadNative(element, "surface-content", modules);
  const { Action } = loadNative(element, "presentation", modules);
  const { PromoteAction } = loadNative(element, "inline", modules, "exports.PromoteAction=PromoteAction;");
  function render(components:object[],overrides?:theme.ComponentSizes) {
    return SurfaceContent({surface:{components},context:{colors:host},
      componentThemesOverride:{byType:{GuidedChoice:"ledger"}},componentSizesOverride:overrides,
      renderTrailingAction:()=>element("Copy",null)});
  }
  return {values,tabs,render,PromoteAction,editors,Action,modules};
}

function nodes(root:Node):Node[] {
  return root?.children ? [root,...root.children.flatMap(nodes)] : [];
}
function style(node:Node) {
  const value=typeof node.style==="function" ? node.style({pressed:false}) : node.style;
  return Array.isArray(value) ? Object.assign({},...value.flat(Infinity)) : value;
}
const ui = fixture();

test("the web delivery picker has one themed face and keeps the host menu interactive",()=>{
  const picker = loadNative(element, "delivery-picker",{
    ...ui.modules,
    "./i18n":{settingsCopy:{ko:{formSend:"바로 전송",formComposer:"채팅 입력창에 추가"}}},
  });
  for (const id of ["winxp","win95","glass"] as const) {
    const colors = {...theme.themeColors(host,id),webMaterial:true};
    const {picker:root}=picker.useDeliveryPicker({colors,ko:true,formDestination:"composer"});
    const all=nodes(root);
    const trigger=all.find(n=>n.children.some(child=>child.type==="Select"))!;
    assert.equal(style(trigger).opacity,0,id);
    assert.equal(style(trigger).inset,0,id);
    const face=all.find(n=>n.onPointerEnter && n.onPointerLeave)!;
    assert.equal(style(face).borderRadius,styles.formStyle(colors).chip(false).borderRadius,id);
    assert.ok(face.onFocus && face.onBlur);
    const label=face.children.find(n=>n["aria-hidden"])!;
    assert.equal(label.pointerEvents,"none");
    assert.ok(nodes(label).some(n=>n.type==="Text" && String(n.children[0])==="채팅 입력창에 추가"));
    assert.equal(all.filter(n=>n.type==="Select").length,1);
  }
});

test("promotion has one exact button label, an SVG and independent pending and validation gates",()=>{
  for (const [language,label] of [["ko","작업 패널에 복사"],["en","Copy to work pane"]]) {
    ui.values.language=language;
    for (const blocked of [true,false]) for (const pending of [true,false]) {
      const result=nodes(ui.PromoteAction({colors:host,pending,blocked}));
      const buttons=result.filter(child=>child.accessibilityRole==="button");
      assert.equal(buttons.length,1);
      const [button]=buttons;
      assert.equal(button.accessibilityLabel,label);
      assert.equal(button.disabled,blocked||pending);
      assert.equal(button.accessibilityState.disabled,blocked||pending);
      assert.equal(style(button).width,32);
      assert.equal(style(button).height,32);
      const svg=nodes(button).find(n=>n.type==="Icon")?.icon.svg;
      assert.match(svg,/<path /);
      assert.equal(findSvgIconProblem(svg),null);
    }
  }
});

test("pane copy uses distinct theme finishes without changing its icon, target or validation gates",()=>{
  let iconSvg:string|undefined;
  for(const os of ["web","android"]){
    const {PromoteAction}=fixture(os);
    const web=os==="web";
    for(const id of theme.themeIds){
      const colors={...theme.themeColors(host,id),webMaterial:web};
      const control=(blocked:boolean)=>{
        const root=PromoteAction({colors,blocked,pending:false});
        const button=nodes(root).find(n=>n.accessibilityLabel==="작업 패널에 복사")!;
        const icon=nodes(button).find(n=>n.type==="Icon")!;
        const paint=style(nodes(button).find(n=>n.children.includes(icon))!);
        iconSvg??=icon.icon.svg;
        assert.equal(icon.icon.svg,iconSvg);
        assert.equal(style(button).width,web?32:44,id);
        assert.equal(style(button).height,web?32:44,id);
        assert.equal(button.disabled,blocked);
        assert.ok(paint.width>=icon.size && paint.width<=style(button).width,id);
        return paint;
      };
      const face=control(false),disabled=control(true);
      assert.ok(disabled.opacity<(face.opacity??1),id);
      assert.equal(disabled.width,face.width,id);
      const gradient=face[web?"backgroundImage":"experimental_backgroundImage"];
      if (!web) assert.ok(!face.backdropFilter && !face.backgroundImage,id);
      switch(id){
        case "fieldwork": assert.equal(face.backgroundColor,colors.accentSoft); break;
        case "ledger": assert.equal(face.borderRadius,0); assert.equal(face.borderWidth,1); break;
        case "paseo": assert.equal(face.backgroundColor,"transparent"); assert.ok(!face.borderWidth); break;
        case "editorial": assert.ok(face.borderBottomWidth>1 && !face.borderWidth); break;
        case "soft": assert.equal(face.backgroundColor,colors.primarySoft); assert.ok(face.borderRadius>=10); break;
        case "studio": assert.match(face.boxShadow,/inset/); break;
        case "aurora": assert.match(gradient,/gradient/); assert.ok(gradient.includes(colors.materialLight)); break;
        case "glass": assert.match(gradient,/radial-gradient/); if(web)assert.match(face.backdropFilter,/blur/); break;
        case "winxp": assert.equal(face.borderColor,"#FFFFFF"); break;
        case "win95": assert.notEqual(face.borderTopColor,face.borderBottomColor); assert.match(face.boxShadow,/inset/); break;
      }
    }
  }
});

test("XP draws a small caption button without shrinking the copy target",()=>{
  for (const os of ["web","android","ios"]) {
    const {PromoteAction}=fixture(os);
    const web=os==="web";
    const colors={...theme.themeColors(host,"winxp"),webMaterial:web};
    for (const [pending,blocked] of [[false,false],[true,false],[false,true]]) {
      const root=PromoteAction({colors,pending,blocked});
      const button=nodes(root).find(n=>n.accessibilityLabel==="작업 패널에 복사")!;
      const target=style(button);
      assert.equal(target.height,web?32:44);
      assert.equal(target.width,target.height);
      assert.equal(target.backgroundColor,undefined,"the outer target must not paint over the title bar");
      const icon=nodes(button).find(n=>n.type==="Icon")!;
      const face=nodes(button).find(n=>n.children.includes(icon))!;
      const paint=style(face);
      assert.ok(paint.height<target.height && paint.height>=icon.size+4);
      assert.equal(paint.width,paint.height);
      assert.match(paint[web?"backgroundImage":"experimental_backgroundImage"],/linear-gradient/);
      assert.equal(paint.borderColor,"#FFFFFF");
      assert.equal(icon.color,"#FFFFFF");
      assert.equal(face.pointerEvents,"none");
      assert.equal(button.disabled,pending||blocked);
      assert.equal((paint.opacity??1)<1,pending||blocked);
    }
  }
});

function contrast(a:string,b:string) {
  function luminance(hex:string) {
    const rgb=theme.hexToRgb(hex)!;
    const [r,g,b]=[rgb.r,rgb.g,rgb.b].map(n=>n/255).map(n=>n<=0.04045?n/12.92:((n+0.055)/1.055)**2.4);
    return 0.2126*r+0.7152*g+0.0722*b;
  }
  const x=luminance(a),y=luminance(b);
  return (Math.max(x,y)+0.05)/(Math.min(x,y)+0.05);
}

test("Fieldwork keeps contrasting ink on both sides of the moving highlight, including a wrapped tab",()=>{
  const boxes=new Map([
    ["One",{x:3,y:3,width:90,height:36}],
    ["Two",{x:95,y:3,width:120,height:36}],
    ["Three",{x:3,y:41,width:212,height:36}],
  ]);
  let frame:number[]=[];
  class Value {
    current:number;
    constructor(target:number) { this.current=frame.shift()??target; }
  }
  const modules:Record<string,unknown>={
    ...ui.modules,
    react:{
      useState:(init:unknown)=>{
        if(typeof init!=="function")return [init,()=>{}];
        const value=init();
        return [value instanceof Value?value:boxes,()=>{}];
      },
      useSyncExternalStore:()=>false,useEffect:()=>{},useRef:(current:unknown)=>({current}),
    },
    "react-native":{...native,Animated:{
      View:"AnimatedView",Value,multiply:(position:Value,n:number)=>position.current*n,
    }},
  };
  const {MotionTabs}=loadNative(element, "presentation",modules);
  for (const palette of [host,{...host,surface0:"#FFFFFF",surface1:"#F5F5F5",surface2:"#E6E8EB",
    foreground:"#14171A",foregroundMuted:"#475569"}]) {
    const colors=theme.themeColors(palette,"fieldwork");
    for (const active of ["Two","Three"]) for (const progress of [0.1,0.5,0.8]) {
      const start=boxes.get("One")!,end=boxes.get(active)!;
      frame=(["x","y","width","height"] as const).map(k=>start[k]+(end[k]-start[k])*progress);
      const root=MotionTabs({colors,active,labels:[...boxes.keys()]});
      const [highlight,...tabs]=root.children;
      const ink=highlight.children[0], clip=style(highlight);
      assert.equal(clip.overflow,"hidden");
      assert.equal(clip.zIndex,1);
      assert.equal(highlight.pointerEvents,"none");
      assert.equal(highlight["aria-hidden"],true);
      assert.equal(clip.left.current+style(ink).left,0);
      assert.equal(clip.top.current+style(ink).top,0);
      assert.equal(tabs.length,boxes.size);
      assert.equal(ink.children.length,boxes.size);
      for (const [i,tab] of tabs.entries()) {
        const label=tab.accessibilityLabel, bounds=boxes.get(label)!;
        const copy=ink.children[i];
        assert.equal(copy.children[0].children[0],label);
        assert.equal(style(copy).left,bounds.x);
        assert.equal(style(copy).top,bounds.y);
        assert.equal(style(copy).width,bounds.width);
        assert.ok(contrast(style(tab.children[0]).color,style(root).backgroundColor)>=4.5);
        assert.ok(contrast(style(copy.children[0]).color,clip.backgroundColor)>=4.5);
      }
    }
  }
});

const guided = {id:"choice",type:"GuidedChoice",props:{topic:"Question",options:[{id:"a",title:"A",detail:"First"}]}};
const text = {id:"body",type:"Text",props:{text:"Body"}};
const card = {id:"card",type:"Card",props:{title:"Report"},children:["body"]};

test("narrow native cards keep the theme on the panel, not on the chat",()=>{
  for(const os of ["ios","android"]){
    const mobile=fixture(os);
    for(const id of ["aurora","glass","winxp","win95"]){
      mobile.values.theme=id;
      const root=mobile.render([card,text]);
      const layers=nodes(root).map(style).filter(Boolean);
      const desktop=id==="winxp" || id==="win95";
      const face=layers.find(s=>typeof s.experimental_backgroundImage==="string");
      assert.match(face?.experimental_backgroundImage,desktop?/linear-gradient/:/radial-gradient/,id);
      assert.equal(style(root)?.experimental_backgroundImage,undefined);
      assert.ok(!layers.some(s=>s.backgroundImage || s.backdropFilter),id);
      assert.ok(layers.some(s=>s.padding===(desktop?9:10)),id);
      if(desktop) assert.equal(face.marginHorizontal,id==="winxp"?-9:-6);
    }
  }
});

test("one copy slot shares the last delivery row or the non-form heading, never a bottom row",()=>{
  for (const type of ["Button","InputForm","GuidedChoice","WeightedChoice","ChoiceForm","Form","QuickQuestions"]) {
    const root=ui.render([card,text,{...guided,type,props:{...guided.props,prompts:["First","Last"]}}]);
    const all=nodes(root);
    assert.equal(all.filter(n=>n.type==="Copy").length,1,type);
    const picker=all.find(n=>n.children.some(child=>child.type==="Copy"));
    assert.equal(style(picker!).flexDirection,"row");
    assert.equal(nodes(picker!).filter(n=>n.type==="Select").length,1,type);
    assert.equal(all.filter(n=>n.type==="Select").at(-1),nodes(picker!).find(n=>n.type==="Select"));
  }
  for (const components of [[card,text],[text]]) {
    const all=nodes(ui.render(components));
    assert.equal(all.filter(n=>n.type==="Copy").length,1);
    const header=all.find(n=>n.children[1]?.children?.[0]?.type==="Copy")!;
    assert.equal(style(header).flexDirection,"row");
    assert.ok(nodes(header.children[0]).some(n=>n.type==="Text" && n.children[0]?.toString()===(components.length===1?"Body":"Report")));
  }
});

test("mobile plots and file views keep the chart and controls below the copy slot at full width",()=>{
  const mobile=fixture("android",true);
  for(const theme of ["winxp","win95","aurora","glass"]){
    mobile.values.theme=theme;
    for(const type of ["Plot","DataView"]){
      const title="월별 방문자 추이";
      const props={title,kind:"line",labels:["1월","2월"],series:[{name:"모바일",values:[80,120]}],path:"visits.csv"};
      const all=nodes(mobile.render([{id:"root",type,props}]));
      assert.equal(all.filter(n=>n.type==="Copy").length,1);
      const header=all.find(n=>n.children[1]?.children?.[0]?.type==="Copy")!;
      assert.ok(nodes(header).some(n=>n.type==="Text" && String(n.children[0])===title));
      assert.ok(all.some(n=>n.accessibilityRole==="button"));
      assert.ok(!nodes(header).some(n=>n.accessibilityRole==="button" || n.onLayout),theme+" "+type);
    }
  }
});

test("320px headers reserve a top-right copy slot before wrapping titles and status text",()=>{
  const title="Review remaining issues for release QA";
  const badge="Awaiting formal compliance verification";
  for (const size of design.componentSizeIds) {
    const layouts=[
      {components:[{...card,props:{title},children:["status"]},{id:"status",type:"Text",props:{text:badge}}],label:title},
      {components:[{id:"tasks",type:"Table",props:{title,columns:{edit:["done"]},items:[]}}],label:title},
    ];
    for (const {components,label} of layouts) {
      const tree=ui.render(components,{Card:size,Table:size});
      const header=nodes(tree).find(n=>n.children[1]?.children?.[0]?.type==="Copy")!;
      const [left,right]=header.children;
      assert.ok(nodes(left).some(n=>n.type==="Text" && n.children[0]?.toString()===label));
      const outer=style(header), rail=style(left);
      assert.equal(outer.flexDirection,"row");
      assert.equal(outer.flexWrap,"nowrap");
      assert.equal(outer.alignItems,"flex-start");
      assert.equal(rail.flex,1);
      assert.equal(rail.minWidth,0);
      assert.equal(rail.flexWrap,"wrap");
      assert.equal(style(right).flexShrink,0);
      const icon=nodes(ui.PromoteAction({colors:host})).find(n=>n.accessibilityRole==="button")!;
      const padding=style(tree.children[0]).padding;
      const available=native.useWindowDimensions().width-2*padding;
      const remaining=available-outer.gap-style(icon).width;
      assert.ok(remaining>=rail.minWidth && remaining>0);
      assert.ok(padding+remaining+outer.gap+style(icon).width<=320);
      if (components.length===2) assert.ok(nodes(tree).some(n=>n.type==="Text" && String(n.children[0])===badge));
    }
  }
});

test("native work editors and form inputs keep a 44pt floor without enlarging web fields",()=>{
  for (const os of ["web","ios","android"]) {
    const {editors,Action,modules}=os==="web"?ui:fixture(os);
    const {FieldControl}=loadNative(element, "field-controls",modules);
    for (const size of design.componentSizeIds) {
      const colors=theme.withComponentSize(theme.themeColors(host,"fieldwork"),size);
      const context={colors};
      const props={context,label:"Task",component:{id:"task"},value:""};
      for (const editor of [editors.EditField(props),editors.AddItem(props)]) {
        const input=nodes(editor).find(n=>n.type==="TextInput")!;
        assert.equal(style(input).minHeight,os==="web"?{compact:34,normal:38,large:44}[size]:44);
      }
      const control=FieldControl({field:{type:"text",label:"Name",options:[]},colors});
      const input=nodes(control).find(n=>n.type==="TextInput")!;
      const expected=os==="web"?{compact:28,normal:32,large:38}[size]:44;
      assert.equal(style(input).minHeight,expected);
      assert.equal(style(Action({colors,label:"Add",onPress(){}}) as unknown as Node).minHeight,expected);
    }
  }
});

test("only the active tab owns promotion, even with a shared child, and drafts stay mounted",()=>{
  const tabs={type:"Tabs",id:"tabs",props:{labels:["A","B","C"]},children:["choice","body","choice"]};
  for (const selected of tabs.props.labels) {
    ui.tabs.set("tabs",selected);
    const all=nodes(ui.render([tabs,guided,text]));
    assert.equal(all.filter(n=>n.type==="Copy").length,1);
    const panels=all.filter(n=>n.accessibilityElementsHidden!==undefined);
    assert.equal(panels.length,3);
    for (const panel of panels) {
      assert.equal(nodes(panel).some(n=>n.type==="Copy"),!panel.accessibilityElementsHidden && selected!=="B");
    }
  }
});

test("a native tab keeps its own view in both states and only accepts touches while visible", () => {
  const tabs = { type: "Tabs", id: "tabs", props: { labels: ["A", "B"] }, children: ["choice", "body"] };
  const mobile = fixture("ios");
  for (const label of tabs.props.labels) {
    mobile.tabs.set("tabs", label);
    const panels = nodes(mobile.render([tabs, guided, text])).filter(node => node.accessibilityElementsHidden !== undefined);
    assert.equal(panels.length, 2);
    panels.forEach((panel, i) => {
      const visible = label === tabs.props.labels[i];
      assert.equal(panel.collapsable, false, "Fabric must not move the contents to a different parent on activation");
      assert.notEqual(style(panel)?.display, "none");
      assert.equal(style(panel)?.opacity ?? 1, visible ? 1 : 0);
      assert.equal(style(panel)?.position === "absolute", !visible, "only the selected panel sizes the message");
      assert.equal(panel.pointerEvents, visible ? "auto" : "none");
      assert.equal(panel.accessibilityElementsHidden, !visible);
      assert.equal(panel.importantForAccessibility, visible ? "auto" : "no-hide-descendants");
    });
  }
});

test("size overrides replace saved sizes without overriding component themes",()=>{
  const radio=(sizes?:theme.ComponentSizes)=>style(nodes(ui.render([guided],sizes)).find(n=>n.accessibilityRole==="radio")!);
  assert.equal(radio().minHeight,38);
  assert.equal(radio({GuidedChoice:"compact"}).minHeight,28);
  assert.equal(radio({InputForm:"compact"}).minHeight,32);
  for (const size of design.componentSizeIds) {
    const colors=theme.withComponentSize(theme.themeColors(host,"ledger"),size);
    const expected=styles.formStyle(colors).choice(false,0);
    assert.equal(radio({GuidedChoice:size}).backgroundColor,expected.backgroundColor);
    assert.equal(radio({GuidedChoice:size}).borderRadius,expected.borderRadius);
  }
});
