import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";
import ts from "typescript";

const require = createRequire(import.meta.url);
export const renderer = require("react-test-renderer");
const plugin = fileURLToPath(new URL("../", import.meta.url));
export const colors = {
  surface0: "#ffffff", surface1: "#fafafa", surface2: "#eeeeee", foreground: "#111111",
  foregroundMuted: "#555555", border: "#aaaaaa", accent: "#0066aa", accentForeground: "#ffffff",
  statusSuccess: "#118811", statusWarning: "#885500", statusDanger: "#aa2222"
};

function sourceFile(from: string, id: string) {
  const base = resolve(from, id);
  const file = [base, base + ".ts", base + ".tsx"].find(existsSync);
  assert.ok(file, id);
  return file;
}

// Lightweight native fixtures provide their own element factory. Resolve real
// sibling components by default so tests don't have to mirror their import order.
const compiled = new Map<string, string>();
export function loadNative(element: (...args: any[]) => unknown, name: string, mocks: Record<string, unknown>, expose = "") {
  const cache = new Map<string, Record<string, any>>();
  function evaluate(file: string, extra = "") {
    const loaded = cache.get(file);
    if (loaded) return loaded;
    const exports: Record<string, any> = {};
    cache.set(file, exports);
    let js = compiled.get(file);
    if (!js) {
      js = ts.transpileModule(readFileSync(file, "utf8"), {
        fileName: file,
        compilerOptions: {
          target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.React,
          jsxFactory: "element", jsxFragmentFactory: "fragment",
        },
      }).outputText;
      compiled.set(file, js);
    }
    runInNewContext(js + "\n" + extra, {
      exports, element, fragment: "Fragment",
      require(id: string) {
        if (Object.hasOwn(mocks, id) || !id.startsWith(".")) return mocks[id];
        const child = sourceFile(dirname(file), id);
        return id.startsWith("../shared/") ? require(child) : evaluate(child);
      },
    }, { filename: file });
    return exports;
  }
  return evaluate(sourceFile(resolve(plugin, "client"), name), expose);
}

// Share executable code only. Each loadClient still creates its own module
// graph with fresh exports, mocks, frame queue and commit recorder.
const factories = new Map<string, Function>();
export function clientFactory(file: string, recordCommits = false) {
  const instrument = recordCommits && file.endsWith("surface-content.tsx");
  const key = instrument ? file + ":commits" : file;
  const cached = factories.get(key);
  if (cached) return cached;

  let source = readFileSync(file, "utf8");
  if (instrument) {
    // Inside the real memo boundary: a parent render is not a card commit.
    const ast = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
    const component = ast.statements.find(n => ts.isFunctionDeclaration(n) && n.name?.text === "SurfaceContent");
    assert.ok(component && ts.isFunctionDeclaration(component) && component.body);
    const pos = component.body.getStart() + 1;
    source = source.slice(0, pos) + 'require("react").useLayoutEffect(()=>recordCommit(surface.surfaceId));' + source.slice(pos);
  }
  const { outputText } = ts.transpileModule(source, {
    fileName: file,
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  });
  const factory = new Function("require", "exports", "requestAnimationFrame", "recordCommit", outputText);
  factories.set(key, factory);
  return factory;
}

// Node's native strip-types loader cannot execute the plugin's TSX. Keep this
// CommonJS graph local; never patch the process loader.
export function loadClient(host: Record<string, any>, native: object, frame: (cb: () => void) => void, commits?: string[]) {
  const cache = new Map<string, Record<string, any>>();
  function load(id: string, from = plugin): any {
    if (id === "react-native") return native;
    if (id === "@getpaseo/plugin/client") return host;
    if (id === "@getpaseo/plugin/client/ui") return new Proxy({}, { get: (_, key) => String(key) });
    if (!id.startsWith(".")) return require(id);
    const file = sourceFile(from, id);
    // The vendored parser is already JavaScript ESM, not TSX to transpile.
    if (file.endsWith(".mjs")) return require(file);
    if (cache.has(file)) return cache.get(file);
    const exports = {};
    cache.set(file, exports);
    clientFactory(file, !!commits)(
      (child: string) => load(child, dirname(file)), exports, frame, (id: string) => { commits?.push(id); });
    return exports;
  }
  return load;
}
