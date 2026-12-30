import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {readFileSync} from "node:fs";
import test from "node:test";
import {compileProgram, createProgram} from "../shared/engine.ts";
import {hydrateAnswer, type AnswerNode} from "../shared/answer.ts";
import {AnswerHistory} from "../shared/answer-history.ts";

import {displayValue,sourceValue,sliderText} from "../shared/number-format.ts";

test("numeric display removes arithmetic tails without changing state or authored strings",()=>{
  const h=restored(`const state={x:6.0000000001};
    <box><text>{state.x}:{0.1+0.2}:{state.x===6?"rounded":"exact"}</text>
    <metric title="Raw" value={state.x}/></box>`);
  const [text,metric]=h.view.children as AnswerNode[];
  assert.equal(text.props.text,"6:0.3:exact");
  assert.equal(metric.props.value,6.0000000001);
  assert.equal(displayValue(metric.props.value),"6");
  assert.equal(sourceValue(metric.props.value),"6.0000000001");
  assert.equal(sliderText(6.0000000001,1e-10),"6.0000000001");
  assert.equal(sliderText(6.0000000001,0.1),"6");
  assert.equal(sliderText(0.1+0.2,0.1),"0.3");
  assert.equal(sourceValue(12345.0000000001),"12,345.0000000001");
  assert.equal(displayValue(-6.0000000001),"-6");
  assert.equal(displayValue(0.1+0.2),"0.3");
  assert.equal(displayValue(0.0000000001),"1e-10");
  assert.equal(displayValue(12345.123456789),"12,345.123456789");
  assert.equal(displayValue("6.0000000001"),"6.0000000001");
});

function restored(source:string) {
  const plan=compileProgram(createProgram(source)).plan;
  return new AnswerHistory(hydrateAnswer(JSON.parse(JSON.stringify(plan))));
}

function nodes(node:AnswerNode):AnswerNode[] {
  return [node,...node.children.flatMap(child=>typeof child==="string"?[]:nodes(child))];
}

test("grouped-bar renders the same series as bar without stacking or dropping sibling metrics",()=>{
  const source=(kind:string)=>`<box>
    <plot kind="${kind}" labels={["복합 추론","시간적 추론"]} series={[["전체 대화 제공",[25.02,18.41]],["MemGPT",[26.65,25.52]],["A-MEM",[27.02,45.85]]]} unit="F1"/>
    <metric title="토큰 감소" value="85.1%" tone="good"/>
  </box>`;
  const [plot,metric]=restored(source("grouped-bar")).view.children as AnswerNode[];
  assert.equal(plot.props.kind,"bar");
  assert.deepEqual(plot.props,(restored(source("bar")).view.children[0] as AnswerNode).props);
  assert.equal(metric.props.value,"85.1%");
  assert.equal((restored(source("stacked")).view.children[0] as AnswerNode).props.kind,"stacked");
  assert.throws(()=>restored(source("unknown")),/kind/);
});

test("direct bindings, closures and overwritten handlers preserve their distinct writes",()=>{
  const h=restored(`
    const state={n:1,count:0};
    <box>
      <slider value={state.n} onChange={value=>({n:value})}/>
      <slider value={state.n} onChange={value=>({n:value+state.n})}/>
      <slider value={state.n} onChange={n=>({n,count:state.count+1})}/>
      <slider value={state.n} onChange={n=>({n})} {...{onChange:n=>({n:n*2})}}/>
    </box>`);
  function change(i:number){
    const handler=nodes(h.view).filter(n=>n.tag==="slider")[i].props.onChange;
    if(typeof handler!=="function")assert.fail("Missing slider handler");
    h.update(handler(4));
  }
  change(0);assert.deepEqual(h.current.state,{n:4,count:0});
  change(1);assert.deepEqual(h.current.state,{n:8,count:0});
  change(2);assert.deepEqual(h.current.state,{n:4,count:1});
  change(3);assert.deepEqual(h.current.state,{n:8,count:1});
});

test("direct table writes detach rows and leave computed or multi-field callbacks intact",()=>{
  const h=restored(`const state={rows:[["a","Task",false]],count:0};
    <box>
      <table columns={["Name","Done"]} fields="done" rows={state.rows} onChange={next=>({rows:next})}/>
      <table columns={["Name","Done"]} fields="done" rows={state.rows} onChange={rows=>({rows,count:state.count+1})}/>
      <table columns={["Name","Done"]} fields="done" rows={state.rows} onChange={rows=>({rows:rows.slice(1)})}/>
    </box>`);
  function edit(index:number){
    const handler=nodes(h.view).filter(node=>node.tag==="table")[index].props.onChange;
    if(typeof handler!=="function")assert.fail("Missing table handler");
    const rows=[["a","Task",true]];
    const patch=handler(rows);
    rows[0][1]="Changed after edit";
    h.update(patch);
  }
  edit(0);
  assert.deepEqual(h.current.state,{rows:[["a","Task",true]],count:0});
  edit(1);
  assert.deepEqual(h.current.state,{rows:[["a","Task",true]],count:1});
  edit(2);
  assert.deepEqual(h.current.state,{rows:[],count:1});
});

test("literal initialization preserves nested data and falls back for executable declarations",()=>{
  const h=restored(`const state={a:[null,true,{name:"test"}],b:1,b:2};<text>{state.b}</text>`);
  assert.deepEqual(h.current.state,{a:[null,true,{name:"test"}],b:2});
  assert.deepEqual(restored(`const state={a:[1+2,...[4]],["b"]:5};<text>ok</text>`).current.state,{a:[3,4],b:5});
  assert.throws(()=>restored(`const fail=JSON.parse("!");const state={n:1};<text>ok</text>`));
});

