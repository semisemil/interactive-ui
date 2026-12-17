import assert from 'node:assert/strict';
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
import {buildHint} from '../../plugin/server/session.ts';
import {createProgram,project} from '../../plugin/shared/engine.ts';
import {samples,fenced} from './samples.mjs';

const checks=[];
for(const sample of samples){
  for(const variant of ['baseline','current']){
    const projections=[];
    for(const backend of ['openui','a2ui']){
      const components=project(createProgram(fenced(sample[variant]),backend)).components;
      assert.equal(components.find(c=>c.id==='root')?.type,'Column');
      assert.ok(!components.some(c=>c.type==='RenderError'),'No display recovery may hide an invalid fixture');
      for(const id of sample.controlIds)assert.ok(components.some(c=>c.id===id),'Missing '+id);
      const button=components.find(c=>c.type==='Button');
      assert.ok(button);
      assert.deepEqual(button.props.fields,sample.controlIds);
      assert.equal(components.filter(c=>c.type===sample.previewType).length,variant==='current'?1:0);
      projections.push(components);
      checks.push({case:sample.id,variant,backend,components:components.length,valid:true});
    }
    assert.deepEqual(projections[0],projections[1],'Both engines must project the same fixture');
  }
}
const snapshot={schemaVersion:1,hints:{inline:buildHint(true),pane:buildHint(false)},checks,samples:samples.map(sample=>({...sample,baseline:fenced(sample.baseline),current:fenced(sample.current)}))};
fs.writeFileSync(fileURLToPath(new URL('./current.json',import.meta.url)),JSON.stringify(snapshot,null,2)+'\n');
console.log(JSON.stringify({checks:checks.length,allValid:true}));
