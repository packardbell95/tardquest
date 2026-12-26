# Battle Presentation — Stage 7 combined preview

Stage 7 introduces an editor-only **Battle Preview** on the right side of
**Definitions → Battle Presentations**. It is sticky alongside the authored
playback and reaction properties; on narrow editors, it stacks above them.

## Preview controls

- **Target Sprite:** chooses an available World billboard Sprite, using its
  default animation's first frame; an editor sample is available as a fallback.
- **Simulated Outcome:** Hit or Miss, selecting the corresponding Sprite Effect.
  This does not perform combat resolution or change HP.
- **Play / Pause / Reset:** previews the WebM and Sprite Effect together.
- **Scrub:** seeks to a point on the complete presentation timeline.
- **Cue markers:** clicking a marker seeks to the authored event time. The
  separate yellow marker denotes the impact event.

The preview reads the selected World Viewport Overlay, its frame markers, and
its associated Sprite Effect definitions. Video uses `object-fit: cover`, as
the gameplay viewport does. The target sprite is drawn with the existing
`SceneRenderer.sampleBattleSpriteEffect()` and
`SceneRenderer.prepareBattleSpriteFrame()` pipeline through the Stage 5
`EditorSpriteEffectPreview` component. Media time drives cue alignment during
playback; manual scrubbing samples the same authored cue timestamps.

Impact semantics follow the runtime presentation controller: unspecified
impact events trigger immediately, specified events trigger at the first cue
of that name, and missing cues fall back to the end of the video. Additional
cue effects are applied on hits only, and later effects replace earlier ones.
An impact without an effect does not interrupt an already running cue effect.
When the video is missing or unavailable, the preview falls back to the
no-media reaction. No special WebVTT handling is restored.

The preview intentionally does **not** simulate the optional sprite-frame
animation (such as `hurt`), dungeon scene rendering, damage numbers, battle
rules, or HP UI. These remain for an in-game verification pass. Video is muted
in the authoring preview.

## Keyframe editing refinement

Changing, adding, or removing a keyframe property in **Graphics → Sprite
Effects** now selects that frame and moves the preview to its offset before
the editor rebuilds. This lets the author immediately inspect the edited
pose and preserves the World Sprite image cache introduced earlier. Invalid
changes restore the previous preview selection.

## Verification

- Run `node --test tests/suites/BattlePresentation/*.cjs`.
- Select an effect with several keyframes; edit an interior frame's rotation,
  add a property, and remove another. The preview must show that frame.
- Open a Battle Presentation with an authored WebM and impact cue. Confirm
  its video, sprite, and event markers are displayed and that clicking a cue
  seeks to the proper time.
- Switch Hit/Miss; only the corresponding reaction should appear. Verify
  additional cue effects are disabled for Miss.
- Play and scrub with no video, a missing cue, and a valid cue. Ensure
  playback does not change a World definition or combat state.
- Change a Battle Presentation reference; the preview should recreate
  correctly without leaking listeners or continuing old playback.
- Verify the sticky inspector at normal widths and its stacked layout when
  the definition editor is narrow.

The focused Battle Presentation, BAStard, persuasion, and Viewport Overlay
Node suites pass. An isolated Chromium interaction check also covers decoded
WebM playback, cue seeking, Hit/Miss selection, editor re-rendering, and
property-edit selection. Interactive Firefox testing is still recommended.
