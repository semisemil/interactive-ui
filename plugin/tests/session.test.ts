import assert from "node:assert/strict";
import test from "node:test";
import type { PluginSessionOpenRequest } from "@getpaseo/plugin/server";
import { buildHint, sessionContribution, inlineHint, sessionHint } from "../server/session.ts";
import { modeKey,proactiveKey,sessionMode,sessionPreferences,sessionProactive,withDefaultMode } from "../shared/session-mode.ts";
import { disabledKey,usageComponents } from "../shared/component-usage.ts";
import { catalogGroups,catalogHelp } from "../shared/catalog.ts";
import { authoring } from "../shared/authoring.ts";

test("new and legacy settings enable proactive UI unless explicitly disabled",()=>{
  const {schema}=sessionPreferences;
  assert.equal(schema.parse({}).proactiveUi,true);
  assert.deepEqual(schema.parse({defaultMode:"inline",proactivity:"conservative"}),
    {defaultMode:"inline",defaultProtocol:"openui",proactiveUi:true,disabledComponents:[]});
  assert.equal(schema.parse({proactiveUi:false}).proactiveUi,false);
});

test("valid proactive overrides take precedence over metadata, host and default",()=>{
  for(const value of [true,false]){
    assert.equal(sessionProactive({[proactiveKey]:String(value)},{[proactiveKey]:!value},!value),value);
    for(const override of [value,String(value)]){
      assert.equal(sessionProactive({[proactiveKey]:"invalid"},{[proactiveKey]:override},!value),value);
    }
    assert.equal(sessionProactive({},{[proactiveKey]:123},value),value);
  }
  assert.equal(sessionProactive({},{}),true);
  assert.equal(sessionProactive({},{},"false"),true);
});

test("host default is saved on new conversations and controls the actual tools",()=>{
  assert.equal(sessionPreferences.schema.parse({}).defaultMode,"panels");
  const created=withDefaultMode({metadata:{unrelated:"keep"}},"inline");
  assert.deepEqual(created.metadata,{unrelated:"keep",[modeKey]:"inline"});
  const launched=sessionContribution({...request,metadata:created.metadata},work)!;
  assert.deepEqual(launched.tools,[other]);
  assert.deepEqual(launched.appendSystemPrompt,["existing",inlineHint]);
  const changedDefault=withDefaultMode(created,"panels");
  assert.equal(changedDefault,created);
  assert.equal(sessionMode({},changedDefault.metadata),"inline");
});

test("explicit composer and label choices override host defaults, including the old work value",()=>{
  for(const explicit of ["panels","work"]) {
    const created=withDefaultMode({metadata:{[modeKey]:explicit}},"inline");
    assert.equal(sessionMode({},created.metadata),"panels");
    assert.deepEqual(sessionContribution({...request,metadata:created.metadata},work)!.tools,[other,...work]);
  }
  assert.equal(sessionMode({[modeKey]:"inline"},{[modeKey]:"panels"}),"inline");
  assert.equal(sessionMode({[modeKey]:"panels"},{[modeKey]:"inline"}),"panels");
  assert.equal(sessionMode({}, {},"inline"),"inline");
  assert.equal(sessionMode({}, {}),"panels");
});

const other={name:"other"} as PluginSessionOpenRequest["tools"][number];
const work=["catalog","list","read","render"].map(name=>({name:"interactive_ui_"+name} as PluginSessionOpenRequest["tools"][number]));
const request={purpose:"interactive",background:false,labels:{},metadata:{},tools:[other],appendSystemPrompt:["existing"]} as PluginSessionOpenRequest;

test("disabling every authorable type suppresses the session contribution",()=>{
  const metadata={[disabledKey]:usageComponents};
  assert.equal(sessionContribution({...request,metadata},work),undefined);
});

const controls={
  TextInput:"text",NumberInput:"number",Checkbox:"checkbox",DatePicker:"date",
  TextArea:"textarea",Select:"select",MultiSelect:"multiselect",
};
const names=Object.keys(controls);

