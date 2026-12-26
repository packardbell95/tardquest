# Battle presentation Stage 5: Sprite Effect authoring preview

The original four-stage battle presentation migration is complete. This is
an optional follow-on authoring phase: the editor can now visualize a
World-defined Sprite Effect without launching a battle or changing the World.

## Using the preview

1. Open **Graphics → Sprite Effects** and select an effect.
2. In the **Preview** fieldset, choose a billboard Sprite from the current
   World. The first frame of its default animation is used (LOD 1). Worlds
   without any suitable Sprite can use the built-in sample character.
3. Click **Play** to animate the keyframes once. Click **Pause**, move the
   timeline slider to scrub to any point, or click **Reset** to return to the
   initial frame. The timestamp shows milliseconds within the effect.
4. Edit Duration, Interpolation, or Keyframes as before. The form refreshes
   after saving, and its preview uses the new authored definition. The chosen
   preview Sprite is retained across those updates while it remains valid.

The preview calls the production SceneRenderer's
`sampleBattleSpriteEffect()` and `prepareBattleSpriteFrame()` methods, and
uses the same transform order, filtering, tint and opacity as
`drawBattleSprite()`. The preview uses a neutral background, a static
sprite frame, and a fixed draw size; lighting, camera perspective,
highlight opacity, combat overlays and gameplay are not simulated. Test
in-game for those combined effects.

The preview is read-only. It does not add fields to World data, and cannot
trigger battle mechanics or BAStard scripts. Its animation frame is cancelled
when the definition editor closes or changes to another definition, and late
Sprite Sheet loads cannot repopulate a discarded preview.

## Verification

From the project root:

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

The Stage 5 tests cover authored Sprite Sheet frame selection, the exact
renderer sampler, playback cleanup, and editor wiring. Automated Node tests
do not prove canvas appearance in Firefox: manually inspect a Sprite Effect
with translation, skew/rotation, tint and opacity, and switch Sprite selections
while an animation plays. The earlier Viewport Overlay sidebar and battle
presentation runtime are unchanged by this phase.
