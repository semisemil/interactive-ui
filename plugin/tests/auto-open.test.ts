import assert from "node:assert/strict";
import test from "node:test";
import type { PluginLayoutTab, PluginOpenTabOptions, PluginPanelTarget, PluginWorkspaceLayout, PluginWorkspaceLayoutState } from "@getpaseo/plugin/client";
import { canAutoOpen, openSurface } from "../client/auto-open.ts";
import { appearance, defaultComponentThemes } from "../client/theme.ts";

const tab = (id:string,paneId:string,panelId:string,agentId:string):PluginLayoutTab => ({id,paneId,panelId,params:{agentId},locations:["explorer","workspace"],title:id,modified:false});
const chat = tab("chat","main","paseo/agent","a");
const other = tab("other","main","paseo/agent","b");
const work = tab("work","side","interactive-ui/surface","a");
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

test("obsolete automatic execution flags do not change other preferences",()=>{
  assert.deepEqual(appearance.schema.parse({theme:"ledger",autoRunPreviews:true}),appearance.schema.parse({theme:"ledger"}));
});

test("appearance settings default paneLocation to explorer and stay backward compatible",()=>{
  const defaults={theme:"fieldwork",accent:"paseo",secondaryAccent:"auto",paneLocation:"explorer",language:"paseo",formDestination:"send",componentThemes:defaultComponentThemes};
  assert.deepEqual(appearance.schema.parse({}),defaults);
  assert.deepEqual(appearance.schema.parse({theme:"ledger",accent:"teal"}),{...defaults,theme:"ledger",accent:"#65C9BA"});
  assert.deepEqual(appearance.schema.parse({paneLocation:"workspace",language:"ko"}),{...defaults,paneLocation:"workspace",language:"ko"});
});

test("openSurface places panes in explorer by default, reveals hidden explorer, and honors workspace setting",()=>{
  const makeLayout = (panes: PluginWorkspaceLayoutState["panes"], openedPaneId: string | null) => {
    const calls: { target: PluginPanelTarget; options?: PluginOpenTabOptions }[] = [];
    let explorerShown = 0;
    const layout = {
      workspaceId: "w1",
      open(target: PluginPanelTarget, options?: PluginOpenTabOptions) {
        calls.push({ target, options });
        return { tabId: "t1", paneId: openedPaneId };
      },
      get: () => ({ tabs: [], panes, focusedPaneId: "main", focusedTabId: "chat", explorer: { visible: false } }),
      explorer: { show() { explorerShown++; }, hide() {}, toggle() {} },
    } as unknown as PluginWorkspaceLayout;
    return { layout, calls, get explorerShown() { return explorerShown; } };
  };

  // Default explorer placement reveals a hidden Explorer
  const hidden = makeLayout([{ id: "main", kind: "main", tabIds: ["chat"], activeTabId: "chat" }], "exp");
  openSurface(hidden.layout, "a", "plan");
  assert.deepEqual(hidden.calls[0]?.options?.placement, { type: "explorer" });
  assert.equal(hidden.explorerShown, 1);

  // If the user dragged the tab into a main pane, reusing it does not pop open Explorer
  const movedToMain = makeLayout([{ id: "main", kind: "main", tabIds: ["chat", "t1"], activeTabId: "t1" }], "main");
  openSurface(movedToMain.layout, "a", "plan", "explorer");
  assert.deepEqual(movedToMain.calls[0]?.options?.placement, { type: "explorer" });
  assert.equal(movedToMain.explorerShown, 0);

  // Workspace setting uses split beside placement and does not touch Explorer
  const beside = makeLayout([{ id: "main", kind: "main", tabIds: ["chat"], activeTabId: "chat" }], "side");
  openSurface(beside.layout, "a", "plan", "workspace");
  assert.deepEqual(beside.calls[0]?.options?.placement, { type: "beside" });
  assert.equal(beside.explorerShown, 0);
});
