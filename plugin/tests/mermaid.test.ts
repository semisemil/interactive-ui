import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import {renderDiagram} from "../server/diagram-renderer.ts";
import {diagramRenderInput,diagramSvgSchema} from "../shared/diagram.ts";
import {compileProgram,createProgram} from "../shared/engine.ts";

const examples:Record<string,string>=JSON.parse(readFileSync(new URL("./e2e/mermaid.json",import.meta.url),"utf8"));
const options={width:360,colors:{surface0:"#ffffff",surface1:"#eeeeee",surface2:"#dddddd",foreground:"#111111",foregroundMuted:"#222222",border:"#444444",accent:"#2255cc"}};
const render=(mermaid:string)=>renderDiagram(diagramRenderInput.parse({...options,mermaid}));

for(const [type,source] of Object.entries(examples)){
  test("Answer renders Mermaid "+type,async()=>{
    const program=compileProgram(createProgram('<diagram mermaid={'+JSON.stringify(source)+'}/>'));
    const node=program.render(program.initial,0);
    assert.equal(node.props.mermaid,source);
    const result=await render(node.props.mermaid);
    assert.ok("svg" in result,JSON.stringify("error" in result?result.error:null));
    const {svg}=diagramSvgSchema.parse(result);
    assert.match(svg,new RegExp('class="pele pele-'+type+'"'));
    const labels=svg.replace(/<[^>]+>/g,"");
    if(type!=="sequence"){
      assert.match(labels,type==="info"?/Pele/:/Alpha/);
      if(source.includes("Beta"))assert.match(labels,/Beta/);
      return;
    }
    assert.match(labels,/주문.*재시도.*승인.*거절/s);
    assert.match(labels,/반복/);
    assert.match(labels,/성공/);
    assert.match(labels,/실패/);
    assert.match(svg,/pele-frame-loop/);
    assert.match(svg,/pele-frame-alt/);
    const messages=svg.match(/<g class="pele-edge pele-message"[^]*?<\/g>/g)??[];
    assert.equal(messages.length,4);
    assert.match(messages[1],/<path d="[^"]*V/,"self-call must return to the same lifeline");
    for(const reply of messages.slice(2)){
      assert.match(reply,/stroke-dasharray/);
      assert.match(reply,/pele-marker/);
    }
  });
}

test("invalid local input leaves the adjacent Answer content intact",()=>{
  for(const props of ["",'mermaid=""','mermaid="  "','mermaid={42}',...['nodes={[]}','edges={[]}','focus={{source:"a"}}'].map(field=>'mermaid="info" '+field)]){
    const program=compileProgram(createProgram('<box><diagram '+props+'/><text>Keep</text></box>'));
    const [diagram,other]=program.render(program.initial,0).children;
    assert.ok(typeof diagram!=="string"&&typeof other!=="string");
    assert.equal(diagram.props.diagramError,"invalid-input",props);
    assert.deepEqual(other.children,["Keep"]);
  }
});

test("graph rendering still accepts parallel edges with checkbox references",async()=>{
  const graph=diagramRenderInput.parse({...options,nodes:[{id:"a",text:"A"},{id:"b",text:"B"}],
    edges:[{from:"a",to:"b",open:{$:"enabled"}},{from:"a",to:"b",open:false}]});
  assert.ok("nodes" in graph);
  const result=await renderDiagram(graph);
  assert.ok("svg" in result);
  const {svg}=result;
  assert.match(svg,/data-id="e0"/);
  assert.match(svg,/data-id="e1"/);
});

test("the RPC rejects mixed inputs and enforces the source length boundary",()=>{
  const graph={nodes:[{id:"a",text:"Start"}],edges:[]};
  assert.ok(diagramRenderInput.safeParse({...options,...graph}).success);
  assert.ok(diagramRenderInput.safeParse({...options,mermaid:"info".padEnd(10000)}).success);
  for(const invalid of [{...graph,mermaid:"info"},{mermaid:"info",focus:{}},{mermaid:" "},{mermaid:"info".padEnd(10001)},{}]){
    assert.equal(diagramRenderInput.safeParse({...options,...invalid}).success,false);
  }
});

test("parser errors report safe codes and positive locations only",async()=>{
  assert.deepEqual(await render("sequenceDiagram\n A->>"),{error:{code:"syntax",line:2,column:6}});
  assert.deepEqual(await render("unknown-kind"),{error:{code:"unsupported-diagram"}});
  assert.deepEqual(await render("flowchart LR\n"+"A-->B\n".repeat(81)),{error:{code:"limit"}});
  const participants=Array.from({length:33},(_,i)=>"participant User"+i).join("\n");
  const result=await render("sequenceDiagram\n"+participants);
  assert.ok("svg" in result&&result.svg.includes("User32"));
});

test("related objects use the IDs of the rendered shapes, not internal model identifiers",async()=>{
  for(const type of ["agentflow","class","er","state","sankey"]){
    const result=await render(examples[type]);
    assert.ok("svg" in result,type);
    assert.equal(result.links.length,1,type);
    assert.equal(result.links[0].from,"Alpha",type);
    assert.equal(result.links[0].to,"Beta",type);
    assert.ok(result.svg.replaceAll("&gt;",">").includes('data-id="'+result.links[0].id+'"'),type);
  }
});

test("only visible sequence arrows consume message detail positions",async()=>{
  const result=await render("sequenceDiagram\nA->>B: start\nNote over A,B: waiting\nNote right of B: processing\nB-->>A: done");
  assert.ok("svg" in result);
  const arrows=Array.from(result.svg.matchAll(/class="pele-edge pele-message" data-id="([^"]+)"/g),m=>m[1]);
  assert.equal(arrows.length,2);
  assert.deepEqual(result.links.map(link=>link.id),arrows);
});

test("sequence participant names and message text are not image directives",async()=>{
  const result=await render("sequenceDiagram\n Client->>Image: Get\n Image-->>Client: image: PNG");
  assert.ok("svg" in result);
  assert.match(result.svg,/>Image</);
  assert.match(result.svg,/>image: PNG</);
});

test("source directives and click actions cannot override rendering policy",async()=>{
  for(const source of ['flowchart LR\n A@{img: "https://example.invalid/image.png"}','%%{init: {"maxEdges": 900}}%%\nflowchart LR\n A-->B','flowchart LR\n A-->B\n click A "https://example.invalid/"']){
    const result=await render(source);
    assert.ok("error" in result);
    assert.equal(result.error.code,"unsafe");
  }
});
