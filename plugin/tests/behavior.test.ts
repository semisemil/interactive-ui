import test from "node:test";
import assert from "node:assert/strict";
import { compileAnswer, type AnswerNode } from "../shared/answer.ts";
import { AnswerHistory } from "../shared/answer-history.ts";
import { business, car, mirror, particles, retry } from "./questions.ts";

function nodes(root: AnswerNode): AnswerNode[] { return [root, ...root.children.flatMap(child => typeof child === "string" ? [] : nodes(child))]; }
function find(history: AnswerHistory, id: string | number): AnswerNode {
  const result = nodes(history.view).find(node => node.props.id === id);
  assert.ok(result, `Missing answer output ${id}`);
  return result;
}
function content(node: AnswerNode): string { return node.children.map(child => typeof child === "string" ? child : content(child)).join(""); }
function value(history: AnswerHistory, id: string): number { return Number(content(find(history, id))); }
function act(history: AnswerHistory, id: string | number, event = "onClick", ...args: unknown[]): void {
  const callback = find(history, id).props[event];
  assert.equal(typeof callback, "function", `${id} must offer ${event}`);
  history.update((callback as (...args: unknown[]) => unknown)(...args));
}
function advance(history: AnswerHistory, count: number): void { for (let i = 0; i < count; i++) history.advance(); }
function close(actual: number, expected: number): void { assert.ok(Math.abs(actual - expected) <= 1e-12, `${actual} != ${expected}`); }
function plain<T>(value: T): T { return JSON.parse(JSON.stringify(value)); }

test("a factual answer needs neither state nor controls", () => {
  const program = compileAnswer('<text>1 km는 1,000 m이다.</text>');
  assert.equal(program.timed, false);
  assert.equal(content(program.render(program.initial, 1)), "1 km는 1,000 m이다.");
  assert.deepEqual(nodes(program.render(program.initial, 1)).map(node => node.tag), ["text"]);
});

test("one direct distance edit updates prose, bars, emphasis and crossing together", () => {
  const history = new AnswerHistory(compileAnswer(car));
  for (const [km, a, b, conclusion, difference, color] of [
    [5000, 2000000, 2500000, "A가 저렴", 500000, "blue"],
    [10000, 3000000, 3000000, "같다", 0, "gray"],
    [15000, 4000000, 3500000, "B가 저렴", 500000, "green"],
  ] as const) {
    act(history, "distance", "onChange", km);
    assert.equal(find(history, "a").props.value, a);
    assert.equal(find(history, "b").props.value, b);
    assert.equal(content(find(history, "conclusion")), `${conclusion}:${difference}`);
    assert.equal(find(history, "conclusion").props.color, color);
    assert.equal(value(history, "crossing"), km - 10000);
    assert.equal(find(history, "distance").props.id, "distance");
  }
  const simple = new AnswerHistory(compileAnswer('<box><text>A: 연 100만원 + km당 200원</text><text>B: 연 200만원 + km당 100원</text></box>'));
  assert.equal(nodes(simple.view).some(node => node.tag === "slider"), false);
});

test("retry amplification changes both backlog and status at specified times", () => {
  const history = new AnswerHistory(compileAnswer(retry));
  advance(history, 4);
  assert.equal(find(history, "backlog").props.value, 240);
  advance(history, 12);
  assert.equal(find(history, "backlog").props.value, 0);
  assert.equal(content(find(history, "status")), "정상");
  act(history, "multiplier", "onChange", 2);
  advance(history, 4);
  assert.equal(find(history, "backlog").props.value, 1800);
  assert.equal(content(find(history, "status")), "적체");
  advance(history, 16);
  assert.equal(find(history, "backlog").props.value, 100000);
  assert.equal(content(find(history, "status")), "상한");
});

test("business rounds each month's balance and next population, preserving first exhaustion", () => {
  for (const [cost, cash, exhausted, label, color, breakEven] of [
    [18, -88809, 6, "적자", "red", "불가능"],
    [8, 382264, 0, "흑자", "green", "1443"],
  ] as const) {
    const history = new AnswerHistory(compileAnswer(business));
    act(history, "cost", "onChange", cost);
    advance(history, 6);
    assert.equal(history.current.state.exhausted, exhausted);
    advance(history, 18);
    assert.equal(value(history, "cash"), cash);
    assert.equal(history.current.state.exhausted, exhausted);
    assert.equal(content(find(history, "profit")), label);
    assert.equal(find(history, "profit").props.color, color);
    assert.equal(content(find(history, "breakEven")), breakEven);
    assert.equal(history.advance(), false);
  }
});

