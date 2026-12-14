import {registerHooks} from 'node:module';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const read=name=>JSON.parse(readFileSync(new URL(name,import.meta.url),'utf8'));
const {runs}=read('runs.json');
const render=read('render.json');
const hooks=registerHooks({resolve(spec,ctx,next){
  try{return next(spec,ctx)}catch(e){
    if(e.code!=='ERR_MODULE_NOT_FOUND'||!spec.startsWith('.'))throw e;
    return next(spec+'.ts',ctx);
  }
}});
const {inlineMessage}=await import('../../../plugin/shared/inline.ts');
const {applyDisplay,applyProgram,project,changeValue}=await import('../../../plugin/shared/engine.ts');
const {paneCommand}=await import('../../../plugin/server/declarative.ts');
hooks.deregister();
const median=values=>{
  const v=values.toSorted((a,b)=>a-b);
  return (v[Math.floor((v.length-1)/2)]+v[Math.floor(v.length/2)])/2;
};
assert.equal(runs.length,18);
for(const r of runs){
  const {turns,arm}=r;
  assert.equal(r.calls,turns.length);
  assert.equal(r.tools.length,0);
  assert.ok(Math.abs(r.usd-((r.input-r.cached)*2+r.cached*.1+r.output*10)/1e6)<1e-9);
  if(r.scenario==='plain'){
    assert.match(turns[0].reply,/401/);
    assert.match(turns[0].reply,/403/);
    const inline=inlineMessage(turns[0].reply);
    if(inline){
      const view=project(applyDisplay(inline.source));
      assert.deepEqual(view.components.map(c=>c.type),['Text']);
      console.log('Text wrapper',arm,r.trial);
    }
  }else if(r.scenario==='inline'){
    const program=applyDisplay(inlineMessage(turns[0].reply).source);
    const find=(p,type)=>project(p).components.find(c=>c.type===type);
    assert.deepEqual(find(program,'Chart').props.values,[1200,1450,1380,1820]);
    const edited=changeValue(program,find(program,'Calculator').id,'quantity',7);
    assert.equal(find(edited,'Calculator').props.total,2016);
  }else{
    const [create,edit,add]=turns.map(({reply},i)=>paneCommand(reply,String(i),arm));
    assert.equal(r.panes,1);
    assert.equal(r.history.length,r.revision);
    assert.ok([edit,add].every(cmd=>cmd.surfaceId===create.surfaceId));
    const base=r.history[0];
    assert.deepEqual(base.$tasks.map(t=>t.done),[true,false,false,false]);
    assert.deepEqual(base.$milestones.map(t=>t.date),['2026-12-14','2026-12-17','2026-12-20']);
    const expected=structuredClone(base);
    expected.$tasks[1].done=true;
    expected.$milestones[1].date='2026-12-18';
    if(arm==='a2ui'){
      assert.equal(r.revision,1);
      assert.match(r.errors[0],/unrecognized_keys/);
      assert.match(r.errors[1],/Revision conflict/);
      const original=applyDisplay(create.source);
      assert.deepEqual(original.dataModel,base);
      assert.throws(()=>applyProgram(original,edit.source),/unrecognized_keys/);
      const fixed=applyProgram(original,edit.source.replace('/milestones/1/2','/milestones/1/date'));
      assert.deepEqual(fixed.dataModel,expected);
      try{
        const final=applyProgram(fixed,add.source);
        assert.equal(final.dataModel.$tasks.length,5);
        assert.match(final.dataModel.$tasks[2].text,/Stripe webhook retries/i);
        console.log('Path-only replay',r.trial,'second edit accepted');
      }catch(e){
        assert.match(e.message,/Invalid array index/);
        console.log('Path-only replay',r.trial,e.message);
      }
    }else{
      assert.equal(r.revision,3);
      assert.deepEqual(r.history[1],expected);
      const last=r.history[2];
      assert.match(last.$tasks[2].text,/verify Stripe webhook retries/i);
      assert.match(last.$tasks[4].text,/confirm rollback script/i);
      assert.equal(last.$tasks[4].done,false);
      expected.$tasks[2].text=last.$tasks[2].text;
      expected.$tasks.push(last.$tasks[4]);
      assert.deepEqual(last,expected);
    }
  }
}
for(const scenario of ['plain','inline','work'])for(const arm of ['openui','a2ui']){
  const rows=runs.filter(r=>r.arm===arm&&r.scenario===scenario);
  assert.equal(rows.length,3);
  console.log(scenario,arm,...['seconds','input','cached','output','usd'].map(k=>median(rows.map(r=>r[k]))));
}
for(const arm of ['openui','a2ui']){
  const samples=render.samples.filter(s=>s.group===arm);
  assert.equal(samples.length,18);
  console.log(arm,'paint ms',median(samples.map(s=>s.paintMs)));
}

const recheck=read('compact-recheck.json').runs;
const launch=recheck.filter(r=>r.scenario==='work');
assert.equal(launch.length,3);
for(const r of launch){
  assert.equal(r.arm,'a2ui');
  assert.equal(r.hintSHA256,runs.find(x=>x.arm==='openui'&&x.scenario==='work').hintSHA256);
  assert.equal(r.panes,1);
  assert.equal(r.revision,3);
  assert.equal(r.runtime[0].version,'1.0');
  const first=paneCommand(r.turns[0].reply,'first','a2ui');
  const compiled=applyDisplay(first.source,first.surfaceId);
  assert.deepEqual(JSON.parse(compiled.runtime),r.runtime);
  assert.deepEqual(compiled.dataModel,r.history[0]);
  const expected=structuredClone(r.history[0]);
  expected.$tasks[1].done=true;
  expected.$milestones[1].date='2026-12-18';
  assert.deepEqual(r.history[1],expected);
  const last=r.history[2];
  assert.match(last.$tasks[2].text,/verify Stripe webhook retries/i);
  assert.match(last.$tasks[4].text,/confirm rollback script/i);
  assert.equal(last.$tasks[4].done,false);
  expected.$tasks[2].text=last.$tasks[2].text;
  expected.$tasks.push(last.$tasks[4]);
  assert.deepEqual(last,expected);
}
console.log('Compact A2UI: all launch revisions verified',launch.length);
