import { performance } from "node:perf_hooks";

export const model = process.env.BENCHMARK_MODEL || "gemini-3.5-flash-lite";
export const config = {
  temperature: 0,
  maxOutputTokens: 4096,
  thinkingConfig: { thinkingLevel: "MINIMAL" },
};

let nextCallAt = 0;
export const minCallIntervalMs = Number(process.env.BENCHMARK_MIN_INTERVAL_MS ?? 4500);
export async function generate(system, contents) {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new Error("GEMINI_API_KEY is required");
  const wait = nextCallAt - Date.now();
  if (wait > 0) await new Promise(resolve => setTimeout(resolve, wait));
  nextCallAt = Date.now() + minCallIntervalMs;
  const started = performance.now();
  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
    {
      method: "POST",
      headers: { "x-goog-api-key": key, "Content-Type": "application/json" },
      body: JSON.stringify({ systemInstruction: { parts: [{ text: system }] }, contents, generationConfig: config }),
      signal: AbortSignal.timeout(90_000),
    },
  );
  const result = await response.json();
  const latencyMs = Math.round(performance.now() - started);
  if (!response.ok) {
    const error = new Error(`Gemini HTTP ${response.status} ${result.error?.status || ""}: ${result.error?.message || ""}`);
    error.status = response.status;
    error.providerResponse = result;
    throw error;
  }
  const candidate = result.candidates?.[0];
  const raw = candidate?.content?.parts?.filter(p => typeof p.text === "string" && !p.thought).map(p => p.text).join("") ?? "";
  return { raw, finishReason: candidate?.finishReason ?? null, usage: result.usageMetadata ?? null, modelVersion: result.modelVersion ?? model, latencyMs, provider: result };
}

export function message(role, text) { return { role, parts: [{ text }] }; }


