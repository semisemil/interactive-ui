import assert from "node:assert/strict";
import test from "node:test";
import {frameChannel} from "../client/frame-channel.ts";

test("a retained frame ignores hidden and delayed selections and resumes with the latest data",()=>{
  const sent:object[]=[],events:unknown[]=[];
  const channel=frameChannel(message=>sent.push(message));
  const select=(revision:number)=>channel.receive({revision,value:revision},v=>events.push(v));
  const data={id:"A"};
  channel.update("diagram",data);
  channel.update("diagram",data,undefined,true);
  select(1);
  channel.receive("ready");
  assert.equal(sent.length,1);
  channel.update("diagram",data);
  select(1);
  select(2);
  channel.update("diagram",{id:"B"},undefined,true);
  channel.update("diagram",{id:"C"},{selected:"C"});
  assert.deepEqual(sent.at(-1),{revision:3,content:{id:"C"},selection:{selected:"C"}});
  assert.deepEqual(events,[2]);
});

test("a frame replays the latest content on ready and rejects events from an earlier page",()=>{
  const sent:object[]=[],events:unknown[]=[];
  const channel=frameChannel(message=>sent.push(message));
  const receive=(message:unknown)=>channel.receive(message,value=>events.push(value));
  const first={labels:["a","b"]},second={labels:["c","d"]};
  channel.update("plot",first,{row:0});
  channel.update("plot",first,{row:0});
  assert.equal(sent.length,1);
  channel.update("plot",first,{row:1});
  assert.deepEqual(sent[1],{revision:1,selection:{row:1}});
  receive({revision:1,value:"same page"});
  channel.update("plot",second,{row:0});
  receive({revision:1,value:"old page"});
  receive("ready");
  assert.deepEqual(sent.at(-1),{revision:2,content:second,selection:{row:0}});
  receive({revision:2,value:"current page"});
  channel.update("new document",second);
  receive({revision:2,value:"old document"});
  receive({value:"missing revision"});
  receive({revision:3,value:"new document"});
  assert.deepEqual(events,["same page","current page","new document"]);
});
