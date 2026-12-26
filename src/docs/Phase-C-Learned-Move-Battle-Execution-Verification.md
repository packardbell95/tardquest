# Phase C learned Move battle execution

Implemented against the source in `src.zip`, which matches the pre-change
World, Move, editor, and scripting files. Existing unrelated workspace changes
were preserved.

The implementation covers Move common/Can Use/Use/After Use authoring and
compilation, typed player/AI actions, independent PP, deterministic offensive
retargeting, supportive cancellation, validated physical/direct damage and
healing, explicit outcome facts, authoritative Speed modifiers, locked round
order, provisional previews, and the existing menu/party pickers.

The engine owns awaited action completion. Normal Attack retains its weapon,
critical, Defense, and Enrage formula, with logical damage before presentation
and exactly-once visual reveal/completion. Battle video settings, media failure
fallbacks, per-invocation cancellation, encounter generations, map-transition
cleanup, and refusal to capture suspended actions cover the action lifetime.

See [the authoring guide](../README-BAStard-moves-and-power-points.md) for valid
BAStard examples and the result-fact contract. Move-triggered overlay cues serve
as presentation checkpoints; gameplay and RNG stay in Move handlers rather than
overlay-definition cue scripts, keeping skipped video from omitting gameplay.

## Verification

Run commands from `src/`.

- `node tests/suites/BAStard/moveExecution.cjs`: 12 passing tests. Covers real
  World/bridge execution, independent PP, shared functions, retargeting, healing,
  invalid/pure checks, errors without refunds, modified cost, typed AI choices,
  locked preview, seeded animated/unanimated parity, save restrictions, and a
  real map transition during a suspended Move.
- `node tests/suites/BAStard/battlePresentation.cjs`: 3 passing tests. Covers
  repeated impact cues, missing end events, missing/rejected/disabled media,
  awaiting completion obligations, and stale callback cancellation.
- `node tests/suites/BAStard/overlayAdapterTests.cjs`: 13 passing tests, including
  bounded battle playback and early-cue/replacement cleanup.
- Syntax checks over every `.js`/`.cjs` file in `scripts/` and `tests/` passed.
- Actual Firefox 157.0 ran `learnedMoveBattleBrowser.cjs`: 3 tests passed with
  no skips. The fixture authors scripts through the Move editor, exports its
  World, selects Moves through player UI, checks disabled PP rows, executes AI
  Moves, retargets a defeated opponent, plays a real authored WebM, and saves and
  restores independent PP. Editor Test with video and standalone without video
  produce the same HP and PP results.
- Actual Firefox ran `moveDefinitionsBrowser.cjs`: 7 tests passed, no skips.
- `BASTARD_BROWSER=firefox node --test tests/suites/Editor/scriptBattleBrowser.cjs
  tests/suites/Editor/partyFoundationBrowser.cjs`: 10 tests passed, no skips.

The final complete run (`find tests/suites -type f -name '*.cjs' -print0 |
xargs -0 node --test --test-concurrency=2`) ran **935 tests: 917 passed,
18 failed, 0 skipped**. All 18 failures are in the baseline browser cases below.
The complete repository run includes older browser failures. These were also
run against an isolated extraction of the unchanged original archive. The
following suites fail there as well:

- `environmentPresentationBrowser.cjs`: initial Stat Allocation menu conflicts
  with the inventory breadcrumb expectation.
- `itemTargetingBrowser.cjs`, `scriptEquipmentBrowser.cjs`, and
  `scriptItemsBrowser.cjs`: hidden/intercepted controls in older editor fixtures.
- `scriptMenuDialogueBrowser.cjs`, `scriptMenusBrowser.cjs`, and
  `scriptOverlaysBrowser.cjs`: older live-script/interaction fixtures do not
  match current runtime source snapshots.
- `scriptMovementBrowser.cjs`: a selector expects one help element where the
  editor now provides two.

The isolated archive also lacks some working-tree media/fonts, so its aggregate
failure count is not a reliable before/after comparison. It is used to confirm
that the failures listed above precede Phase C. The full-suite gate remains
open; those browser failures are not counted as acceptance passes or skips.

Phase D statuses, Defend gameplay, reactions, resurrection, and multiple targets
remain deferred.
