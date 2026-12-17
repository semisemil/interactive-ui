import assert from "node:assert/strict";
import {copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync} from "node:fs";
import {rm} from "node:fs/promises";
import {createServer} from "node:net";
import {tmpdir} from "node:os";
import {join, resolve} from "node:path";
import spawn from "cross-spawn";

export async function localPort(request = 0) {
  const server = createServer();
  await new Promise((ok, fail) => server.on("error", fail).listen(request, "127.0.0.1", ok));
  const {port} = server.address();
  await new Promise(ok => server.close(ok));
  return port;
}

// Only the model is replaced. Paseo owns the workspaces, RPCs, settings and timeline.
export async function withHost(answers, run) {
  const port = await localPort();
  const listen = "127.0.0.1:" + port;
  const plugin = resolve(process.env.E2E_PLUGIN || join(import.meta.dirname, "../.."));
  const root = mkdtempSync(join(tmpdir(), "interactive-ui-"));
  const home = join(root, "daemon"), provider = join(root, "provider");
  const results = join(root, "results");
  const env = {...process.env};
  for (const key of Object.keys(env)) {
    if (/^(PASEO_|ELECTRON_|CODEX_|CLAUDE_|ANTHROPIC_|OPENAI_|GITHUB_|GH_)/i.test(key)) delete env[key];
  }
  const profile = join(root, "profile");
  Object.assign(env, {HOME:profile, USERPROFILE:profile, APPDATA:join(root,"roaming"), LOCALAPPDATA:join(root,"local")});
  const cli = (...args) => {
    const child = spawn.sync("paseo", [...args, "--home", home], {
      cwd:root, env, windowsHide:true, encoding:"utf8", timeout:60000,
    });
    if (child.error) throw child.error;
    if (child.status !== 0) throw Error("paseo " + args.join(" ") + ": " + child.stderr + child.stdout);
    return child.stdout.trim();
  };
  let started = false, passed = false;
  try {
    for (const path of [home, provider, results, profile, env.APPDATA, env.LOCALAPPDATA]) mkdirSync(path);
    writeFileSync(join(home, "config.json"), JSON.stringify({
      version:1, daemon:{listen, relay:{enabled:false}}, pluginsEnabled:true,
      // A fresh daemon otherwise downloads a speech model for every test run.
      features:{webUi:{enabled:true}, dictation:{enabled:false}, voiceMode:{enabled:false}},
      plugins:{
        "interactive-ui":{source:"directory", enabled:true, path:plugin},
        "ui-fixture":{source:"directory", enabled:true, path:provider},
      },
    }));
    writeFileSync(join(provider, "paseo-plugin.json"), JSON.stringify({
      id:"ui-fixture", name:"UI fixture", description:"Offline test replies", requirements:{paseo:">=0.20.0"},
    }));
    copyFileSync(new URL("provider.js", import.meta.url), join(provider, "index.server.ts"));
    mkdirSync(join(provider, "server"));
    writeFileSync(join(provider, "server", "answers.ts"), "export default " + JSON.stringify(answers));
    cli("daemon", "start", "--timeout", "45");
    started = true;
    const server = readFileSync(join(home, "server-id"), "utf8").trim();
    const status = JSON.parse(cli("daemon", "status", "--json"));
    assert.equal(status.serverId, server);
    const plugins = JSON.parse(cli("plugin", "ls", "--json"));
    for (const id of ["interactive-ui", "ui-fixture"]) {
      const item = plugins.find(p => p.id === id);
      assert.equal(item?.status, "running", id + ": " + item?.error);
      assert.equal(resolve(item.path), id === "interactive-ui" ? plugin : provider);
    }
    function chat(name, files = {}, protocol) {
      assert.match(name, /^[A-Za-z]+$/);
      assert.ok(Object.hasOwn(answers, name), name);
      const cwd = join(root, name);
      mkdirSync(cwd);
      for (const [file, body] of Object.entries(files)) writeFileSync(join(cwd, file), body);
      const flags = protocol ? ["--label","interactive-ui.protocol="+protocol] : [];
      const {agentId, status} = JSON.parse(cli("run", "--cwd", cwd, "--provider", "ui-fixture", ...flags,
        "--title", name, "--wait-timeout", "25s", "--json", "--new-workspace", "local", name));
      assert.equal(status, "completed", name);
      const session = JSON.parse(cli("ls", "--json")).find(s => s.id === agentId);
      assert.equal(session.provider, "ui-fixture/local");
      assert.equal(session.cwd, cwd);
      assert.ok(session.workspaceId);
      return session.workspaceId;
    }
    await run({port, server, chat, results, root});
    passed = true;
  } finally {
    if (started) cli("daemon", "stop");
    if (!passed && existsSync(results)) {
      console.error("Failure evidence:", results);
      writeFileSync(join(results, "answers.json"), JSON.stringify(answers, null, 2));
      const log = join(home, "daemon.log");
      if (existsSync(log)) copyFileSync(log, join(results, "daemon.log"));
    }
    const cleanup = {recursive:true, force:true, maxRetries:10, retryDelay:200};
    if (passed) await rm(root, cleanup);
    else for (const entry of readdirSync(root)) {
      if (entry !== "results") await rm(join(root, entry), cleanup);
    }
  }
}
