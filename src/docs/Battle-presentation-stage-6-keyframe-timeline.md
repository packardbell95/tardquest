# Battle presentation Stage 6: Sprite Effect keyframe timeline

Stage 6 makes the Stage 5 Sprite Effect preview an interactive timing editor.
It does not modify the World data format, SceneRenderer interpolation, combat
mechanics, or overlay cue timing.

## Authoring

Open **Graphics → Sprite Effects**, choose a definition, then work in the
**Preview → Keyframe Timeline** area.

- **Play / Pause / Reset / scrub** work as in Stage 5. The orange playhead on
  the keyframe track follows the preview slider and animation playback.
- **Click a marker** to select its keyframe and preview its exact timing.
  The corresponding numeric keyframe card is highlighted below.
- **Drag an interior marker** horizontally to adjust its normalized offset.
  The preview uses a temporary copy of the Sprite Effect during the drag;
  the World is updated only on pointer release. The pointer is captured so
  releasing outside the track still commits. Escape or pointer cancellation
  abandons the edit, restoring the original definition.
- **Keyboard:** Focus a marker and press Left/Right Arrow to move it by
  0.001 of the effect duration, or Shift+Arrow to move by 0.01. The edited
  marker keeps keyboard focus after the editor refreshes.
- **+ Keyframe at Playhead:** Inserts a frame at the playback position. If
  the playhead coincides with an existing frame (or an endpoint), the action
  uses the midpoint of the largest available interval instead. The new frame
  copies the active pose for `step` interpolation; for `linear` and `smooth`
  it samples the current renderer pose for properties authored on the two
  surrounding keyframes. This avoids unwanted jumps from neutral defaults.
- **Numeric controls remain available** for exact offsets, properties,
  duration, and interpolation. The first and last keyframes remain fixed at
  0 and 1 and cannot be removed. Deleting an interior frame updates the
  selection and preview.

Every committed edit uses the existing `saveDefinitionChange()` path, which
validates the full definition through `BattlePresentationSchema` and
recreates the editor on success. At most 256 keyframes are supported.
The preview's chosen World sprite, selected frame, and playhead position
persist across successful edits to the same effect.

## Notes

Normalized offsets are not milliseconds. For example, an offset of 0.5 in
an effect lasting 200 ms corresponds to 100 ms. The arrow-key step of
0.001 therefore moves 0.2 ms in that case. The ruler displays milliseconds
for convenience.

Inserting a frame into a `smooth` interpolation can change the curve's
shape locally, because the renderer performs smoothstep interpolation
separately on each interval. An inserted pose matches the existing curve
at the insertion point but surrounding timing may differ slightly.

The preview does not simulate an entire Battle Presentation (overlay video,
impact cue, sprite animation, or UI state). Those are candidates for a
separate combined preview phase. No new World fields or runtime references
are introduced here.

## Validation

Run from the repository root:

```sh
node --test tests/suites/BattlePresentation/*.cjs \\
    tests/suites/BAStard/battlePresentation.cjs \\
    tests/suites/BAStard/overlayAdapterTests.cjs \\
    tests/suites/BAStard/overlayTimingTests.cjs \\
    tests/suites/BAStard/battleResponseTests.cjs \\
    tests/suites/SceneRenderer/spriteSheets.cjs \\
    tests/suites/Editor/mediaDefinitions.js \\
    tests/suites/Editor/viewportOverlayLayout.cjs
```

The new Stage 6 suite covers insertion, ordering limits, pointer drag,
cancellation, keyboard editing, playback selection, and editor wiring.
An isolated Chromium editor smoke test also exercised the real preview,
timeline, and save/re-render wiring; direct navigation to the entire Editor
application was blocked by the current environment. Manual Firefox testing
should confirm the complete Editor's layout, scrolling, and persistence.
