import test from "node:test";
import assert from "node:assert/strict";
import { compileAnswer, type AnswerNode } from "../shared/answer.ts";
import { AnswerHistory } from "../shared/answer-history.ts";

function nodes(root: AnswerNode): AnswerNode[] { return [root, ...root.children.flatMap(child => typeof child === "string" ? [] : nodes(child))]; }
function content(node: AnswerNode): string { return node.children.map(child => typeof child === "string" ? child : content(child)).join(""); }
function output(history: AnswerHistory, id: string): AnswerNode {
  const node = nodes(history.view).find(node => node.props.id === id);
  assert.ok(node, `Missing ${id}`);
  return node;
}
function plain(value: unknown): unknown { return JSON.parse(JSON.stringify(value)); }
function healthy(): void {
  const history = new AnswerHistory(compileAnswer('const state={n:1};<box><text>{state.n}</text><button onClick={()=>({n:2})}>변경</button></box>'));
  const callback = nodes(history.view).find(node => node.tag === "button")!.props.onClick as () => unknown;
  history.update(callback());
  assert.match(content(history.view), /^2/);
}

test("each mathematical function checks arity and real domain in render, interaction and time paths", () => {
  const cases: [string, number[], number[][], number][] = [
    ["sqrt", [9], [[], [9, 1], [-1]], 3],
    ["pow", [-2, 3], [[], [2], [2, 3, 4], [-2, 0.5], [0, -1], [1e308, 2]], -8],
    ["sin", [0], [[], [0, 1]], 0], ["cos", [0], [[], [0, 1]], 1],
    ["tan", [0], [[], [0, 1]], 0],
    ["asin", [0], [[], [0, 1], [-1.01], [1.01]], 0],
    ["acos", [1], [[], [0, 1], [-1.01], [1.01]], 0],
    ["atan", [0], [[], [0, 1]], 0],
    ["atan2", [1, 0], [[], [1], [1, 0, 2], [0, 0]], Math.PI/2],
    ["log", [1], [[], [1, 2], [0], [-1]], 0],
    ["log10", [100], [[], [1, 2], [0], [-1]], 2],
    ["exp", [0], [[], [0, 1], [10000]], 1],
  ];
  for (const [name, valid, invalidInputs, expected] of cases) {
    const history = new AnswerHistory(compileAnswer(`
const state={args:${JSON.stringify(valid)}};
const tick=dt=>({args:${JSON.stringify(valid)}});
<box><text id="stable">살아 있는 답변</text><text id="result">{Math.${name}(...state.args)}</text>
<button id="edit" onClick={args=>({args})}>입력</button></box>`));
    assert.ok(Math.abs(Number(content(output(history, "result"))) - expected) <= 1e-12);
    for (const args of invalidInputs) {
      const edit = output(history, "edit").props.onClick as (args: number[]) => unknown;
      history.update(edit(args));
      assert.equal(Number.isFinite(Number(content(output(history, "result")))), false, `${name}(${args})`);
      assert.equal(content(output(history, "stable")), "살아 있는 답변");
      assert.deepEqual(plain(history.current.state.args), args);
      history.advance();
      assert.ok(Math.abs(Number(content(output(history, "result"))) - expected) <= 1e-12);
    }
  }
});

test("non-finite computed state is rejected atomically and another answer remains independent", () => {
  const history = new AnswerHistory(compileAnswer('const state={x:1};const tick=dt=>({x:Math.sqrt(-1)});<text>{state.x}</text>'));
  const original = plain(history.current.state);
  const position = history.position;
  for (const x of [NaN, Infinity, -Infinity]) {
    assert.throws(() => history.update({ x }));
    assert.deepEqual(plain(history.current.state), original);
    assert.equal(history.position, position);
  }
  assert.throws(() => history.advance());
  assert.equal(content(history.view), "1");
  history.seek(0);
  healthy();
});

test("same state names in separate answers do not share edits, time or display", () => {
  const source = 'const state={x:0};const tick=dt=>({x:state.x+1});<text>{state.x}</text>';
  const a = new AnswerHistory(compileAnswer(source)), b = new AnswerHistory(compileAnswer(source));
  a.update({ x: 17 });
  a.advance();
  assert.equal(content(a.view), "18");
  assert.equal(content(b.view), "0");
  assert.equal(b.position, 0);
  b.advance();
  assert.equal(content(b.view), "1");
  assert.equal(content(a.view), "18");
});

test("host access, external communication and prototype escapes are not executable answer logic", () => {
  const attempts = [
    'fetch("https://example.invalid")', 'globalThis.process', 'window.document', 'process.env',
    'require("fs")', 'eval("1")', 'Function("return 1")()', 'new Date()',
    '({}).constructor', '([])["constructor"]', '({})["__proto__"]',
    '({})["con"+"structor"]', 'Math["__proto__"]',
  ];
  for (const expression of attempts) {
    assert.throws(() => { const program = compileAnswer(`<text>{${expression}}</text>`); program.render(program.initial, 1); }, /./, expression);
  }
  assert.equal(Object.prototype.hasOwnProperty.call(Object.prototype, "polluted"), false);
  healthy();
});

