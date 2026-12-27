import { openUiFences } from "../shared/pane-fence.ts";
import { findRoot, joinCallLines } from "../shared/root.ts";

const SAFE_CONTAINERS = new Set(["box", "details", "drawing", ""]);
const CONTINUATION_TOKENS = new Set(["=", "=>", "return", "(", "[", "{", ",", "?", ":", ";", "+", "-", "*", "/", "%", "&", "|", "!", "<", ">", "^", "~", "&&", "||", "??"]);

function skipString(src: string, start: number, quote: string): number {
  let i = start + 1;
  while (i < src.length) {
    const ch = src[i];
    if (ch === "\\") { i += 2; continue; }
    if (quote === "`" && ch === "$" && src[i + 1] === "{") {
      i = skipBraced(src, i + 1);
      if (i < 0) return -1;
      continue;
    }
    if (ch === quote) return i + 1;
    i++;
  }
  return -1;
}

function skipComment(src: string, start: number): number {
  if (src[start + 1] === "/") {
    const nl = src.indexOf("\n", start + 2);
    return nl < 0 ? src.length : nl + 1;
  }
  if (src[start + 1] === "*") {
    const end = src.indexOf("*/", start + 2);
    return end < 0 ? -1 : end + 2;
  }
  return start;
}

function skipRegex(src: string, start: number): number {
  let i = start + 1;
  let inClass = false;
  while (i < src.length) {
    const ch = src[i];
    if (ch === "\\") { i += 2; continue; }
    if (ch === "\n" || ch === "\r") return -1;
    if (ch === "[") { inClass = true; i++; continue; }
    if (ch === "]") { inClass = false; i++; continue; }
    if (ch === "/" && !inClass) {
      i++;
      while (i < src.length && /[a-z]/i.test(src[i])) i++;
      return i;
    }
    i++;
  }
  return -1;
}

function skipBraced(src: string, start: number): number {
  let depth = 0, i = start;
  let lastToken = "{";
  while (i < src.length) {
    const ch = src[i];
    if (ch === " " || ch === "\t" || ch === "\r" || ch === "\n") { i++; continue; }
    if (ch === "'" || ch === '"' || ch === "`") {
      i = skipString(src, i, ch);
      if (i < 0) return -1;
      lastToken = "lit";
      continue;
    }
    if (ch === "/" && (src[i + 1] === "/" || src[i + 1] === "*")) {
      i = skipComment(src, i);
      if (i < 0) return -1;
      continue;
    }
    if (ch === "/" && (lastToken === "" || CONTINUATION_TOKENS.has(lastToken))) {
      const next = skipRegex(src, i);
      if (next > i) { i = next; lastToken = "lit"; continue; }
    }
    if (ch === "{") { depth++; lastToken = "{"; i++; continue; }
    if (ch === "}") {
      depth--;
      if (depth === 0) return i + 1;
      lastToken = "}";
      i++;
      continue;
    }
    if (ch === "=" && src[i + 1] === ">") { lastToken = "=>"; i += 2; continue; }
    if (/[A-Za-z_$]/.test(ch)) {
      let end = i + 1;
      while (end < src.length && /[\w$]/.test(src[end])) end++;
      lastToken = src.slice(i, end);
      i = end;
      continue;
    }
    lastToken = ch;
    i++;
  }
  return -1;
}

function isEmptyJsxExpression(inner: string): boolean {
  let i = 0;
  while (i < inner.length) {
    const ch = inner[i];
    if (ch === " " || ch === "\t" || ch === "\r" || ch === "\n") { i++; continue; }
    if (ch === "/" && (inner[i + 1] === "/" || inner[i + 1] === "*")) {
      const next = skipComment(inner, i);
      if (next < 0) return true;
      i = next;
      continue;
    }
    return false;
  }
  return true;
}

