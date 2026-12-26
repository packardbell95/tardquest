# Battle Presentation — Stage 8: Sprite animation preview

Stage 8 extends the **Definitions → Battle Presentations** combined preview
with the target Sprite's authored frame animations. The runtime Battle
Presentation controller, SceneRenderer, World data format, and existing combat
rules are unchanged.

## Playback and scrubbing

- Choose a billboard **Target Sprite** that has a Sprite Sheet and a default
  animation. Its default animation is now played at its authored frame rate,
  including looping and non-looping behavior, before the impact event.
- Select **Hit** to trigger the presentation's **On Hit — Sprite Animation**
  (for example, `hurt`) at the authored impact time, if that animation exists
  on the selected Sprite. The sprite's transformation effect remains
  independent of its frame animation.
- Select **Miss** to retain the default Sprite animation; no hit animation is
  started. The miss Sprite Effect, if any, still plays.
- The video cue clock drives both sprite frame selection and Sprite Effects.
  Scrubbing and seeking backward reconstruct both animations at the selected
  time. A non-looping hit animation holds its final frame, just as the
  renderer does. A non-looping hit animation can extend the preview timeline
  beyond the video so the final frame can be inspected.
- The status line identifies the active animation and current frame. If a
  selected World Sprite lacks the presentation's named hit animation, the
  preview retains the default animation and identifies the missing animation.
- If no valid Sprite is selected, the built-in sample remains available;
  it has no World-authored frame animation.

The implementation delegates frame stepping to the existing
`SceneRenderer.getSpriteAnimationState()` and
`SceneRenderer.getSpriteAnimationRow()` methods, and sends the calculated
source rectangle through the same `prepareBattleSpriteFrame()` pipeline as
Sprite Effect previews and battles. The World Sprite image cache is retained,
including its protection against briefly displaying the sample when an
editor update rebuilds the preview.

## Scope

The new feature is **editor-only**. Damage numbers, battle status UI, and
rendering the surrounding dungeon scene remain outside this preview. It does
not trigger BAStard scripts, apply attacks, mutate the World, or alter HP.
The existing optional hit animation behavior in live battles is unchanged.

## Verification

Run:

```sh
node --test tests/suites/BattlePresentation/*.cjs
```

In the editor, select a presentation with a named On Hit Sprite Animation
and choose a target Sprite that defines that animation. Check the default
animation before impact, the transition at the impact cue, the authored
frame duration, and reverse scrubbing. Toggle Hit/Miss and verify that only
Hit triggers the named animation. Choose a Sprite without the named animation
to verify the fallback. Test with and without a Viewport Overlay.

The Stage 8 focused tests passed **86/86**, and a Chromium canvas check
covered frame selection before and after an impact cue, Hit/Miss switching,
backward seeking, and disposal. The persuasion suite also passed **34/34**.
A wider SceneRenderer group still contains the existing quantization test
failures, and a full repository-wide test pass was not established here.
Interactive Firefox verification remains recommended.
