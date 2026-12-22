// Node's TAP reporter. Top-level durations include nested subtests.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

function readRun(path) {
  const bytes = readFileSync(path);
  // Windows PowerShell redirects native command output as UTF-16LE.
  const tap = bytes.toString(bytes[0] === 0xff ? "utf16le" : "utf8").replaceAll("\r","");
  const summary = tap.match(/\n1\.\.(\d+)\n# tests (\d+)\n# suites 0\n# pass (\d+)\n# fail 0\n# cancelled 0\n# skipped 0\n# todo 0\n# duration_ms (\d+(?:\.\d+)?)\s*$/);
  assert.ok(summary, path + ": expected a complete passing Node TAP run without skips");
  assert.equal(summary[2], summary[3], path + ": not all tests passed");
  const times = new Map();
  for (const [,name,ms] of tap.matchAll(/^ok \d+ - (.+)\n  ---\n  duration_ms: ([\d.]+)$/gm)) {
    assert.ok(!times.has(name), path + ": ambiguous top-level name: " + name);
    times.set(name, Number(ms));
  }
  assert.ok(times.size && times.size === Number(summary[1]), path + ": incomplete timing data");
  const inventory = Array.from(tap.matchAll(/^( *)ok \d+ - (.+)$/gm), ([,indent,name])=>indent+name).sort();
  assert.equal(inventory.length, Number(summary[2]), path + ": incomplete test list");
  return { times, inventory, total:Number(summary[4]) };
}

const paths = process.argv.slice(2);
assert.equal(paths.length, 2, "Usage: node tests/compare-timings.mjs before.tap after.tap");
const [before,after] = paths.map(readRun);
const names = new Set([...before.times.keys(), ...after.times.keys()]);
const rows = Array.from(names, name => {
  const a = before.times.get(name), b = after.times.get(name);
  return {name, before:a ?? "added", after:b ?? "removed",
    delta:a === undefined || b === undefined ? null : b-a};
});
console.log("before_ms\tafter_ms\tdelta_ms\ttest");
for (const row of rows.sort((a,b)=>Math.abs(b.delta)-Math.abs(a.delta))) {
  console.log([row.before,row.after,row.delta?.toFixed(2) ?? "-",row.name].join("\t"));
}
if (before.inventory.length !== after.inventory.length || before.inventory.some((name,i)=>name!==after.inventory[i])) {
  console.error("Different test inventories; no overall comparison.");
  process.exitCode = 1;
} else {
  console.log("Total ms:",before.total,"->",after.total);
}
