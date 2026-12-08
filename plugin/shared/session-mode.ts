export const modeKey="interactive-ui.mode";
export const inlineMode="inline";

export function isInlineOnly(labels:Readonly<Record<string,string>>,metadata:Readonly<Record<string,unknown>>) {
  return (labels[modeKey]??metadata[modeKey])===inlineMode;
}
