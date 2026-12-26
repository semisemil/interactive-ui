import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {readFileSync} from "node:fs";
import test from "node:test";
import {compileProgram, createProgram} from "../shared/engine.ts";
import {hydrateAnswer, type AnswerNode} from "../shared/answer.ts";
import {AnswerHistory} from "../shared/answer-history.ts";

function restored(source:string) {
  const plan=compileProgram(createProgram(source)).plan;
  return new AnswerHistory(hydrateAnswer(JSON.parse(JSON.stringify(plan))));
}

function nodes(node:AnswerNode):AnswerNode[] {
  return [node,...node.children.flatMap(child=>typeof child==="string"?[]:nodes(child))];
}

test("the first unedited lens renders every layer at alignment and separates after movement",()=>{
  const history=restored(readFileSync(new URL("./fixtures/first-lens.answer",import.meta.url),"utf8"));
  const drag=nodes(history.view).find(node=>node.props.label==="나를 끌어보세요")?.props.onDrag;
  if(typeof drag!=="function")assert.fail("Missing lens drag");
  history.update(drag(180,180));
  const ring=nodes(history.view).filter(node=>node.tag==="circle" && node.props.fill==="#e5fcff");
  assert.equal(ring.length,160);
  for(const {props} of ring) {
    const radius=Math.hypot(Number(props.cx)-180,Number(props.cy)-180);
    assert.ok(Math.abs(radius-Math.sqrt(80**2+3.5**2))<1e-6);
  }
  assert.deepEqual(nodes(history.view).filter(n=>n.tag==="metric").map(n=>n.props.value),["고리","∞"]);
  history.update(drag(240,180));
  // Point-source magnification for a 60-unit offset and Einstein radius 80.
  assert.deepEqual(nodes(history.view).filter(n=>n.tag==="metric").map(n=>n.props.value),["2개","1.60배"]);
});

test("a built-in as an array callback ignores the map index and source array",()=>{
  const answer=restored(`<text>{[4,9].map(Math.sqrt).join(",")}</text>`);
  assert.deepEqual(answer.view.children,["2,3"]);
});

test("a state initializer can call a function declaration later in the answer",()=>{
  const answer=restored(`
    const state={n:double(7)};
    function double(x){return x*2;}
    <text>{state.n}</text>`);
  assert.deepEqual(answer.view.children,["14"]);
});

test("ordinary JS computes a grouped ranking with loops and local collections after serialization",()=>{
  const history=restored(`
    const batches={east:["a","a","b"],west:["c","b","b"]};
    const rank=groups=>{
      const votes=new Map();
      for(const [region,entries] of Object.entries(groups)){
        for(const id of new Set(entries))votes.set(id,(votes.get(id)??0)+1);
      }
      const rows=Array.from(votes,([id,count])=>({id,count}));
      rows.sort((a,b)=>b.count-a.count);
      return rows.flatMap(row=>[row.id,row.count]).join("/");
    };
    <text>{rank(batches)}</text>`);
  assert.deepEqual(history.view.children,["b/2/a/1/c/1"]);
});

test("callbacks, ticks and rewind use the same JS semantics and isolate each answer",()=>{
  const source=`
    const state={values:[12,3,5]};
    const autoplay=false;
    const tick=dt=>{
      const list=state.values.slice();
      list.push(list.at(-1)+Math.round(dt*30));
      return {values:list};
    };
    <box><button onClick={()=>{
      const sorted=state.values.toSorted((a,b)=>a-b);
      return {values:sorted.concat(Array(2).fill(sorted[0]))};
    }}>Rank</button><text>{state.values.join(",")}</text></box>`;
  const history=restored(source), other=restored(source);
  const values=(h:AnswerHistory)=>nodes(h.view).find(node=>node.tag==="text")?.children[0];
  const click=nodes(history.view).find(node=>node.tag==="button")?.props.onClick;
  if(typeof click!=="function")assert.fail("Missing sort");
  history.update(click());
  assert.equal(values(history),"3,5,12,3,3");
  history.advance();
  assert.equal(values(history),"3,5,12,3,3,4");
  history.seek(0);
  assert.equal(values(history),"12,3,5");
  history.advance();
  assert.equal(values(history),"3,5,12,3,3");
  assert.equal(values(other),"12,3,5");
});

