# Stage 9A — Layered Image Editor (first implementation)

This release adds a dependency-free, browser-based pixel editor under
**Visuals → Images**. It builds on the Stage 8 Image Pool changes and makes
no changes to Sprite, Portrait, Background, or Texture image references.

## Opening and creating Images

- **New Image…** opens an unsaved transparent 32 × 32 draft immediately.
  Set its **Name**, **Width**, and **Height** inside the editor. Each valid
  width or height change resizes the draft immediately, with no extra button.
  Changes preserve pixels in the overlapping top-left area,
  with canvas resize included in Undo/Redo. No World Image or PNG asset is
  created until **Save Image** is clicked.
- **Edit Pixels…** opens the selected Image in a modal editing workspace.
  Existing Images retain their dimensions in this increment. The editor
  uses a light background to keep its controls and labels legible.
- **Duplicate Image** creates an independent copy of the flattened PNG and all
  editable layer PNGs, allowing shared artwork to be changed safely.
- **Save Image** writes a new flattened image and preserves editable layers.
- **Discard / Close** does not change the stored World Image. Unsaved changes
  trigger a confirmation.

## Shortcuts and gestures

| Shortcut or gesture | Behavior |
| --- | --- |
| B | Pencil |
| E | Eraser |
| G | Contiguous fill |
| I or Alt-click | Eyedropper, sampling the visible composite |
| L | Straight line |
| R | Rectangle |
| O | Ellipse |
| M | Rectangular selection |
| Drag inside a selection | Move selected pixels with the Select tool |
| Space-drag, middle-drag | Pan oversized canvases without moving pixels |
| Shift-click with Pencil/Eraser | Draw a line from the last brush point |
| Drag selection normally | Replace the selection |
| Ctrl/Cmd-drag selection | Add a region to the selection |
| Shift-drag selection | Extend from the prior selection anchor, including in-between pixels |
| Ctrl/Cmd + A | Select all |
| Ctrl/Cmd + D or Escape | Clear selection |
| Ctrl/Cmd + C/X/V | Copy, cut, paste using the editor's internal clipboard |
| Ctrl/Cmd + Z | Undo |
| Ctrl/Cmd + Shift + Z or Ctrl/Cmd + Y | Redo |
| Ctrl/Cmd + S | Save Image |
| [ and ] | Decrease/increase brush size |
| + / - or Ctrl/Cmd-wheel | Zoom in/out |

Keyboard shortcuts act only inside the Image Editor; text fields retain
normal typing behavior. Clipboard commands operate on the editor's own pixel
clipboard rather than the operating-system clipboard. All Image editing
sessions in the same editor tab share this clipboard, including new Images.
Copy or cut from the active layer, close or save the Image, open another
Image, and paste to create a new editable layer. Pasting keeps the copied
pixel coordinates where possible, shifting the region into the destination
canvas if necessary and clipping only when it is too large to fit. The
clipboard remains available until replaced or the editor page is reloaded.

## Tools and layers

The editor includes Select, Pencil, Eraser, Paint Bucket, Eyedropper, Line,
Rectangle, and Ellipse. Moving pixels happens by dragging inside a selection;
there is no separate Move or Pan tool button. Space/middle-drag still pans
oversized canvases. Brush, Eraser, Paint Bucket, Eyedropper, Rectangle,
Ellipse, and Select reuse the Map Editor icons. A live cursor outline displays
the brush footprint for Pencil/Eraser/Line and outlined shapes. Filled Shapes
appears only for Rectangle and Ellipse. Tool-specific gesture hints replace
the general shortcut paragraph. The actual checkerboard canvas is centered and
clipped to its raster dimensions, with neutral workspace outside it.

Layers support creation, duplication, deletion, renaming (double-click),
reordering, locking, visibility, opacity, merge-down, and flattening. Each
layer displays an independent live thumbnail, including transparent pixels;
reordering or changing a layer never mixes its thumbnail with other layers.
Editing
changes only the active layer and respects rectangular selection masks. Undo
and redo include pixel operations and layer mutations.

Imported Images open as a single layer; saved Image documents reopen with their
layer stack. The editing model supports Images up to 4096 pixels on either
axis and **4,194,304 total pixels**, with at most 64 layers. The undo history
is limited to approximately 48 MiB of stored snapshots, retaining at least
one snapshot for Undo.

## World package representation

