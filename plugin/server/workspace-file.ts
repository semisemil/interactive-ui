import { open, realpath, stat } from "node:fs/promises";
import { join, parse, sep } from "node:path";
import { validSegment, workspaceParts } from "../shared/workspace-path.ts";

function localParts(path: string) {
  const { root } = parse(path);
  if (!root || /^[\\/]{2}/.test(path) || (sep === "\\" && !/^[a-z]:[\\/]$/i.test(root)))
    throw Error("A local workspace is required.");
  const rest = path.slice(root.length);
  if (sep === "\\") return [root[0] + ":\\", ...rest.split(/[\\/]/).filter(Boolean)];
  return [root, ...rest.split(sep).filter(Boolean)];
}

export function canonicalChild(root: string, file: string) {
  const parent = localParts(root), child = localParts(file);
  return child.length > parent.length && parent.every((part, i) => child[i] === part)
    && child.slice(parent.length).every(validSegment);
}

export async function readWorkspaceFile<F extends string>(cwd: string, path: string, limit: number,
  format: (path: string) => F | undefined, requireMatch = true) {
  localParts(cwd);
  const parts = workspaceParts(path), requested = format(path);
  if (!parts || !requested) throw Error("Use a supported relative path inside the workspace.");
  let failure = "File not found or inaccessible in this workspace.";
  try {
    const root = await realpath(cwd);
    localParts(root);
    const target = join(root, ...parts);
    const file = await realpath(target);
    const resolved = format(file);
    if (!canonicalChild(root, file) || !resolved || (requireMatch && requested !== resolved)) throw Error();
    const info = await stat(file);
    if (!info.isFile()) throw Error();
    if (info.size < 1 || info.size > limit) {
      failure = "File is empty or exceeds " + limit / 1048576 + " MiB.";
      throw Error();
    }
    const handle = await open(file, "r");
    failure = "The file changed during the read. Try again.";
    try {
      const verify = async () => {
        for (const s of [await handle.stat(), await stat(file)]) {
          if (!s.isFile() || s.dev !== info.dev || s.ino !== info.ino ||
              s.size !== info.size || s.mtimeMs !== info.mtimeMs) throw Error();
        }
        if (await realpath(target) !== file) throw Error();
      };
      await verify();
      const bytes = Buffer.alloc(info.size + 1);
      let size = 0;
      while (size < bytes.length) {
        const { bytesRead } = await handle.read(bytes, size, bytes.length - size, size);
        if (!bytesRead) break;
        size += bytesRead;
      }
      await verify();
      if (size !== info.size) throw Error();
      return { bytes: bytes.subarray(0, size), format: resolved };
    } finally { await handle.close(); }
  } catch { throw Error(failure); }
}
