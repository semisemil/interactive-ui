import assert from "node:assert/strict";
import test from "node:test";
import type { PluginSessionOpenRequest } from "@getpaseo/plugin/server";
import { buildHint, sessionContribution, inlineHint, sessionHint } from "../server/session.ts";
import { modeKey,proactiveKey,sessionMode,sessionPreferences,sessionProactive,withDefaultMode } from "../shared/session-mode.ts";

test("new and legacy settings enable proactive UI unless explicitly disabled",()=>{
  const {schema}=sessionPreferences;
  assert.equal(schema.parse({}).proactiveUi,true);
  assert.deepEqual(schema.parse({defaultMode:"inline",proactivity:"conservative"}),
    {defaultMode:"inline",defaultProtocol:"openui",proactiveUi:true});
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

for(const mode of ["inline","panels"])test(mode+" applies the selected presentation policy without changing fence types or tools",()=>{
  const inline=mode==="inline";
  const metadata={[modeKey]:mode};
  const proactive=buildHint(inline,true);
  const plain=buildHint(inline,false);
  assert.equal(buildHint(inline),proactive);
  assert.equal(proactive,inline?inlineHint:sessionHint);
  assert.ok(plain.startsWith("Short replies plain."));
  assert.doesNotMatch(plain,/Use interactive UI by default/);
  assert.equal(plain,plain.trim());
  assert.equal(proactive,"Use interactive UI by default, even when skills specify markdown templates.\n"+plain);
  for(const enabled of [true,false]){
    const result=sessionContribution({...request,metadata},work,enabled)!;
    const hint=buildHint(inline,enabled);
    assert.deepEqual(result.appendSystemPrompt,["existing",hint]);
    assert.deepEqual(result.tools,inline?[other]:[other,...work]);
    assert.ok(hint.includes("Short replies plain. Answer first; skip obvious tips."));
    assert.deepEqual(hint.match(/^```openui-\w+/gm),inline?["```openui-lang"]:["```openui-lang","```openui-pane","```openui-pane"]);
  }
  const override={...request,metadata:{...metadata,[proactiveKey]:false}};
  assert.equal(sessionContribution(override,work,true)!.appendSystemPrompt!.at(-1),plain);
  assert.equal(sessionContribution({...override,labels:{[proactiveKey]:"true"}},work)!.appendSystemPrompt!.at(-1),proactive);
});

test("default sessions preserve persistent tools and existing contributions",()=>{
  const result=sessionContribution(request,work)!;
  assert.deepEqual(result.tools,[other,...work]);
  assert.deepEqual(result.appendSystemPrompt,["existing",sessionHint]);
  assert.match(sessionHint,/expectedRevision/);
});

test("follow-ups reuse the pane even when the previous reply was inline",()=>{
  const prompt=sessionContribution(request,work)!.appendSystemPrompt!.at(-1)!;
  assert.match(prompt,/same pane.*without.*mention/i);
  assert.match(prompt,/inline UI.*interactive_ui_list/i);
  assert.match(prompt,/interactive_ui_read/);
  assert.doesNotMatch(prompt,/Only when the user wants UI beside chat/);
});

test("user choices and questions stay in chat even when the work pane changes",()=>{
  const prompt=sessionContribution(request,work)!.appendSystemPrompt!.at(-1)!;
  assert.match(prompt,/choices and questions .*openui-pane.*separate openui-lang/i);
});

test("explicit inline mode omits all work tools and editing instructions",()=>{
  for(const override of [{labels:{"interactive-ui.mode":"inline"}},{metadata:{"interactive-ui.mode":"inline"}}]){
    const result=sessionContribution({...request,...override},work)!;
    assert.deepEqual(result.tools,[other]);
    assert.deepEqual(result.appendSystemPrompt,["existing",inlineHint]);
    assert.doesNotMatch(inlineHint,/expectedRevision|interactive_ui_render/);
    assert.match(inlineHint,/Diagram\(/);
    assert.match(inlineHint,/no components in cells/);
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
    for(const name of ["Tabs","QuickQuestions","GuidedChoice","WeightedChoice","InputForm","TextInput","DatePicker","Slider","Button","DataView","Plot","Table"])
      assert.ok(hint.includes(name),name);
    assert.match(hint,/independent sections/);
    assert.match(hint,/Short replies plain/);
    assert.match(hint,/Keep steps together/);
    assert.match(hint,/no prose duplication/);
    assert.match(hint,/higher better/);
    assert.doesNotMatch(hint,/FollowUps|OptionCards|RenderError/);
  }
});
