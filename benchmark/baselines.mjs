import fs from "node:fs/promises";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { registerHooks, stripTypeScriptTypes } from "node:module";
import assert from "node:assert/strict";
import { generate, message, model, config, minCallIntervalMs } from "./provider.mjs";
import { workloads } from "./tasks.mjs";

const directory = path.dirname(fileURLToPath(import.meta.url));
const defaultGenuiPath = "C:/Users/semif/.paseo/plugins/genui/c62ce74c-54fc-4f8d-b179-16c62a77589d/node_modules/paseo-plugin-genui";
const genuiPath = path.resolve(process.env.GENUI_PLUGIN_DIR || defaultGenuiPath);
const sharedRoot = pathToFileURL(path.join(genuiPath, "shared") + path.sep).href;
const pkg = JSON.parse(readFileSync(path.join(genuiPath, "package.json"), "utf8"));
assert.equal(pkg.version, "0.3.3", "Baseline requires installed GenUI 0.3.3");

// The installed package contains its original TypeScript sources rather than a Node distribution.
// Load those sources through Node 22's built-in transformation and resolve only their extensionless imports.
registerHooks({
  resolve(specifier, context, nextResolve) {
    try { return nextResolve(specifier, context); }
    catch (error) {
      if (["ERR_MODULE_NOT_FOUND", "ERR_UNSUPPORTED_DIR_IMPORT"].includes(error.code) &&
          specifier.startsWith(".") && context.parentURL?.startsWith(sharedRoot)) {
        for (const candidate of [specifier + ".ts", specifier + "/index.ts"]) {
          try { return nextResolve(candidate, context); } catch {}
        }
      }
      throw error;
    }
  },
  load(url, context, nextLoad) {
    if (url.startsWith(sharedRoot) && url.endsWith(".ts")) {
      return { format: "module", source: stripTypeScriptTypes(readFileSync(fileURLToPath(url), "utf8"), { mode: "transform" }), shortCircuit: true };
    }
    return nextLoad(url, context);
  },
});

const instructions = await import(sharedRoot + "instructions.ts");
const core = await import(sharedRoot + "core/index.ts");
const fallback = await import(sharedRoot + "fallback.ts");
const facts = [
  "Preserve all supplied facts and exact item IDs, titles, dates, statuses and ordering.",
  "Return the entire current dashboard or task/schedule contents on each request, not a patch. Reveal all requested current facts, including unchanged items.",
  "Use explicit item IDs, item descriptions, true/false completion, ISO dates and status strings in each item row. For the chart and comparison, associate each label/name with its exact numeric value.",
  "Show the selected choice explicitly; show calculator quantity, unit price and calculated total. Do not refer to tools or files that do not exist.",
].join("\n");
const system = {
  text: "You are preparing a concise plain-text or Markdown answer. Do not use UI code. " +
    "Interactive binding requirements in a user message are represented as initial/current text values only. " +
    "Treat each user edit description as an actual user edit.\n" + facts,
  genui: instructions.buildFullInstructions(true) + "\n\n" + facts +
    "\nUse GenUI's fenced ui language for all visible structured content. Do not use an app HTML block or external data. For this baseline there is no separate permanent working pane: redraw the full current view from conversation context on every follow-up.",
};

function normalizeText(value) {
  return String(value).replaceAll("**", "").replaceAll("`", "").replace(/\s+/g, " ").trim().toLowerCase();
}

function containsNumber(value, number) {
  // Numeric equality, not lexical equality: currency displays 12 and 12.00
  // represent the same value. Do not accept 120 or 12.01 as 12.
  return [...String(value).matchAll(/(?<![0-9.])-?\d+(?:\.\d+)?(?![0-9.])/g)]
    .some(match => Number(match[0]) === number);
}

function containsTerm(value, term) {
  const clean = normalizeText(value);
  const wanted = normalizeText(term);
  if (/^[a-z]+\d*$/.test(wanted)) {
    return new RegExp("(?<![a-z0-9])" + wanted + "(?![a-z0-9])").test(clean);
  }
  return clean.includes(wanted);
}
function findFactRow(lines, terms, numeric = [], previousRow = -1) {
  return lines.findIndex((line, index) => index > previousRow &&
    terms.every(term => containsTerm(line, term)) &&
    numeric.every(number => containsNumber(line, number)));
}