The existing `imageDefinitions[imageId].src` continues to point to the flat
composited PNG used by the game. A saved Image additionally stores an optional
`editLayers` array. Each layer contains `name`, `visible`, `locked`, `opacity`
and its own `src`. The World ZIP stores both the flat and layer PNG files
through the existing recursive asset source visitor. Consumers are unchanged.

A sample World Image entry (paths are illustrative):

```json
{
    "id": "mole-face",
    "name": "Mole Face",
    "src": "assets/images/mole-face.png",
    "width": 32,
    "height": 32,
    "editLayers": [
        {
            "name": "Base",
            "visible": true,
            "locked": false,
            "opacity": 1,
            "src": "assets/images/mole-face/editlayers_0.png"
        },
        {
            "name": "Eyes",
            "visible": true,
            "locked": false,
            "opacity": 1,
            "src": "assets/images/mole-face/editlayers_1.png"
        }
    ]
}
```

**Shared Image warning:** editing one Image updates every Sprite/Portrait/
Texture/Background that uses its Image ID. Duplicate the Image first when
those consumers should have independent artwork.

## Scope and future work

This is the **first Stage 9 increment**, not the entire proposed feature set.
Later increments can add richer selections (lasso, magic wand), transformations,
onion-skinning, a palette manager, more layer blending modes, native clipboard
integration, and direct editing from Sprite frame assignments.

## Verification

- `node --test tests/suites/Editor/pixelImageEditorStage9.cjs`
- `node --test tests/suites/Editor/*.cjs tests/suites/World/*.cjs`

The broad suite contains six pre-existing failures in `definitionCreation.cjs`
and `mapPlacementInventoryTests.cjs`, reproduced against unmodified Stage 8.
The focused Stage 9A follow-up suite also verifies canvas resize Undo/Redo,
layer thumbnail isolation, new Image draft creation, and deferred World
insertion. A local browser regression fixture is available at
`tests/fixtures/pixel-image-editor-stage9a-ui.html`.
Actual Firefox canvas interaction should also be checked locally.

## Stage 9B — Traditional editing gestures and selection transforms

The following refinements build on Stage 9A without changing the layered
World image format or the game renderer:

- The left toolbar is 140px wide. Select remains the first tool; **Lasso** and
  **Brush** join the existing drawing tools.
- **Undo/Redo restores the last Pencil/Brush/Eraser click anchor.** Holding
  Shift while hovering displays a line preview from that anchor to the pointer;
  Shift-click draws it. Undoing a line restores the previous starting point.
- **Foreground and background colors** are separately selectable. Left-click
  paints with the foreground; right-click paints with the background. **X**
  swaps them. Either color can be marked transparent using its checkbox.
- The new soft **Brush** exposes size, hardness, and force; **Eraser** supports
  hard-edged square and circle footprints, with no feathering on the circle.
- **Eyedropper** updates the swatch preview while dragging, but commits the
  sampled color (or transparency) only on release. Right-click samples into the
  background swatch.
- **Lasso (Q)** supports freehand dragging or clicking polygon vertices,
  followed by Enter or double-click to close. Ctrl/Cmd adds to the selection.
- With Select active, drag inside the selection to move it; hold Shift to
  constrain movement to one axis. Arrow keys nudge a floating selection by
  one pixel without repeatedly cutting the underlying pixels. Clicking outside
  commits the floating selection; the next selection begins normally.
- Resize a floating selection using its edge/corner handles. Holding Shift
  while dragging a corner preserves its original aspect ratio. Rotate ±90°
  and flip horizontally/vertically using the controls in the Layers panel.
- **Delete** clears the selected pixels on the active layer only. Escape or
  Ctrl/Cmd+D deselects. Changes made via selection transforms remain in a
  temporary floating preview until another operation commits them; save and
  close also commit pending edits into the local draft before saving or
  displaying the discard confirmation.
- Clicking the face of a layer row selects it. The layer's name is plain text,
  double-clickable for renaming. Drag a layer row onto another row to reorder.
  Merge-down retains the underlying layer's name; flattening retains the name
  of the top layer instead of introducing a generic name.

The Image Editor's internal clipboard and the 4096px / 4M-pixel dimension
limits remain unchanged. No external editing dependencies were introduced.

### Testing

Run `node --test tests/suites/Editor/pixelImageEditorStage9.cjs` for the focused
Stage 9B model and input regression suite. The broader Editor/World suite
still contains the six previously identified, unrelated failures in
`definitionCreation.cjs` and `mapPlacementInventoryTests.cjs`.

Browser gesture testing in Firefox is recommended, particularly selection
handles, right-click painting, and freehand/polygon lasso creation.
