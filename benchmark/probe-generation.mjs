import { generate, message } from "./provider.mjs";
const r = await generate("Reply with one word.", [message("user", "Say OK")]);
console.log(JSON.stringify({raw:r.raw,usage:r.usage,modelVersion:r.modelVersion,finishReason:r.finishReason,latencyMs:r.latencyMs}));
