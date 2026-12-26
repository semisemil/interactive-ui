export const experienceGallery = [
  {id:"step",title:"Interactive explanation",description:"Move through cache states and follow the highlighted values",source:`const state={i:0};
const items=[["Request","Look for the key in the cache."],["Miss","Fetch the value from the origin."],["Store","Save the result for the next lookup."]];
<box title="Cache lookup">
  <steps items={items} current={state.i} onChange={i=>({i})}/>
  <box row><metric title="Cached" value={state.i===2?"Yes":"No"}/><metric title="Origin requests" value={state.i===0?0:1}/></box>
</box>`},
  {id:"compare",title:"Compare options",description:"Choose a baseline, hide matching rows and inspect numeric differences",source:`const state={base:"Standard",diff:false};
const rows=[["Standard",5,3,"Door"],["Express",12,1,"Door"],["Pickup",0,1,"Store"]];
const base=rows.find(r=>r[0]===state.base);
<box>
  <input type="select" label="Baseline" options={rows.map(r=>r[0])} value={state.base} onChange={base=>({base})}/>
  <input type="checkbox" label="Differences only" value={state.diff} onChange={diff=>({diff})}/>
  <table title="Delivery options" columns={["Option","USD","Δ USD","Days","Δ days","Handoff"]} rows={rows.filter(r=>!state.diff||r[0]!==state.base).map(r=>[r[0],r[1],r[1]-base[1],r[2],r[2]-base[2],r[3]])}/>
  {!state.diff?<text>Tracking is available for all options.</text>:null}
</box>`},
  {id:"exploration",title:"Inline exploration",description:"Expand the detail you need without a new model response",source:`<box title="Cache concepts">
  <details title="Hit — The value is available locally">
    <text>A hit returns the stored value without calling the origin.</text>
  </details>
  <details title="Miss — The key is not available">
    <text>A miss fetches from the origin. The result can be stored for later.</text>
  </details>
</box>`},
  {id:"knowledge-check",title:"Knowledge check",description:"Use a hint, check an answer and retry with targeted feedback",source:`const state={answer:"",checked:false,hint:false};
<box title="Which request avoids an origin call?">
  {state.checked?<text>{state.answer==="Cache hit"?"Correct. A hit reuses the stored value.":"A miss still needs a fetch from the origin."}</text>:<input type="select" label="Answer" options={["Cache hit","Cache miss"]} value={state.answer} onChange={answer=>({answer})}/>}
  {state.hint?<text>Think about where the requested value already exists.</text>:null}
  <button onClick={()=>({hint:!state.hint})}>Hint</button>
  {state.checked?<button onClick={()=>({answer:"",checked:false,hint:false})}>Retry</button>:state.answer?<button onClick={()=>({checked:true})}>Check answer</button>:<text>Choose an answer.</text>}
</box>`},
  {id:"rich-text",title:"Inline formatting",description:"Use emphasis, code and strikethrough in text and cells",source:`<box title="Release checklist">
  <text>Read the <em>updated</em> notes and <strong>check changes</strong>.</text>
  <table title="Migration" columns={["**Before**","**After**"]} rows={[["~~legacy~~","\`current\`"]]}/>
</box>`},
] as const;
