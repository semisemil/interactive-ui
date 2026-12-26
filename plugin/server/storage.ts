import { randomUUID } from "node:crypto";
import { mkdir, open, readFile, rename, unlink } from "node:fs/promises";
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

export async function readText(file: string) {
  try {
    return await readFile(file, "utf8");
  } catch (error) {
    if (!missing(error)) throw error;
    return undefined;
  }
}

export async function readJson(file: string): Promise<unknown> {
  const text = await readText(file);
  return text === undefined ? undefined : JSON.parse(text);
}

async function createFile(file:string){
  try { return await open(file,"wx"); }
  catch(error){
    if(!missing(error))throw error;
    await mkdir(dirname(file),{recursive:true});
    return open(file,"wx");
  }
}

export async function writeJson(file: string, value: unknown, parts: {file:string;text:string}[] = []) {
  const text = JSON.stringify(value);
  const temporary = file + "." + randomUUID() + ".tmp";
  const staged:string[]=[];
  try {
    // Only the final rename makes these content-addressed files reachable.
    // Wait for all writes before rolling back a failed publication.
    const files=[{file:temporary,text},...parts];
    for(let i=0;i<files.length;i+=32){
      const results=await Promise.allSettled(files.slice(i,i+32).map(async part=>{
        try {
          const handle=await createFile(part.file);
          staged.push(part.file);
          try { await handle.writeFile(part.text,"utf8"); }
          finally { await handle.close(); }
        } catch(error){
          if(part.file===temporary || (error as NodeJS.ErrnoException).code!=="EEXIST" ||
            await readText(part.file)!==part.text)throw error;
        }
      }));
      for(const result of results)if(result.status==="rejected")throw result.reason;
    }
    await rename(temporary, file);
    return text;
  } catch (error) {
    // Preserve the write error even if cleanup itself fails.
    await Promise.allSettled(staged.map(path=>unlink(path)));
    throw error;
  }
}