test("mirror path is minimal at 220 and all drag targets retain their fixed vertical coordinate", () => {
  const history = new AnswerHistory(compileAnswer(mirror));
  const minimum = value(history, "length");
  close(minimum, Math.sqrt(101700));
  for (const x of [219, 221]) {
    act(history, "reflection", "onDrag", x, 0);
    assert.ok(value(history, "length") > minimum);
  }
  for (const [id, min, max, y] of [["source", 24, 150, 30], ["target", 210, 336, 100], ["reflection", 24, 336, 170]] as const) {
    act(history, id, "onDrag", -100, 999);
    assert.equal(find(history, id).props.cx, min);
    assert.equal(find(history, id).props.cy, y);
    act(history, id, "onDrag", 900, -999);
    assert.equal(find(history, id).props.cx, max);
    assert.equal(find(history, id).props.cy, y);
    act(history, id, "onDrag", min + 0.6, 999);
    assert.equal(find(history, id).props.cx, min + 1);
  }
  act(history, "source", "onDrag", 120);
  act(history, "target", "onDrag", 240);
  act(history, "answer");
  assert.equal(find(history, "reflection").props.cx, 200);
  assert.equal(find(history, "formula").props.tex, `d=${value(history, "length")}`);
  act(history, "reset");
  assert.deepEqual(plain(history.current.state), { source: 60, target: 300, reflection: 220 });
});

test("energy shares its result with prose and substitution while the general formula stays fixed", () => {
  const history = new AnswerHistory(compileAnswer(String.raw`
const state = {speed:20};
const energy = 10*state.speed**2/2;
<box><slider id="speed" min={-100} max={100} value={state.speed} onChange={speed=>({speed})}/>
<text id="energy">{energy}</text><math id="general" tex="E=\\frac{1}{2}mv^2"/>
<math id="substitution" tex={"E=10("+state.speed+")^2/2="+energy} alt={energy+" J"}/></box>`));
  const formula = find(history, "general").props.tex;
  for (const [speed, energy] of [[20, 2000], [40, 8000], [-40, 8000]]) {
    act(history, "speed", "onChange", speed);
    assert.equal(value(history, "energy"), energy);
    assert.equal(find(history, "substitution").props.tex, `E=10(${speed})^2/2=${energy}`);
    assert.equal(find(history, "substitution").props.alt, `${energy} J`);
    assert.equal(find(history, "general").props.tex, formula);
  }
});

test("an unseen decibel question composes threshold prose and inline/block formulas", () => {
  const history = new AnswerHistory(compileAnswer(String.raw`
const state = {ratio:100};
const db = 10*Math.log10(state.ratio);
<box><slider id="ratio" min={1} max={1000} value={state.ratio} onChange={ratio=>({ratio})}/>
<text id="db">{db}</text><text><math id="static" tex="L=10\\log_{10}(r)"/></text>
<math id="dynamic" display tex={"L=10\\log_{10}("+state.ratio+")="+db} alt={db+" dB"}/>
{db>=25 && <text id="warning">25 dB 이상</text>}</box>`));
  assert.equal(value(history, "db"), 20);
  assert.equal(nodes(history.view).some(node => node.props.id === "warning"), false);
  act(history, "ratio", "onChange", 1000);
  assert.equal(value(history, "db"), 30);
  assert.equal(find(history, "dynamic").props.alt, "30 dB");
  assert.match(String(find(history, "dynamic").props.tex), /1000.*30/);
  assert.ok(find(history, "warning"));
  act(history, "ratio", "onChange", 100);
  assert.equal(nodes(history.view).some(node => node.props.id === "warning"), false);
});

test("math uses radians, finite real results and the original exact decimal arithmetic", () => {
  const examples: [string, number][] = [
    ["Math.sqrt(81)", 9], ["Math.pow(-2,3)", -8], ["Math.pow(0,0)", 1],
    ["Math.sin(Math.PI/2)", 1], ["Math.cos(Math.PI)", -1], ["Math.tan(0)", 0],
    ["Math.asin(1)", Math.PI/2], ["Math.acos(0)", Math.PI/2], ["Math.atan(1)", Math.PI/4],
    ["Math.atan2(1,0)", Math.PI/2], ["Math.atan2(0,-1)", Math.PI],
    ["Math.log(Math.E)", 1], ["Math.log10(1000)", 3], ["Math.exp(1)", Math.E],
    ["Math.PI", Math.PI], ["Math.E", Math.E],
  ];
  for (const [expression, expected] of examples) {
    const program = compileAnswer(`<text>{${expression}}</text>`);
    close(Number(content(program.render(program.initial, 1))), expected);
  }
  const decimal = compileAnswer('<text>{0.1+0.2}</text>');
  assert.equal(content(decimal.render(decimal.initial, 1)), "0.3");
});