test("indirect callbacks cannot skip mutations when rendering the next input",()=>{
  for(const expression of ['[0].map(items.pop,items).join("")','[0].map(remove,items).join("")',
    '[0].map(items["pop"],items).join("")','[0].map(choose(),items).join("")']){
    const source=`const state={n:0};
      const items=[1,2];
      const remove=items.pop;
      const choose=()=>remove;
      const taken=${expression};
      <box><slider value={state.n} onChange={n=>({n})}/><text>{state.n}:{taken}:{items.length}</text></box>`;
    const h=restored(source);
    const read=()=>nodes(h.view).find(n=>n.tag==="text")!.props.text;
    assert.equal(read(),"0:2:1");
    const change=nodes(h.view).find(n=>n.tag==="slider")!.props.onChange;
    if(typeof change!=="function")assert.fail("Missing slider");
    h.update(change(1));
    assert.equal(read(),"1:2:1",expression);
    h.seek(0);
    assert.equal(read(),"0:2:1");
  }
});

test("saved scripts without a calculation plan still execute all effects",()=>{
  const source=`const state={n:1};
    const items=[1,2];
    const taken=[0].map(items.pop,items).join("");
    <text>{state.n}:{taken}:{items.length}</text>`;
  const plan=JSON.parse(JSON.stringify(compileProgram(createProgram(source)).plan));
  delete plan.root.formulas;
  const history=new AnswerHistory(hydrateAnswer(plan),"live");
  history.update({n:2});
  assert.equal(history.view.props.text,"2:2:1");
});

test("derived values follow their inputs, helper captures, clock, serial and rewind",()=>{
  const h=restored(`
    const state={n:2,scale:3,key:"a",values:{a:10,b:20}};
    const offset=state.values[state.key];
    function total(n){
      let sum=0;
      for(let i=0;i<n;i++)sum+=i*state.scale;
      return sum+offset;
    }
    const amount=total(state.n);
    const label=amount+":"+clock.position+":"+serial;
    const tick=()=>({n:state.n+1});
    <box><text>{label}</text><text>{total(2)}</text><button onClick={()=>({scale:amount})}>Use</button></box>`);
  const check=(amount:number,second:number)=>{
    assert.deepEqual(nodes(h.view).filter(n=>n.tag==="text").map(n=>n.props.text),
      [amount+":"+h.position+":"+h.serial,String(second)]);
  };
  check(13,13);
  h.advance();check(19,13);
  h.update({key:"b"});check(29,23);
  h.update({values:{a:2,b:30}});check(39,33);
  h.seek(1);check(19,13);
  const click=nodes(h.view).find(n=>n.tag==="button")!.props.onClick;
  if(typeof click!=="function")assert.fail("Missing callback");
  h.update(click());check(67,29);
  assert.equal(h.last,2);
});

test("stateful closures, branch-local names, signed zero and non-finite values stay observable",()=>{
  const h=restored(`
    const state={x:3,flag:false};
    const x=state.x;
    const read=()=>{if(state.flag){const x=7;return x;}return x;};
    const y=read();
    const negative=-Math.abs(state.flag?x:0);
    const missing=Math.sqrt(-x);
    let count=0;
    const first=++count;
    const second=count+state.x;
    <text>{[y,1/negative,Number.isNaN(missing),first,second].join(",")}</text>`);
  h.update({x:4});
  assert.equal(h.view.props.text,"4,-Infinity,true,1,5");
  h.update({flag:true});
  assert.equal(h.view.props.text,"7,-0.25,true,1,5");
});

test("derived arrays keep fresh identity, nested callbacks track captures and shadowed clock bindings",()=>{
  const h=restored(`
    const state={rows:[1,2,3],extra:4,k:2};
    const clock={offset:state.extra};
    const times=x=>state.rows.map(v=>x*v).reduce((sum,v)=>sum+v,0);
    const scaled=state.rows.map(v=>v*state.k);
    const total=times(state.k)+clock.offset;
    const same=state.rows.slice(0,1)[0]===scaled[0];
    <text>{[scaled.join(","),total,same,scaled===state.rows].join("/")}</text>`);
  assert.equal(h.view.props.text,"2,4,6/16/false/false");
  h.update({extra:5});
  assert.equal(h.view.props.text,"2,4,6/17/false/false");
  h.update({k:1});
  assert.equal(h.view.props.text,"1,2,3/11/true/false");
  h.update({rows:[9]});
  assert.equal(h.view.props.text,"9/14/true/false");
});

test("reusing a formula does not reset the callback budget or commit a rejected update",()=>{
  const history=restored(`
    const state={n:1};
    const size=n=>Array.from({length:n},()=>1).length;
    const fixed=size(27000);
    const variable=size(state.n);
    <text>{fixed+variable}</text>`);
  assert.equal(history.view.props.text,"27001");
  assert.throws(()=>history.update({n:24000}),/limit/);
  assert.equal(history.view.props.text,"27001");
  history.update({n:2});
  assert.equal(history.view.props.text,"27002");
});

test("JSX helpers and formulas remain available during initialization, ticks and callbacks",()=>{
  const history=restored(`
    const measure=n=>(<text>{Math.sqrt(n)}</text>).children[0];
    const state={n:Number(measure(16))};
    const tick=()=>({n:Number(measure(state.n))});
    <button onClick={()=>({n:Math.pow(state.n,3)})}>{state.n}</button>`);
  assert.equal(history.current.state.n,4);
  history.advance();
  assert.equal(history.current.state.n,2);
  history.update(history.view.props.onClick());
  assert.equal(history.current.state.n,8);
});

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
