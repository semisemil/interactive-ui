import { QuickJSWASMModule } from "quickjs-emscripten-core";
import { asm, wasm } from "./vendor/quickjs.js";

let engine: QuickJSWASMModule | undefined;
const prelude = `
  delete globalThis.Date;
  delete Math.random;
  delete globalThis.WeakRef;
  delete globalThis.FinalizationRegistry;
  delete globalThis.SharedArrayBuffer;
  delete globalThis.Atomics;
`;

// Only the engine image is shared. Each transition has new globals, heap,
// interrupt budget and job queue. No host functions enter the guest.
export function runIsolated(code: string): string {
  if (code.length > 2_000_000) throw Error("Answer code limit");
  if (!engine) {
    // Some hosts expose WebAssembly but prohibit compilation by policy.
    try {
      engine = new QuickJSWASMModule(...wasm());
    } catch {
      engine = new QuickJSWASMModule(...asm());
    }
  }
  const vm = engine.newContext();
  try {
    vm.runtime.setMemoryLimit(8 * 1024 * 1024);
    vm.runtime.setMaxStackSize(192 * 1024);
    let remaining = 100;
    const deadline = Date.now() + 750;
    vm.runtime.setInterruptHandler(() => --remaining < 0 || Date.now() > deadline);
    const setup = vm.evalCode(prelude, "init.js", { type: "global" });
    setup.dispose();
    if (setup.error) throw Error("Answer initialization failed");
    const result = vm.evalCode(code, "answer.js", { type: "global" });
    try {
      // Don't inspect arbitrary guest exceptions, getters or proxies.
      if (result.error) throw Error("Answer execution failed or exceeded a resource limit");
      if (vm.typeof(result.value) !== "string") throw Error("Invalid answer result");
      const output = vm.getString(result.value);
      if (output.length > 1_000_000) throw Error("Answer output limit");
      return output;
    } finally {
      result.dispose();
    }
  } finally {
    vm.dispose();
  }
}