function skipJsxElement(src: string, start: number): number {
  const stack: string[] = [];
  let i = start;
  while (i < src.length) {
    const ch = src[i];
    if (ch === "{") {
      if (!stack.length) return -1;
      const next = skipBraced(src, i);
      if (next < 0) return -1;
      i = next;
      continue;
    }
    if (ch === "<") {
      if (src[i + 1] === "/") {
        if (src[i + 2] === ">") {
          if (!stack.length || stack[stack.length - 1] !== "") return -1;
          stack.pop();
          i += 3;
        } else {
          const match = /^<\/([A-Za-z]\w*)\s*>/.exec(src.slice(i));
          if (!match || !stack.length || stack[stack.length - 1] !== match[1]) return -1;
          stack.pop();
          i += match[0].length;
        }
        if (!stack.length) return i;
        continue;
      }
      if (src[i + 1] === ">") {
        stack.push("");
        i += 2;
        continue;
      }
      const open = /^<([A-Za-z]\w*)(?=[\s/>])/.exec(src.slice(i));
      if (!open) return -1;
      const tagEnd = scanJsxTagEnd(src, i + open[0].length);
      if (!tagEnd) return -1;
      i = tagEnd.end;
      if (tagEnd.selfClosing) {
        if (!stack.length) return i;
      } else {
        stack.push(open[1]);
      }
      continue;
    }
    if (!stack.length) return -1;
    i++;
  }
  return -1;
}

// Mirror answer.ts statement separation: only a top-level `<tag` or `<>`
// after a completed statement boundary (never after `=`, `=>`, `return`, etc.).
function findJsxRoot(src: string): number {
  let depth = 0, i = 0;
  let lastToken = "";
  let sawNewline = true;
  while (i < src.length) {
    const ch = src[i];
    if (ch === " " || ch === "\t" || ch === "\r") { i++; continue; }
    if (ch === "\n") { sawNewline = true; i++; continue; }
    if (ch === "/" && (src[i + 1] === "/" || src[i + 1] === "*")) {
      const next = skipComment(src, i);
      if (next < 0) return -1;
      if (src.slice(i, next).includes("\n")) sawNewline = true;
      i = next;
      continue;
    }
    if (ch === "/" && (lastToken === "" || CONTINUATION_TOKENS.has(lastToken))) {
      const next = skipRegex(src, i);
      if (next > i) { lastToken = "lit"; sawNewline = false; i = next; continue; }
    }
    if (ch === "'" || ch === '"' || ch === "`") {
      const next = skipString(src, i, ch);
      if (next < 0) return -1;
      lastToken = "lit";
      sawNewline = false;
      i = next;
      continue;
    }
    if (ch === "<" && /^<(?:[A-Za-z]\w*(?:\s|\/?>)|>)/.test(src.slice(i))) {
      if (depth === 0 && (lastToken === "" || lastToken === ";" || sawNewline) &&
          (lastToken === ";" || !CONTINUATION_TOKENS.has(lastToken))) {
        return i;
      }
      if (lastToken === "" || CONTINUATION_TOKENS.has(lastToken)) {
        const next = skipJsxElement(src, i);
        if (next < 0) return -1;
        lastToken = "jsx";
        sawNewline = false;
        i = next;
        continue;
      }
    }
    if (ch === "(" || ch === "[" || ch === "{") { depth++; lastToken = ch; sawNewline = false; i++; continue; }
    if (ch === ")" || ch === "]" || ch === "}") { depth = Math.max(0, depth - 1); lastToken = ch; sawNewline = false; i++; continue; }
    if (ch === "=" && src[i + 1] === ">") { lastToken = "=>"; sawNewline = false; i += 2; continue; }
    if ((ch === "&" || ch === "|" || ch === "?") && src[i + 1] === ch) { lastToken = ch + ch; sawNewline = false; i += 2; continue; }
    if (/[A-Za-z_$]/.test(ch)) {
      let end = i + 1;
      while (end < src.length && /[\w$]/.test(src[end])) end++;
      lastToken = src.slice(i, end);
      sawNewline = false;
      i = end;
      continue;
    }
    lastToken = ch;
    sawNewline = false;
    i++;
  }
  return -1;
}

function scanJsxTagEnd(src: string, start: number): { end: number; selfClosing: boolean } | null {
  let i = start;
  while (i < src.length) {
    const ch = src[i];
    if (ch === "'" || ch === '"') {
      i = skipString(src, i, ch);
      if (i < 0) return null;
      continue;
    }
    if (ch === "{") {
      i = skipBraced(src, i);
      if (i < 0) return null;
      continue;
    }
    if (ch === "/" && src[i + 1] === ">") return { end: i + 2, selfClosing: true };
    if (ch === ">") return { end: i + 1, selfClosing: false };
    i++;
  }
  return null;
}

