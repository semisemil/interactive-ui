import type { PluginWorkspaceLayout, PluginWorkspaceLayoutState } from "@getpaseo/plugin/client";
import type { PaneLocation } from "./theme";

export const surfacePanelId = "surface";
export const qualifiedSurfacePanelId = "interactive-ui/surface";

// Paseo keeps one layout handle per workspace on this client. A composer can
// remount while its device settings write or a copy's watch event is in flight.
type Delivery = {handled:number;earlyCopies:Set<string>};
const deliveries=new WeakMap<PluginWorkspaceLayout,Map<string,Delivery>>();

export function paneDelivery(layout:PluginWorkspaceLayout,agentId:string) {
  let workspace=deliveries.get(layout);
  if(!workspace)deliveries.set(layout,workspace=new Map());
  let delivery=workspace.get(agentId);
  if(!delivery)workspace.set(agentId,delivery={handled:0,earlyCopies:new Set()});
  return delivery;
}

function tabSurfaceId(tab:PluginWorkspaceLayoutState["tabs"][number],agentId:string) {
  if(tab.panelId===qualifiedSurfacePanelId && tab.params.agentId===agentId && typeof tab.params.surfaceId==="string")
    return tab.params.surfaceId;
}

export function existingSurface(layout: PluginWorkspaceLayout, agentId: string, surfaceId: string) {
  return layout.get().tabs.find(tab => tabSurfaceId(tab,agentId)===surfaceId);
}

export function closeDeleted(layout: PluginWorkspaceLayout, agentId: string, deleted: string[]) {
  if (!deleted.length) return;
  const ids = new Set(deleted);
  const delivery=deliveries.get(layout)?.get(agentId);
  if(delivery)for(const id of ids)delivery.earlyCopies.delete(id);
  for (const tab of layout.get().tabs) {
    const id=tabSurfaceId(tab,agentId);
    if (id && ids.has(id)) layout.close(tab.id);
  }
}

export function canAutoOpen(state: PluginWorkspaceLayoutState, agentId: string): boolean {
  const focused = state.tabs.find(tab => tab.id === state.focusedTabId);
  if (!focused) return false;
  if (focused.panelId === "paseo/agent") return focused.params.agentId === agentId;
  if (focused.panelId !== qualifiedSurfacePanelId) return false;
  if (focused.params.agentId !== agentId) return false;
  // Opening a work pane moves focus off the chat. Its visible composer can still
  // receive subsequent requests for the same agent, without interrupting another agent.
  return state.panes.some(pane => state.tabs.some(tab => tab.id === pane.activeTabId &&
    tab.panelId === "paseo/agent" && tab.params.agentId === agentId));
}

export function openSurface(layout: PluginWorkspaceLayout, agentId: string, surfaceId: string, location: PaneLocation = "explorer") {
  const placement = location === "explorer" ? { type: "explorer" as const } : { type: "beside" as const };
  const opened = layout.open({ panelId: surfacePanelId, params: { agentId, surfaceId } }, { placement });
  if (location === "explorer") {
    const inMain = opened.paneId !== null && layout.get().panes.some(pane => pane.id === opened.paneId && pane.kind === "main");
    if (!inMain) layout.explorer?.show();
  }
  return opened;
}

export type SaveCopy = (open:(id:string,created:boolean)=>void)=>Promise<boolean>|undefined;

export async function openCopy(layout:PluginWorkspaceLayout,agentId:string,location:PaneLocation,save:SaveCopy) {
  // A live open can beat the copy reply. Even if the user closes the tab
  // before the reply arrives, that reply must not undo their close.
  const opened=new Set<string>();
  const focus=layout.get().focusedTabId;
  const stop=layout.subscribe(()=>{
    for(const tab of layout.get().tabs){
      const id=tabSurfaceId(tab,agentId);
      if(id)opened.add(id);
    }
  });
  try {
    await save((id,created)=>{
      if(created && (opened.has(id) || existingSurface(layout,agentId,id)))return;
      const state=layout.get();
      if(state.focusedTabId!==focus && !canAutoOpen(state,agentId))return;
      openSurface(layout,agentId,id,location);
      if(created)paneDelivery(layout,agentId).earlyCopies.add(id);
    });
  } finally { stop(); }
}
