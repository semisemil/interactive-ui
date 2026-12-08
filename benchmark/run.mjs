import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { performance } from "node:perf_hooks";
import { generate, message, model, config, minCallIntervalMs } from "./provider.mjs";
import { commonInstruction, workloads, verifySnapshot, verifyEdit } from "./tasks.mjs";

const root = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const flags = Object.fromEntries(args.map(arg => {
  const [key, ...parts] = arg.replace(/^--/, "").split("=");
  return [key, parts.join("=") || true];
}));
const trials = Number(flags.trials || 3);
const fromTrial = Number(flags.fromTrial || 1);
const workloadFilter = flags.workload ? String(flags.workload) : null;
if (!Number.isInteger(trials) || trials < 1 || trials > 10) throw new Error("trials must be 1..10");
const selected = String(flags.formats || "express,openui").split(",");
const tag = String(flags.tag || new Date().toISOString().replaceAll(":", "-"));
if (!/^[a-zA-Z0-9_.-]+$/.test(tag)) throw new Error("invalid tag");
const outputDirectory = path.join(root, "results", tag);
await fs.mkdir(outputDirectory, { recursive: true });
const adapterModules = {
  express: () => import("./a2ui.mjs"),
  direct: () => import("./a2ui.mjs"),
  openui: () => import("./openui.mjs"),
};
const loaded = {};
for (const format of selected) {
  if (!adapterModules[format]) throw new Error("Unknown format " + format);
  const module = await adapterModules[format]();
  loaded[format] = format === "direct" ? () => module.createDirectSession() : () => module.createSession();
}
const result = {
  createdAt: new Date().toISOString(), model, generationConfig: config, minCallIntervalMs, trials, fromTrial, selected, workloadFilter, sessions: [],
  notes: ["Provider usage is the source of truth. Each candidate starts a fresh conversation per workload.",
    "Full history is sent on each turn. UI semantic verification is independent of the adapter and does not claim native Paseo rendering.",
    "Latency is completed-model response time and end-to-end verified commit time, not first progressive render."],
};
const file = name => path.join(outputDirectory, name);
const save = async () => { await fs.writeFile(file("result.tmp.json"), JSON.stringify(result, null, 2), "utf8"); await fs.rename(file("result.tmp.json"),file("result.json")); };
await save();

function stableUsage(usage) {
  if (!usage || !Number.isFinite(usage.totalTokenCount) || !Number.isFinite(usage.promptTokenCount)) return null;
  return {
    input: usage.promptTokenCount, output: usage.candidatesTokenCount ?? 0,
    reasoning: usage.thoughtsTokenCount ?? null, cached: usage.cachedContentTokenCount ?? 0,
    total: usage.totalTokenCount,
  };
}

async function runSession(format, trial, workload) {
  const adapter = loaded[format]();
  if (!adapter?.prompt || typeof adapter.apply !== "function") throw new Error(format + " invalid adapter contract");
  const system = adapter.prompt + "\n\n" + commonInstruction;
  const session = { format, trial, workload: workload.id, system, turns: [], edits: [], status: "running", startedAt: new Date().toISOString() };
  result.sessions.push(session);
  await save();
  const history = [];
  let previousIds;
  let stopped = false;
  for (const [index, turn] of workload.turns.entries()) {
    const turnStarted = performance.now();
    const entry = { index, message: turn.message, attempts: [], expected: turn.expected, status: "failed" };
    session.turns.push(entry);
    history.push(message("user", turn.message));
    for (let attempt = 0; attempt < 2; attempt++) {
      const started = performance.now();
      let response;
      const providerFailures=[];
      const record = { attempt, status: "requesting", providerFailures, usage: null };
      entry.attempts.push(record);
      await save();
      // Provider failures do not count as UI-generation attempts. Retain each attempt and bound retries.
      for (let networkAttempt=0; networkAttempt<3; networkAttempt++) {
        try { response = await generate(system, history); break; }
        catch (error) {
          providerFailures.push({ message: error.message, status: error.status ?? null, response: error.providerResponse ?? null });
          await save();
          if (![429, 500, 502, 503, 504].includes(error.status) || networkAttempt===2) break;
          const retryInfo = error.providerResponse?.error?.details?.find(d=>d["@type"]==="type.googleapis.com/google.rpc.RetryInfo");
          const seconds = Number(String(retryInfo?.retryDelay ?? "0s").replace("s",""));
          await new Promise(r=>setTimeout(r, Math.max(1000*(networkAttempt+1), (Number.isFinite(seconds)?seconds:0)*1000+500)));
        }
      }
      if (!response) {
        record.status = "provider-error";
        await save();
        stopped = true;
        break;
      }
      Object.assign(record,{ raw:response.raw, finishReason:response.finishReason, modelVersion:response.modelVersion,
        latencyMs:response.latencyMs, usage:stableUsage(response.usage), usageMetadata:response.usage, provider:response.provider });
      await save();
      history.push(message("model", response.raw || "(empty)"));
      try {
        if (!response.raw || response.finishReason !== "STOP") throw Error("Generation did not complete: " + response.finishReason);
        const applied = await adapter.apply(response.raw);
        record.applied = applied;
        if (!applied?.ok) throw Error(applied?.errors?.join("; ") || "SDK rejected response");
        const ids = verifySnapshot(applied.snapshot, turn.expected, previousIds);
        previousIds = ids;
        record.status = "passed";
        record.verifiedCommitMs = Math.round(performance.now()-started);
        entry.status = "passed";
        entry.elapsedMs = Math.round(performance.now()-turnStarted);
        await save();
        break;
      } catch (error) {
        record.status = "failed";
        record.error = error.message;
        await save();
        if (attempt === 0) {
          history.push(message("user", "The UI did not satisfy the requested update: " + error.message.slice(0, 600) +
            ". Correct the result now, using supported syntax and only the necessary changes. Preserve existing component IDs and all unrelated values."));
        }
      }
    }
    if (stopped || entry.status !== "passed") { stopped = true; break; }
    for (const edit of workload.editsAfter[index] || []) {
      const before = adapter.snapshot();
      const component = before?.components?.find(c => c.type === edit.type);
      const record = { afterTurn: index, edit, before };
      session.edits.push(record);
      try {
        if (!component) throw Error("Target component missing");
        const operation = await adapter.edit(component.id, edit.prop, structuredClone(edit.value));
        record.result = operation;
        if (!operation?.ok) throw Error(operation?.errors?.join("; ") || "User edit failed");
        verifyEdit(operation.snapshot, edit, before);
        // All other component properties must stay unchanged.
        const expected = structuredClone(before.components);
        const changed = expected.find(c => c.id === component.id);
        changed.props[edit.prop] = structuredClone(edit.expected);
        if (changed.type === "Calculator" && "total" in changed.props) changed.props.total = changed.props.quantity * changed.props.unitPrice;
        for (const old of expected) {
          const current = operation.snapshot.components.find(c=>c.id===old.id);
          if (old.type!=="Column" && JSON.stringify(current?.props) !== JSON.stringify(old.props)) {
            // Object key order is not semantic; use the shared verification helper on exact semantic fields.
            verifySnapshot(operation.snapshot, expected.filter(c=>c.type!=="Column"), previousIds);
            break;
          }
        }
        record.status="passed";
      } catch (error) { record.status="failed"; record.error=error.message; stopped=true; break; }
    }
    await save();
    if (stopped) break;
  }
  session.status = !stopped && session.turns.length===workload.turns.length && session.turns.every(t=>t.status==="passed") && session.edits.every(e=>e.status==="passed") ? "passed" : "failed";
  session.finishedAt = new Date().toISOString();
  session.finalSnapshot=adapter.snapshot();
  return session;
}

