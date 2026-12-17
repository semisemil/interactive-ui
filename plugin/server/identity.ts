import { createHash } from "node:crypto";

export const sha256 = (text: string) => createHash("sha256").update(text).digest("hex");

// Operation retries and draft conflicts must agree on equality regardless of object key order.
function canonical(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value) ?? "null";
  if (Array.isArray(value)) return "[" + value.map(canonical).join(",") + "]";
  const entries = Object.entries(value).sort(([a], [b]) => a.localeCompare(b));
  return "{" + entries.map(([key, item]) => JSON.stringify(key) + ":" + canonical(item)).join(",") + "}";
}

export const equal = (left: unknown, right: unknown) => canonical(left) === canonical(right);
export const fingerprint = (action: string, input: unknown) => sha256(action + "\n" + canonical(input));
