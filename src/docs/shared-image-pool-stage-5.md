# Shared Image Pool — Stage 5: Sprite frame authoring

## Scope

This stage builds upon the Stage 4 Image-ID Sprite format, without changing
serialized Sprite or Image records, SceneRenderer, or battle playback.

### Animation controls

The Animations fieldset presents each named animation as a single bordered
row. Frame duration, Loop, and the red × delete action are visibly grouped
with that animation's name. The delete action is explicitly labeled for
assistive technologies and asks for confirmation, because deleting an
animation also deletes all of its frames across every distance variant.
The final animation cannot be deleted. Narrow inspectors automatically switch
the row to a compact two-column layout.

### Image library and frame operations

The Sprite workspace now has a local, searchable Image library with the
Unassigned / Assigned / All Images filters. Clicking an Image appends it to
the selected animation. Dragging an Image over a frame replaces its source
Image at that LOD (for a directional frame, its eight views can subsequently
be assigned individually). Dropping an Image onto empty space in the first
LOD animation group appends a frame.

Every frame has Move Up, Move Down, Duplicate, and Remove controls. The
dedicated drag handle can also be dragged onto another frame to reorder it.
These operations apply to the matching animation in *all* LODs to preserve
frame counts and timing alignment. Duplication copies each LOD's own frame
configuration, including directional views, rather than aliasing objects.
Adding a new frame from an Image sets that Image for each LOD as a starting
point, after which each LOD can be refined independently.

Disclosure state for distance variants persists when editing a frame, and
Image library filtering and destination selection survive editor refreshes.

### Verification

Run the focused checks from the project root:

```sh
node --test \
    tests/suites/Editor/spriteFrameAuthoringStage5.cjs \
    tests/suites/SceneRenderer/spriteSheets.cjs \
    tests/suites/World/sharedSpriteFramesStage4.cjs \
    tests/suites/World/sharedImageConsumers.cjs \
    tests/suites/BattlePresentation/stageEight.cjs
```

In Firefox, load the Stage 4 Mole Quest World, open Visuals → Sprites and
inspect Animations. Check that Delete idle prompts before removing it.
Select hurt in the Image library, find the hurt image (choose All Images if
already assigned), and click to append it. Confirm that Move Up/Down,
Duplicate, dragging from the Image library, and frame removal all update the
Sprite preview and survive World save/reopen. Repeat with two LODs and a
sprite with eight directional views. Verify battle hit reactions after editing.

The browser automation harness could not complete in this environment, so
these manual Firefox interactions are still recommended.
