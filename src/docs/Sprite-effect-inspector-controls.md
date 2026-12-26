# Sprite Effect inspector: disclosure, image continuity, and numeric inputs

This update builds on `docs/Sprite-effect-inspector-layout.md` without
changing the World format, the battle runtime, or the Viewport Overlay editor.

## Keyframe disclosure

Each keyframe now uses native `<details>`/`<summary>` semantics, as the rest of
the editor does. `View`, offset, and removal controls remain next to (not
inside) the disclosure heading, so using them does not expand or collapse the
card. The editor still remembers which cards are open and opens the selected
frame when a timeline marker is chosen.

## Preview image continuity

`EditorSpriteEffectPreview` keeps successfully loaded Sprite Sheet images in
an in-memory cache scoped to each World. Rebuilding the editor after adding,
removing, or changing a property can therefore render the selected sprite
immediately without briefly showing the built-in sample. Selecting a different
sprite leaves the existing image visible until the new image has loaded.
A failed load still falls back to the sample.

## Property input constraints

| Property | Minimum | Maximum | Step |
| --- | ---: | ---: | ---: |
| `invert`, `opacity`, `tintAmount` | 0 | 1 | 0.1 |
| `tintRed`, `tintGreen`, `tintBlue` | 0 | 255 | 1 |
| `brightness`, `contrast` | 0 | none | any |
| `translateX`, `translateY`, `rotation`, `skewX`, `skewY`, `scaleX`, `scaleY`, `hueRotation` | none | none | any |

The editor checks native number-input validity before saving. Invalid values
remain visible for correction but are not committed. The renderer continues
to enforce its existing effect behavior.

The World schema intentionally does **not** reject out-of-range values in old
World packages. Earlier versions allowed authors to store them, and opening
such Worlds must remain possible. Editors can change these values into the
recommended ranges using the new controls.

## Verification

- `node --test tests/suites/BattlePresentation/*.cjs`
- Chromium isolated editor smoke: numeric bounds and value rejection;
  keyframe disclosure and selection; property edits and image caching.
- Suggested manual verification in Firefox: load a World Sprite, edit a
  keyframe property repeatedly, ensure there is no sample-sprite flash;
  collapse/open headings, change offsets, and check normalized controls.
