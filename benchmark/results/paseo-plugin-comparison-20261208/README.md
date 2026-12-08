# Paseo UI plugin comparison (2026-12-08)

## Conditions

- Actual Paseo 0.20 host in a separate daemon home and Chrome browser at 1366 × 1000.
- Generative UI 0.3.3, A2UI revision 82f3a2be3f3323ab701bb192ea002c7c64cbdda0, Interactive UI revision 883bd79c74664db7bca51b52600fc5a33412912e.
- All three displayed a release dashboard with four task controls, two milestones, and five throughput values. Two independent generated task sessions each; all 18 model turns passed the factual/SDK checks.
- Model comparison used Codex GPT-6.2 Sol, low reasoning, auto mode. The full session token count, native cache tokens, tool calls (excluding inbound agent messages), and wall-clock time were collected. Cache starting state was not controlled; wall time includes CLI and permission overhead. See model.json.
- Rendering comparison reused the completed dashboards. No model generation was invoked during rendering measurement.

## Rendering measurements

Warm: all three plugins installed/enabled; switch from the same distinct pilot tab to the target tab. Measure from browser click to selected target and a DOM containing the actual final interactive task control, milestone date and throughput data. Wait for two requestAnimationFrame callbacks after this condition as a paint-opportunity proxy, not a measured GPU presentation timestamp. Eight repetitions for each of two dashboards per plugin (48 samples); reverse target order on alternating repetitions.

Chrome Performance.getMetrics deltas include host navigation, scripting, layout, style, timeline work and the renderer. They do not isolate plugin function execution from the Paseo host.

Reload: reuse the same browser profile, keep normal HTTP caching, select the target, reload the application. Measure from navigation start to the same complete DOM and two animation-frame callbacks (three repetitions for each of two dashboards per plugin, 18 samples).

Results: render-warm.json and render-reload.json include every observation and per-plugin median and empirical P95 (nearest rank; small samples mean P95 is the maximum). The two generated variants have different layout/detail choices, so this is a product-visible benchmark, not a pixel-identical microbenchmark.

Warm median DOM ready: GenUI 91.95 ms, A2UI 80.10 ms, Interactive UI 101.80 ms. Warm median paint opportunity: 110.95 / 96.40 / 116.65 ms. Page reload median paint opportunity: 1213.25 / 1193.15 / 1208.15 ms, respectively.

The model-call optimization issues PL-0001, PL-0002, PL-0003 remain open in the issue ledger. No renderer performance optimization was implemented as part of this measurement. The original local harness, timelines and screenshots are retained under the ignored plugin/verification/performance-20261208 directory rather than publishing user/session identifiers.

## Follow-up optimization (PL-0001 through PL-0004)

- Direct one-off openui-lang fences use the Paseo timeline transformer and ephemeral daemon RPC (no model tool call); the provider round trip is removed, not the client-server RPC. The client cannot load OpenUI's zod/v4 dependency directly in Paseo 0.20.
- Compact catalog instructions are provided at agent open. For persistent work, use targeted stateEdits and named source patches together, with expectedRevision and atomic conflict rejection.
- Warm persistent rendering reuses a scoped, bounded client cache while awaiting the authoritative subscription snapshot; edits remain disabled until ready. Removed the duplicate initial get, list+get for a known surface, composer snapshot fetch, equal-revision re-render, and needless layout callbacks.

model-optimized.json includes six actual sessions (three per route), all final factual checks passed. The first two per route used the initial improved prompt; the final confirmation followed the optional Metric note and one-fence guidance. model-optimized-initial-replay.json preserves the failed Metric note validation; the final engine accepts the same programs. One final persistent creation initially omitted surfaceId and was retried; this extra request is included. Persistent trial 2 chose pane rather than inline; presentation differs, while the factual workload is identical. ui-proof.json records actual browser checks for all six sessions, including opening the work pane. No model requests were made for local display or checkbox changes.

Original persistent workflow average: 262477 total tokens, 10 provider calls, 6 UI calls.
Optimized one-off average: 78243 total tokens, 3 provider calls, 0 UI calls.
Optimized persistent average: 201911 total tokens, 7.67 provider calls, 3.33 UI calls (all six updates used exactly one tool). Cache starting state is uncontrolled, so total tokens are not monetary costs.

render-optimized-warm.json contains two 48-observation blocks (all outliers retained), measured on the same original dashboards, restored 14-tab layout, viewport and warm procedure. Interactive UI median DOM ready 101.8 → 84.35 ms; paint-opportunity median 116.65 → 104.8 ms. Empirical P95 DOM 131.8 → 169.5 ms, so tail latency improvement is not established; the two unchanged controls also had higher P95. render-optimized-reload.json contains 18 observations; Interactive UI reload median paint opportunity 1208.15 → 1213.6 ms, effectively unchanged. Separate browser processes and host scheduling can affect the measurements. The benchmark measures visible host+plugin latency, not isolated React rendering or GPU presentation.

All 17 plugin tests and typecheck passed (tests-optimized.xml).

## Session-mode optimization

Paseo 0.20 registers agent tools at session open; turn hooks cannot change the tool set. The optional inline-only mode has no persistent agent tools and includes a compact syntax for all supported components. The default mixed mode preserves the existing work-surface contract, with a shorter prompt (319 → 281 tokens using the local `o200k_base` tokenizer) and tool descriptions. Inline-only instructions are 273 tokens. The serialized registration-size proxy (tool names, descriptions and Zod JSON schemas) is 666 tokens for four tools versus one token for an empty list. This is not a provider-usage measurement.

[session-mode.json](session-mode.json) preserves the observed trials, including the initial invalid table cell and the interrupted mixed-mode tool request. After clarifying scalar table cells and the default direct route, the final successful three-turn sessions used 76,349 total tokens for mixed mode, 76,464 for inline-only, and 75,701 for plain text (same facts, not interactive). Each made three provider calls and no UI tool calls. Initial input was 24,931 / 24,923 / 24,631 tokens respectively. The inline-only mode was about 1% above text, but did not measurably improve on the mixed mode in this Codex comparison. Other host instructions and cache state can change, and there was one final successful session per condition. The removal of registered tool schemas must not be interpreted as an equal reduction in actual provider input. The mode eliminates the chance of selecting a persistent tool in an inline-only session; it does not establish an additional overall token saving for Codex.