test("input text is data, not executable code, even when it resembles markup or host requests", () => {
  const history = new AnswerHistory(compileAnswer('const state={text:"safe"};<box><text>{state.text}</text><button onClick={text=>({text})}>입력</button></box>'));
  const input = 'fetch("https://example.invalid"); <script>globalThis.pwned=true</script>';
  const edit = nodes(history.view).find(node => node.tag === "button")!.props.onClick as (text: string) => unknown;
  history.update(edit(input));
  assert.equal(nodes(history.view).filter(node => node.tag === "text")[0].children[0], input);
  assert.equal(nodes(history.view).some(node => node.tag === "script"), false);
  healthy();
});

test("invalid patches, disallowed time and cursor operations preserve the complete old future", () => {
  const history = new AnswerHistory(compileAnswer('const state={n:0};const tick=dt=>({n:state.n+1});<text>{state.n}</text>'));
  for (let i = 0; i < 4; i++) history.advance();
  history.seek(1);
  const before = { state: plain(history.current.state), position: history.position, last: history.last, view: content(history.view) };
  const invalid: unknown[] = [null, [], 7, { unknown: 1 }, { n: Infinity }, { n: () => 1 }, { n: { constructor: "escape" } }, { $seek: -1 }, { $seek: 0.5 }, { $seek: 999 }, { $play: "yes" }];
  for (const patch of invalid) {
    assert.throws(() => history.update(patch));
    assert.deepEqual({ state: plain(history.current.state), position: history.position, last: history.last, view: content(history.view) }, before);
  }
  for (const dt of [-1, NaN, Infinity]) assert.throws(() => history.program.step(history.current.state, history.serial, dt));
  history.advance();
  assert.equal(content(history.view), "2");
  assert.equal(history.last, 4);
});

test("failed rendering cannot truncate history and a later valid edit can still branch", () => {
  const history = new AnswerHistory(compileAnswer('const state={n:0};const tick=dt=>({n:state.n+1});<text>{state.n}</text>'));
  for (let i = 0; i < 3; i++) history.advance();
  history.seek(1);
  assert.throws(() => history.update({ n: "x".repeat(300000) }));
  assert.equal(history.last, 3);
  assert.equal(history.position, 1);
  assert.equal(content(history.view), "1");
  history.update({ n: 10 });
  assert.equal(history.position, history.last);
  history.advance();
  assert.equal(content(history.view), "11");
});

test("source size is checked immediately around the public baseline source limit", () => {
  const base = '<text>ok</text> //';
  for (const length of [99999, 100000]) {
    const program = compileAnswer(base + " ".repeat(length - base.length));
    assert.equal(content(program.render(program.initial, 1)), "ok");
  }
  assert.throws(() => compileAnswer(base + " ".repeat(100001 - base.length)), /limit/i);
  healthy();
});

test("display limits count repeated references in the actual output, not just unique syntax", () => {
  function source(count: number): string {
    return `const child=<text>x</text>;const copies=[${Array.from({ length: count }, () => "child").join(",")}];<box>{copies}</box>`;
  }
  for (const count of [2046, 2047]) {
    const program = compileAnswer(source(count));
    assert.equal(nodes(program.render(program.initial, 1)).length, count + 1);
  }
  assert.throws(() => { const program = compileAnswer(source(2048)); program.render(program.initial, 1); }, /limit/i);
  healthy();
});

test("connected intermediates and conditional branches remain usable before deep or large work is rejected", () => {
  const chain = Array.from({ length: 40 }, (_, i) => `const v${i}=${i ? `v${i-1}+1` : "1"};`).join("");
  const program = compileAnswer(`${chain}<text>{v39}</text>`);
  assert.equal(content(program.render(program.initial, 1)), "40");
  const values = `[${Array.from({ length: 350 }, (_, i) => i).join(",")}]`;
  const work = `const values=${values};const state={heavy:false};const sum=state.heavy ? values.reduce((a,x)=>a+values.reduce((b,y)=>b+x*y,0),0) : 42;<text>{sum}</text>`;
  const bounded = new AnswerHistory(compileAnswer(work));
  assert.equal(content(bounded.view), "42");
  assert.throws(() => bounded.update({ heavy: true }), /limit/i);
  assert.equal(content(bounded.view), "42");
  const deep = `${"(".repeat(300)}1${")".repeat(300)}`;
  assert.throws(() => compileAnswer(`<text>{${deep}}</text>`), error => error instanceof Error && !(error instanceof RangeError));
  const cycle = 'const self=n=>self(n);<text>{self(1)}</text>';
  assert.throws(() => { const recursive = compileAnswer(cycle); recursive.render(recursive.initial, 1); }, error => error instanceof Error && !(error instanceof RangeError));
  healthy();
});

