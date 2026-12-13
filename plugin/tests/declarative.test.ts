import assert from "node:assert/strict";
import test from "node:test";
import { paneFence } from "../shared/pane-fence.ts";
import { paneCommand } from "../server/declarative.ts";
const block=(value:unknown)=>'```openui-pane\n'+JSON.stringify(value)+'\n```';
const create={operation:"create",surfaceId:"plan",title:"Plan",source:'root = Text("Hello")'};
test("compact source patches preserve the revision and never mix edits with declarations",()=>{
  const fence=(body:string)=>'```openui-pane\n'+body+'\n```';
  const patch='root=Text("Label with [brackets] and a comma, too")';
  const command=paneCommand(fence('["id",3]\r\n'+patch),"turn")!;
  assert.equal(command.operation,"update");
  assert.equal(command.expectedRevision,3);
  assert.equal(command.source,patch);
  for(const body of ['["id","Title"]','["id",0,["a","b","done",true]]','["id",1,["a","b","done"]]',
    '["id",1,["a","b","done",false]]\n'+patch,'["id","Title",1]\n'+patch,'["id",1]'])
    assert.throws(()=>paneCommand(fence(body),"turn"));
});
test("complete pane commands reuse the current mutation contract and stable turn identity",()=>{
  const input=paneCommand(block(create),"t1")!;
  assert.equal(input.presentation,"pane");assert.equal(input.source,create.source);
  assert.equal(input.operationId,paneCommand(block(create),"t1")!.operationId);
  assert.notEqual(input.operationId,paneCommand(block(create),"t2")!.operationId);
  const update={operation:"update",surfaceId:"plan",expectedRevision:1,stateEdits:[{state:"tasks",itemId:"a",field:"done",value:true}]};
  assert.deepEqual(paneCommand(block(update),"t2")!.stateEdits,update.stateEdits);
});
test("reject incomplete, duplicate, nested and invalid commands",()=>{
  assert.equal(paneCommand(block(create).slice(0,-3),"t1"),undefined);
  assert.equal(paneCommand(block(create)+"\n"+block(create),"t1"),undefined);
  assert.equal(paneCommand('````markdown\n'+block(create)+'\n````',"t1"),undefined);
  assert.equal(paneCommand('````markdown title=example\n'+block(create)+'\n`````',"t1"),undefined);
  assert.throws(()=>paneCommand(block({...create,operation:"delete"}),"t1"));
  assert.throws(()=>paneCommand(block({...create,surfaceId:""}),"t1"));
});

test("pane fence projection preserves surrounding prose and leaves ordinary examples untouched",()=>{
  const value=paneFence("Before\n\n"+block(create)+"\n\nAfter");
  assert.equal(value.count,1);
  assert.deepEqual(value.block,{source:JSON.stringify(create),before:"Before",after:"After"});
  assert.equal(paneFence(block(create).slice(0,-3)).count,1);
  assert.equal(paneFence(block(create)+"\n"+block(create)).count,2);
  assert.equal(paneFence('````markdown title=example\n'+block(create)+'\n````').count,0);
});
