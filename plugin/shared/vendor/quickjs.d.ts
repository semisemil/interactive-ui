import type { QuickJSWASMModule } from "quickjs-emscripten-core";
export function asm(): ConstructorParameters<typeof QuickJSWASMModule>;
export function wasm(): ConstructorParameters<typeof QuickJSWASMModule>;
