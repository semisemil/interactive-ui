# Inline streaming preview measurement

The measured outcome is the first committed visual `SurfaceContent` while an assistant reply streams through the real `ProtocolTimeline`, `InlineSegment`, `useInlineSurface` and `projectInline` path.
This is a React renderer measurement, not an actual Paseo browser or provider latency measurement.

## Reproduction

From the project root, run:

```powershell
node --experimental-transform-types benchmark/stream-preview/run.ts ./current.json
node --experimental-transform-types --test --experimental-test-isolation=none plugin/tests/stream-preview.test.ts
```

`baseline.json` was captured before the streaming preview edits, with the same harness and initial working-tree versions of the timeline and draft-preservation code.
It is not a pristine Git HEAD comparison: unrelated work was already present and was retained.
`current.json` is the final sequential measurement, after the focused checks completed.

Seven fresh client-module graphs replay the same seven accumulated chunks each.
Chunk emission waits 20 ms, the mocked RPC transport waits 8 ms, and each update has a 12 ms observation/settlement wait.
The mock invokes the real `projectInline` compiler and projection.
The complete `root` statement ends in chunk 4 and the closing fence arrives in chunk 6.
The final input value is asserted on every run.
Module loading, transpilation and the initial empty mount occur before the timer.
Windows timers and React `act` add scheduler overhead; the nominal waits are not the observed elapsed times.

| Outcome | Baseline | Preview |
| --- | --- | --- |
| First visual surface, all 7 runs | Chunk 6 | Chunk 4 |
| First visual surface median | 307.62 ms | 187.94 ms |
| First visual surface range | 289.85 to 318.37 ms | 186.81 to 209.35 ms |
| Projection RPCs per run | 1 | 1 |
| Surface commits per run | 2 | 3 |

The median first visual surface is 119.68 ms earlier in this controlled fixture, about 38.9%.
The preview shares the validated initial projection with the identical final source, so this fixture adds no projection RPC.
The extra surface commit is the transition from visual preview to the interactive program.

## Scope and limits

Only newline-terminated, balanced OpenUI source with a complete `root` assignment is eligible inside an open inline fence.
The server remains the authority for whether the candidate is renderable.
A candidate that fails projection stays in the preparing state; closing that fence restores the normal error diagnostic.
The visual preview has no pane-copy or external-delivery context, rejects mutation handlers, and is pointer- and accessibility-hidden for interaction.
On web its wrapper is made `inert`, preventing keyboard focus within the preview.
The closed program is a separate normal mount, while existing closed cards retain their drafts and component identity as later blocks arrive.

The improvement depends on when the provider emits a complete root statement and the closing fence.
A provider that emits the root and closing fence in one update gets no earlier preview.
Interactive readiness still waits for a closed fence.
Growing valid candidate programs can require additional projections; the one-RPC result applies to this fixture's identical preview and final source.
The separate `node plugin/tests/e2e/browser.mjs Streaming` check uses a local chunked provider in Paseo. It verifies that Chromium cannot focus the preview input and can edit it after closure. It does not measure browser latency.
