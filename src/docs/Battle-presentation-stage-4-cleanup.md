# Battle presentation Stage 4: legacy removal and regression checks

## Runtime cleanup

The standalone game and Editor Test now use the same World-authored battle
presentations. Stage 4 removes the remaining `ViewportAnimation` player from
`game.html`, including its WebVTT (`.txt`) cue tracks and `playBattle`
compatibility method. Only the modern, frame-timed `BattlePresentationController`
handles ordinary attacks, damage reactions, battle entry and exit,
level-up victory transitions, persuasion, and escape.

The preloader no longer lists `assets/viewport-overlays/*.webm` or `.txt`:
these are **migration source files**, not an engine-wide asset dependency.
The original files remain on disk for deterministic Stage 1 migration
validation and compatibility with old tooling; the example World embeds its
own WebM files and named cues.

## Stat allocation and the old rat-chomp cutscene

The last two users of `ViewportAnimation` were the automatically allocated
level-up sequence and the manually confirmed stat-allocation menu. These now
use an **optional** `statAllocationId` in the World's Battle Presentation
defaults (Definitions → Battle Presentations → World defaults → Stat Allocation).
The setting selects a reusable authored Battle Presentation, which itself
references a Viewport Overlay. No video filename or marker name is hardcoded
in the playback path. The `chomped` marker in the migrated example is ordinary
authored data, not a reserved engine event.

The sample `examples/battle-presentation-stage-2-lab.tqworld` assigns
`presentation-rat-chomp` to this setting. An unconfigured World (or a World
without media) completes stat allocation normally, without trying to fetch
any old bundled video. The existing level-up animation toggle controls
whether this optional presentation runs; its stored preference key is retained
for backwards compatibility.

Stat changes are committed independently of animation timing, and stat UI
refreshes at the authored presentation's impact cue (or its fallback). Controls
are restored at completion or cancellation; missing media cannot strand them.
Stat playback waits for a pending battle transition to finish, so it cannot
cancel the victory curtain before its post-battle cleanup is complete.

## Verification

From the unpacked source root:

```sh
node --test tests/suites/BattlePresentation/*.cjs \
    tests/suites/BAStard/battlePresentation.cjs \
    tests/suites/BAStard/overlayAdapterTests.cjs \
    tests/suites/BAStard/overlayTimingTests.cjs \
    tests/suites/BAStard/battleResponseTests.cjs \
    tests/suites/SceneRenderer/spriteSheets.cjs \
    tests/suites/Editor/mediaDefinitions.js \
    tests/suites/Editor/viewportOverlayLayout.cjs
```

The focused checks verify the migration assets, World references,
misses/mitigated hits, cue timing, single impact, fallbacks, cancellation,
independent sprite effects, native timer compatibility, editor selectors,
stat allocation timing, and syntactically valid game scripts.

### Manual Firefox smoke test

1. Import the Stage 2 example World and open **Test**. Start an ordinary
   battle, land a hit, and check that the HP/log changes at the authored cue.
2. Try a miss, a lethal attack, an enemy attack (with an authored BAStard
   battle plan), and a learned move with an assigned presentation.
3. Disable battle animations and confirm that attacks and transitions still
   finish. Confirm that an absent overlay is equally safe.
4. Trigger a level-up and choose/confirm stat allocation. If the World has
   `statAllocationId`, confirm its video plays after the victory transition,
   with no overlapping curtain, duplicate stat refresh, or stuck controls.
5. Cancel a battle or reset the preview during playback, then start another
   encounter. Verify no stale overlay, damage reaction, or UI lock persists.
6. Save/reload the World package, and verify the selected stat allocation
   presentation and the Viewport Overlay editor's sidebar/split layout remain.

Automated Node tests do not exercise native Firefox WebM decoding. The full
browser smoke test remains a manual verification step.
