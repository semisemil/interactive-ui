import type { PluginAgentSnapshot } from "@getpaseo/plugin";
import { compactAuthoringReminder } from "../shared/authoring.ts";
import { catalogKey, catalogVersion } from "../shared/authoring-source.ts";
import { isInlineOnly, sessionProactive } from "../shared/session-mode.ts";

export function buildSlashIuiMessage(
  agent: Pick<PluginAgentSnapshot, "labels" | "metadata">,
  rawArgs: string,
): string | null {
  if (agent.labels["interactive-ui.enabled"] === "false") return null;
  const trimmed = rawArgs.trim();
  const body = trimmed
    ? `Reply using a closed \`\`\`answer interactive UI block for this request:\n${trimmed}`
    : "Present your last reply (or our current topic) as a concise interactive UI using a closed ```answer block. Open with one short summary sentence and do not repeat the UI content in prose.";
  const hasCurrentCatalog = agent.metadata[catalogKey] === catalogVersion &&
    sessionProactive(agent.labels, agent.metadata, "max") !== "conservative";
  if (hasCurrentCatalog) return body;
  const inline = isInlineOnly(agent.labels, agent.metadata);
  return `${body}\n\n${compactAuthoringReminder(inline)}`;
}
