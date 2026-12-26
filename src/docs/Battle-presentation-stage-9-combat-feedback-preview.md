# Battle Presentation — Stage 9: Impact-synchronized combat feedback

Stage 9 extends **Definitions → Battle Presentations → Battle Preview**
with a small, **simulated HP and battle-log panel**. This is an editor-only
visualization of the feedback TardQuest already gives during combat.

The existing game does **not** show floating damage numbers. Its ordinary
attacks update visible HP, refresh portraits, append a battle-log entry, and
briefly rumble the affected stats at the presentation's impact. Stage 9
reflects those events instead of inventing an unrelated damage-number effect.

## Controls

The preview retains its target Sprite, Hit/Miss outcome, video playback,
cue markers, animation selection, and scrubbing. It adds:

- **Starting HP (sample)**, defaulting to 50, and **Damage (sample)**,
  defaulting to 12. Both accept whole numbers only. Starting HP is at least
  1; damage may be zero. They are not saved to the World.
- **Simulated target HP and battle log**, placed directly below the video.
  Before the impact cue, the sample HP remains unchanged and the panel says
  it is waiting for impact.
- At impact, Hit reduces the sample HP by the lesser of damage and available
  HP. A lethal hit shows zero HP and a defeated message. Miss leaves HP
  unchanged. A Hit with zero damage displays a no-damage message and uses the
  presentation's miss/blocked reaction path, just as the game does.
- During playback of a damaging hit, the mock stat panel briefly rumbles,
  echoing the live `.damage-rumble` behavior. Scrubbing updates the HP and
  log deterministically in both directions; the rumble is not replayed
  while scrubbing a paused preview.

## Boundaries

The sample numbers are *illustrative*, not predictions of damage output.
The exact text and attack verb in live combat can differ, and the editor
panel is not the complete game HUD or dungeon scene. The preview does not
calculate combat results, update actual HP, create battle-log entries, run
BAStard scripts, or mutate World assets or definitions.

The impact remains synchronized to the existing authored overlay event,
including the existing immediate-impact and missing-cue fallbacks. Sprite
Effects, Sprite Sheet animations, video timing, and cancellation behavior
are otherwise unchanged.

## Verification

Run from the project root:

```sh
node --test tests/suites/BattlePresentation/*.cjs \
    tests/suites/BAStard/battlePresentation.cjs \
    tests/suites/Persuasion/battlePersuasionTests.cjs
```

To check visually in the editor, open a presentation with an overlay impact
cue. Scrub to immediately before and after the impact and confirm that the
sample HP and message switch together. Change the outcome to Miss, enter
zero damage on a Hit, and try damage greater than starting HP. Finally,
scrub back before the cue and confirm the original HP returns. Playback
should show a brief shake of the sample stats after a damaging impact.

The focused Battle Presentation, BAStard presentation, and Persuasion suites
passed **120/120**. An isolated Chromium run also exercised the real slash
WebM, impact seeking, hit/miss, zero damage, lethal damage, backward seeking,
and console errors. Full editor testing in Firefox is still recommended.
