import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
import {applyProgram,project} from "../../plugin/shared/engine.ts";
import {inlineMessages} from "../../plugin/shared/inline.ts";

const {runs}=JSON.parse(readFileSync(new URL("live-results.json",import.meta.url)));
const pairs=[];
for(const r of runs.filter(r=>r.variant==="current"&&r.validMs)){
  for(const {source} of inlineMessages(r.turns.at(-1).text)){
    const compact=source.trim().replace(/"(?:[^"\\]|\\.)*"|\s+/g,(s,i)=>{
      if(s.startsWith('"'))return s;
      return s.includes("\n")&&/^\$?\w+\s*=/.test(source.trim().slice(i+s.length))?"\n":"";
    }).replace(/^\$(\w+)=.*\n/gm,(line,key)=>source.split("$"+key).length===2?"":line);
    const candidate=r.id===8?compact.replaceAll(",false]","]"):compact;
    for(const mode of [undefined,"probe"]){
      const render=s=>project(applyProgram(undefined,s,mode)).components;
      assert.deepEqual(render(candidate),render(source));
    }
    pairs.push({id:r.id,source,candidate});
  }
}
console.log(JSON.stringify(pairs));
