# Stage 8 directional Sprite orientation and frame selection fix

This update builds on the **Stage 8 Directional Fix** release.

## Compass orientation

The runtime's `SceneRenderer.getSpriteDirectionIndex()` returns eight
relative rotations, indexed clockwise from the entity's front. When
represented in the editor with a fixed camera **south** of the entity,
the correct compass-to-`directions[]` mapping is:

| Compass | `directions[]` index |
| --- | ---: |
| South | 0 |
| Southeast | 1 |
| East | 2 |
| Northeast | 3 |
| North | 4 |
| Northwest | 5 |
| West | 6 |
| Southwest | 7 |

The original Stage 8 UI accidentally reversed east/west and the
corresponding diagonals. The renderer and saved World format have **not**
changed; only the editor's index-to-compass mapping is corrected.

### Repairing already-authored directional images

**Do not automatically rearrange imported or otherwise correct Sprites.**
Existing Worlds do not record whether a directional assignment was made
through the older mirrored UI. Only for a Sprite whose views were assigned
through that UI, use the new **Earlier directional assignments → Correct
earlier reversed assignments** button and confirm the operation. This
swaps `directions[1]` with `[7]`, `[2]` with `[6]`, and `[3]` with `[5]`
through every animation, frame, and LOD of the selected Sprite. The
front and back remain unchanged. Applying the action a second time
reverses the repair. Back up your World before using it.

## Frame disclosure and exclusive assignment selection

- Frame titles now toggle their individual bodies without hiding the
  existing reorder, duplicate, or delete actions.
- Expanded/collapsed state is remembered while using the editor and is
  not stored in the World.
- Only one directional slot, across all visible frames and LODs, is
  active at a time. The Image Library label shows that full destination.
- Collapsing an active frame (or its LOD) clears the library target and
  disables Image Library clicks until another direction is selected.
- The previously confirmed behavior that changes only one direction in
  one frame of one distance variant is retained.

## Regression coverage

- `tests/suites/Editor/spriteDirectionalCompassStage8.cjs` checks
  all eight positions **against the actual SceneRenderer formula**,
  repairs across frames/LODs, frame state, and exclusive selection.
- `tests/fixtures/sprite-directional-assignment-stage8.html` includes
  interactive checks for view-specific Image replacement, cross-frame
  selection, and collapse behavior. Open this in a browser for the UI
  smoke test.
