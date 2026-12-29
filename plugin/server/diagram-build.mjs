import { readFileSync, writeFileSync } from "node:fs";

// Paseo evaluates a CommonJS bundle without a file URL or plugin directory.
// Embed the standalone build so the worker never resolves code from the daemon's cwd.
const pele=readFileSync(new URL(import.meta.resolve("pele/global")),"utf8");
writeFileSync(new URL("./pele.generated.ts",import.meta.url),"export default "+JSON.stringify(pele)+";\n");