test("math failures stay local, unchosen branches are lazy, and direct edits and ticks can recover", () => {
  const history = new AnswerHistory(compileAnswer(`
const state = {x:4};
const result = Math.sqrt(state.x);
const tick = dt=>({x:9});
<box><text id="stable">독립 본문</text><slider id="x" min={-10} max={20} value={state.x} onChange={x=>({x})}/>
<text id="result">{result}</text><text id="branch">{state.x>=0 ? result : 42}</text></box>`));
  assert.equal(value(history, "result"), 2);
  act(history, "x", "onChange", -1);
  assert.equal(content(find(history, "stable")), "독립 본문");
  assert.equal(Number.isFinite(value(history, "result")), false);
  assert.equal(value(history, "branch"), 42);
  act(history, "x", "onChange", 16);
  assert.equal(value(history, "result"), 4);
  act(history, "x", "onChange", -1);
  history.advance();
  assert.equal(value(history, "result"), 3);
  const lazy = compileAnswer('<text>{true ? 7 : Math.sqrt(-1)}:{false && Math.log(-1)}:{true || Math.sqrt(-1)}</text>');
  assert.equal(content(lazy.render(lazy.initial, 1)), "7::");
});

test("a shared calculation is evaluated once per answer snapshot, not once per reference", () => {
  const original = Math.sqrt;
  let calls = 0;
  Math.sqrt = x => { calls++; return original(x); };
  try {
    const history = new AnswerHistory(compileAnswer(`
const state = {x:9};
const counter = {runs:0};
const root = x => { counter.runs++; return Math.sqrt(x); };
const result = root(state.x);
<box><text id="first">{result}</text><text id="second">{result}</text><math tex={"r="+result}/>
<text id="runs">{counter.runs}</text>
<slider id="x" min={0} max={100} value={state.x} onChange={x=>({x})}/></box>`));
    assert.equal(value(history, "runs"), 1);
    assert.equal(value(history, "first"), 3);
    assert.equal(value(history, "second"), 3);
    act(history, "x", "onChange", 16);
    assert.equal(value(history, "runs"), 1);
    assert.equal(value(history, "first"), 4);
    assert.equal(value(history, "second"), 4);
    const separate = new AnswerHistory(compileAnswer('<text>{Math.sqrt(25)}</text>'));
    assert.equal(content(separate.view), "5");
    assert.equal(calls, 0, "Answer math must not execute against the host's mutable Math object");
  } finally { Math.sqrt = original; }
});

test("repeated local calculations retain their own input and iteration scope", () => {
  const history = new AnswerHistory(compileAnswer(`
const state = {values:[4,9,16]};
const rows = state.values.map((x,i)=>{const root=Math.sqrt(x);return <text id={i}>{root}:{root}</text>});
<box>{rows}<button id="edit" onClick={()=>({values:[25,9,16]})}>변경</button></box>`));
  assert.deepEqual([0, 1, 2].map(id => content(find(history, id))), ["2:2", "3:3", "4:4"]);
  act(history, "edit");
  assert.deepEqual([0, 1, 2].map(id => content(find(history, id))), ["5:5", "3:3", "4:4"]);
});

test("symmetric simultaneous forces preserve the center and reversing the relation reverses acceleration", () => {
  const history = new AnswerHistory(compileAnswer(particles));
  advance(history, 12);
  const bodies = history.current.state.bodies as { id: number; x: number; v: number }[];
  close((bodies[0].x + bodies[1].x)/2, 0);
  close(bodies[0].v + bodies[1].v, 0);
  assert.ok(bodies[0].v < 0 && bodies[1].v > 0);
  history.seek(0);
  act(history, "reverse");
  history.advance();
  const attracted = history.current.state.bodies as { v: number }[];
  assert.ok(attracted[0].v > 0 && attracted[1].v < 0);
});

test("holding, releasing, creating and removing one object do not stop other objects", () => {
  const history = new AnswerHistory(compileAnswer(particles));
  history.advance();
  act(history, 1, "onDrag", 97, 99);
  const before = plain(history.current.state.bodies) as { x: number }[];
  advance(history, 3);
  const during = history.current.state.bodies as { x: number }[];
  assert.equal(during[0].x, -3);
  assert.notEqual(during[1].x, before[1].x);
  act(history, 1, "onDrop", 96, 99);
  history.advance();
  close((history.current.state.bodies as { x: number }[])[0].x, -4 + 2/30);
  act(history, "create");
  assert.equal(value(history, "count"), 3);
  const elapsed = history.current.tick;
  history.advance();
  act(history, "delete");
  assert.equal(value(history, "count"), 2);
  assert.equal(history.current.tick, elapsed + 1);
});

