# Stage 9B Image Editor — UI and Interaction Refinement

This follow-up builds on `TardQuest-Stage9B-Image-Editor-Gestures.zip`.
It does not change the World Image schema or layer PNG storage format.

## Interaction changes

- A plain click with Select clears the selection instead of creating a
  one-pixel rectangle. A drag creates a rectangle; Ctrl adds and Shift
  extends. Dragging inside an existing selection still moves its pixels.
- The lasso preview is a continuous translucent blue line.
- Drawing and selection gestures are handled by the entire editor viewport.
  They may begin outside the canvas. Pixel operations are still clipped to
  the real canvas bounds. This is particularly useful for large soft brushes
  along an edge and selecting artwork at a corner.
- The footer displays cursor coordinates **only while over the image**
  and the current selection's bounding dimensions (including lasso masks).
- The compact foreground/background swatches overlap. Click either swatch
  to edit its color, use the swap control (or X), and open the small
  checkerboard menu to choose transparent foreground/background colors.

## Layout changes

- The four transform operations appear in the top options bar as compact
  icon buttons with descriptive tooltips.
- The Layers sidebar now has an independently scrollable list and permanent
  action buttons underneath, grouped 3 / 2 / 2.
- Visibility and locking buttons stack vertically next to the layer
  thumbnail and name.
- **Only the drag handle** is draggable. Slider interaction no longer starts
  a layer-order drag. Rerendering the layer list preserves its scroll offset.

## Testing

Run focused regression checks with:

```bash
node --test tests/suites/Editor/pixelImageEditorStage9.cjs \
    tests/suites/Editor/imagePoolWorkspace.cjs \
    tests/suites/Editor/imageImports.cjs \
    tests/suites/Editor/imagePoolPickerNavigationStage7.cjs \
    tests/suites/Editor/spriteFrameAuthoringStage5.cjs \
    tests/suites/World/sharedImageRetirementStage7.cjs
```

Manual browser checks are still recommended for modal layout, native color
pickers, cursor positioning outside the canvas, and opacity slider dragging.
