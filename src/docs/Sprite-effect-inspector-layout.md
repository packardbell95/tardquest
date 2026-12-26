# Sprite Effect inspector layout refinement

This update builds on the Stage 6 keyframe timeline without changing World
serialization, Sprite Effect interpolation, or the battle runtime.

## Editor layout

Under **Graphics → Sprite Effects**, the main definition editor now uses two
columns where space permits:

- **Left:** Effect Timing and compact Keyframe cards.
- **Right:** Sticky Preview, Play/Reset controls, scrubber, and editable timeline.

The right pane remains visible while scrolling through lengthy keyframe lists.
Its maximum height follows the viewport; on short screens, it can scroll
independently so the controls stay reachable. When the available definition
editor width falls below 43rem, the preview stacks above the controls and no
longer uses sticky positioning.

## Keyframe disclosures

Each keyframe has a disclosure button with an expanded/collapsed state. The
first frame starts expanded, and other frames start collapsed. The **View**
button and timeline markers select and expand the relevant frame. The editor
remembers expanded frames across validated definition saves and adjusts their
indices when frames are inserted or removed. Numeric inputs remain available
inside the expanded card. The endpoint timing and removal restrictions from
Stage 6 still apply.

Removal buttons in the Sprite Effect and Battle Presentation editors use a red
background and white × symbol. Disabled removal buttons remain clearly disabled.

## Files

- `scripts/editor/EditorBattlePresentations.js`
- `assets/editor/interface.css`
- `editor.html` (stylesheet cache identifier)
- `tests/suites/BattlePresentation/spriteEffectInspectorLayout.cjs`

## Verification

Run:

```sh
node --test tests/suites/BattlePresentation/*.cjs
```

The new structural checks cover the two-column layout, disclosure semantics,
sticky responsive styling, red/white removal buttons, and stylesheet cache
version. Browser checks also exercised long-list scrolling, responsive
stacking, marker selection, expansion/collapse, property saves, and button
colors using Chromium.

The separate, pre-existing failures in
`tests/suites/Editor/definitionCreation.cjs` reproduce on the unmodified
Stage 6 archive and are unrelated to this editor change.