test("formula count and rendered depth have usable boundaries rather than uncontrolled recursion", () => {
  for (const count of [63, 64]) {
    const program = compileAnswer(`<box>${'<math tex="x=1"/>'.repeat(count)}</box>`);
    assert.equal(nodes(program.render(program.initial, 1)).filter(node => node.tag === "math").length, count);
  }
  assert.throws(() => { const program = compileAnswer(`<box>${'<math tex="x=1"/>'.repeat(65)}</box>`); program.render(program.initial, 1); }, /limit/i);
  function nested(depth: number): string {
    return 'const n0=<text>leaf</text>;' + Array.from({ length: depth }, (_, i) => `const n${i+1}=<box>{n${i}}</box>;`).join("") + `<box>{n${depth}}</box>`;
  }
  for (const depth of [62, 63]) {
    const program = compileAnswer(nested(depth));
    assert.equal(content(program.render(program.initial, 1)), "leaf");
  }
  assert.throws(() => { const program = compileAnswer(nested(64)); program.render(program.initial, 1); }, error => error instanceof Error && !(error instanceof RangeError));
  healthy();
});

test("state and allocation exhaustion do not affect a different answer or the last valid input", () => {
  const history = new AnswerHistory(compileAnswer('const state={data:"small"};<text>{state.data}</text>'));
  assert.throws(() => history.update({ data: "x".repeat(70000) }), /limit/i);
  assert.equal(content(history.view), "small");
  const grow = 'const a=[1,2,3,4,5,6,7,8];const b=a.concat(a,a,a,a,a,a,a);const c=b.concat(b,b,b,b,b,b,b);const d=c.concat(c,c,c,c,c,c,c);const e=d.concat(d,d,d,d,d,d,d);const f=e.concat(e,e,e,e,e,e,e);<text>{f.join("long")}</text>';
  assert.throws(() => { const program = compileAnswer(grow); program.render(program.initial, 1); }, /limit/i);
  history.update({ data: "restored" });
  assert.equal(content(history.view), "restored");
  healthy();
});

test("maximum playback stops at the last valid frame while rewind and reset remain available", () => {
  const history = new AnswerHistory(compileAnswer('const state={n:0};const tick=dt=>({n:state.n+1});<text>{state.n}</text>'));
  for (let i = 0; i < 3599; i++) history.advance();
  assert.equal(content(history.view), "3599");
  history.advance();
  assert.equal(content(history.view), "3600");
  assert.throws(() => history.advance(), /limit/i);
  assert.equal(content(history.view), "3600");
  assert.equal(history.position, 3600);
  history.seek(0);
  assert.equal(content(history.view), "0");
  history.update({ n: 0 });
  assert.equal(history.last, history.position);
  history.advance();
  assert.equal(content(history.view), "1");
  healthy();
});

test("history copies nested rows and checks the complete state size before committing", () => {
  const history=new AnswerHistory(compileAnswer('const state={a:[{x:""}]};<text>{state.a[0].x.length}</text>'));
  const rows=[{x:"x".repeat(65513)}];
  history.update({a:rows});
  rows[0].x+="x";
  assert.throws(()=>history.update({a:rows}),/State size limit/);
  history.seek(0);
  assert.equal(content(history.view),"0");
  history.seek(1);
  assert.equal(content(history.view),"65513");
  assert.equal(history.last,1);
});

test("ordinary inputs keep working past the replay budget with an unchanged table",()=>{
  const history=new AnswerHistory(compileAnswer(`
    const state={n:0,rows:Array.from({length:200},(_,i)=>["Unit "+i,i,i+1,i+2,i+3,i+4,i+5,i+6,i+7])};
    <box><slider label="Units" value={state.n} min={0} max={1000} step={1} onChange={n=>({n})}/>
    <text>{state.n}:{clock.position}</text>
    <table columns={["Unit","A","B","C","D","E","F","G","H"]} rows={state.rows}/></box>`),"live");
  for(let n=1;n<=170;n++)history.update({n});
  const slider=nodes(history.view).find(node=>node.tag==="slider")!;
  history.update((slider.props.onChange as (n:number)=>unknown)(169));
  assert.equal(content(history.view),"169:171");
  assert.equal((history.current.state.rows as unknown[]).length,200);
});

test("storage and step limits are independent", () => {
  const history = new AnswerHistory(compileAnswer(`const state={n:0,pad:${JSON.stringify("x".repeat(60000))}};const tick=dt=>({n:state.n+1});<text>{state.n}</text>`));
  let steps = 0;
  assert.throws(() => { for (; steps < 3600; steps++) history.advance(); }, /limit/i);
  assert.ok(steps > 0 && steps < 3600);
  assert.equal(Number(content(history.view)), steps);
  history.seek(0);
  history.update({ n: 0, pad: "" });
  history.advance();
  assert.equal(content(history.view), "1");
});
