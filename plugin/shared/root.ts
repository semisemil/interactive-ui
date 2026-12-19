// The streaming client and both compilers need the same statement boundary.
// Return the insertion point for a bare call, not for calls inside a layout.
export function findRoot(source: string) {
  const stack: string[] = [];
  let root: "explicit" | number | undefined;
  let quote = "", escaped = false, comment = false, lineStart = true, inBareCall = false;
  for (let i = 0; i < source.length; i++) {
    const char = source[i];
    if (comment) { if (char === "\n") { comment = false; lineStart = true; } continue; }
    if (quote) {
      if (escaped) escaped = false;
      else if (char === "\\") escaped = true;
      else if (char === quote) quote = "";
      continue;
    }
    if (char === "/" && source[i+1] === "/") { comment = true; continue; }
    if (lineStart && !stack.length) {
      if (char === "r" && /^root[ \t]*=/.test(source.slice(i))) {
        if (typeof root === "number") return;
        root = "explicit";
      } else if (/[A-Z]/.test(char) && /^\w+[ \t]*\(/.test(source.slice(i))) {
        if (root !== undefined) return;
        root = i;
        inBareCall = true;
      }
    }
    if (char === '"' || char === "'") quote = char;
    else if ("([{".includes(char)) stack.push(char);
    else if (")]}".includes(char)) {
      if (stack.pop() !== "([{".charAt(")]}".indexOf(char))) return;
      if (!stack.length && inBareCall) {
        // The expression parser otherwise ignores a second call on this line.
        if (!/^[ \t]*(?:\/\/[^\n]*)?(?:\r?\n|$)/.test(source.slice(i+1))) return;
        inBareCall = false;
      }
    }
    lineStart = char === "\n" || (lineStart && /[ \t]/.test(char));
  }
  if (!quote && !stack.length) return root;
}

// Let the SDK do all parsing, resolution and patches under its stable root ID.
export function explicitRoot(source: string) {
  if (!/^[ \t]*[A-Z]/m.test(source)) return source;
  const start = findRoot(source);
  return typeof start === "number" ? source.slice(0,start)+"root="+source.slice(start) : source;
}
