import test from "node:test";
import assert from "node:assert/strict";
import {createSession as a2ui} from "./a2ui.mjs";
import {createSession as openui} from "./openui.mjs";
import {verifyEdit} from "./tasks.mjs";

test("Both formats reject replacing a required binding with a literal", () => {
  const a=a2ui(),o=openui();
  assert.ok(a.apply('<a2ui>\nsurface("main")\n$/tasks = [{id:"t1",text:"A",done:false}]\nroot = Todo("Tasks", $/tasks)\n</a2ui>').ok);
  assert.ok(o.apply('$tasks = [{id:"t1",text:"A",done:false}]\nroot = Todo("Tasks",$tasks)').ok);
  const beforeA=a.snapshot(),beforeO=o.snapshot();
  assert.equal(a.apply('<a2ui>\nsurface("main", update=true)\nroot = Todo("Tasks", [{id:"t1",text:"A",done:true}])\n</a2ui>').ok,false);
  assert.equal(o.apply('root = Todo("Tasks", [{id:"t1",text:"A",done:true}])').ok,false);
  assert.deepEqual(a.snapshot(),beforeA);assert.deepEqual(o.snapshot(),beforeO);
});

test("Independent calculation oracle rejects stale rendered total", () => {
  const before={components:[{id:"calc",type:"Calculator",props:{quantity:3,unitPrice:12,total:36}}]};
  const after={components:[{id:"calc",type:"Calculator",props:{quantity:5,unitPrice:12,total:36}}]};
  assert.throws(()=>verifyEdit(after,{type:"Calculator",prop:"quantity",expected:5,calculation:60},before),/Actual calculated view value/);
});