function requireFactRow(lines, terms, numeric = [], previousRow = -1) {
  const index = findFactRow(lines, terms, numeric, previousRow);
  assert.ok(index >= 0, "Missing ordered factual row: " + [...terms, ...numeric].join(", "));
  return index;
}

function stateMatches(line, done) {
  const clean = normalizeText(line);
  if (/\bfalse\b|\bnot done\b|\bunchecked\b|\bincomplete\b|\[ \]|☐|✗|✕|✘|✖|\bpending\b/.test(clean)) return !done;
  if (/\btrue\b|\bcomplete(?:d)?\b|\bdone\b|\bchecked\b|\[x\]|✓|☑|✅/.test(clean)) return done;
  return false;
}

export function verifyFacts(text, expected) {
  const lines = text.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  const normalized = normalizeText(text);
  for (const component of expected) {
    const props = component.props;
    assert.ok(normalized.includes(normalizeText(props.title)), "Missing title " + props.title);
    switch (component.type) {
      case "Todo": {
        let previous = -1;
        for (const item of props.items) {
          let row = findFactRow(lines, [item.id, item.text], [], previous);
          while (row >= 0 && !stateMatches(lines[row], item.done)) row = findFactRow(lines, [item.id, item.text], [], row);
          assert.ok(row >= 0, "Missing ordered Todo row for " + item.id + " done=" + item.done);
          previous = row;
        }
        // Any extra explicit task ID on a displayed row is a factual error.
        for (const line of lines) {
          for (const id of line.match(/\bt\d+\b/gi) || []) assert.ok(props.items.some(item => item.id === id.toLowerCase()), "Unexpected Todo ID " + id);
        }
        break;
      }
      case "Plan": {
        let previous = -1;
        for (const item of props.items) {
          previous = requireFactRow(lines, [item.id, item.text, item.date, item.status], [], previous);
        }
        for (const line of lines) {
          for (const id of line.match(/\bp\d+\b/gi) || []) assert.ok(props.items.some(item => item.id === id.toLowerCase()), "Unexpected Plan ID " + id);
        }
        break;
      }
      case "Chart": {
        let previous = -1;
        for (const [index, label] of props.labels.entries()) previous = requireFactRow(lines, [label], [props.values[index]], previous);
        break;
      }
      case "Comparison": {
        let previous = -1;
        for (const item of props.rows) previous = requireFactRow(lines, [item.name], [item.value], previous);
        break;
      }
      case "ChoiceForm":
        for (const option of props.options) assert.ok(normalized.includes(normalizeText(option)), "Missing choice " + option);
        assert.ok(lines.some(line => normalizeText(line).includes(normalizeText(props.selected)) &&
          (normalizeText(line).includes(normalizeText(props.title)) || /selected|default|initial|\[x\]|✓|✅/i.test(line))),
        "Missing explicit current choice");
        break;
      case "Calculator":
        requireFactRow(lines, ["quantity"], [props.quantity]);
        requireFactRow(lines, ["unit price"], [props.unitPrice]);
        requireFactRow(lines, ["total"], [props.quantity * props.unitPrice]);
        break;
      default: throw new Error("Unknown expected component " + component.type);
    }
  }
  return true;
}

function reachableNodes(roots) {
  const nodes = [];
  function visit(value, headings) {
    if (Array.isArray(value)) {
      for (const item of value) visit(item, headings);
    } else if (value?.kind === "node") {
      const props = value.props;
      const titles = [...headings, props.title, props.label].filter(item => typeof item === "string");
      nodes.push({ type: value.type, props, titles });
      if (value.type === "Tabs" && Array.isArray(props.children)) {
        for (const [index, child] of props.children.entries()) visit(child, [...titles, props.labels?.[index]].filter(Boolean));
      } else for (const prop of Object.values(props)) visit(prop, titles);
    }
  }
  visit(roots, []);
  return nodes;
}

const bindingValue = value => value?.kind === "binding" ? value.value : value;
const titleMatches = (node, title) => node.titles.some(item => normalizeText(item) === normalizeText(title));
const equal = (left, right) => {
  try { assert.deepEqual(left, right); return true; } catch { return false; }
};

