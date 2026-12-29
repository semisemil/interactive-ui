// Content defines the meaning of events (e.g. page-relative point indices).
// Moving the cursor within that content does not invalidate pending clicks.
export function frameChannel(post:(message:object)=>void) {
  let revision=0;
  let html:string, content:object, selection:object|undefined;
  return {
    update(document:string,next:object,cursor?:object) {
      const changed=content!==next || html!==document;
      // Projections recreate JSON-only cursor arrays even on unrelated input.
      // Keep content identity as the revision boundary for pending events.
      if(!changed && (selection===cursor || JSON.stringify(selection)===JSON.stringify(cursor)))return;
      html=document;
      content=next;
      selection=cursor;
      if(changed)revision++;
      post(changed ? {revision,content,selection} : {revision,selection});
    },
    receive(message:unknown,handle?:(value:unknown)=>void) {
      if(!revision)return;
      if(message==="ready")post({revision,content,selection});
      else if(message && typeof message==="object" && "revision" in message &&
        message.revision===revision && "value" in message)handle?.(message.value);
    }
  };
}

// Only fixed renderer code is interpolated. All data arrives via postMessage.
export function frameScript(renderer:string) {
  return `(()=>{
let revision=0;
function send(value){parent.postMessage({revision,value},'*')}
${renderer}
addEventListener('message',event=>{
  // Standalone native WebViews may deliver synthetic events without a source.
  if(event.source!==parent && !(parent===window && event.source===null))return;
  const data=event.data;
  if(!Number.isSafeInteger(data?.revision)||data.revision<revision)return;
  if(data.revision!==revision && !data.content)return;
  revision=data.revision;
  update(data.content,data.selection);
});
parent.postMessage('ready','*');
})();`;
}
