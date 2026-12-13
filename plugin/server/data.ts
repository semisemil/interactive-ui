import { open, realpath, stat } from "node:fs/promises";
import { extname, isAbsolute, join, relative, sep } from "node:path";
import type { Dataset } from "../shared/dataset";
import { decimalNumber } from "../shared/decimal";

type Scalar = Dataset["rows"][number][number];
const maxBytes = 2 * 1024 * 1024;
const maxRows = 10000;
const maxColumns = 100;
const maxCells = 100000;

function checkSize(rows: number, columns: number) {
  if (rows > maxRows || columns > maxColumns || rows * columns > maxCells)
    throw Error("Dataset exceeds 10,000 rows, 100 columns or 100,000 cells.");
}

function valueOf(text: string): Scalar {
  // Preserve IDs such as 007 and integers outside JS's exact range.
  if (!/^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?$/.test(text)) return text;
  const n = decimalNumber(text);
  return typeof n === "number" && (!Number.isInteger(n) || Number.isSafeInteger(n)) ? n : text;
}

function parseCsv(text: string): Dataset {
  let columns: string[] = [];
  const rows: Scalar[][] = [];
  let row: string[] = [], field = "", quoted = false, closed = false;
  function finishField() {
    row.push(field);
    if (row.length > maxColumns) checkSize(rows.length, row.length);
    field = ""; closed = false;
  }
  function finishRow() {
    if (!row.length && !field && !closed) return;
    finishField();
    if (!columns.length) {
      columns = row.map(name => name.trim());
      if (columns.some(name => !name) || new Set(columns).size !== columns.length)
        throw Error("CSV needs unique, non-empty column names.");
    } else {
      if (row.length !== columns.length) throw Error("CSV row " + (rows.length + 2) + " does not match its header.");
      checkSize(rows.length + 1, columns.length);
      rows.push(row.map(valueOf));
    }
    row = [];
  }
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch !== '"') field += ch;
      else if (text[i + 1] === '"') { field += '"'; i++; }
      else { quoted = false; closed = true; }
    } else if (ch === ",") finishField();
    else if (ch === "\r" || ch === "\n") {
      finishRow();
      if (ch === "\r" && text[i + 1] === "\n") i++;
    } else if (closed) throw Error("Unexpected text after a quoted CSV field.");
    else if (ch === '"') {
      if (field) throw Error("Unexpected quote inside an unquoted CSV field.");
      quoted = true;
    } else field += ch;
  }
  if (quoted) throw Error("Unclosed quoted CSV field.");
  finishRow();
  if (!columns.length) throw Error("CSV needs a header.");
  return { columns, rows };
}

function parseJson(text: string): Dataset {
  let records: unknown;
  try {
    // Read the token before a rounded JSON number becomes irreversible.
    records = JSON.parse(text, (_key, value, context?: { source?: string }) =>
      typeof value === "number" && Number.isFinite(value) && context?.source ? valueOf(context.source) : value);
  }
  catch { throw Error("Invalid JSON. Expected an array of objects."); }
  if (!Array.isArray(records) || !records.length) throw Error("JSON needs a non-empty array of objects.");
  const keys = new Set<string>();
  for (const record of records) {
    if (!record || typeof record !== "object" || Array.isArray(record)) throw Error("Every JSON row must be an object.");
    for (const [key, value] of Object.entries(record)) {
      if (!key.trim()) throw Error("Column names cannot be empty.");
      if (value !== null && typeof value !== "string" && typeof value !== "boolean" && !Number.isFinite(value))
        throw Error("JSON cells must be text, finite numbers, booleans or null.");
      keys.add(key);
      checkSize(records.length, keys.size);
    }
  }
  if (!keys.size) throw Error("JSON rows need at least one column.");
  const columns = [...keys];
  return { columns, rows: records.map(row => columns.map(key => Object.hasOwn(row, key) ? row[key] : null)) };
}

function validatePath(path: string) {
  const parts = path.split(/[\\/]/);
  if (isAbsolute(path) || /[:\x00-\x1f]/.test(path) || parts.some(part =>
    !part || part.startsWith(".") || /[ .]$/.test(part) || /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(part)))
    throw Error("Use a relative path inside the workspace, without hidden or parent directories.");
  const extension = extname(path).toLowerCase();
  if (extension !== ".csv" && extension !== ".json") throw Error("Only CSV and JSON files are supported.");
  return parts;
}

export async function readDataset(cwd: string, path: string): Promise<Dataset> {
  // Never resolve against a client-supplied root or the daemon's own cwd.
  if (!isAbsolute(cwd) || /^[\\/]{2}/.test(cwd)) throw Error("A local workspace is required.");
  const parts = validatePath(path.replace(/^\.([\\/])/, ""));
  const root = await realpath(cwd);
  if (/^[\\/]{2}/.test(root)) throw Error("A local workspace is required.");
  const target = join(root, ...parts);
  let file: string;
  try { file = await realpath(target); }
  catch { throw Error("File not found or inaccessible in this workspace."); }
  const resolved = relative(root, file);
  if (isAbsolute(resolved) || resolved === ".." || resolved.startsWith(".." + sep))
    throw Error("The file resolves outside the workspace.");
  validatePath(resolved);
  const info = await stat(file);
  if (!info.isFile()) throw Error("The path must point to a regular file.");
  if (info.size > maxBytes) throw Error("File exceeds 2 MiB.");
  const handle = await open(file, "r");
  try {
    const opened = await handle.stat();
    if (!opened.isFile() || opened.dev !== info.dev || opened.ino !== info.ino || await realpath(target) !== file)
      throw Error("The file changed while opening. Refresh to try again.");
    const bytes = Buffer.alloc(info.size + 1);
    let size = 0;
    while (size < bytes.length) {
      const { bytesRead } = await handle.read(bytes, size, bytes.length - size, size);
      if (!bytesRead) break;
      size += bytesRead;
    }
    if (size !== info.size || (await handle.stat()).mtimeMs !== info.mtimeMs)
      throw Error("The file changed during the read. Refresh to try again.");
    let text: string;
    try { text = new TextDecoder("utf-8", { fatal: true }).decode(bytes.subarray(0, size)); }
    catch { throw Error("Use a UTF-8 CSV or JSON file."); }
    if (text.includes("\0")) throw Error("Expected plain-text CSV or JSON.");
    return extname(file).toLowerCase() === ".csv" ? parseCsv(text) : parseJson(text);
  } finally { await handle.close(); }
}