test("hiding keeps identity and elapsed state, deleting removes the object", () => {
  const history = new AnswerHistory(compileAnswer(particles));
  act(history, "create");
  const created = (history.current.state.bodies as { id: number; x: number }[])[2];
  act(history, "hide");
  assert.equal(nodes(history.view).some(node => node.props.id === created.id), false);
  history.advance();
  act(history, "hide");
  assert.equal(find(history, created.id).props.id, created.id);
  assert.notEqual(find(history, created.id).props.cx, 100 + created.x);
  act(history, "delete");
  assert.equal(nodes(history.view).some(node => node.props.id === created.id), false);
  assert.equal((history.current.state.bodies as { id: number }[]).some(body => body.id === created.id), false);
});

test("replay restores events but intervention replaces the future without identity or reference reuse", () => {
  const history = new AnswerHistory(compileAnswer(particles));
  advance(history, 2);
  const beforeCreation = history.position;
  act(history, "create");
  const oldId = (history.current.state.bodies as { id: number }[])[2].id;
  history.update({ links: [{ from: 1, to: oldId }] });
  advance(history, 3);
  const end = history.position;
  const saved = plain(history.current.state);
  act(history, "delete");
  history.seek(beforeCreation);
  assert.equal(history.running, false);
  advance(history, end - beforeCreation);
  assert.deepEqual(plain(history.current.state), saved);
  history.seek(beforeCreation);
  act(history, "create");
  const newId = (history.current.state.bodies as { id: number }[])[2].id;
  assert.notEqual(newId, oldId);
  assert.equal(history.last, history.position);
  assert.deepEqual(plain(history.current.state.links), [{ from: 1, to: 2 }]);
  advance(history, 4);
  const survivors = history.current.state.bodies as { id: number }[];
  assert.ok(survivors.some(body => body.id === newId));
  assert.equal(survivors.some(body => body.id === oldId), false);
});

test("render frequency does not change simulation results or replay", () => {
  const program = compileAnswer(particles);
  const sparse = new AnswerHistory(program), frequent = new AnswerHistory(program);
  for (let i = 0; i < 30; i++) {
    sparse.advance(); frequent.advance();
    for (let paint = 0; paint < 4; paint++) program.render(frequent.current.state, frequent.serial);
  }
  assert.deepEqual(plain(frequent.current.state), plain(sparse.current.state));
  const expected = plain(sparse.current.state);
  sparse.seek(0);
  advance(sparse, 30);
  assert.deepEqual(plain(sparse.current.state), expected);
});

test("time rules add no controls and explicit playback controls keep the authored choice", () => {
  const bare = new AnswerHistory(compileAnswer('const state={x:0};const tick=dt=>({x:state.x+1});<text>{state.x}</text>'));
  bare.advance();
  assert.equal(content(bare.view), "1");
  assert.deepEqual(nodes(bare.view).map(node => node.tag), ["text"]);
  const explicit = new AnswerHistory(compileAnswer(`
const state={x:0};const autoplay=false;const tick=dt=>({x:state.x+1});
<box><text>{state.x}</text><button id="play" onClick={()=>({$play:!clock.running})}>{clock.running ? "멈춤" : "시작"}</button></box>`));
  assert.equal(explicit.running, false);
  assert.deepEqual(nodes(explicit.view).map(node => node.tag), ["box", "text", "button"]);
  assert.equal(content(find(explicit, "play")), "시작");
  act(explicit, "play");
  assert.equal(explicit.running, true);
  assert.equal(content(find(explicit, "play")), "멈춤");
});

test("an authored history slider stops at the selected point and edits replace later frames", () => {
  const history = new AnswerHistory(compileAnswer(`
const state={x:0};const tick=dt=>({x:state.x+1});
<box><text id="x">{state.x}</text><slider id="history" min={0} max={clock.last} value={clock.position} onChange={n=>({$seek:n})}/>
<button id="edit" onClick={()=>({x:100})}>置換</button></box>`));
  advance(history, 5);
  act(history, "history", "onChange", 2);
  assert.equal(history.running, false);
  assert.equal(value(history, "x"), 2);
  act(history, "edit");
  assert.equal(history.last, history.position);
  history.advance();
  assert.equal(value(history, "x"), 101);
});
