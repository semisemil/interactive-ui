import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
import {applyProgram,project} from "../../plugin/shared/engine.ts";

const samples=JSON.parse(readFileSync(new URL("probe.json",import.meta.url),"utf8"));
for(const [variant,answers] of Object.entries(samples)){
  for(const [index,source] of answers.entries()){
    if(source==="PLAIN")continue;
    const open=project(applyProgram(undefined,source)).components;
    const alternate=project(applyProgram(undefined,source,"case")).components;
    assert.deepEqual(open,alternate);
    console.log(variant,index+1,open.map(item=>item.type).join(","));
  }
}
