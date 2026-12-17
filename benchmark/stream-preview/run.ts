import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { performance } from "node:perf_hooks";
import { act, createElement as h } from "../../plugin/node_modules/react/index.js";
import { projectInline } from "../../plugin/server/inline.ts";
import { colors, loadClient, renderer } from "../../plugin/tests/render-client.ts";

// Fixed transport delays model chunk and projection latency, not production timing.
const pause = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
const source = '$name="Draft"\nroot=Card("Release",[TextInput("Name",$name),Text("Review the release")])';
const chunks = ["```openui-lang\n", '$name="Draft"\n', source.slice(source.indexOf("root="), -5), source.slice(-5) + "\n", "\n", "```", "\nReady."];
const runs: unknown[] = [];
(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
for (let run = 0; run < 7; run++) {
  let requests = 0, text = "", firstSurfaceMs: number | undefined, firstSurfaceChunk: number | undefined;
  const commits: string[] = [];
  const host = {
    defineTranslations: () => ({}), useTranslation: () => ({locale:"en"}),
    useSettings: () => ({status:"ready",values:{language:"en",theme:"fieldwork",formDestination:"composer"}}),
    useAgent: () => ({protocol:"openui"}), usePaseo: () => ({}), useWorkspaceLayout: () => ({}),
    useRpc: ({name}: {name:string}) => name === "inline.project" ? async (input: Parameters<typeof projectInline>[0]) => {
      requests++; await pause(8); return projectInline(input);
    } : undefined,
  };
  const native = {View:"View",Text:"Text",TextInput:"TextInput",ScrollView:"ScrollView",Pressable:"Pressable",
    Platform:{OS:"web"},useWindowDimensions:()=>({width:1200,height:900})};
  const {ProtocolTimeline} = loadClient(host,native,()=>{},commits)("./client/protocol-timeline");
  const timestamp = new Date();
  const render = () => h(ProtocolTimeline,{agentId:"a",host:{id:"h"},timestamp,theme:{colors},item:{data:{text,phase:"streaming"}}});
  let tree: any;
  await act(async()=>{tree=renderer.create(render());});
  const start = performance.now();
  for (const [i,chunk] of chunks.entries()) {
    await pause(20);
    text += chunk;
    await act(async()=>{tree.update(render());});
    await act(async()=>{await pause(12);});
    if (commits.length && firstSurfaceMs === undefined) { firstSurfaceMs=performance.now()-start; firstSurfaceChunk=i+1; }
  }
  assert.equal(tree.root.findByType("TextInput").props.value,"Draft");
  assert.ok(firstSurfaceMs !== undefined);
  runs.push({run:run+1,firstSurfaceMs,firstSurfaceChunk,requests,surfaceCommits:commits.length});
  await act(async()=>tree.unmount());
}
const result = {conditions:{runs:7,chunkDelayMs:20,rpcDelayMs:8,settleMs:12,chunks:chunks.length,source},runs};
writeFileSync(new URL(process.argv[2] ?? "./current.json", import.meta.url),JSON.stringify(result,null,2)+"\n");
console.log(JSON.stringify(result));
