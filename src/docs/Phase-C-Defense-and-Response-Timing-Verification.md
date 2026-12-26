# Phase C Defense and response timing

Implemented the October 16, 2026 final regression plan. Existing workspace
changes and the user's corrected C4 editor navigation were preserved.

## Behavior

- Attack and scripted physical damage subtract `Math.floor(defense / 2)` with
  ordinary numeric arithmetic. Attack delegates its final damage as direct
  damage, so Defense is applied once. Direct Move damage bypasses Defense.
- The engine freezes immediate results and records new deaths, then awaits
  `actionResolved` and new `memberDeath` responses before Move/item `afterUse`
  or standard action presentation. The central loop alone advances actions.
- Battle item use passes a trusted `battleSettlement` hook through the existing
  member/coordinator path. The coordinator retains validation, reservation,
  effects, single consumption, and on-commit reporting. The hook awaits battle
  responses between commitment and successful `afterUse`; failed uses receive
  one fallback response. Exploration ignores this hook.
- Response facts include committed HP changes and learned Move PP/results.
  Settlement responses remain read-only for battle mechanics and map changes.
- Cancellation invalidates suspended Move/item scripts and skips remaining
  presentation, completion callbacks, and queued actions. Committed costs and
  effects remain committed. Successful items still return `true` if a response
  cancels presentation. Normal final-enemy kills await presentation and
  `battleEnd` before cleanup.
- Battle item media now uses the existing bounded battle overlay path and
  animation preference. Required dialogue still runs with animations disabled.
  No status definitions, reaction queue, or Phase D effects were added.

## Engine regression coverage

`moveExecution.cjs` now has 20 tests. Added coverage includes Defense 0/1/2/3
and values above signed/unsigned 32-bit boundaries, physical/direct parity,
frozen lethal results, response/death/presentation/completion/end ordering,
failed/error Move attempts without refunds, missing media, interrupted
presentation, and map/encounter cancellation. Controlled promises hold response,
media, and battle-end boundaries and verify exactly-once progression.

Real World/bridge item tests verify clamped healing facts in authored response
dialogue, video enabled/disabled, and cancellation of suspended scripted Use
and After Use. Coordinator tests additionally verify reservations through both
waits, consumption/reporting once, no repeated Can Use at the handoff, rejected
and scripted-false items, encounter-ending responses, and unchanged exploration.

The final focused run across Move, item, response, battle adapter, presentation,
and overlay adapter suites passed **84/84**, with **0 skipped**.

The final non-browser Node run passed **796/796**, with **0 skipped**, after the
final cancellation guard. Its command excludes files containing `Browser` or
`browser` and `Menu/directMenus.cjs` (which also launches a browser):

```sh
rg --files tests/suites -g '*.cjs' | \
  rg -v '(Browser|browser|Menu/directMenus)' | \
  xargs node --test --test-concurrency=4
```

Syntax checks over all JavaScript/CommonJS sources in `scripts/` and `tests/`
passed. The browser-backed direct menu suite separately passed **3/3**.

## Browser acceptance and repository gate

Before timing edits, R1 Firefox 157.0 passed C4 and ordinary battle checks.
The learned Move check timed out in the concurrent run, then passed **3/3**
alone. These checks used the floor-Defense correction, before the timing edits.

The expanded learned Move acceptance fixture exercises authored response
dialogue before actual WebM playback, committed HP/PP before dismissal, and
built-in/scripted item responses before After Use video/dialogue. Editor Test
with animations and exported standalone play without animations must produce
the same Move HP/PP results. A separate Test-tab exit case cancels a queued
player Move while its response dialogue is open.

The final required Firefox run passed **11/11**, with **0 skipped/cancelled**,
using **Firefox 157.0**:

```sh
BASTARD_BROWSER=firefox node --test --test-concurrency=1 \
  tests/suites/Editor/itemTargetingBrowser.cjs \
  tests/suites/Editor/scriptBattleBrowser.cjs \
  tests/suites/Editor/learnedMoveBattleBrowser.cjs
```

This includes C4 (1), learned Move editor/standalone/cancellation acceptance
(4 including the enclosing test), and ordinary battle responses/dialogue/Test
exit coverage (6 including the enclosing test).

The complete repository command was also run with browsers installed:

```sh
find tests/suites -type f -name '*.cjs' -print0 | \
  xargs -0 node --test --test-concurrency=2
```

That run reported **948 tests: 928 passed, 20 failed, 0 skipped/cancelled**.
It preceded the final browser fixture correction: the new cancellation case
selected a defeated restored enemy, rejected the player action, and observed
the enemy's response instead. Selecting a living target fixes that fixture;
the corrected test verifies the player's committed PP and damage before exit.
The failed child and its enclosing test account for two of those 20 failures.

Seventeen failures are in the previously documented baseline browser suites:
`environmentPresentationBrowser`, `scriptEquipmentBrowser`, `scriptItemsBrowser`,
`scriptMenuDialogueBrowser`, `scriptMenusBrowser`, `scriptMovementBrowser`, and
`scriptOverlaysBrowser` (including its enclosing test). They include outdated
editor controls, initial Stat Allocation breadcrumbs, duplicate help selectors,
and older live-script fixtures. The unchanged archive reproduced these suites'
failures during the earlier Phase C audit; see the
[previous verification report](Phase-C-Learned-Move-Battle-Execution-Verification.md).
C4 passed in this complete run; its corrected navigation was left intact.

The remaining failure was a five-second preview-load timeout in
`scriptLifecycleBrowser.cjs`. It failed once more alone, then the diagnostic
copy and the unchanged original fixture both passed **1/1** on rerun. The
unchanged archive also passed **1/1**. This is an intermittent preview-load
timeout; no lifecycle source or fixture changes were made.
The full run and an overlapping Firefox run encountered additional preview-load
timeouts, so final targeted acceptance ran serially without the full suite.
No skipped browser case is counted as a pass. The repository-wide green gate
remains open; this report does not convert later focused passes into a new
complete-suite result.
