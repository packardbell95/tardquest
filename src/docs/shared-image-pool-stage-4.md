# Shared Image Pool — Stage 4: Image-based Sprite Definitions

## Overview

Sprite Definitions now reference World Image IDs for every animation frame.
The game renderer constructs temporary atlases *in memory* from those Images,
so existing dungeon lighting, fog, projection, directional selection, LOD,
Sprite Effects, and Battle Presentations can keep using the drawing pipeline.
Sprite Sheets are no longer required or accepted by Sprite Definitions.

This is an intentional format break: there is no legacy sheet-based loader.

## Image-based Sprite data

The `animations` object describes timing and transitions; it does **not**
contain frame positions. Each LOD supplies its own frames for each animation:

```json
{
    "id": "mole",
    "name": "Mole",
    "type": "billboard",
    "directional": false,
    "worldWidth": 1,
    "worldHeight": 1,
    "depthOffset": 0,
    "defaultAnimation": "idle",
    "animations": {
        "idle": { "frameDurationMs": 120, "loop": true },
        "hurt": { "frameDurationMs": 80, "loop": false }
    },
    "lods": [
        {
            "frames": {
                "idle": [{ "imageId": "mole-idle" }],
                "hurt": [
                    { "imageId": "mole-hurt-1" },
                    { "imageId": "mole-hurt-2" }
                ]
            }
        }
    ]
}
```

For directional billboards, a frame instead contains a `directions` array of
**eight** `{ "imageId": "..." }` objects in the existing directional order.
Every LOD must contain the same animation names and frame counts. An image
can be shared by different Sprite Definitions, frames, or LODs. Different
frame sizes are supported; smaller images are aligned bottom-center within
the generated atlas cells to avoid shifting their feet unexpectedly.

The Sprite editor provides animation timing, frame Image selectors, LODs,
and direction views. World Image references remain validated, rename-aware,
and protected from deletion while assigned.

## Image preview Fit

Visuals → Images → Fit now expands small images to the available preview
area, preserving their aspect ratio with `object-fit: contain`. The existing
nearest-neighbor (`image-rendering: pixelated`) rule still applies. **100%**
continues to show one source pixel per screen pixel; zoom buttons are manual.

## Example Worlds

All bundled examples that had Sprite Sheets were converted to reference
individually extracted frame PNGs in `assets/images/`, and their sheet binary
assets were removed. The source sheet is not retained. A separately converted
Mole Quest test World is supplied with this release.

## Verification

Focused automated checks cover World validation, ZIP round trips and Test
preview transfer, Sprite frame ordering, LODs, eight directional views,
mixed-dimension atlas registration, missing Images, Battle Presentation
preview timing, and image reference ownership.

## Testing in Firefox

1. In Visuals → Images, select a small Image. Fit should upscale it using
   nearest-neighbor scaling; **100%** should restore native dimensions.
2. In Visuals → Sprites, select Mole or another Sprite. Set separate Images
   in its Idle and Hurt animations, then play each in the Sprite preview.
3. Check a Sprite with two distance variants and a directional Sprite.
4. Enter a battle, confirm Hurt frames and Sprite Effects play at the impact
   cue, and check that the battle log and HP timing remain unchanged.
5. Save the World, reopen it, and repeat the preview.

The automated test harness does not replace interactive Firefox verification.

## Remaining work

Stage 5 can refine frame-list editing (drag-and-drop, reordering, and easier
selection). Stage 6 will improve Sprite Sheet extraction and exports. The old
unused Sprite Sheet repository and methods remain in source for later
cleanup, but the corresponding authoring navigation is removed and Worlds
containing sheet definitions are rejected.