function verifyGenuiFacts(markdown, roots, expected) {
  const nodes = reachableNodes(roots);
  for (const component of expected) {
    const props = component.props;
    if (component.type === "ChoiceForm") {
      const match = nodes.find(node => ["Choice", "Radio", "Select"].includes(node.type) && titleMatches(node, props.title) &&
        equal(node.props.options, props.options) && bindingValue(node.props.value) === props.selected);
      if (match) continue;
    }
    if (["Todo", "Plan"].includes(component.type)) {
      // EditableTable's actual evaluated binding contains the visible data. Its
      // Markdown projection may use checkmark glyphs or omit renderer-only state.
      const keys = Object.keys(props.items[0] || {});
      const match = nodes.find(node => {
        if (node.type !== "EditableTable" || !titleMatches(node, props.title)) return false;
        const rows = bindingValue(node.props.value);
        const columns = node.props.columns?.map(column => typeof column === "string" ? column : column.key) || [];
        if (!Array.isArray(rows) || !keys.every(key => columns.includes(key))) return false;
        return equal(rows.map(row => Object.fromEntries(keys.map(key => [key, row[key]]))), props.items);
      });
      if (match) continue;
    }
    verifyFacts(markdown, [component]);
  }
}

async function validateGenui(raw, expected) {
  const fences = fallback.findFences(raw.split("\n"));
  assert.ok(fences.some(fence => fence.language === "ui"), "Missing GenUI ui block");
  assert.ok(!fences.some(fence => fence.language === "app"), "Unexpected app HTML block");
  const rendered = [];
  const roots = [];
  for (const fence of fences.filter(fence => fence.language === "ui")) {
    assert.ok(fence.closed, "Unclosed GenUI code fence");
    const result = await fallback.specProblems(fence.body, async request => ({ ok: false, error: "Benchmark has no external files: " + request.path }));
    assert.equal(result.problems.length, 0, result.problems.join("; "));
    roots.push(...result.roots);
    rendered.push(core.specToMarkdown(fence.body));
  }
  const markdown = rendered.join("\n\n");
  verifyGenuiFacts(markdown, roots, expected);
  return { markdown, roots };
}

const args = Object.fromEntries(process.argv.slice(2).map(arg => {
  const [key, ...parts] = arg.replace(/^--/, "").split("=");
  return [key, parts.join("=") || true];
}));
const trials = Number(args.trials || 3);
const tag = String(args.tag || "baselines-20261208");
const selected = String(args.formats || "text,genui").split(",");
assert.ok(Number.isInteger(trials) && trials > 0 && trials <= 10);
assert.ok(/^[a-zA-Z0-9_.-]+$/.test(tag));
assert.ok(selected.every(format => system[format]));
const resultDirectory = path.join(directory, "results", tag);

async function atomicWriteJson(destination, value) {
  const temporary = destination + ".tmp-" + process.pid;
  await fs.writeFile(temporary, JSON.stringify(value, null, 2), "utf8");
  for (let attempt = 0; ; attempt++) {
    try { await fs.rename(temporary, destination); return; }
    catch (error) {
      if (!['EPERM', 'EBUSY', 'EACCES'].includes(error.code) || attempt >= 4) throw error;
      await new Promise(resolve => setTimeout(resolve, 100 * (attempt + 1)));
    }
  }
}

