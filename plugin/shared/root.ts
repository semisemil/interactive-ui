import {tokenize} from "./vendor/lang-core/index.mjs";
export {componentCalls} from "./syntax-normalize.ts";

export function authoringBody(source:string) {
  return source.trimStart().replace(/^```(?:openui-lang)?[ \t]*\r?\n/,"").trimStart().replace(/\r?\n```\s*$/,"");
}

// autoClose counts delimiters inside comments, unlike the SDK lexer.
export function withoutComments(source:string){
  return source.replace(/"(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'|(?:\/\/|#)[^\n]*/g,
    part=>part.startsWith("//")||part.startsWith("#")?"":part);
}

// At depth zero split() ends the statement at a newline. Join only a
// continued call head, using lexer tokens so quoted labels stay untouched.
const [type,newline,open,equals]=tokenize("Name\n(=");
export function joinCallLines(source:string){
  if(!source.includes("\n"))return source;
  const tokens=tokenize(source);
  let result="",offset=0;
  for(let i=0;i<tokens.length;i++){
    const token=tokens[i];
    if(token.t!==type.t || tokens[i+1]?.t!==newline.t)continue;
    if(i>0 && tokens[i-1].t!==newline.t && tokens[i-1].t!==equals.t &&
      !source.slice(0,token.start).trimEnd().endsWith(";"))continue;
    let next=i+1;
    while(tokens[next]?.t===newline.t)next++;
    if(tokens[next]?.t!==open.t)continue;
    result+=source.slice(offset,token.start!+String(token.v).length);
    offset=tokens[next-1].start!+1;
  }
  return result+source.slice(offset);
}

// The streaming client and both compilers need the same statement boundary.
// Return the insertion point for a bare call, not for calls inside a layout.
export function findRoot(source: string, firstBare=false) {
  const stack: string[] = [];
  const uppercaseLocals = new Set<string>();
  let uppercaseRoot: string | undefined;
  let root: "explicit" | number | undefined;
  let quote = "", escaped = false, comment = false, lineStart = true;
  let inRootCall = false, awaitingRoot = false;
  for (let i = 0; i < source.length; i++) {
    const char = source[i];
    if (comment) { if (char === "\n") { comment = false; lineStart = true; } continue; }
    if (quote) {
      if (escaped) escaped = false;
      else if (char === "\\") escaped = true;
      else if (char === quote) quote = "";
      continue;
    }
    if (char === "#" || char === "/" && source[i+1] === "/") { comment = true; continue; }
    if (awaitingRoot) {
      if (/\s/.test(char)) continue;
      inRootCall = /^(?:[A-Z]\w*[ \t]*)?\(/.test(source.slice(i));
      if (!inRootCall) {
        const alias = /^(?:[@$]?[a-z_]\w*|@?([A-Z]\w*))[ \t]*(?:(?:\/\/|#)[^\n]*)?(?:;|\r?\n|$)/.exec(source.slice(i));
        if (!alias) return;
        uppercaseRoot = alias[1];
      }
      awaitingRoot = lineStart = false;
    }
    if (lineStart && !stack.length) {
      if (char === "r" && /^root[ \t]*=/.test(source.slice(i))) {
        if (typeof root === "number") return;
        root = "explicit";
        awaitingRoot = true;
        i = source.indexOf("=",i);
      } else if (/[A-Z]/.test(char)) {
        const head = /^(\w+)[ \t]*(\(|=(?!=))/.exec(source.slice(i));
        if (head?.[2] === "=") uppercaseLocals.add(head[1]);
        else if (head) {
          if (firstBare) return i;
          if (root !== undefined) return;
          root = i;
          inRootCall = true;
        }
      }
    }
    if (char === '"' || char === "'") quote = char;
    else if ("([{".includes(char)) stack.push(char);
    else if (")]}".includes(char)) {
      if (stack.pop() !== "([{".charAt(")]}".indexOf(char))) return;
      if (!stack.length && inRootCall) {
        // The expression parser otherwise ignores a second call on this line.
        if (!/^[ \t]*(?:(?:\/\/|#)[^\n]*)?(?:;|\r?\n|$)/.test(source.slice(i+1))) return;
        inRootCall = false;
      }
    }
    lineStart = char === "\n" || char===";" && !stack.length || (lineStart && /[ \t]/.test(char));
  }
  // Resolve after scanning so a forward alias is not mistaken for an unfinished call.
  if (uppercaseRoot && !uppercaseLocals.has(uppercaseRoot)) return;
  if (!awaitingRoot && !quote && !stack.length) return root;
}

// Let the SDK do all parsing, resolution and patches under its stable root ID.
export function explicitRoot(source: string, firstBare=false) {
  if (!/^[ \t]*[A-Z]/m.test(source)) return source;
  const start = findRoot(source,firstBare);
  return typeof start === "number" ? source.slice(0,start)+"root="+source.slice(start) : source;
}
