# Movement Phase A verification — 2026-10-30

Phase A of `TardQuest-BAStard-Movement-Waypoints-Map-Memory-and-Cutscene-Implementation-Plan.md`
is implemented. This continues the existing partial scheduler implementation.
The contract is documented in [BAStard-movement.md](BAStard-movement.md).

## Implemented and corrected

- Definition and placement movement allowances, per-turn calculated allowances,
  stable round-robin opportunities, bounded script/attempt execution, and shared
  turn/realtime/script-origin execution.
- Read-only movement planning with invocation-local calculations and no RNG,
  persistent writes, output, commands, or suspension.
- Movement result facts, blocked/arrival/path-unavailable handlers, per-step
  sight updates, current-world validation before and after Before Move, and
  route invalidation after displacement.
- Battle, removal, map-generation, and explicit/modal pause interruption,
  including pending asynchronous battle requests and stale Enter/Act callbacks.
- Realtime collision/ricochet preservation, input-lock independence, and no
  interpolation across an entire multi-step route through corners.
- Editor allowance controls, inherited placement values, all new event fields,
  authored World round-trip, documentation, and repaired test fixtures.

## Results

- **32 focused movement tests pass**, including 0/1/2/3/large allowances,
  next-turn alert changes, occupancy ordering, local obstacle facts, per-step
  sight reactions, displacement, queued battles, scripted player movement,
  legacy target Touch, and gameplay-clock independence.
- **78 non-browser CJS files pass**, zero failures or skips. This includes
  BAStard event, battle/Move execution, status, overlay, terrain, save/load,
  World, and perception regressions. Node's outer runner reports file totals;
  these totals are not individual assertions.
- **281 JavaScript/CJS files pass syntax checks.** Later touched files were
  checked again.
- **Firefox 157.0 / Playwright 1.64.1:** new movement acceptance passes in the
  actual editor Test iframe and an exported `.tqworld` in standalone
  `game.html`. Definition/placement authoring, export, frozen allowances,
  blocked steps, input-locked realtime and player movement, explicit/modal
  pauses, battle cancellation, and clock independence are exercised.
- The existing `scriptMovementBrowser.cjs` passes in Firefox, including sprite
  state and music transport subtests. Its fixture now opens collapsed script
  sections, resolves the current preview iframe, and reapplies source changes
  through the bridge's current incarnation lifecycle.
- `Menu/directMenus.cjs` passes its three Chromium checks.

The two Firefox files report seven tests including their parent tests, with no
skips or unexpected page errors. Firefox uses the project's permissive test
media-autoplay preferences. Browser/server commands ran outside the restricted
sandbox, which otherwise rejects localhost listening/browser launch.

## Reproduction

From `src`:

```sh
node tests/suites/BAStard/movementAllowanceTests.cjs
find tests/suites -type f -name '*.cjs' ! -name '*Browser*' ! -name '*browser*' \
  ! -path '*/Menu/directMenus.cjs' -print0 | \
  xargs -0 node --test --test-concurrency=2
node tests/suites/Editor/movementAllowanceBrowser.cjs
BASTARD_BROWSER=firefox node tests/suites/Editor/scriptMovementBrowser.cjs
node tests/suites/Menu/directMenus.cjs
find scripts tests -type f \( -name '*.js' -o -name '*.cjs' \) -print0 | \
  xargs -0 -P 8 -n 1 node --check
```

Other browser suites and the legacy interactive `TardTest.html` gallery were
not run for this pass. No claim is made that all browser suites were executed.
Waypoints, remembered maps, visit-owned spawn progression, long-running BAStard
sequences, and inventory-access locks remain in later phases.
