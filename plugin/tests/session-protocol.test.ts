import assert from "node:assert/strict";
import test from "node:test";
import { modeKey,protocolKey,sessionMode,sessionProtocol,sessionPreferences,withDefaultMode,withDefaultProtocol } from "../shared/session-mode.ts";

test("OpenUI remains the protocol default for legacy settings and existing conversations",()=>{
  assert.equal(sessionPreferences.schema.parse({}).defaultProtocol,"openui");
  assert.deepEqual(sessionPreferences.schema.parse({defaultMode:"inline"}),{defaultMode:"inline",defaultProtocol:"openui",proactiveUi:true,disabledComponents:[]});
  assert.equal(sessionProtocol({},{}),"openui");
  assert.equal(sessionProtocol({},{[modeKey]:"work"}),"openui");
  assert.equal(sessionProtocol({},{[protocolKey]:"unsupported"}),"openui");
});

test("protocol labels override composer metadata independently of presentation",()=>{
  for(const mode of ["inline","panels"] as const)for(const protocol of ["openui","a2ui"] as const){
    const metadata={[modeKey]:mode,[protocolKey]:protocol};
    assert.equal(sessionProtocol({},metadata),protocol);
    assert.equal(sessionMode({},metadata),mode);
    assert.equal(sessionProtocol({[protocolKey]:protocol==="openui"?"a2ui":"openui"},metadata),protocol==="openui"?"a2ui":"openui");
    assert.equal(sessionProtocol({[modeKey]:mode==="inline"?"panels":"inline"},metadata),protocol);
  }
  assert.equal(sessionProtocol({}, {},"a2ui"),"a2ui");
  assert.equal(sessionProtocol({},{[protocolKey]:"openui"},"a2ui"),"openui");
});

test("new conversations snapshot both defaults without changing unrelated request data",()=>{
  const request={config:{internal:false},metadata:{unrelated:"keep"}};
  const created=withDefaultProtocol(withDefaultMode(request,"inline"),"a2ui");
  assert.deepEqual(created,{config:request.config,metadata:{unrelated:"keep",[modeKey]:"inline",[protocolKey]:"a2ui"}});
  assert.deepEqual(request.metadata,{unrelated:"keep"});
  assert.equal(created.config,request.config);
  assert.equal(withDefaultProtocol(created,"openui"),created);
  assert.equal(sessionProtocol({},created.metadata),"a2ui");
  assert.deepEqual(withDefaultProtocol({},"a2ui"),{metadata:{[protocolKey]:"a2ui"}});
});

test("explicit protocol selection survives opposite defaults without affecting mode",()=>{
  for(const protocol of ["openui","a2ui"] as const){
    const request={metadata:{[protocolKey]:protocol,[modeKey]:"panels"}};
    const created=withDefaultProtocol(request,protocol==="openui"?"a2ui":"openui");
    assert.equal(created,request);
    assert.equal(sessionProtocol({},created.metadata),protocol);
    assert.equal(sessionMode({},created.metadata),"panels");
  }
  assert.throws(()=>sessionPreferences.schema.parse({defaultProtocol:"unknown"}));
});