test("excessive work and excessive output leave the last good frame usable",()=>{
  const history=restored(`
    const state={n:2};
    const sum=n=>{
      let s=0;
      for(let i=0;i<n;i++)s+=i;
      return s;
    };
    <text>{state.n<0?"x".repeat(1000000):sum(state.n)}</text>`);
  assert.deepEqual(history.view.children,["1"]);
  for(const n of [100000000,-1]){
    assert.throws(()=>history.update({n}));
    assert.equal(history.position,0);
    assert.deepEqual(history.view.children,["1"]);
  }
  history.update({n:5});
  assert.deepEqual(history.view.children,["10"]);
});

test("closing a train link recalculates the cheapest itinerary, including transfer stations",()=>{
  const history=restored(`
    const state={closed:false};
    const edges=[["A","B",5],["A","C",2],["C","B",1],["B","D",2],["C","D",7]];
    const route=()=>{
      const best=new Map([["A",{time:0,path:["A"]}]]);
      const queue=["A"];
      while(queue.length){
        const here=queue.shift();
        const current=best.get(here);
        for(const [from,to,cost] of edges){
          if(from!==here || (state.closed && from==="B" && to==="D")) continue;
          const time=current.time+cost;
          if(time >= (best.get(to)?.time ?? 999)) continue;
          best.set(to,{time,path:[...current.path,to]});
          queue.push(to);
        }
      }
      return best.get("D");
    };
    const trip=route();
    <box><text>{trip.path.join("-")+" "+trip.time+" min"}</text>
    <button onClick={()=>({closed:!state.closed})}>Toggle B-D</button></box>`);
  for(const expected of ["A-C-B-D 5 min","A-C-D 9 min","A-C-B-D 5 min"]){
    const tree=nodes(history.view);
    assert.deepEqual(tree.find(node=>node.tag==="text")?.children,[expected]);
    const toggle=tree.find(node=>node.tag==="button")?.props.onClick;
    if(typeof toggle!=="function")assert.fail("Missing reroute action");
    history.update(toggle());
  }
});

test("replaying a snapshot cannot depend on an unseeded random generator",()=>{
  const source="<text>{Math.random()}</text>";
  let first;
  try{first=restored(source);}
  catch(error){
    // Both rejecting randomness and exposing deterministic seeded values preserve replay.
    assert.ok(error instanceof Error);
    return;
  }
  const expected=first.view.children;
  for(let i=0;i<3;i++)assert.deepEqual(restored(source).view.children,expected);
});

test("guest builtins cannot retain hidden state between independent evaluations",()=>{
  const read="<text>{Math.lastAnswerNote ?? 'empty'}</text>";
  const before=restored(read);
  assert.deepEqual(before.view.children,["empty"]);
  try{
    restored(`const mark=()=>{Math.lastAnswerNote="other-answer";return 1;};<text>{mark()}</text>`);
  }catch(error){
    // Frozen intrinsics are also valid.
    assert.ok(error instanceof Error);
  }
  assert.deepEqual(restored(read).view.children,["empty"]);
  assert.equal(Object.hasOwn(Math,"lastAnswerNote"),false);
});

test("runaway loops and intermediate allocations are stopped in-engine; a new edit still succeeds",()=>{
  // The outer deadline guards the test runner. Killing the process is never a passing result.
  const source=`
    const state={mode:"normal",n:4};
    const compute=()=>{
      if(state.mode==="loop"){while(true){}}
      if(state.mode==="memory"){
        const values=Array(16000000).fill(state.n);
        return values[0];
      }
      return state.n*2;
    };
    <text>{compute()}</text>`;
  const script=`
    import assert from "node:assert/strict";
    import {compileAnswer} from "${new URL("../shared/answer.ts",import.meta.url)}";
    import {AnswerHistory} from "${new URL("../shared/answer-history.ts",import.meta.url)}";
    const history=new AnswerHistory(compileAnswer(${JSON.stringify(source)}));
    assert.deepEqual(history.view.children,["8"]);
    for(const mode of ["loop","memory"]){
      assert.throws(()=>history.update({mode}));
      assert.equal(history.current.state.mode,"normal");
      assert.equal(history.current.state.n*2,Number(history.view.children[0]));
      const n=history.current.state.n+1;
      history.update({n});
      assert.deepEqual(history.view.children,[String(n*2)]);
    }
    console.log("recovered");`;
  const result=spawnSync(process.execPath,["--experimental-transform-types","--input-type=module","-e",script],{
    encoding:"utf8",timeout:15000,windowsHide:true
  });
  assert.ifError(result.error);
  assert.equal(result.status,0,result.stderr);
  assert.match(result.stdout,/recovered/);
});
