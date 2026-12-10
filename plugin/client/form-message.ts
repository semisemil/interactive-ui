import type { PluginComposer } from "@getpaseo/plugin/client";

// Append rather than insertText: a selected range must never replace an existing draft.
export async function appendFormMessage(composer: Pick<PluginComposer, "prompt" | "setPrompt" | "focus">, message: string): Promise<string | undefined> {
  const prompt = composer.prompt + (composer.prompt ? "\n\n" : "") + message;
  composer.setPrompt(prompt);
  try { await composer.focus({ selection: { start: prompt.length, end: prompt.length } }); }
  catch { return "Answers added to the message input. Open the chat to review and send them."; }
}
