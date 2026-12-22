import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {cp, mkdtemp, rm} from "node:fs/promises";
import {registerHooks} from "node:module";
import {tmpdir} from "node:os";
import {join} from "node:path";
import test from "node:test";
import {pathToFileURL} from "node:url";
import {SurfaceRepository} from "../server/repository.ts";

// Compare saved data with immutable releases, not a moving tag.
const beforeRefactor = "9279440942c06c8e27c6463b536624762a952c72";
const withPresets = "d4a4aa57b719e8a4a530ae457d6880f28da2a9d5";
const agentId = "upgrade", surfaceId = "work";
const source = [
  '$tasks=[["a","Review"],["b","Ship"]]',
  '$answers={}',
  'todo=Todo("Checklist",$tasks)',
  'form=InputForm("Feedback",[{id:"note",type:"text",label:"Notes",required:true}],$answers)',
  'root=Tabs("Release",["Plan","Notes"],[todo,form])',
].join("\n");
const edit = {agentId, surfaceId, operationId:"check", expectedRevision:1, componentId:"todo",
  prop:"items", itemId:"a", field:"done", value:true};
const draft = {agentId, surfaceId, operationId:"write", expectedRevision:2, componentId:"form",
  prop:"answers", value:{note:"배포 검토"}};

function saved(result) {
  assert.equal(result.ok, true, result.error);
  return result.surface;
}

async function resume(Repository, dir) {
  const repo = new Repository(dir);
  const visible = saved(await repo.get(agentId, surfaceId));
  const published = await repo.read(agentId, surfaceId);
  const items = visible.components.find(c => c.id === "todo").props.items;
  assert.deepEqual(items, [{id:"a",text:"Review",done:true},{id:"b",text:"Ship",done:false}]);
  assert.deepEqual(visible.components.find(c => c.id === "form").props.answers, draft.value);
  assert.ok(!published.source.includes(draft.value.note), "Agent read an unsent draft");
  const replay = await repo.edit(edit);
  assert.deepEqual(saved(replay), visible, "An old operation was applied twice");
  const stale = await repo.edit({...edit, operationId:"stale", value:false});
  assert.equal(stale.ok, false);
  const undo = saved(await repo.history({agentId, surfaceId, operationId:"undo", expectedRevision:3, direction:"undo"}));
  assert.deepEqual(undo.components.find(c => c.id === "form").props.answers, {});
  const redo = saved(await repo.history({agentId, surfaceId, operationId:"redo", expectedRevision:4, direction:"redo"}));
  assert.deepEqual(redo.components, visible.components);
  const messages = [];
  const request = {agentId, surfaceId, operationId:"send", componentId:"form", expectedRevision:5};
  const send = async text => { messages.push(text); };
  const submitted = saved(await repo.submit(request, send));
  const restarted = new Repository(dir);
  const duplicate = saved(await restarted.submit(request, send));
  assert.deepEqual(messages, ["Feedback\nNotes: 배포 검토"]);
  assert.deepEqual(duplicate, submitted);
  const after = await restarted.read(agentId, surfaceId);
  assert.ok(after.source.includes(draft.value.note));
  return {visible, published, replay, stale, undo, redo, messages, submitted, duplicate, after};
}

async function checkout(t,release) {
  const root = await mkdtemp(join(tmpdir(), "interactive-ui-upgrade-"));
  t.after(() => rm(root, {recursive:true, force:true, maxRetries:5}));
  const archive = join(root, "release.tar");
  const git = ["archive", "--format=tar", "--output="+archive, release, "--",
    "plugin/package.json", "plugin/package-lock.json", "plugin/shared", "plugin/server"];
  execFileSync("git", git, {cwd:join(import.meta.dirname, "../..")});
  execFileSync("tar", ["-xf", archive, "-C", root]);
  const plugin = join(root, "plugin");
  // Outside Paseo, the reference also needs its pinned host SDK (a dev dependency).
  execFileSync(process.execPath, [process.env.npm_execpath, "ci", "--include=dev", "--ignore-scripts", "--prefer-offline",
    "--no-audit", "--no-fund"], {cwd:plugin, timeout:180000});
  // v0.4.1 used bundler resolution for extensionless imports in the server.
  const prefix = pathToFileURL(plugin).href + "/";
  const hooks = registerHooks({
    resolve(id, context, next) {
      const local = context.parentURL?.startsWith(prefix+"server/") || context.parentURL?.startsWith(prefix+"shared/");
      if (local && /^\.{1,2}\/[^.]+$/.test(id)) return next(id + ".ts", context);
      return next(id, context);
    },
  });
  const {SurfaceRepository:Previous} = await import(prefix+"server/repository.ts").finally(() => hooks.deregister());
  return {root,Previous};
}

test("v0.4.1 saved panes keep edits, private drafts, history and delivery across upgrade", async t => {
  const {root,Previous}=await checkout(t,beforeRefactor);
  t.mock.timers.enable({apis:["Date"], now:Date.UTC(2026,11,17)});
  for (const protocol of ["openui", "a2ui"]) {
    await t.test(protocol, async () => {
      const reference = join(root, protocol), target = reference + "-upgraded";
      const repo = new Previous(reference);
      saved(await repo.mutate(agentId, {operation:"create", operationId:"create", surfaceId,
        presentation:"pane", title:"Release", source}, protocol));
      saved(await repo.edit(edit));
      saved(await repo.edit(draft));
      await cp(reference, target, {recursive:true});
      const expected = await resume(Previous, reference);
      assert.deepEqual(await resume(SurfaceRepository, target), expected);
    });
  }
});

test("v0.5.0 saved card and cache presets keep their controls and actions",async t=>{
  const {root,Previous}=await checkout(t,withPresets);
  const source=[
    'card=CardPreview("Sample","Body","Use padding")',
    'cost=CacheCost("Bill",500,10,3,2,"USD")',
    'root=Tabs("Examples",["Style","Cost"],[card,cost])',
  ].join("\n");
  for(const protocol of ["openui","a2ui"]) {
    await t.test(protocol,async()=>{
      const dir=join(root,protocol), previous=new Previous(dir);
      const original=saved(await previous.mutate(agentId,{operation:"create",operationId:"both",
        surfaceId,presentation:"pane",title:"Examples",source},protocol));
      const padding=original.components.find(c=>c.type==="Slider"&&c.props.label.includes("Padding"));
      const send=original.components.find(c=>c.type==="Button"&&c.props.label==="Use padding");
      assert.ok(padding&&send);
      const edited=saved(await previous.edit({agentId,surfaceId,operationId:"tune",expectedRevision:1,
        componentId:padding.id,prop:"value",value:20}));
      const published=await previous.read(agentId,surfaceId);
      const upgraded=new SurfaceRepository(dir);
      const current=saved(await upgraded.get(agentId,surfaceId));
      const controls=view=>view.components.filter(c=>["Slider","Select","Button"].includes(c.type));
      assert.deepEqual(controls(current),controls(edited));
      assert.equal(current.revision,edited.revision);
      assert.ok(current.components.some(c=>c.type==="Sample"));
      assert.ok(current.components.some(c=>c.type==="Metric"&&c.props.title==="Bill"));
      assert.deepEqual(await upgraded.read(agentId,surfaceId),published);
      const messages=[];
      saved(await upgraded.submit({agentId,surfaceId,expectedRevision:2,componentId:send.id,
        operationId:"submit"},async text=>{messages.push(text);}));
      assert.equal(messages.length,1);
      assert.match(messages[0],/^Use padding\nPadding \(px\): 20\n/);
      assert.ok(edited.components.some(c=>c.type==="CacheCost"));
    });
  }
});
