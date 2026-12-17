import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, unlink, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

// Each store owns a queue. A slow timeline append cannot block edits to a pane.
export class AgentQueue {
  private readonly tails = new Map<string, Promise<void>>();

  async run<T>(agentId: string, work: () => Promise<T>): Promise<T> {
    const previous = this.tails.get(agentId) ?? Promise.resolve();
    const next = previous.then(work);
    const settled = next.then(() => { }, () => { });
    this.tails.set(agentId, settled);
    try {
      return await next;
    } finally {
      if (this.tails.get(agentId) === settled) this.tails.delete(agentId);
    }
  }
}

function missing(error: unknown) {
  return typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT";
}

export async function readJson(file: string): Promise<unknown> {
  try {
    return JSON.parse(await readFile(file, "utf8"));
  } catch (error) {
    if (!missing(error)) throw error;
    return undefined;
  }
}

export async function writeJson(file: string, value: unknown) {
  await mkdir(dirname(file), { recursive: true });
  const temporary = file + "." + randomUUID() + ".tmp";
  try {
    await writeFile(temporary, JSON.stringify(value), "utf8");
    await rename(temporary, file);
  } catch (error) {
    // Preserve the write error even if cleanup itself fails.
    await unlink(temporary).catch(() => { });
    throw error;
  }
}