if (args["dry-run"]) {
  const expected = workloads.find(workload => workload.id === "inline").turns[0].expected;
  const raw = ['`'.repeat(3)+"ui",
    '$choice = "Basic"', '$count = 3',
    'Card("Dashboard", [Chart("bar", ["A","B","C"], {"Sales":[12,24,18]}), Table(["Costs","Value"], [["Local",9],["Remote",17]]), Choice($choice,["Basic","Pro"],label:"Choose plan"), Card("Estimate",[Slider($count,1,10,label:"Quantity"), Metric("Unit price","12"),Metric("Total",$count*12)])])',
    '`'.repeat(3)].join("\n");
  const evaluated = await validateGenui(raw, expected);
  verifyFacts(evaluated.markdown, expected);
  assert.throws(() => verifyFacts(evaluated.markdown.replace("| A | 12 |", "| A | 19 |"), expected));
  assert.ok(containsNumber("$12.00", 12));
  assert.ok(containsNumber("$36.00", 36));
  assert.ok(!containsNumber("$12.01", 12));
  const work = workloads.find(workload => workload.id === "persistent").turns[0].expected;
  const workMarkdown = "**Tasks**\n| t1 | Collect requirements | false |\n| t2 | Design surface | false |\n| t3 | Review | false |\n**Schedule**\n| p1 | Design | 2026-12-08 | in-progress |\n| p2 | Implement | 2026-12-12 | pending |";
  verifyFacts(workMarkdown, work);
  assert.throws(() => verifyFacts(workMarkdown.replace("requirements | false", "requirements | true"), work));
  const state = work.map(component => JSON.stringify(component.props.items));
  const genuiWork = ["```ui", "$todos = " + state[0], "$plan = " + state[1],
    'Card("Tasks", [EditableTable($todos, ["id", "text", {key:"done",type:"boolean"}])])',
    'Card("Schedule", [EditableTable($plan, ["id", "text", "date", "status"])])', "```"].join("\n");
  await validateGenui(genuiWork, work);
  await assert.rejects(() => validateGenui(genuiWork.replace('"done":false', '"done":true'), work));
  const choice = ["```ui", '$choice = "Basic"', 'Card("Choose plan", [Choice($choice,["Basic","Pro"], label:"Plan tier")])', "```"].join("\n");
  await validateGenui(choice, [expected.find(component => component.type === "ChoiceForm")]);
  await assert.rejects(() => validateGenui(choice.replace('$choice = "Basic"', '$choice = "Pro"'), [expected.find(component => component.type === "ChoiceForm")]));
  console.log("Dry-run passed: installed GenUI prompt chars=" + system.genui.length + ", core parser/evaluator and positive/negative factual scoring");
  process.exit(0);
}

if (args["rescore-initial"]) {
  const earlier = JSON.parse(await fs.readFile(path.join(directory, "results", "baselines-20261208", "result.json"), "utf8"));
  const rescored = [];
  for (const session of earlier.sessions) {
    for (const turn of session.turns) for (const attempt of turn.attempts) {
      if (!attempt.raw || attempt.finishReason !== "STOP") continue;
      const observation = { trial: session.trial, format: session.format, workload: session.workload,
        turn: turn.index, attempt: attempt.attempt, priorStatus: attempt.status, priorError: attempt.error };
      try {
        if (session.format === "genui") await validateGenui(attempt.raw, turn.expected);
        else verifyFacts(attempt.raw, turn.expected);
        observation.correctedStatus = "passed";
      } catch (error) {
        observation.correctedStatus = "failed";
        observation.correctedError = error.message;
      }
      rescored.push(observation);
    }
  }
  await fs.mkdir(resultDirectory, { recursive: true });
  await atomicWriteJson(path.join(resultDirectory, "prior-rescore.json"), rescored);
  console.log(JSON.stringify(rescored.filter(observation => observation.priorStatus !== observation.correctedStatus), null, 2));
  process.exit(0);
}

