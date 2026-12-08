import type { PluginWorkspaceLayoutState } from "@getpaseo/plugin/client";

export function canAutoOpen(state: PluginWorkspaceLayoutState, agentId: string): boolean {
  const focused = state.tabs.find(tab => tab.id === state.focusedTabId);
  if (!focused) return false;
  if (focused.panelId === "paseo/agent") return focused.params.agentId === agentId;
  if (focused.panelId !== "generative-a2ui/surface" && focused.panelId !== "generative-a2ui/surfaces") return false;
  if (focused.params.agentId !== agentId) return false;
  // Opening a work pane moves focus off the chat. Its visible composer can still
  // receive subsequent requests for the same agent, without interrupting another agent.
  return state.panes.some(pane => state.tabs.some(tab => tab.id === pane.activeTabId &&
    tab.panelId === "paseo/agent" && tab.params.agentId === agentId));
}
