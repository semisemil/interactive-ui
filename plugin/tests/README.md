# Verifying Interactive UI

Run the commands from the repository root.
Use a full Git checkout with Node.js 22.17.1 or newer, npm and tar on PATH.
The quick checks do not require Paseo, a browser or an Android SDK.

```sh
npm --prefix plugin ci
npm --prefix plugin run typecheck
npm --prefix plugin test
```

For a focused run, pass only the affected files to one Node process. This
reuses compiled client code across files without sharing their mock hosts.

```sh
node --experimental-transform-types --test --experimental-test-isolation=none plugin/tests/catalog-contract.test.ts plugin/tests/session.test.ts
node --experimental-transform-types --test --experimental-test-isolation=none plugin/tests/mounted-submission.test.ts plugin/tests/perf-render.test.ts
```

Run the catalog contract alongside the relevant legacy or syntax tests when
changing the public component list. Restart the process after source edits.

For Scene changes, select by behavior: `scene-edit-contract` and
`scene-linked-projection` for edits, `scene-event-validation` and
`scene-event-scenarios` for gestures, `scene-persistence` for save, undo
and rebase. Include `drawing-hit-testing` for geometry changes. These are
file stems under `plugin/tests/` with the suffix `.test.ts`.

### Compare quick-test timings

Use the same Node version, files and flags on each side of a change. From
the repository root, run the first command before editing, then repeat it
with `after.tap` as the destination. Keep the logs outside the checkout.

```powershell
node --experimental-transform-types --test --experimental-test-isolation=none --test-reporter=tap --test-reporter-destination="$env:TEMP/before.tap" plugin/tests/input-theme-audit.test.ts plugin/tests/plot-bar.test.ts
node plugin/tests/compare-timings.mjs "$env:TEMP/before.tap" "$env:TEMP/after.tap"
```

Rows show top-level tests (including their subtests), largest absolute
changes first. Negative deltas are faster. The comparison requires passing
Node 22 TAP logs with no skips and unique top-level names. Different test
lists suppress the total and return a nonzero status. Compare several runs;
the default test command has no timing threshold.

## Release checks

The host checks use the `paseo` CLI on PATH and its web client.
Install Chromium for the locked Playwright version and configure the Android SDK.
For example, in PowerShell with `sdkmanager` on PATH:

```powershell
$env:PLAYWRIGHT_SKIP_BROWSER_GC = "1"
node plugin/node_modules/playwright/cli.js install chromium
$env:ANDROID_HOME = "$env:LOCALAPPDATA\Android\Sdk"
sdkmanager --sdk_root="$env:ANDROID_HOME" "platform-tools" "emulator" "system-images;android-35;default;x86_64"
$env:E2E_APK = (Resolve-Path "$env:USERPROFILE\Downloads\paseo-v0.20.3-android.apk").Path
npm --prefix plugin run test:full
```