if (args["rescore-final"]) {
  const observed = JSON.parse(await fs.readFile(path.join(resultDirectory, "result.json"), "utf8"));
  const evaluations = [];
  for (const session of observed.sessions) {
    const expectedTurns = workloads.find(workload => workload.id === session.workload).turns.length;
    const turns = [];
    for (const turn of session.turns) {
      const attempts = [];
      let firstValid = null;
      for (const attempt of turn.attempts) {
        const verdict = { attempt: attempt.attempt, observedStatus: attempt.status, observedError: attempt.error, usage: attempt.usage };
        try {
          assert.ok(attempt.raw && attempt.finishReason === "STOP", "No complete model response");
          if (session.format === "genui") await validateGenui(attempt.raw, turn.expected);
          else verifyFacts(attempt.raw, turn.expected);
          verdict.correctedStatus = "passed";
          if (firstValid === null) firstValid = attempts.length;
        } catch (error) {
          verdict.correctedStatus = "failed";
          verdict.correctedError = error.message;
        }
        attempts.push(verdict);
      }
      turns.push({ index: turn.index, attempts, firstValid, status: firstValid === null ? "failed" : "passed" });
    }
    const correctedStatus = turns.length === expectedTurns && turns.every(turn => turn.status === "passed") ? "passed" : "failed";
    evaluations.push({ format: session.format, trial: session.trial, workload: session.workload, observedStatus: session.status, correctedStatus, expectedTurns, turns });
  }
  const correctedSummary = observed.summary.map(row => {
    const sessions = evaluations.filter(item => item.format === row.format && item.workload === row.workload);
    const turns = sessions.flatMap(session => session.turns);
    const passed = sessions.filter(session => session.correctedStatus === "passed").length;
    // For one-turn workloads the actual prefix through first valid can be
    // measured without projecting alternate history for subsequent turns.
    const tokensThroughFirstValid = row.workload === "inline" ? sessions.map(session => session.turns.flatMap(turn =>
      turn.firstValid === null ? turn.attempts : turn.attempts.slice(0, turn.firstValid + 1)).reduce((sum, attempt) => sum + (attempt.usage?.total ?? 0), 0)) : null;
    return { ...row, correctedPassed: passed, correctedPassedTurns: turns.filter(turn => turn.status === "passed").length,
      correctedFirstPassTurns: turns.filter(turn => turn.firstValid === 0).length,
      graderFalseNegatives: turns.flatMap(turn => turn.attempts).filter(attempt => attempt.observedStatus === "failed" && attempt.correctedStatus === "passed").length,
      observedTokensPerCorrectedSuccessfulSession: passed ? Math.round(row.total / passed) : null,
      tokensThroughFirstValid,
      tokensThroughFirstValidPerSuccessfulSession: tokensThroughFirstValid && passed ? Math.round(tokensThroughFirstValid.reduce((sum, value) => sum + value, 0) / passed) : null,
    };
  });
  await atomicWriteJson(path.join(resultDirectory, "corrected-scoring.json"), evaluations);
  await atomicWriteJson(path.join(resultDirectory, "corrected-summary.json"), correctedSummary);
  console.log(JSON.stringify(correctedSummary, null, 2));
  process.exit(0);
}

await fs.mkdir(resultDirectory, { recursive: true });
const resultPath = path.join(resultDirectory, "result.json");
let result;
try {
  result = JSON.parse(await fs.readFile(resultPath, "utf8"));
  assert.deepEqual({ model: result.model, config: result.generationConfig, trials: result.trials, selected: result.selected },
    { model, config, trials, selected }, "Existing run metadata differs");
  assert.deepEqual(result.system, system, "Existing run prompt differs");
} catch (error) {
  if (error.code !== "ENOENT") throw error;
  result = {
    createdAt: new Date().toISOString(), model, generationConfig: config, minCallIntervalMs, trials, selected,
    genui: { version: pkg.version, path: genuiPath, prompt: "buildFullInstructions(true) plus redraw/factual constraints" },
    system, sessions: [],
    notes: [
      "Product baselines only, not competing persistent Surface protocols.",
      "Text ignores reactive requirements; GenUI regenerates complete inline UI from history.",
      "Factual rows and GenUI actual compiler/evaluator are checked; no native display, persistence, local interactions or visual evaluation.",
      "Provider usage includes full history, native GenUI instruction, successful generation, model repair attempts and provider metadata.",
    ],
  };
}
function stableUsage(usage) {
  if (!usage || !Number.isFinite(usage.totalTokenCount) || !Number.isFinite(usage.promptTokenCount)) return null;
  return { input: usage.promptTokenCount, output: usage.candidatesTokenCount ?? 0, reasoning: usage.thoughtsTokenCount ?? null,
    cached: usage.cachedContentTokenCount ?? 0, total: usage.totalTokenCount };
}

