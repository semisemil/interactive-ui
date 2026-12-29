# Requirements verification

The replacement tests derive their expected outcomes from DESIGN-0009 revision 3, AGENTS.md and COMPONENT-DESIGN.md.
They do not import the retired test cases or their expected results.

## JavaScript execution boundary

Acorn parses the Answer block. The compiler emits ordinary JavaScript for the isolated QuickJS engine and lowers JSX to Answer nodes, not HTML.
The previous saved JSX AST format enters the same compiler. Compact and A2UI input adapters retain data-only operations for decimal formulas, state paths and sampled views.
All paths share node validation, interaction history and the native renderer.

A render, event or tick gets a fresh realm with no host callbacks, file system, network, wall clock or random source.
The state snapshot is read-only. Local calculations can use standard collections, functions and loops.
A callback is identified by its slot in the rendered tree. Events reconstruct the same snapshot and its closures before calling that slot.
Unsubmitted form data stays outside the guest. State changes cross the boundary as JSON.
A failed edit leaves the previous frame available.

Check the execution and recovery cases from the repository root:

```powershell
node --experimental-transform-types --test plugin/tests/javascript.test.ts plugin/tests/safety.test.ts
```

The source limit is 100,000 characters. A displayed tree supports up to 2,048 nodes, depth 64 and 64 equations.
The guest has an 8 MiB memory limit and a 192 KiB stack limit per call.
The loader checks its interrupt count and elapsed time (750 ms) at VM interrupt points, not a hard wall-clock deadline.
The compiler also meters repeated function entries. Serialized guest output is capped at 1,000,000 characters.
These limits are independent; a valid initial answer can still exceed a limit after an edit.

The synchronous loader in `shared/vendor/quickjs.js` bundles WebAssembly and a JavaScript fallback of the same engine.
Run `node plugin/scripts/build-answer-vm.mjs` after installing the pinned development dependencies to regenerate both images.
The fallback permits testing without WebAssembly.
The JSX generator uses the vendored `astring` 1.9.0 ESM distribution (dist/astring.mjs) and its license; the narrow local declaration avoids pulling build-time Node types into the client bundle.

## Real Paseo web checks

Run from the repository root:

```powershell
node plugin/tests/e2e/browser.mjs Parity
node plugin/tests/e2e/browser.mjs Desktop Math Controls Motion Streaming Persistence
node plugin/tests/e2e/browser.mjs GeneratedLogs Lens Interference
node plugin/tests/e2e/browser.mjs DiagramContinuity DiagramDecisions
```

Omit the case names to run all web cases.
Use only the cases affected by the change.
The runner requires an installed Paseo CLI and Playwright Chromium.
It does not install dependencies or a browser.

| Case | Public outcome |
| --- | --- |
| DiagramDecisions | At 360 px, each of 33 diagram types in ten light and ten dark themes has a question, target and expected evidence. Selection reveals the missing evidence without clipping; deselection restores the original text. These are authored scenarios, not model generation or human comprehension tests. |
| AnswerStream | A partial answer stays visible until the final controls or diagnostic replace it. |
| DiagramTabs | Returning to a diagram keeps the same frame and selected explanation. |
| DiagramContinuity | A delivery comparison keeps the selected explanation through a resize to 320 px and theme changes. Chat and the copied pane can inspect different options independently. |
| Lens | Drag the original unedited gravitational lens answer to alignment and back. |
| Interference | Invert phase, copy to a pane and drag the listener without changing the original chat. |
| Parity | OpenUI, A2UI compact and answer replies show the same 5,000/10,000/15,000 km comparison. Keyboard changes update the cost and conclusion without losing focus or an unrelated text draft. The editor remains usable at 360 px. |
| Desktop | All three reply paths render XP and Win95 desktop groups with one caption, one title, a frame and a themed caption copy button with a 32 px hit target. The slider still changes the conclusion. Screenshots retain the actual painted result. |
| Math | Ratio 100/1,000 produces 20/30 dB and threshold-only prose. Speed 20/40 produces 2,000/8,000 J and an updated readable substituted equation. The general equation remains. An invalid square root removes its stale result without removing unrelated output and recovers. Malformed TeX falls back locally. No external request is allowed. |
| Controls | A tick-only answer runs without a playback button or timeline. A paused answer with one declared button stays paused and displays only that authored playback control. |
| Motion | A real mouse drag updates a body while its companion keeps moving. Rewind and playback restore the drag. A new drag after rewind replaces the old future. One-record movement restores the replacement branch. |
| Streaming | An unclosed answer cannot execute. A closed answer is editable during the provider's delayed prose chunk. The later chunk keeps the edited value and keyboard focus. |
| Persistence | Each protocol copies its edited reply into a work pane. Pane edits leave the reply unchanged. Workspace navigation preserves the inline draft. A full page reload restores the pane's saved values. |
| GeneratedLogs | Replays the same five benchmark log responses without new model calls. Checks 85 threshold observations against the fixed input data, including drag, release, Home/End and exact boundaries. This is post-fix rendering verification, not a generation or timing benchmark. |

### Isolation and evidence

Each case starts a private daemon with a temporary home, profile, plugin settings and fixture workspaces.
The production plugin loads from the current `plugin/` directory, or from `E2E_PLUGIN` if set.
Only the model provider is replaced with deterministic local text and timed chunks.
The test operates the real sidebar, chat, settings and pane through Chromium.
It does not inject application state, call a synthetic plugin RPC or replace the renderer.

`host.mjs` and `provider.js` are unchanged neutral daemon bootstrap helpers.
All scenario fixtures and browser assertions are new.
Successful runs remove their temporary daemon state.
Failed runs print the retained results directory, which contains the fixture messages, daemon log, case result and available screenshots.

### Integration contract

The host selectors are `sidebar-workspace-row-<server>:<workspace>`, `agent-chat-scroll`, `plugin-execution-approval-allow` and the existing settings navigation IDs.
Shared rendering exposes the existing visible `iui-light` surface and `iui-drawing` drawing area.
Controls use their declared accessible labels and normal keyboard behavior.
Theme selection uses the public XP and w99 radio names.
The tests inspect actual caption paint, frame styles and button geometry instead of requiring new decorative test IDs.

The answer fixtures use `box`, `text`, `input`, `slider`, `math`, `drawing`, `circle` and `button`.
They use state patch callbacks, `tick`, `autoplay`, `clock.position` and the `$play`, `$seek`, `$step` commands.
See `e2e/fixtures.mjs` for the complete authored inputs.
The legacy fixtures remain compact authored source pinned to the OpenUI or A2UI conversation protocol.

The browser suite is not a token benchmark or a complete numerical-domain test suite.
It does not claim to verify legacy native-pane migration or all runtime resource boundaries.
Those require their focused contract tests.