function summarize(sessions) {
  const rows=[];
  for (const format of selected) for (const workload of workloads) {
    const scoped=sessions.filter(s=>s.format===format && s.workload===workload.id);
    const attempts=scoped.flatMap(s=>s.turns.flatMap(t=>t.attempts));
    const failures=attempts.flatMap(a=>a.providerFailures??[]);
    const failureUsage=failures.map(f=>stableUsage(f.response?.usageMetadata)).filter(Boolean);
    const usage=attempts.filter(a=>a.usage).map(a=>a.usage).concat(failureUsage);
    const sum=k=>usage.reduce((s,u)=>s+(u[k]??0),0);
    const passed=scoped.filter(s=>s.status==="passed").length;
    const turns=scoped.flatMap(s=>s.turns);
    const good=turns.filter(t=>t.status==="passed").length;
    const first=turns.filter(t=>t.attempts[0]?.status==="passed").length;
    const localEdits=scoped.flatMap(s=>s.edits);
    const perSession=scoped.map(s=>s.turns.flatMap(t=>t.attempts).reduce((sum,a)=>sum+((a.usage?.total??0)+(a.providerFailures??[]).reduce((n,f)=>n+(stableUsage(f.response?.usageMetadata)?.total??0),0)),0));
    rows.push({format, workload:workload.id, sessions:scoped.length, passed, expectedTurns:scoped.length*workload.turns.length,
      turns:turns.length, passedTurns:good, firstPassTurns:first, localEdits:localEdits.length, passedEdits:localEdits.filter(e=>e.status==="passed").length,
      attempts:attempts.length, measuredAttempts:usage.length, providerFailures:failures.length, unreportedProviderRequests:failures.length-failureUsage.length,
      missingUsage:attempts.filter(a=>a.raw!==undefined&&!a.usage).length+failures.length-failureUsage.length, input:sum("input"), output:sum("output"), reasoning:sum("reasoning"), cached:sum("cached"), total:sum("total"),
      tokensPerSuccessfulSession:passed ? Math.round(sum("total")/passed) : null,
      perSession, latencyMs:attempts.filter(a=>a.latencyMs!=null).reduce((s,a)=>s+a.latencyMs,0)});
  }
  return rows;
}

for (let trial=fromTrial; trial<=trials; trial++) {
  const order=trial%2===1?selected:[...selected].reverse();
  for (const workload of workloads.filter(w=>!workloadFilter||w.id===workloadFilter)) {
    for (const format of order) {
      console.log(`START trial=${trial} format=${format} workload=${workload.id}`);
      try {
        const session=await runSession(format,trial,workload);
        // The session is retained as it runs, including interrupted attempts.
        result.summary=summarize(result.sessions);
        console.log(`END trial=${trial} format=${format} workload=${workload.id} status=${session.status} turns=${session.turns.filter(t=>t.status==="passed").length}/${workload.turns.length}`);
      } catch (error) {
        const existing = result.sessions.find(s=>s.format===format&&s.trial===trial&&s.workload===workload.id);
        if (existing) {existing.status="failed";existing.error=error.stack;} else result.sessions.push({format,trial,workload:workload.id,status:"failed",turns:[],edits:[],error:error.stack});
        console.log(`ERROR trial=${trial} format=${format} workload=${workload.id}: ${error.message}`);
      }
      result.summary=summarize(result.sessions);
      await save();
    }
  }
}
await fs.writeFile(file("summary.json"), JSON.stringify(result.summary,null,2), "utf8");
console.log("RESULT " + path.relative(root,file("result.json")));