function closeSafeAnswerPrefix(src: string, rootStart: number): string | undefined {
  const stack: { rawTag: string; tag: string; hasElement?: boolean }[] = [];
  let lastSafe: { end: number; rawTags: string[] } | undefined;
  let i = rootStart;

  function recordSafe(end: number, element = false) {
    // Expressions and empty fragments may contribute no shapes to a drawing.
    if (element) stack[stack.length - 1].hasElement = true;
    if (stack.every(item => SAFE_CONTAINERS.has(item.tag) && (item.tag !== "drawing" || item.hasElement))) {
      lastSafe = { end, rawTags: stack.map(item => item.rawTag) };
    }
  }

  while (i < src.length) {
    const ch = src[i];
    if (ch === "{") {
      if (!stack.length) break;
      const next = skipBraced(src, i);
      if (next < 0) break;
      if (!isEmptyJsxExpression(src.slice(i + 1, next - 1))) {
        recordSafe(next);
      }
      i = next;
      continue;
    }
    if (ch === "<") {
      if (src[i + 1] === "/") {
        const closed = stack[stack.length - 1];
        if (!closed) break;
        if (src[i + 2] === ">") {
          if (closed.rawTag !== "") break;
          stack.pop();
          i += 3;
        } else {
          const match = /^<\/([A-Za-z]\w*)\s*>/.exec(src.slice(i));
          if (!match) break;
          if (closed.rawTag !== match[1]) break;
          stack.pop();
          i += match[0].length;
        }
        if (!stack.length) return src.slice(0, i);
        recordSafe(i, !!closed.tag || closed.hasElement);
        continue;
      }
      if (src[i + 1] === ">") {
        stack.push({ rawTag: "", tag: "" });
        i += 2;
        continue;
      }
      const open = /^<([A-Za-z]\w*)(?=[\s/>])/.exec(src.slice(i));
      if (!open) break;
      const rawTag = open[1];
      const tagEnd = scanJsxTagEnd(src, i + open[0].length);
      if (!tagEnd) break;
      i = tagEnd.end;
      if (tagEnd.selfClosing) {
        if (!stack.length) return src.slice(0, i);
        recordSafe(i, true);
      } else {
        stack.push({ rawTag, tag: rawTag.toLowerCase() });
      }
      continue;
    }
    if (!stack.length) {
      if (/\s/.test(ch)) { i++; continue; }
      break;
    }
    i++;
  }

  if (!lastSafe) return undefined;
  const closers = lastSafe.rawTags.slice().reverse().map(rawTag => rawTag ? `</${rawTag}>` : "</>").join("");
  const candidate = src.slice(0, lastSafe.end) + closers;
  return candidate.length <= 61440 ? candidate : undefined;
}

// A preview is visual only. The server still validates the entire candidate;
// this gate avoids RPCs for every token and never invents missing JS logic.
export function streamingPreview(text: string, phase: "streaming" | "complete", protocol: "openui" | "a2ui") {
  if (phase !== "streaming") return;
  if (!text.includes("```openui-lang") && !text.includes("```answer")) return;
  const lines = text.split(/\r?\n/);
  const block = openUiFences(lines).at(-1);
  if (!block || block.end !== undefined) return;
  if (block.kind === "inline") {
    if (protocol !== "openui" || lines[block.start].trim() !== "```openui-lang") return;
    const body = lines.slice(block.start + 1);
    body.pop();
    const source = body.join("\n").trim();
    if (!source || source.length > 61440 || source.startsWith("<")) return;
    if (findRoot(joinCallLines(source)) !== undefined) return source;
    return;
  }
  if (block.kind === "answer") {
    if (lines[block.start].trim() !== "```answer") return;
    const body = lines.slice(block.start + 1);
    body.pop();
    const source = body.join("\n").trimEnd();
    if (!source || source.length > 61440) return;
    const rootStart = findJsxRoot(source);
    if (rootStart < 0) return;
    return closeSafeAnswerPrefix(source, rootStart);
  }
}
