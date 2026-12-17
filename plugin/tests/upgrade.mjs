import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {cp, mkdtemp, rm} from "node:fs/promises";
import {registerHooks} from "node:module";
import {tmpdir} from "node:os";
import {join} from "node:path";
import test from "node:test";
import {pathToFileURL} from "node:url";
import {SurfaceRepository} from "../server/repository.ts";

// v0.4.1, before the rendering and storage refactor. Never compare against a moving tag.
const release = "9279440942c06c8e27c6463b536624762a952c72";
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

test("v0.4.1 saved panes keep edits, private drafts, history and delivery across upgrade", async t => {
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
