# Shared Image Pool — Stage 6: Sprite exports

## Scope

Sprite exports are generated **from the Image-based Sprite Definition**.
They do not create Sprite Sheet assets, alter the shared Images pool, change
frame ordering, or update World serialization.

### Export from Visuals → Sprites

Select a Sprite and find **Export Sprite** beneath its Distance variants.
Choose the animation (or All animations), distance variant, and, for
directional sprites, the direction to export.

Available formats:

- **Sprite Sheet (PNG):** a single transparent PNG with the selected frames
  in their authored order.
- **Sprite Sheet + metadata (ZIP):** `sprite.png` and `sprite.json`, including
  image IDs, animation names, durations, loops, and source rectangles.
- **Individual PNG frames (ZIP):** one PNG per frame plus `sprite.json`
  describing the frame ordering, durations, loops and dimensions.

For a sheet, **Columns** sets the number of frames per row and **Padding**
adds transparent pixels between cells. Different-sized frames occupy uniform
cells sized to the largest selected frame. Artwork is placed at the cell's
upper-left corner without scaling or trimming transparency, preserving authored
frame alignment. Sheet dimensions are bounded by the browser canvas limits
and a pixel budget; excessive exports produce a visible error.

Image pixels are drawn with canvas interpolation disabled. Download names are
based on the Sprite ID. The export does not duplicate Images in the World.

### Metadata format

The versioned JSON manifest identifies the Sprite, selected LOD and direction,
animation timing/loop settings, and an ordered list of frames. Sheet manifests
provide pixel rectangles; individual-frame manifests provide PNG filenames.
The JSON is an interchange description, not an additional World asset.

### Verification

`node --test tests/suites/Editor/spriteImageExport.cjs`

The tests cover mixed frame dimensions, frame order, LOD selection,
directional views, layout/padding, PNG and ZIP content, metadata, and failure
handling. The wider Sprite and Battle Presentation regression suites should
also be run.

### Browser smoke test

1. Select a Sprite containing Idle and Hurt animations.
2. Export **All animations** as a PNG sheet; check transparency and order.
3. Export **Sprite Sheet + metadata (ZIP)** and inspect `sprite.json`.
4. Export **Individual PNG frames (ZIP)** and check that their sizes and
   filenames match the manifest.
5. Select a different LOD or facing and verify the images change.
6. Reopen or test the World to confirm export did not change its assets.

No separate external ZIP or image-processing library is needed. The exporter
uses browser canvas APIs and the project's existing `TardQuestZipArchive`.
