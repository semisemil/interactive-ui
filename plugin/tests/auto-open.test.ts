import assert from "node:assert/strict";
import test from "node:test";
import type { PluginLayoutTab, PluginWorkspaceLayoutState } from "@getpaseo/plugin/client";
import { canAutoOpen } from "../client/auto-open.ts";

const tab = (id:string,paneId:string,panelId:string,agentId:string):PluginLayoutTab => ({id,paneId,panelId,params:{agentId},locations:["workspace"],title:id,modified:false});
const chat = tab("chat","main","paseo/agent","a");
const other = tab("other","main","paseo/agent","b");
const work = tab("work","side","generative-a2ui/surface","a");
const state = (focusedTabId:string,activeChatId:string):PluginWorkspaceLayoutState => ({
  tabs:[chat,other,work],focusedTabId,focusedPaneId:focusedTabId==="work"?"side":"main",explorer:{visible:false},
  panes:[{id:"main",kind:"main",tabIds:["chat","other"],activeTabId:activeChatId},{id:"side",kind:"main",tabIds:["work"],activeTabId:"work"}],
});

test("a focused chat and its focused work pane can receive new pane requests",()=>{
  assert.equal(canAutoOpen(state("chat","chat"),"a"),true);
  assert.equal(canAutoOpen(state("work","chat"),"a"),true);
});

test("a different focused agent or a hidden owning chat cannot auto-open a pane",()=>{
  assert.equal(canAutoOpen(state("other","other"),"a"),false);
  assert.equal(canAutoOpen(state("work","other"),"a"),false);
  assert.equal(canAutoOpen(state("work","chat"),"b"),false);
});
