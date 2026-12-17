let sequence = 0;
export function operationId() {
  return "ui-" + Date.now() + "-" + (++sequence) + "-" + Math.random().toString(36).slice(2);
}
export function errorText(error: unknown) {
  const text = error instanceof Error ? error.message : String(error);
  if (/revision conflict|expectedRevision/i.test(text)) return "The content changed. Check the latest values before retrying.";
  return text.replace(/^Request failed:\s*/i, "").replace(/\s+requestType=plugin\.rpc\..*$/s, "");
}