Download the [Paseo 0.20.3 Android APK](https://github.com/getpaseo/paseo/releases/download/v0.20.3/paseo-v0.20.3-android.apk) before setting `E2E_APK`, or set it to an existing trusted copy outside the checkout.
The tested file has SHA-256 `628e0a1026dae170d4a83cea49955a08fb6f4753032bc33ec812d1fb5ce6a8f8`.
Use an x86-64 host with virtualization, GPU acceleration and free local ports 5582 and 5583.
The reference environment used Windows 11, emulator 37.3.10, platform-tools 37.0.4 and API 35 default x86_64 image revision 2.
No attached phone, saved virtual device or signed-in model account is required.

`test:full` runs typecheck, the quick tests and the three checks below in order.
Missing prerequisites fail the run rather than silently skipping coverage.

| Command | What the result establishes |
| --- | --- |
| `npm --prefix plugin run test:upgrade` | This checkout resumes saved OpenUI and A2UI panes from v0.4.1 and v0.5.0. It compares edits, private drafts, stale revisions, undo, redo and delivery after restart, including controls and submission from the older presets. |
| `npm --prefix plugin run test:web` | Chromium drives real Korean Paseo conversations, composer and panes. It checks layout at narrow and wide widths, hidden tabs, dates, sorting, copy state, exact values, delayed saves, combined replies and chat-only mode. |
| `npm --prefix plugin run test:android` | A fresh English Android emulator runs the APK. It switches to the second XP tab, makes 24 more taps, changes through all ten themes, opens a copy and switches tabs in the copy. It checks the same process, accessibility state, visible text contrast, a 44 dp copy target and logs for crashes and application not responding (ANR) events. |

List the registered scenarios without launching Paseo or Chromium with
`node plugin/tests/e2e/browser.mjs --list`. Run selected web scenarios with
`npm --prefix plugin run test:web -- Price Mode Promotion`.
Run `node --experimental-transform-types --test plugin/tests/retired-document.test.ts` to check unsupported documents, saved inputs and history alongside normal panes.
`Usage` disables Metric in a new conversation while keeping it in an existing conversation.
`Gallery` adjusts a supplied button, resets a sort after editing the list, changes attack strength, manipulates fixed centers and trims a recording. It also checks the declarations in Paseo.
Other case names are `Direct Layout Inline Table TableHeader Quantity Measures Draft Month Batch LivePreview Compact PreviewSend Links Computed Filtered Explore Markdown Streaming`.
Run `StableSlider MoveWindow EditClips StableSliderNative MoveWindowNative EditClipsNative` for fixed slider positions, direct frame movement over stationary marks, clip dragging and trimming, keyboard adjustment, cancellation and undo. The Native cases exercise the A2UI protocol in the same web host.
Run `Scene SceneEdit SceneLinked SceneTransfer` and `SceneNative SceneEditNative SceneLinkedNative SceneTransferNative` for shared values, staging, copying, history, independent displays and the allocation case. `SceneExternal` uses sliders without a scene.
Use `Drawing DrawingNative` for the dock and `Retired RetiredNative` for retired document behavior.
`SceneBounds SceneBoundsNative` check every step of a drag that exceeds a dependent display's range, then open a copy. `SceneDecision` changes a caption and a metric in both directions at 320 px.
`ScenePrecision ScenePrecisionNative` change 100 mL from two servings to three and back at 320 and 1420 px. The tests check the unrounded amounts, including two separately wrapping metrics, and click the same screen coordinates after layout.
Run `npm --prefix plugin run test:web -- SceneWrap SceneTitle SceneDecimal SceneQuota` for narrow-screen gestures in separate contexts on one fixture host.
`SceneRevision` delays a pane save and replaces a child scale without changing the parent. `SceneStream SceneHold Streaming` distinguish a closed usable block from an incomplete inert one. `SceneTouch SceneScroll` inject Chromium touch gestures inside and outside handles; these are not Android app checks.
`npm --prefix plugin run test:web -- MobileDrag` uses Chromium touch input to trim clips from both screen edges, then checks that a swipe outside the grips still opens Paseo's sidebar.
`npm --prefix plugin run test:android -- MobileDrag` runs a separate gesture check in the Android app (tested with the [Paseo 0.21.5 APK](https://github.com/getpaseo/paseo/releases/download/v0.21.5/paseo-v0.21.5-android.apk) as `E2E_APK`).
It moves a frame without scrolling a long conversation, trims both ends of a timeline and checks that swipes outside the controls still scroll the chat and open the sidebar.
`BossLayout ShippingLayout PriceLayout` check slider rows, chart actions, grouped results and unbroken units at 1420, 390 and 320 pixels, including live decimal amounts.
`BossWindow` checks that the XP calculator keeps one caption and frame around its controls in both chat and the copied work pane. Only the chat caption has a copy button.
`TableHeader` checks the w99 caption at 360 and 320 pixels, sorts cards with the single-row Explore toolbar, then switches to a wide table and sorts from its column heading.
It checks that only the sorted column shows a direction arrow and that pressing Enter to restore the original order clears the arrow.
`PromotionNative` verifies that native JSON stays literal while the adjacent compact answer can be copied into an A2UI pane.
`Table` checks that choosing a filter column reveals its input, on a second row only when space is tight, and preserves both searches when Explore collapses.
`Compact` changes both factors, adjusts the cache hit rate and checks delivery of all six card settings after editing padding and shadow at 390 px.
`Computed` checks decimal totals, equal cached and regular prices, comparison deltas and a chart with direct and calculated values. `Filtered` checks Markdown on either side of a selector match, grouped numbers and empty cells.
Run `ComputedNative` and `FilteredNative` to repeat those scenarios with A2UI.
`PromotionNative` copies ordinary text and a hidden form draft, reopens the draft and verifies that a former selector cannot redirect a submission.
The text must stay edited even if a disconnected form shares the same data path.
For browser replay of saved model replies, see [compact controls validation](../../benchmark/answer-routing/COMPACT.md).

For minimum-version coverage, put Paseo 0.20.0 first on PATH, confirm with `paseo --version` and use its matching APK.
Run `Layout` on both 0.20.0 and 0.21.5: only the earlier web client rebuilt the chat row during the 390 to 1370 pixel resize in this release check.
Run Android jobs one at a time. Each job owns the emulator console and its adb connection.
The Android test is necessary even when all React and browser checks pass.
Earlier code terminated the Android process in `LinearGradient` on the second XP tab and on the Editorial to Glass transition.

## Inputs and isolation

- Run `npm --prefix plugin run test:web -- Play CombatNative Transfer StepsNative Sample PlayRecovery PlayWindow` from the repository root for state playback and static samples. These cases cover recomputation, independently edited copies, synchronized displays, in-place style updates, recovery from a shorter list, submission and XP/w99 windows.
- Run `npm --prefix plugin run test:web -- Play PlayNative PlayThemes` for editable arrays in the shared player. The cases cover edits, item identity, keyboard seeking, playback, copying to a pane and independent tab state without a preview frame.
  `PlayThemes` checks the painted bars after the first selection sort swap in wide dark XP and narrow light w99. Each value must appear as one continuous bar.

- Run `node plugin/tests/e2e/browser.mjs Links Explore Streaming` for linked calculations, conditional content, narrow-screen explanations, comparison, local feedback, Markdown styles, and preview keyboard isolation. The local provider emits two chunks for the streaming case. Only the closed reply accepts input.

- [Slider properties](slider.test.ts) use seed `20261217` and 100 cases including shrunk regressions. An integer cents oracle checks the last reachable price, a non-divisible upper bound, the accessibility action, drag and server validation. Separate finite-number boundaries cover overflowing spans and tiny steps. A failure reports the seed and shrunk input.
- [Inline tabs](inline-tabs.test.ts) remount the same row before and after a delayed update and check that an identical reply with a distinct date object starts clean. [Render checks](perf-render.test.ts) also advance the row timestamp while streaming trailing prose.
- [Upgrade comparison](upgrade.mjs) archives v0.4.1 at `9279440942c06c8e27c6463b536624762a952c72` and v0.5.0 at `d4a4aa57b719e8a4a530ae457d6880f28da2a9d5` from local Git. It installs the release's locked dependencies in a temporary folder. The v0.4.1 comparison fixes the clock and gives each version a separate copy of the old data. The v0.5.0 check uses the original card and cache declarations, then checks the edited padding and submission after upgrade.
- [Host setup](e2e/host.mjs) starts a loopback daemon with a temporary home, new workspaces and a [local fixture provider](e2e/provider.js) instead of a model. Relay, dictation and voice mode are disabled in this home to avoid external connections for speech model downloads. Only fixture prompts are accepted. [Browser cases](e2e/browser.mjs) reuse [the existing interactions](browser/). [Android](e2e/android.mjs) uses a [private adb server and disposable emulator](e2e/emulator.mjs).
- By default both host tests load `plugin/`. To test a prepared folder, first run `npm ci --omit=dev --ignore-scripts` inside that folder and set `E2E_PLUGIN` to its absolute path. Typecheck, quick tests and the upgrade target still use the checkout.
- Each normal run stops its own daemon and emulator and removes temporary state. On failure, follow the printed `Failure evidence` path for the inputs, daemon log and available screenshots, accessibility trees or Android logs. If the Android connection drops during an interaction, `failure.txt` preserves the failed step even when no screenshot can be taken. The paths belong to the temporary test, not a user workspace.
