# Battle presentation runtime integration

Stage 3 is connected to authored World data in both standalone play and
Editor Test. The engine still decides whether attacks hit and applies their
mechanical effects before their presentation runs. The viewport video and
sprite transformations only expose that committed outcome to the player.

## Authoring an example

1. Import `examples/battle-presentation-stage-2-lab.tqworld`, or open it in
   standalone play using `game.html?world=examples/battle-presentation-stage-2-lab.tqworld`.
2. Edit the named cues for a video in **Graphics → Viewport Overlays**.
3. Edit the independent keyframes in **Graphics → Sprite Effects**.
4. Connect an overlay, its impact event, optional hit/miss effects, optional
   `hurt` sprite animation, and extra cue effects in **Definitions → Battle
   Presentations**.
5. Assign presentations to weapon, party-member, or move definitions, or set
   **World battle defaults**. Move/weapon/party-member bindings override the
   World default for ordinary attacks. Learned moves only play a presentation
   when one is assigned to that move.

Animations are optional. A missing presentation, media source, or cue cannot
stop a resolved combat action. Media errors and long-running videos have a
bounded completion fallback. If there is no impact event, the committed HP is
shown at playback start; with an authored impact event, HP, battle-log result,
and impact-specific rumble are revealed together when its cue is dispatched.
The last reaction keyframe is allowed to complete after the video finishes.

Entrances use `battleStartId`, normal victory uses `battleEndId`, level-up
victory uses `levelUpId` (falling back to `battleEndId`), persuasion uses
`persuasionId`, and escape uses `escapeId`. Entrance and victory transitions
recognize `curtainClosing`, `curtainClose`, and `curtainOpening` cues where
applicable, but perform their required scene transitions at media completion
if those cues are absent. The `battleTransitionAnimationsEnabled` and
`BattleSystem.animationsEnabled` settings bypass playback without skipping
required scene or combat work.

Sprite effect definitions and hit animations are independent. The renderer no
longer contains four special-purpose combat effect presets: they are preserved
as editable data in the example World. Attack reactions use **actual HP lost**,
not nominal pre-mitigation damage, and damage-producing learned moves use the
same generic controller. A battle cancellation interrupts the video and clears
transient UI and sprite reactions without committing additional effects.

## Technical boundaries

- `BattleSystem` resolves and commits combat outcomes.
- `World` validates and resolves presentation and effect definitions.
- `BattlePresentationController` owns one active video, cue delivery,
  sprite reaction scheduling, fallbacks, and cancellation.
- `BattleHpPresentationGate` defers UI notifications only; logical HP and
  defeat decisions remain immediately committed.
- `SceneRenderer` owns the generic keyframe interpolation engine.
- Stage 1 migration assets remain in
  `examples/battle-presentation-migration-lab.tqworld`; `tools/migrate-legacy-battle-overlays.cjs`
  verifies the source videos, frame timestamps, VTT migration, and rebuilds
  that archive deterministically.

**Stage 4 update:** The generic `ViewportAnimation` WebVTT player has now
been removed. The remaining stat-allocation cutscene is an optional
World-authored `statAllocationId` presentation, as documented in
`docs/Battle-presentation-stage-4-cleanup.md`. No hardcoded video filenames
remain in the game playback path.

## Verification

From the unpacked project root:

```sh
node --test tests/suites/BattlePresentation/*.cjs
node --test tests/suites/BAStard/battleResponseTests.cjs \
    tests/suites/BAStard/overlayAdapterTests.cjs \
    tests/suites/BAStard/overlayTimingTests.cjs \
    tests/suites/SceneRenderer/spriteSheets.cjs
```

The Stage 3 suite covers cue ordering, fallback paths, misses and mitigated
hits, async escape settlement, cancellation, unauthored attacks, battle-entry
cue fallback, World save/load, and reference integrity. Full browser gameplay
still needs a human smoke test of the example World; Node tests cannot prove
WebM playback or visual timing in Firefox and Chromium.

## Editor Test battle-preview compatibility fixes

- The controller wraps native browser timers so `setTimeout` and
  `clearTimeout` always run with their Window receiver. Calling a stored
  unbound native timer as a class method raises an `Illegal invocation`/
  `does not implement interface Window` exception in some browsers.
- The battle selection index is reset before `onEncounter` because an
  unauthored/disabled entrance overlay can finish synchronously. The queue
  sidebar also tolerates the absence of a current command-phase actor.
- A party-member definition may intentionally omit a portrait. The portrait
  widget hides in that case instead of trying to preload an empty filename.
  An explicitly named but missing image is still reported as an error.
- `Battle plan unavailable; waiting <member name>` is unrelated to the
  presentation controller. Enemy BAStard `battlePlan` handlers must explicitly
  return a valid action. The example Mole has no battle plan and thus waits;
  see `docs/BAStard-battle-planning.md` for the example attack plan. There is
  deliberately no automatic random-attack fallback for World-authored actors.

Regression coverage is in
`tests/suites/BattlePresentation/previewBattleRegressions.cjs`.