test("all capabilities fit in the tool-free prompt, with compact aliases for standalone inputs and bars",()=>{
  for(const inline of [false,true]){
    const hint=buildHint(inline,true,[],[]);
    assert.doesNotMatch(hint,/interactive_ui_/);
    for(const name of usageComponents){
      if(names.includes(name) || name==="Chart")continue;
      assert.match(hint,new RegExp("\\b"+name+"(?:/[A-Z]\\w*)*\\("),name);
    }
    assert.match(hint,/Input\(t,\$v,type\/options\)/);
    assert.match(hint,/Plot\(.*\bbar\b/);
    for(const syntax of ["$v=JSON","ternaries (? :)","len at set swap argmin argmax","[init,min,max,step]",
      "action(","pick/","move/start/end(","@next.x","polygon(","curve(","group(","each/pairs(","[[@c,@r]]",
      "@step line events units","@node","$focus","$gate","Button([prompts])"])
      assert.ok(hint.includes(syntax),syntax);
  }
  // Dependency-free size tripwires; use tiktoken o200k_base for the release measurement.
  assert.ok(Buffer.byteLength(inlineHint)<=2400);
  assert.ok(Buffer.byteLength(sessionHint)<=3140);
});

test("the standalone Input vocabulary follows every subset independently of form fields",()=>{
  for(let mask=0;mask<1<<names.length;mask++)for(const form of [false,true]){
    const disabled=names.filter((_,i)=>mask & (1<<i));
    if(!form)disabled.push("InputForm");
    const types=Object.entries(controls).filter(([name])=>!disabled.includes(name)).map(([,type])=>type);
    const outputs={inline:buildHint(true,true,disabled),panels:buildHint(false,true,disabled),
      catalog:catalogHelp("input",undefined,disabled)};
    for(const [mode,output] of Object.entries(outputs)){
      const shared=mode!=="catalog" && form && types.length===names.length;
      const input=output.split("\n").find(line=>line.startsWith("Input("));
      const fields=output.split("\n").find(line=>line.startsWith("InputForm("));
      assert.equal(!!input,!!types.length);
      assert.equal(!!fields,form);
      if(!types.length)assert.doesNotMatch(output,/\bInput\(/);
      if(!form)assert.doesNotMatch(output,/\bInputForm\(/);
      for(const type of Object.values(controls)){
        const pattern=new RegExp("\\b"+type+"\\b","g");
        const listed=(input?.match(pattern)??[]).length;
        const inForm=(fields?.match(pattern)??[]).length;
        assert.equal(inForm>0,form,type);
        assert.equal(listed+(shared?inForm:0),Number(types.includes(type)),type);
      }
    }
  }
});

test("each switch removes its name in every mode, policy and catalog group",()=>{
  for(const name of usageComponents){
    const disabled=[name],pattern=new RegExp("\\b"+name+"\\b");
    for(const part of Object.values(authoring(disabled)))if(typeof part==="string")assert.doesNotMatch(part,pattern);
    for(const inline of [false,true])for(const proactive of [false,true])
      assert.doesNotMatch(buildHint(inline,proactive,disabled,work),pattern);
    for(const group of [undefined,"full",...catalogGroups.split(",")])
      assert.doesNotMatch(catalogHelp(group,undefined,disabled),pattern);
  }
  for(const only of usageComponents){
    const disabled=usageComponents.filter(name=>name!==only);
    const pattern=new RegExp("\\b("+disabled.join("|")+")\\b");
    for(const hint of [buildHint(true,true,disabled),buildHint(false,true,disabled),catalogHelp("full",undefined,disabled)])
      assert.doesNotMatch(hint,pattern,only);
  }
});

test("overloaded and dependent syntax disappears only with its providers",()=>{
  const outputs=(disabled:string[])=>[buildHint(true,true,disabled),buildHint(false,true,disabled),
    catalogHelp("full",undefined,disabled),catalogHelp(undefined,undefined,disabled)];
  for(const hint of outputs(["Chart"])){
    assert.doesNotMatch(hint,/\bbar\b/);
    assert.match(hint,/Plot\(.*heatmap/);
  }
  for(const hint of outputs(["Plot"])){
    assert.match(hint,/Chart\(/);
    assert.doesNotMatch(hint,/\bPlot\b|@step line|flows:/);
  }
  for(const inline of [false,true])
    assert.ok(buildHint(inline,true,["Plot"]).includes("Chart(t,labels,values,unit)"));
  for(const [disabled,syntax] of [
    [["Chart","Plot"],/\b(Plot|Chart|bar)\b/],
    [["Track","Drawing"],/\bpick\b|move\/start\/end|@next\./],
    [["Track"],/move\/start\/end|\bresize\b/],
    [["Drawing"],/target\(|x\/y\/xy\(/],
    [["Scene"],/drag,id|@next\.|target\(|x\/y\/xy\(|move resize/],
    [["Table"],/\$tasks|\["tasks",/],
    [["Play"],/\beach\b\(|@node|@step|\bevents\b|\bunits\b|argmin/],
    [["Checkbox"],/\$gate/],
    [["Select"],/\$focus|\$filter|focus:\$choice/],
    [["Drawing","Track","Chart","Metric","Text","Swatch"],/\bScene\b/],
    [["Checkbox","Select","Slider","NumberInput"],/\bReveal\b/],
  ] as const)for(const hint of outputs([...disabled]))assert.doesNotMatch(hint,syntax);
});

test("the plugin never directs a session to a tool Paseo withheld",()=>{
  const open=(tools:boolean,disabledTools:string[]=[],appendSystemPrompt=true)=>{
    const session={...request,capabilities:{tools,disabledTools,appendSystemPrompt}};
    return sessionContribution(session,work)!;
  };
  const none=open(false);
  assert.deepEqual(none.tools,[other]);
  const prompt=none.appendSystemPrompt!.at(-1)!;
  assert.doesNotMatch(prompt,/interactive_ui_/);
  assert.doesNotMatch(prompt,/^\s*$/m);
  assert.match(prompt,/openui-pane/);
  assert.match(prompt,/Kanban\(/);
  const scoped=open(true,["interactive_ui_read"]);
  assert.ok(!scoped.tools.some(tool=>tool.name==="interactive_ui_read"));
  assert.doesNotMatch(scoped.appendSystemPrompt!.at(-1)!,/interactive_ui_read/);
  assert.match(scoped.appendSystemPrompt!.at(-1)!,/interactive_ui_list/);
  assert.deepEqual(open(true,[],false).appendSystemPrompt,["existing"]);
  for(let mask=0;mask<1<<work.length;mask++){
    const allowed=work.filter((_,i)=>mask & (1<<i));
    const result=open(true,work.filter(t=>!allowed.includes(t)).map(t=>t.name));
    const hint=result.appendSystemPrompt!.at(-1)!;
    assert.deepEqual(result.tools,[other,...allowed]);
    assert.doesNotMatch(hint,/;\s*$/m);
    assert.doesNotMatch(hint,/ {2}|\s$/m);
    assert.doesNotMatch(hint,/\. [a-z]/);
    if(allowed.length)assert.match(hint,/^[A-Z].*interactive_ui_.*\.$/m);
    else assert.equal(hint,prompt);
    for(const t of work){
      assert.equal(hint.includes(t.name),allowed.includes(t));
      assert.ok(!buildHint(true,true,[],allowed).includes(t.name));
    }
  }
});

for(const mode of ["inline","panels"])test(mode+" applies the selected presentation policy without changing fence types or tools",()=>{
  const inline=mode==="inline";
  const metadata={[modeKey]:mode};
  const proactive=buildHint(inline,true);
  const plain=buildHint(inline,false);
  assert.equal(buildHint(inline),proactive);
  assert.equal(proactive,inline?inlineHint:sessionHint);
  assert.equal(plain,plain.trim());
  const [proactiveHead,...rest]=proactive.split("\n");
  const [plainHead,...plainRest]=plain.split("\n");
  assert.deepEqual(rest,plainRest);
  assert.match(proactiveHead,/live thresholds.*drag or adjust.*2 to 5 trade-offs.*GuidedChoice.*Markdown table.*plain text/i);
  assert.match(plainHead,/only when the user asks for an interactive view.*plain text/i);
  for(const enabled of [true,false]){
    const result=sessionContribution({...request,metadata},work,enabled)!;
    const hint=buildHint(inline,enabled);
    assert.deepEqual(result.appendSystemPrompt,["existing",hint]);
    assert.deepEqual(result.tools,inline?[other]:[other,...work]);
    assert.match(hint,/^Paseo's chat viewer renders openui-lang code fences as live interactive controls\. /);
    assert.doesNotMatch(hint,/file investigation|shell\/scripts|workspace\/coding|Answer first\.|Default interactive:|no repeats\/tools\/JS|no tools|matching language\/data exactly|UI labels\/values:|UI alone when sufficient\.|·/i);
    assert.match(hint,/Labels and values use the user's language and known figures/);
    assert.match(hint,/For analytical views, use compact aggregates computed locally/);
    assert.equal(hint.includes("An openui-pane fence is preferred over interactive_ui_render."),!inline);
    const chat=["```openui-lang"];
    assert.deepEqual(hint.match(/^```openui-\w+/gm),inline?chat:[...chat,"```openui-pane"]);
  }
  const override={...request,metadata:{...metadata,[proactiveKey]:false}};
  assert.equal(sessionContribution(override,work,true)!.appendSystemPrompt!.at(-1),plain);
  assert.equal(sessionContribution({...override,labels:{[proactiveKey]:"true"}},work)!.appendSystemPrompt!.at(-1),proactive);
});

test("default sessions preserve persistent tools and existing contributions",()=>{
  const result=sessionContribution(request,work)!;
  assert.deepEqual(result.tools,[other,...work]);
  assert.deepEqual(result.appendSystemPrompt,["existing",sessionHint]);
  assert.ok(sessionHint.includes("pass [id, expectedRevision] plus changed declarations"));
  assert.ok(sessionHint.includes('["plan",1,["tasks","a","done",true],["tasks","+",["b","Next"]],["tasks","-","a"]] (fields: text/done/date/status)'));
  assert.ok(buildHint(false,true,["Table"]).includes('[id,rev,["state","id","field",value],["state","+",row],["state","-","id"]]'));
  assert.match(catalogHelp("work"),/Revision starts at 1, \+1/);
});

test("both chat modes prefer formulas over scripts for simple arithmetic",()=>{
  for(const hint of [inlineHint,sessionHint]) {
    assert.match(hint,/math, comparisons or ternaries \(\? :\), not JavaScript/);
    assert.match(hint,/\$n\*2/);
    assert.doesNotMatch(hint,/openui-preview|<script/);
    assert.match(hint,/Play\(.*patch/);
    assert.match(hint,/Sample\(/);
    assert.doesNotMatch(hint,/Trace\(|iui\.trace\(/);
  }
});

test("follow-ups reuse the pane even when the previous reply was inline",()=>{
  const prompt=sessionContribution(request,work)!.appendSystemPrompt!.at(-1)!;
  assert.match(prompt,/reusing the existing pane on follow-ups unless chat-only is requested/i);
  assert.match(prompt,/interactive_ui_list once to find an unknown pane ID by content/i);
  assert.match(prompt,/interactive_ui_read/);
  assert.doesNotMatch(prompt,/Only when the user wants UI beside chat/);
});

test("user choices and questions stay in chat even when the work pane changes",()=>{
  const prompt=sessionContribution(request,work)!.appendSystemPrompt!.at(-1)!;
  assert.match(prompt,/pane.*keeping questions and choices in chat/i);
});

test("explicit inline mode omits all work tools and editing instructions",()=>{
  for(const override of [{labels:{"interactive-ui.mode":"inline"}},{metadata:{"interactive-ui.mode":"inline"}}]){
    const result=sessionContribution({...request,...override},work)!;
    assert.deepEqual(result.tools,[other]);
    assert.deepEqual(result.appendSystemPrompt,["existing",inlineHint]);
    assert.doesNotMatch(inlineHint,/expectedRevision|interactive_ui_render|openui-pane|\[id,rev\]/);
    assert.match(inlineHint,/Diagram\(/);
    assert.match(inlineHint,/Table\(.*\$filter/);
  }
});

test("disabled, background and history sessions remain untouched",()=>{
  for(const override of [{labels:{"interactive-ui.enabled":"false"}},{background:true},{purpose:"history" as const}])
    assert.equal(sessionContribution({...request,...override},work),undefined);
});

test("explicit labels take precedence over composer metadata",()=>{
  const result=sessionContribution({...request,labels:{"interactive-ui.mode":"work"},metadata:{"interactive-ui.mode":"inline"}},work)!;
  assert.deepEqual(result.tools,[other,...work]);
});

test("both modes expose purpose-led decision routing, standalone input and compact data views",()=>{
  for(const hint of [inlineHint,sessionHint]){
    for(const name of ["Tabs","GuidedChoice","InputForm","Input","Slider","Button","DataView","Plot","Table"])
      assert.ok(hint.includes(name+"("),name);
    assert.match(hint,/GuidedChoice\(t,\[\[id,t,detail\]\].*2-5 trade-offs.*weighted:.*scores.*criteria.*weight.*basis/);
    assert.ok(hint.includes('Table(t,"done"|"date status",$rows=[[id,text,...]])'));
    assert.match(hint,/Tabs\(.*labels,views/);
    assert.match(catalogHelp("decisions"),/higher better/);
    assert.doesNotMatch(hint,/FollowUps|OptionCards|RenderError/);
  }
});
