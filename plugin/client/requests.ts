let sequence = 0;

// Join identical pure render requests only until they settle. Every caller
// owns its history, presentation and retry policy.
export function shareRender<T>(pending:Map<string,Promise<T>>,key:string,load:()=>Promise<T>) {
  const existing=pending.get(key);
  if(existing)return existing;
  const request=load().finally(()=>pending.delete(key));
  pending.set(key,request);
  return request;
}

export function operationId() {
  return "ui-" + Date.now() + "-" + (++sequence) + "-" + Math.random().toString(36).slice(2);
}
export function errorText(error: unknown) {
  const text = error instanceof Error ? error.message : String(error);
  if (/revision conflict|expectedRevision/i.test(text)) return "The content changed. Check the latest values before retrying.";
  return text.replace(/^Request failed:\s*/i, "").replace(/\s+requestType=plugin\.rpc\..*$/s, "");
}
