import type { PluginWorkspaceLayout, PluginWorkspaceLayoutState } from "@getpaseo/plugin/client";
import type { PaneLocation } from "./theme";

export const surfacePanelId = "surface";
export const qualifiedSurfacePanelId = "interactive-ui/surface";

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
