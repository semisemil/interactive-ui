import assert from "node:assert/strict";
import { appendFile, mkdtemp, rm, writeFile } from "node:fs/promises";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import test, { type TestContext } from "node:test";
import type { PluginServerContext } from "@getpaseo/plugin/server";

const pluginRoot = new URL("../", import.meta.url).href;
const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    try { return nextResolve(specifier, context); }
    catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ERR_MODULE_NOT_FOUND" ||
          !specifier.startsWith(".") || !context.parentURL?.startsWith(pluginRoot)) throw error;
      return nextResolve(specifier + ".ts", context);
    }
  },
});
const { readDataset } = await import("../server/data");
const { datasetPreferences, datasetRpc } = await import("../shared/dataset");
const { default: contribute } = await import("../index.server");
hooks.deregister();

async function workspace(t: TestContext) {
  const root = await mkdtemp(join(tmpdir(), "interactive-ui-limits-"));
  t.after(async () => {
    assert.equal(dirname(resolve(root)), resolve(tmpdir()));
    await rm(root, { recursive:true, force:true });
  });
  return root;
}

test("host dataset settings default to 2 MiB and allow at most 10 MiB", () => {
  assert.equal(datasetPreferences.scope, "host");
  const { schema } = datasetPreferences;
  assert.equal(schema.parse({}).maxFileMiB, 2);
  assert.equal(schema.parse({maxFileMiB:10}).maxFileMiB, 10);
  for (const maxFileMiB of [0, 2.5, 11, "10"]) assert.equal(schema.safeParse({maxFileMiB}).success, false);
});

test("the same dataset request uses the host limit on each load, never a client override", async t => {
  const cwd = await workspace(t);
  const request = { agentId: "file-reader", path: "notes.csv" };
  await writeFile(join(cwd, request.path), 'note\n"' + 'a'.repeat(2 * 1024 * 1024) + '""last"');
  assert.equal(datasetRpc.input.safeParse({ ...request, maxFileMiB: 10 }).success, false);

  let limit = 2;
  const host = { paseo: { agents: { ref: () => ({ refresh: async () => ({ agent: { cwd } }) }) } } };
  let load!: () => ReturnType<typeof readDataset>;
  const cleanup = contribute({
    registerSettings: (definition: { id: string }) => ({
      read: async () => {
        assert.equal(definition.id, datasetPreferences.id);
        return { status: "ready", values: { maxFileMiB: limit } };
      },
    }),
    addHook() {},
    handle(contract: { name: string }, handler: (input: typeof request, context: typeof host) => ReturnType<typeof readDataset>) {
      if (contract.name === datasetRpc.name) load = () => handler(request, host);
    },
  } as unknown as PluginServerContext);
  t.after(cleanup);
  await assert.rejects(load(), /2 MiB/);
  limit = 3;
  const result = await load();
  assert.equal(String(result.rows[0][0]).slice(-5), '"last');
  limit = 2;
  await assert.rejects(load(), /2 MiB/);
});

for (const [file, body, limit] of [["data.csv","name\n한글\n",3],["data.json",'[{"name":"한글"}]',10]] as const) {
  test(file + " checks UTF-8 bytes at the default and configured boundaries on each read", async t => {
    const root = await workspace(t);
    const path = join(root, file);
    const expected = {columns:["name"],rows:[["한글"]]};
    const MiB = 1024 * 1024;
    await writeFile(path, body + "\n".repeat(2 * MiB - Buffer.byteLength(body)));
    assert.deepEqual(await readDataset(root, file), expected);
    await appendFile(path, "\n");
    await assert.rejects(readDataset(root, file), /2\s*MiB/);
    await appendFile(path, "\n".repeat((limit - 2) * MiB - 1));
    assert.deepEqual(await readDataset(root, file, limit), expected);
    await assert.rejects(readDataset(root, file), /2\s*MiB/);
    await appendFile(path, "\n");
    await assert.rejects(readDataset(root, file, limit), new RegExp(limit + "\\s*MiB"));
  });
}

for (const width of [5, 200]) {
  test("CSV and sparse JSON allow " + (100_000 / width) + " rows by " + width + " columns but not one more row", async t => {
    const root = await workspace(t);
    // Removing separate axis limits does not remove the guard on the expanded rectangle.
    const height = 100_000 / width;
    const columns = Array.from({length:width}, (_, index) => "c" + index);
    const csvRow = ",".repeat(width - 1) + "end\n";
    const csv = columns.join(",") + "\n" + csvRow.repeat(height);
    const records = Array.from({length:height}, (_, index) => ({[columns[Math.min(index,width - 1)]]:"end"}));
    await writeFile(join(root,"table.csv"), csv);
    await writeFile(join(root,"sparse.json"), JSON.stringify(records));
    for (const file of ["table.csv","sparse.json"]) {
      const data = await readDataset(root, file);
      assert.deepEqual(data.columns, columns);
      assert.equal(data.rows.length, height);
      assert.deepEqual(data.rows.at(-1), [...Array(width - 1).fill(file === "table.csv" ? "" : null), "end"]);
    }
    await appendFile(join(root,"table.csv"), csvRow);
    await writeFile(join(root,"sparse.json"), JSON.stringify([...records, {c0:"extra"}]));
    for (const file of ["table.csv","sparse.json"]) {
      await assert.rejects(readDataset(root, file, 10), (error: Error) => {
        assert.match(error.message, /100,?000\s*cells/i);
        assert.doesNotMatch(error.message, /10,?000\s*rows|100\s*columns/i);
        return true;
      });
    }
  });
}