function summarize() {
  return selected.flatMap(format => workloads.map(workload => {
    const sessions = result.sessions.filter(session => session.format === format && session.workload === workload.id);
    const attempts = sessions.flatMap(session => session.turns.flatMap(turn => turn.attempts));
    const usage = attempts.map(attempt => attempt.usage).filter(Boolean);
    const sum = key => usage.reduce((total, record) => total + (record[key] ?? 0), 0);
    const passed = sessions.filter(session => session.status === "passed").length;
    const turns = sessions.flatMap(session => session.turns);
    return { format, workload: workload.id, sessions: sessions.length, passed, expectedTurns: sessions.length * workload.turns.length,
      turns: turns.length, passedTurns: turns.filter(turn => turn.status === "passed").length,
      firstPassTurns: turns.filter(turn => turn.attempts[0]?.status === "passed").length,
      attempts: attempts.length, measuredAttempts: usage.length, missingUsage: attempts.length - usage.length,
      providerFailures: attempts.reduce((total, attempt) => total + (attempt.providerFailures?.length ?? 0), 0),
      input: sum("input"), output: sum("output"), reasoning: sum("reasoning"), cached: sum("cached"), total: sum("total"),
      tokensPerSuccessfulSession: passed ? Math.round(sum("total") / passed) : null,
      perSession: sessions.map(session => session.turns.flatMap(turn => turn.attempts).reduce((sum, attempt) => sum + (attempt.usage?.total ?? 0), 0)),
      latencyMs: attempts.filter(attempt => attempt.latencyMs != null).reduce((sum, attempt) => sum + attempt.latencyMs, 0),
    };
  }));
}
const save = async () => {
  result.summary = summarize();
  await atomicWriteJson(resultPath, result);
  await atomicWriteJson(path.join(resultDirectory, "summary.json"), result.summary);
};

async function runSession(format, trial, workload) {
  const session = { format, trial, workload: workload.id, startedAt: new Date().toISOString(), status: "running", turns: [] };
  result.sessions.push(session);
  await save();
  const history = [];
  let stopped = false;
  for (const [index, turn] of workload.turns.entries()) {
    const record = { index, message: turn.message, expected: turn.expected, attempts: [], status: "failed" };
    session.turns.push(record);
    history.push(message("user", turn.message));
    for (let attempt = 0; attempt < 2; attempt++) {
      const providerFailures = [];
      let response;
      for (let networkAttempt = 0; networkAttempt < 3; networkAttempt++) {
        try { response = await generate(system[format], history); break; }
        catch (error) {
          providerFailures.push({ message: error.message, status: error.status ?? null, response: error.providerResponse ?? null });
          if (![429, 500, 502, 503, 504].includes(error.status) || networkAttempt === 2) break;
          await new Promise(resolve => setTimeout(resolve, 1000 * (networkAttempt + 1)));
        }
      }
      if (!response) {
        record.attempts.push({ attempt, status: "provider-error", providerFailures, usage: null });
        stopped = true;
        await save();
        break;
      }
      const measured = { attempt, raw: response.raw, finishReason: response.finishReason, modelVersion: response.modelVersion,
        latencyMs: response.latencyMs, usage: stableUsage(response.usage), usageMetadata: response.usage, providerFailures, provider: response.provider };
      record.attempts.push(measured);
      history.push(message("model", response.raw || "(empty)"));
      try {
        assert.ok(response.raw && response.finishReason === "STOP", "Generation incomplete: " + response.finishReason);
        if (format === "genui") measured.rendered = await validateGenui(response.raw, turn.expected);
        else verifyFacts(response.raw, turn.expected);
        measured.status = record.status = "passed";
      } catch (error) {
        measured.status = "failed";
        measured.error = error.message;
        if (attempt === 0) history.push(message("user", "The view failed factual or rendering validation: " + error.message.slice(0, 600) +
          ". Correct it by returning the entire current view with exact supplied data, preserving all original and user-edited values. Explicitly show IDs, true/false, ISO dates, statuses, label-value pairs, selected choice, quantity, unit price and calculated total as applicable."));
      }
      await save();
      if (record.status === "passed") break;
    }
    if (stopped || record.status !== "passed") { stopped = true; break; }
  }
  session.status = !stopped && session.turns.length === workload.turns.length ? "passed" : "failed";
  session.finishedAt = new Date().toISOString();
  await save();
  console.log("END " + JSON.stringify({ trial, format, workload: workload.id, status: session.status, turns: session.turns.filter(turn => turn.status === "passed").length }));
}

for (let trial = 1; trial <= trials; trial++) {
  const order = trial % 2 === 1 ? selected : [...selected].reverse();
  for (const workload of workloads) {
    for (const format of order) {
      if (result.sessions.some(session => session.format === format && session.trial === trial && session.workload === workload.id)) continue;
      console.log("START " + JSON.stringify({ trial, format, workload: workload.id }));
      await runSession(format, trial, workload);
    }
  }
}
await save();
console.log("RESULT " + resultPath);

